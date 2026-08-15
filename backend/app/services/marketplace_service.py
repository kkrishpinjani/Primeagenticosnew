"""AI marketplace for reusable assets (Sprint 7).

Sprint 1 shipped a marketplace over `MarketplaceListing` with four kinds —
agent, tool, workflow, crew — and `platform_service.MarketplaceService` still
owns installing those. This module is the Sprint 7 layer on top: it presents the
seven asset *types* the brief names, adds the three the platform did not have
(Prompt, Knowledge Pack, Evaluation), and adds what a marketplace needs beyond
browsing — per-user ratings, installation records, uninstall and upgrade.

Every asset type materialises into a real platform object. Nothing installs as
an inert row:

    Agent          → an Agent, with its tools bound
    Workflow       → a Workflow
    Tool           → a Tool in the catalogue
    Template       → a Crew, or a draft Workflow
    Prompt         → a Chatflow: a prompt, a model and its retrieval settings
    Knowledge Pack → a KnowledgeBase with its documents ingested and embedded
    Evaluation     → scored retrieval runs through the evaluation service

Uninstall reverses exactly what the installation record says was created, which
is why `AssetInstallation` stores the kind and name rather than re-deriving them
from the listing — a listing can be edited after install.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import Agent, Crew, Tool, public_id
from app.models.integration import AssetInstallation, AssetRating
from app.models.knowledge import Chatflow, KnowledgeBase
from app.models.platform import MarketplaceListing
from app.models.workflow import Workflow
from app.services.event_bus import event_bus
from app.services.platform_service import marketplace_service as legacy_marketplace
from app.services.platform_service import record_audit

log = logging.getLogger(__name__)

# Stored `kind` → the Sprint 7 asset type shown in the marketplace.
#
# 'crew' maps to Template because a crew *is* a reusable composition of agents;
# the brief's type union has no Crew member and inventing one would put the
# frontend contract out of step with the document.
KIND_TO_TYPE: dict[str, str] = {
    "agent": "Agent",
    "workflow": "Workflow",
    "tool": "Tool",
    "crew": "Template",
    "template": "Template",
    "prompt": "Prompt",
    "knowledge_pack": "Knowledge Pack",
    "evaluation": "Evaluation",
}

TYPE_TO_KINDS: dict[str, tuple[str, ...]] = {
    "Agent": ("agent",),
    "Workflow": ("workflow",),
    "Tool": ("tool",),
    "Template": ("crew", "template"),
    "Prompt": ("prompt",),
    "Knowledge Pack": ("knowledge_pack",),
    "Evaluation": ("evaluation",),
}

ASSET_TYPES: tuple[str, ...] = (
    "Agent",
    "Workflow",
    "Tool",
    "Prompt",
    "Knowledge Pack",
    "Template",
    "Evaluation",
)


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class AssetMarketplaceService:
    # -------------------------------------------------------------- browse
    def assets(
        self, db: Session, asset_type: str | None = None, search: str | None = None
    ) -> list[MarketplaceListing]:
        stmt = select(MarketplaceListing).order_by(MarketplaceListing.downloads.desc())

        if asset_type and asset_type not in ("All", "all"):
            kinds = TYPE_TO_KINDS.get(asset_type)
            if not kinds:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"'{asset_type}' is not a marketplace asset type.",
                )
            stmt = stmt.where(MarketplaceListing.kind.in_(kinds))

        if search:
            like = f"%{search.strip()}%"
            stmt = stmt.where(MarketplaceListing.name.ilike(like))

        return list(db.scalars(stmt))

    def get(self, db: Session, asset_id: str) -> MarketplaceListing:
        return legacy_marketplace.get(db, asset_id)

    def installations(self, db: Session) -> list[AssetInstallation]:
        return list(
            db.scalars(select(AssetInstallation).order_by(AssetInstallation.installed_at.desc()))
        )

    def installation_for(self, db: Session, asset_id: str) -> AssetInstallation | None:
        return db.scalar(
            select(AssetInstallation)
            .where(AssetInstallation.asset_id == asset_id)
            .order_by(AssetInstallation.installed_at.desc())
        )

    def to_out(self, db: Session, listing: MarketplaceListing) -> dict:
        install = self.installation_for(db, listing.listing_id)
        return {
            "assetId": listing.listing_id,
            "name": listing.name,
            "type": KIND_TO_TYPE.get(listing.kind, "Tool"),
            "publisher": listing.publisher,
            "description": listing.summary or listing.description,
            "version": listing.version,
            "rating": round(listing.rating or 0.0, 2),
            "downloads": listing.downloads,
            "installed": bool(install),
            "tags": listing.tags or [],
            "category": listing.category,
            "icon": listing.icon,
            "verified": listing.verified,
            "ratingsCount": listing.ratings_count,
            "installedVersion": install.version if install else None,
            # A listing republished at a higher version than the installed one
            # is offered as an update rather than silently diverging.
            "updateAvailable": bool(install and install.version != listing.version),
        }

    def installation_out(self, db: Session, row: AssetInstallation) -> dict:
        listing = db.scalar(
            select(MarketplaceListing).where(MarketplaceListing.listing_id == row.asset_id)
        )
        return {
            "installationId": row.installation_id,
            "assetId": row.asset_id,
            "version": row.version,
            "installedAt": row.installed_at,
            "updatedAt": row.updated_at,
            "assetName": listing.name if listing else row.created_name,
            "createdKind": row.created_kind,
            "installedBy": row.installed_by,
        }

    # ------------------------------------------------------------- install
    def install(self, db: Session, asset_id: str, actor: str) -> dict:
        listing = self.get(db, asset_id)

        if self.installation_for(db, asset_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{listing.name}' is already installed. Remove it first to reinstall.",
            )

        if listing.kind in ("agent", "workflow", "tool", "crew"):
            # The Sprint 1 installer already materialises these correctly and is
            # what the existing marketplace page calls; reusing it keeps one
            # implementation rather than two that can disagree.
            result = legacy_marketplace.install(db, asset_id, actor)
            created_kind, created_name = result["created"], result["name"]
            message = result["message"]
        else:
            created_kind, created_name, message = self._install_extended(db, listing, actor)
            listing.installed = True
            listing.downloads += 1
            db.commit()

        record = AssetInstallation(
            installation_id=public_id("inst"),
            asset_id=listing.listing_id,
            version=listing.version,
            created_kind=created_kind,
            created_name=created_name,
            installed_by=actor,
        )
        db.add(record)
        db.commit()
        db.refresh(record)

        event_bus.publish(
            f"Installed marketplace asset '{listing.name}'",
            channel="platform",
            level="success",
            source="marketplace",
            meta={"assetId": listing.listing_id},
        )
        return {
            "installationId": record.installation_id,
            "assetId": listing.listing_id,
            "created": created_kind,
            "name": created_name,
            "version": listing.version,
            "message": message,
        }

    def _install_extended(
        self, db: Session, listing: MarketplaceListing, actor: str
    ) -> tuple[str, str, str]:
        """Materialise the three asset types Sprint 7 introduces."""
        payload = listing.payload or {}

        if listing.kind == "prompt":
            return self._install_prompt(db, listing, payload, actor)
        if listing.kind == "knowledge_pack":
            return self._install_knowledge_pack(db, listing, payload, actor)
        if listing.kind == "evaluation":
            return self._install_evaluation(db, listing, payload)
        if listing.kind == "template":
            return self._install_template(db, listing, payload)

        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"'{listing.kind}' is not an installable asset kind.",
        )

    def _install_prompt(
        self, db: Session, listing: MarketplaceListing, payload: dict, actor: str
    ) -> tuple[str, str, str]:
        """A prompt asset becomes a Chatflow — a prompt bound to a model.

        That is exactly what the platform already means by a reusable prompt
        configuration, so a prompt asset lands somewhere it can be run rather
        than in a store of strings nothing reads.
        """
        if db.scalar(select(Chatflow).where(Chatflow.name == listing.name)):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A chatflow named '{listing.name}' already exists.",
            )

        flow = Chatflow(
            chatflow_id=public_id("cf"),
            name=listing.name,
            description=listing.summary,
            knowledge_base_id=payload.get("knowledgeBaseId"),
            llm=payload.get("model", ""),
            temperature=float(payload.get("temperature", 0.2)),
            system_prompt=payload.get("systemPrompt", ""),
            top_k=int(payload.get("topK", 5)),
            hybrid_search=bool(payload.get("hybridSearch", True)),
            created_by=actor,
        )
        db.add(flow)
        db.commit()
        return "chatflow", flow.name, f"{listing.name} installed as a chatflow."

    def _install_knowledge_pack(
        self, db: Session, listing: MarketplaceListing, payload: dict, actor: str
    ) -> tuple[str, str, str]:
        """A knowledge pack becomes a knowledge base with its documents ingested.

        Ingestion runs the real pipeline — parse, chunk, embed — so the pack is
        searchable the moment the install returns. A pack whose documents cannot
        be embedded fails loudly instead of leaving an empty base behind.
        """
        from app.schemas.knowledge import KnowledgeBaseCreate
        from app.services.knowledge_base import knowledge_base_service

        if db.scalar(select(KnowledgeBase).where(KnowledgeBase.name == listing.name)):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A knowledge base named '{listing.name}' already exists.",
            )

        base = knowledge_base_service.create_base(
            db,
            KnowledgeBaseCreate(
                name=listing.name,
                description=listing.summary,
                chunkSize=int(payload.get("chunkSize", 1200)),
                chunkOverlap=int(payload.get("chunkOverlap", 150)),
            ),
            created_by=actor,
        )

        documents = payload.get("documents", [])
        ingested = 0
        for document in documents:
            filename = document.get("filename") or f"{listing.name}-{ingested + 1}.md"
            content = document.get("content", "")
            if not content:
                continue
            try:
                knowledge_base_service.ingest(
                    db,
                    base.knowledge_base_id,
                    filename=filename,
                    content_type="text/markdown",
                    raw=content.encode("utf-8"),
                    uploaded_by=actor,
                )
                ingested += 1
            except HTTPException:
                # Roll the base back rather than leaving a half-populated one.
                knowledge_base_service.delete_base(db, base.knowledge_base_id)
                raise

        return (
            "knowledge base",
            base.name,
            f"{listing.name} installed as a knowledge base with {ingested} document(s).",
        )

    def _install_evaluation(
        self, db: Session, listing: MarketplaceListing, payload: dict
    ) -> tuple[str, str, str]:
        """An evaluation suite runs its cases and records the scored baseline.

        Installing a benchmark that has never been run would be a filing
        cabinet, not an evaluation. Running it on install produces the baseline
        the suite exists to establish.
        """
        from app.services.evaluation import evaluation_service

        cases = payload.get("cases", [])
        if not cases:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"'{listing.name}' contains no evaluation cases.",
            )

        executed = 0
        for case in cases:
            query = case.get("query", "")
            if not query:
                continue
            evaluation_service.run(
                db,
                query=query,
                expected_ids=case.get("expectedIds", []),
                top_k=int(case.get("topK", payload.get("topK", 5))),
                hybrid=bool(case.get("hybrid", payload.get("hybrid", False))),
                knowledge_base_id=case.get("knowledgeBaseId"),
            )
            executed += 1

        return (
            "evaluation",
            listing.name,
            f"{listing.name} installed — {executed} evaluation case(s) run.",
        )

    def _install_template(
        self, db: Session, listing: MarketplaceListing, payload: dict
    ) -> tuple[str, str, str]:
        """A template becomes a draft workflow, ready to edit before publishing."""
        if db.scalar(select(Workflow).where(Workflow.name == listing.name)):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A workflow named '{listing.name}' already exists.",
            )

        workflow = Workflow(
            workflow_id=public_id("wf"),
            name=listing.name,
            description=listing.summary,
            trigger=payload.get("trigger", "manual"),
            nodes=payload.get("nodes", []),
            edges=payload.get("edges", []),
            status="Draft",
        )
        db.add(workflow)
        db.commit()
        return "workflow", workflow.name, f"{listing.name} installed as a draft workflow."

    # ----------------------------------------------------------- uninstall
    def uninstall(self, db: Session, asset_id: str, actor: str) -> dict:
        """Remove what the install created, then forget the installation."""
        listing = self.get(db, asset_id)
        record = self.installation_for(db, asset_id)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"'{listing.name}' is not installed.",
            )

        removed = self._remove_created(db, record)

        db.delete(record)
        listing.installed = bool(
            db.scalar(
                select(func.count())
                .select_from(AssetInstallation)
                .where(AssetInstallation.asset_id == asset_id)
            )
        )
        db.commit()

        record_audit(
            db,
            actor=actor,
            action="marketplace.uninstall",
            target=listing.name,
            resource="marketplace",
            resource_id=asset_id,
            detail=f"Removed {record.created_kind} '{record.created_name}'"
            if removed
            else f"Installation record removed; {record.created_kind} "
            f"'{record.created_name}' had already been deleted",
        )
        event_bus.publish(
            f"Removed marketplace asset '{listing.name}'",
            channel="platform",
            level="warning",
            source="marketplace",
        )
        return {
            "assetId": asset_id,
            "removed": removed,
            "message": (
                f"{listing.name} removed."
                if removed
                else f"{listing.name} was already gone; the installation record has been cleared."
            ),
        }

    def _remove_created(self, db: Session, record: AssetInstallation) -> bool:
        """Delete the object an install materialised. False when it is already gone."""
        lookup = {
            "agent": (Agent, Agent.name),
            "workflow": (Workflow, Workflow.name),
            "tool": (Tool, Tool.name),
            "crew": (Crew, Crew.name),
            "chatflow": (Chatflow, Chatflow.name),
        }

        if record.created_kind == "knowledge base":
            from app.services.knowledge_base import knowledge_base_service

            base = db.scalar(
                select(KnowledgeBase).where(KnowledgeBase.name == record.created_name)
            )
            if not base:
                return False
            # Goes through the service so chunks and their vectors are purged
            # too; deleting the row alone would orphan them in Qdrant.
            knowledge_base_service.delete_base(db, base.knowledge_base_id)
            return True

        if record.created_kind == "evaluation":
            # Evaluation runs are historical measurements. Deleting them would
            # rewrite the record of what the platform actually scored, so the
            # installation is forgotten and the runs are kept.
            return False

        entry = lookup.get(record.created_kind)
        if not entry:
            return False
        model, name_column = entry
        row = db.scalar(select(model).where(name_column == record.created_name))
        if not row:
            return False
        db.delete(row)
        db.commit()
        return True

    # -------------------------------------------------------------- update
    def update(self, db: Session, asset_id: str, actor: str) -> dict:
        """Reinstall at the listing's current version.

        Uninstall-then-install rather than an in-place patch: the created object
        may have been edited since, and silently overwriting an operator's
        changes would be worse than replacing something they chose to replace.
        """
        record = self.installation_for(db, asset_id)
        if not record:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="That asset is not installed, so there is nothing to update.",
            )
        listing = self.get(db, asset_id)
        previous = record.version

        self.uninstall(db, asset_id, actor)
        result = self.install(db, asset_id, actor)

        installed = self.installation_for(db, asset_id)
        if installed:
            installed.updated_at = _now()
            db.commit()

        record_audit(
            db,
            actor=actor,
            action="marketplace.update",
            target=listing.name,
            resource="marketplace",
            resource_id=asset_id,
            detail=f"{previous} → {listing.version}",
        )
        return {**result, "previousVersion": previous, "version": listing.version}

    # -------------------------------------------------------------- rating
    def rate(self, db: Session, asset_id: str, score: float, comment: str, actor: str) -> dict:
        """Record one rater's score and recompute the listing's average.

        Stored per actor, so rating twice replaces the first score instead of
        letting one enthusiastic user move the average repeatedly.
        """
        listing = self.get(db, asset_id)
        if not 0 <= score <= 5:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A rating must be between 0 and 5.",
            )

        existing = db.scalar(
            select(AssetRating).where(
                AssetRating.asset_id == asset_id, AssetRating.actor == actor
            )
        )
        if existing:
            existing.score = score
            existing.comment = comment
        else:
            db.add(
                AssetRating(asset_id=asset_id, actor=actor, score=score, comment=comment)
            )
        db.commit()

        rows = list(db.scalars(select(AssetRating).where(AssetRating.asset_id == asset_id)))
        listing.rating = round(sum(r.score for r in rows) / len(rows), 2) if rows else 0.0
        listing.ratings_count = len(rows)
        db.commit()

        record_audit(
            db,
            actor=actor,
            action="marketplace.rate",
            target=listing.name,
            resource="marketplace",
            resource_id=asset_id,
            detail=f"Rated {score}/5",
        )
        return {
            "assetId": asset_id,
            "rating": listing.rating,
            "ratingsCount": listing.ratings_count,
        }

    def ratings(self, db: Session, asset_id: str) -> list[AssetRating]:
        return list(
            db.scalars(
                select(AssetRating)
                .where(AssetRating.asset_id == asset_id)
                .order_by(AssetRating.updated_at.desc())
            )
        )

    # ------------------------------------------------------------- summary
    def counts(self, db: Session) -> dict[str, int]:
        rows = db.execute(
            select(MarketplaceListing.kind, func.count()).group_by(MarketplaceListing.kind)
        ).all()
        counts = dict.fromkeys(ASSET_TYPES, 0)
        for kind, total in rows:
            asset_type = KIND_TO_TYPE.get(kind)
            if asset_type:
                counts[asset_type] += total
        counts["All"] = sum(counts.values())
        return counts


asset_marketplace_service = AssetMarketplaceService()
