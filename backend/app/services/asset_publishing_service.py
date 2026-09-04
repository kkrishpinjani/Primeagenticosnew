"""Marketplace-hub publishing and certification workflow (Sprint 19).

Publishing an asset with `sourceModule`/`sourceId` links the catalog entry to
the real object it documents elsewhere in the platform — an `Agent`, a
`Workflow`, a `promptstudio.Prompt`, a `KnowledgeBase`, an `llmops.AIModel`,
an `llmops.Dataset`, a `Connector`, an `eval_center.Benchmark` or a
`governance.GovernancePolicy` — and that link is verified against the real
table at publish time, exactly the "Integration with Previous Sprints"
table in the brief describes (Agent Studio, Workflow Studio, Prompt
Engineering, Knowledge & GraphRAG, LLMOps, MCP Integration Hub, Evaluation,
Governance). `UITemplate` has no first-class table elsewhere in the
platform, so it is catalogued as a Hub-native artifact with no source link.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import Agent, public_id
from app.models.eval_center import Benchmark
from app.models.governance import GovernancePolicy
from app.models.integration import Connector
from app.models.knowledge import KnowledgeBase
from app.models.llmops import AIModel, Dataset
from app.models.marketplace_hub import HubAsset, HubAssetVersion, HubCertification
from app.models.promptstudio import Prompt
from app.models.workflow import Workflow
from app.services.event_bus import event_bus
from app.services.platform_service import record_audit

LIFECYCLE: tuple[str, ...] = ("Draft", "Review", "Certified", "Published", "Deprecated", "Archived")

# assetType -> (module label, ORM model, its public-id column)
_SOURCE_LOOKUP: dict[str, tuple[str, type, str]] = {
    "Agent": ("agent", Agent, "agent_id"),
    "Prompt": ("promptstudio", Prompt, "prompt_id"),
    "Workflow": ("workflow", Workflow, "workflow_id"),
    "Model": ("llmops", AIModel, "model_id"),
    "Dataset": ("llmops", Dataset, "dataset_id"),
    "KnowledgePack": ("knowledge", KnowledgeBase, "knowledge_base_id"),
    "Connector": ("integration", Connector, "connector_id"),
    "EvaluationSuite": ("eval_center", Benchmark, "benchmark_id"),
    "Policy": ("governance", GovernancePolicy, "policy_id"),
}


def _now() -> datetime:
    return datetime.now(UTC)


def _checksum(asset_id: str, version: str) -> str:
    import hashlib

    return hashlib.sha256(f"{asset_id}:{version}:{_now().isoformat()}".encode()).hexdigest()


class AssetPublishingService:
    def _validate_source(self, db: Session, asset_type: str, source_module: str | None, source_id: str | None) -> None:
        if not source_module and not source_id:
            return
        if not (source_module and source_id):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="sourceModule and sourceId must both be provided to link a real platform object.",
            )
        entry = _SOURCE_LOOKUP.get(asset_type)
        if not entry:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"'{asset_type}' assets cannot be linked to a source object.",
            )
        expected_module, model, id_column = entry
        if source_module != expected_module:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"A {asset_type} asset must link sourceModule='{expected_module}'.",
            )
        found = db.scalar(select(model).where(getattr(model, id_column) == source_id))
        if not found:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"No {expected_module} object '{source_id}' exists to link this asset to.",
            )

    def publish(self, db: Session, payload, actor: str) -> HubAsset:
        if not (payload.name or "").strip():
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="An asset needs a name.")

        self._validate_source(db, payload.assetType, payload.sourceModule, payload.sourceId)

        asset = HubAsset(
            asset_id=public_id("masset"),
            name=payload.name.strip(),
            description=payload.description,
            documentation=payload.documentation,
            asset_type=payload.assetType,
            status="Published",
            visibility=payload.visibility,
            publisher=payload.publisher or actor,
            current_version=payload.currentVersion or "1.0.0",
            license=payload.license,
            tags=payload.tags or [],
            source_module=payload.sourceModule,
            source_id=payload.sourceId,
            created_by=actor,
        )
        db.add(asset)
        db.commit()
        db.refresh(asset)

        db.add(
            HubAssetVersion(
                version_id=public_id("mver"),
                asset_id=asset.asset_id,
                version=asset.current_version,
                release_notes="Initial publication.",
                checksum=_checksum(asset.asset_id, asset.current_version),
            )
        )
        db.commit()

        event_bus.publish(
            f"Published marketplace asset '{asset.name}'",
            channel="platform",
            level="success",
            source="marketplace_hub",
            meta={"assetId": asset.asset_id, "assetType": asset.asset_type},
        )
        record_audit(
            db,
            actor=actor,
            action="marketplace.asset.publish",
            target=asset.name,
            resource="marketplace_hub_asset",
            resource_id=asset.asset_id,
            detail=f"{asset.asset_type} v{asset.current_version}",
        )
        return asset

    def certify(self, db: Session, asset: HubAsset, reviewer: str, comments: str) -> HubCertification:
        certification = HubCertification(
            certification_id=public_id("mcert"),
            asset_id=asset.asset_id,
            reviewer=reviewer,
            status="Approved",
            comments=comments,
            reviewed_at=_now(),
        )
        db.add(certification)
        if asset.status in ("Draft", "Review"):
            asset.status = "Certified"
        db.commit()
        db.refresh(certification)

        event_bus.publish(
            f"Certified marketplace asset '{asset.name}'",
            channel="platform",
            level="success",
            source="marketplace_hub",
            meta={"assetId": asset.asset_id},
        )
        record_audit(
            db,
            actor=reviewer,
            action="marketplace.asset.certify",
            target=asset.name,
            resource="marketplace_hub_asset",
            resource_id=asset.asset_id,
            detail=comments or "Certification approved.",
        )
        return certification

    def transition(self, db: Session, asset: HubAsset, new_status: str, actor: str) -> HubAsset:
        """Move an asset directly to `new_status` (used by the generic asset
        update endpoint). Moving into Certified without a prior `certify()`
        call still leaves a real certification record behind, so the
        certification history is never out of step with the status chip."""
        if new_status == "Certified" and asset.status != "Certified":
            self.certify(db, asset, actor, "Certified via status update.")
        asset.status = new_status
        db.commit()
        db.refresh(asset)
        return asset


asset_publishing_service = AssetPublishingService()
