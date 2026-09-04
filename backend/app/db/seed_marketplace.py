"""Demo data for the Enterprise AI Marketplace & Asset Hub (Sprint 19).

Mirrors `seed_platform.py`'s shape: real rows a real catalog would hold, not
placeholder text. Where a matching real object already exists from another
sprint's seed (an `Agent`, a `Workflow`, an `llmops.AIModel`/`Dataset`, a
`Connector`, a `governance.GovernancePolicy`), the asset links to it via
`source_module`/`source_id`; when that sprint hasn't been seeded yet in a
given environment, the asset is still created — just without the link,
which is a legitimate, supported state (see `asset_publishing_service`).
"""

from __future__ import annotations

import hashlib
import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent, public_id
from app.models.governance import GovernancePolicy
from app.models.integration import Connector
from app.models.llmops import AIModel, Dataset
from app.models.marketplace_hub import (
    HubAsset,
    HubAssetVersion,
    HubCertification,
    HubCollection,
    HubCollectionItem,
    HubInstallation,
    HubRating,
    HubReport,
)
from app.models.workflow import Workflow

log = logging.getLogger(__name__)

PUBLISHERS = ["Aarav Sharma", "Meera Iyer", "Platform Engineering Guild", "Data Governance Office"]


def _checksum(asset_id: str, version: str) -> str:
    return hashlib.sha256(f"{asset_id}:{version}:seed".encode()).hexdigest()


def _first_id(db: Session, model, id_column: str) -> str | None:
    row = db.scalar(select(model).limit(1))
    return getattr(row, id_column) if row else None


ASSETS: list[dict] = [
    {"name": "Procurement Negotiator Agent", "assetType": "Agent", "status": "Published",
     "visibility": "Organization", "rating": 4.7, "count": 84, "downloads": 412,
     "tags": ["sourcing", "negotiation"], "license": "Internal Use Only",
     "description": "Drafts counter-offers and flags unfavourable commercial terms.",
     "source": ("agent", Agent, "agent_id")},
    {"name": "Policy QA Reviewer Agent", "assetType": "Agent", "status": "Certified",
     "visibility": "Organization", "rating": 4.5, "count": 51, "downloads": 268,
     "tags": ["policy", "qa"], "license": "Internal Use Only",
     "description": "Checks documents against internal policy and cites the failing rule.",
     "source": ("agent", Agent, "agent_id")},
    {"name": "Incident Triage Copilot", "assetType": "Agent", "status": "Review",
     "visibility": "Team", "rating": 0.0, "count": 0, "downloads": 0,
     "tags": ["ops", "incident"], "license": "Internal Use Only",
     "description": "Classifies and routes production incidents to the right on-call team.",
     "source": None},
    {"name": "Vendor Onboarding Workflow", "assetType": "Workflow", "status": "Published",
     "visibility": "Organization", "rating": 4.6, "count": 40, "downloads": 224,
     "tags": ["vendor", "onboarding"], "license": "Internal Use Only",
     "description": "Collects vendor documents, scores risk, then routes for approval.",
     "source": ("workflow", Workflow, "workflow_id")},
    {"name": "Customer Escalation Pipeline", "assetType": "Workflow", "status": "Draft",
     "visibility": "Private", "rating": 0.0, "count": 0, "downloads": 0,
     "tags": ["support", "escalation"], "license": "Internal Use Only",
     "description": "Draft workflow for auto-escalating high-severity support tickets.",
     "source": None},
    {"name": "Claude Sonnet 5 — Enterprise Profile", "assetType": "Model", "status": "Certified",
     "visibility": "Organization", "rating": 4.9, "count": 63, "downloads": 301,
     "tags": ["foundation-model", "reasoning"], "license": "Vendor License",
     "description": "Certified deployment profile with enterprise guardrails pre-configured.",
     "source": ("llmops", AIModel, "model_id")},
    {"name": "Support Ticket Fine-Tune v3", "assetType": "Model", "status": "Published",
     "visibility": "Team", "rating": 4.1, "count": 18, "downloads": 76,
     "tags": ["fine-tuned", "support"], "license": "Internal Use Only",
     "description": "Fine-tuned classifier for support ticket priority and routing.",
     "source": ("llmops", AIModel, "model_id")},
    {"name": "Golden QA Evaluation Dataset", "assetType": "Dataset", "status": "Published",
     "visibility": "Organization", "rating": 4.4, "count": 22, "downloads": 133,
     "tags": ["evaluation", "qa"], "license": "Internal Use Only",
     "description": "Hand-reviewed question/answer pairs for retrieval quality regression.",
     "source": ("llmops", Dataset, "dataset_id")},
    {"name": "Synthetic Support Transcripts", "assetType": "Dataset", "status": "Certified",
     "visibility": "Organization", "rating": 4.2, "count": 15, "downloads": 88,
     "tags": ["synthetic", "support"], "license": "Internal Use Only",
     "description": "Synthetically generated support conversations for fine-tuning.",
     "source": ("llmops", Dataset, "dataset_id")},
    {"name": "Contract Review Prompt Library", "assetType": "Prompt", "status": "Published",
     "visibility": "Organization", "rating": 4.6, "count": 47, "downloads": 205,
     "tags": ["legal", "extraction"], "license": "Internal Use Only",
     "description": "Prompt chain for extracting obligations and risk clauses from contracts.",
     "source": None},
    {"name": "Executive Summary Generator", "assetType": "Prompt", "status": "Draft",
     "visibility": "Private", "rating": 0.0, "count": 0, "downloads": 0,
     "tags": ["summarization"], "license": "Internal Use Only",
     "description": "Condenses long reports into a one-page executive brief.",
     "source": None},
    {"name": "Enterprise Knowledge Base — HR Policies", "assetType": "KnowledgePack", "status": "Published",
     "visibility": "Organization", "rating": 4.3, "count": 29, "downloads": 156,
     "tags": ["hr", "policy"], "license": "Internal Use Only",
     "description": "Ingested and embedded HR policy documents, ready for RAG.",
     "source": None},
    {"name": "Salesforce Connector", "assetType": "Connector", "status": "Certified",
     "visibility": "Organization", "rating": 4.5, "count": 34, "downloads": 189,
     "tags": ["crm", "integration"], "license": "Vendor License",
     "description": "Certified MCP connector for bidirectional Salesforce sync.",
     "source": ("integration", Connector, "connector_id")},
    {"name": "GitHub Connector", "assetType": "Connector", "status": "Published",
     "visibility": "Organization", "rating": 4.7, "count": 58, "downloads": 271,
     "tags": ["devops", "source-control"], "license": "Vendor License",
     "description": "Repository, issue and PR access for agent tool-use.",
     "source": ("integration", Connector, "connector_id")},
    {"name": "Retrieval Regression Suite", "assetType": "EvaluationSuite", "status": "Published",
     "visibility": "Organization", "rating": 4.4, "count": 20, "downloads": 97,
     "tags": ["benchmark", "regression"], "license": "Internal Use Only",
     "description": "Standard benchmark run before promoting a retrieval config to production.",
     "source": None},
    {"name": "Data Residency Policy Template", "assetType": "Policy", "status": "Certified",
     "visibility": "Organization", "rating": 4.8, "count": 12, "downloads": 61,
     "tags": ["compliance", "residency"], "license": "Internal Use Only",
     "description": "Governance template enforcing regional data-residency rules on new datasets.",
     "source": ("governance", GovernancePolicy, "policy_id")},
    {"name": "Model Approval Checklist", "assetType": "Policy", "status": "Published",
     "visibility": "Organization", "rating": 4.6, "count": 9, "downloads": 44,
     "tags": ["governance", "approval"], "license": "Internal Use Only",
     "description": "Checklist policy gating a model's promotion to production.",
     "source": ("governance", GovernancePolicy, "policy_id")},
    {"name": "Executive Analytics Dashboard Template", "assetType": "UITemplate", "status": "Published",
     "visibility": "Organization", "rating": 4.3, "count": 16, "downloads": 72,
     "tags": ["dashboard", "analytics"], "license": "Internal Use Only",
     "description": "Reusable KPI dashboard layout for executive reporting screens.",
     "source": None},
    {"name": "Approval Chat Widget", "assetType": "UITemplate", "status": "Deprecated",
     "visibility": "Team", "rating": 3.8, "count": 7, "downloads": 29,
     "tags": ["chat", "approvals"], "license": "Internal Use Only",
     "description": "Legacy chat-style approval widget, superseded by the workflow approval node.",
     "source": None},
]

COLLECTIONS: list[dict] = [
    {"name": "Customer Support Starter Kit", "type": "StarterKit", "owner": "Platform Engineering Guild",
     "description": "Everything needed to stand up an AI-assisted support desk in a day.",
     "assets": ["Support Ticket Fine-Tune v3", "Synthetic Support Transcripts", "Incident Triage Copilot"]},
    {"name": "Governance & Compliance Pack", "type": "Department", "owner": "Data Governance Office",
     "description": "Certified policies and evaluation suites required for production sign-off.",
     "assets": ["Data Residency Policy Template", "Model Approval Checklist", "Retrieval Regression Suite"]},
    {"name": "Financial Services Solution Bundle", "type": "Industry", "owner": "Platform Engineering Guild",
     "description": "Contract review, compliance policy and connector bundle for FSI teams.",
     "assets": ["Contract Review Prompt Library", "Data Residency Policy Template", "Salesforce Connector"]},
    {"name": "Growth Team Toolkit", "type": "Team", "owner": "Meera Iyer",
     "description": "Agents and dashboards the growth pod reuses across campaigns.",
     "assets": ["Executive Analytics Dashboard Template", "Executive Summary Generator"]},
]

REPORT_TYPES = ["Executive", "Marketplace", "Downloads", "Governance"]


def seed_marketplace(db: Session) -> None:
    if db.scalar(select(HubAsset).limit(1)):
        return

    now = datetime.now(UTC)
    by_name: dict[str, HubAsset] = {}

    for i, spec in enumerate(ASSETS):
        source_module = source_id = None
        if spec["source"]:
            module_label, model, id_column = spec["source"]
            linked_id = _first_id(db, model, id_column)
            if linked_id:
                source_module, source_id = module_label, linked_id

        asset = HubAsset(
            asset_id=public_id("masset"),
            name=spec["name"],
            description=spec["description"],
            documentation=f"## {spec['name']}\n\n{spec['description']}\n\nSee the source module for "
            f"implementation details and configuration options.",
            asset_type=spec["assetType"],
            status=spec["status"],
            visibility=spec["visibility"],
            publisher=PUBLISHERS[i % len(PUBLISHERS)],
            current_version="1.0.0" if spec["status"] in ("Draft", "Review") else "1.2.0",
            license=spec["license"],
            tags=spec["tags"],
            source_module=source_module,
            source_id=source_id,
            downloads=spec["downloads"],
            rating=spec["rating"],
            ratings_count=spec["count"],
            created_by=PUBLISHERS[i % len(PUBLISHERS)],
            created_at=now - timedelta(days=45 - i * 2),
            updated_at=now - timedelta(days=max(0, 20 - i)),
        )
        db.add(asset)
        db.flush()
        by_name[spec["name"]] = asset

        db.add(
            HubAssetVersion(
                version_id=public_id("mver"),
                asset_id=asset.asset_id,
                version="1.0.0",
                release_notes="Initial publication.",
                checksum=_checksum(asset.asset_id, "1.0.0"),
                published_at=asset.created_at,
            )
        )
        if asset.current_version != "1.0.0":
            db.add(
                HubAssetVersion(
                    version_id=public_id("mver"),
                    asset_id=asset.asset_id,
                    version=asset.current_version,
                    release_notes="Performance and reliability improvements.",
                    checksum=_checksum(asset.asset_id, asset.current_version),
                    published_at=asset.updated_at,
                )
            )

        if asset.status in ("Certified", "Published", "Deprecated"):
            db.add(
                HubCertification(
                    certification_id=public_id("mcert"),
                    asset_id=asset.asset_id,
                    reviewer="Aarav Sharma",
                    status="Approved",
                    comments="Meets governance, security and documentation requirements.",
                    reviewed_at=asset.created_at + timedelta(days=1),
                    created_at=asset.created_at,
                )
            )

        if asset.ratings_count:
            reviewers = ["Meera Iyer", "Rohan Desai", "Aarav Sharma"]
            for j in range(min(3, asset.ratings_count)):
                db.add(
                    HubRating(
                        rating_id=public_id("mrate"),
                        asset_id=asset.asset_id,
                        reviewer=reviewers[j % len(reviewers)],
                        stars=max(1, round(asset.rating)) if j else 5,
                        review="Reliable and well documented; adopted it for our team.",
                        created_at=asset.updated_at,
                    )
                )

        for k in range(min(5, asset.downloads)):
            db.add(
                HubInstallation(
                    installation_id=public_id("minst"),
                    asset_id=asset.asset_id,
                    installed_by=PUBLISHERS[(i + k) % len(PUBLISHERS)],
                    installed_at=now - timedelta(days=max(0, 30 - k * 3)),
                )
            )

    db.commit()

    for spec in COLLECTIONS:
        collection = HubCollection(
            collection_id=public_id("mcol"),
            name=spec["name"],
            description=spec["description"],
            type=spec["type"],
            owner=spec["owner"],
            created_at=now,
        )
        db.add(collection)
        db.flush()
        for asset_name in spec["assets"]:
            asset = by_name.get(asset_name)
            if asset:
                db.add(
                    HubCollectionItem(
                        collection_id=collection.collection_id, asset_id=asset.asset_id, added_at=now
                    )
                )
    db.commit()

    from app.services.marketplace_report_service import marketplace_report_service

    for report_type in REPORT_TYPES:
        marketplace_report_service.generate(db, report_type, "Aarav Sharma")

    log.info("Seeded %d marketplace assets, %d collections", len(ASSETS), len(COLLECTIONS))
