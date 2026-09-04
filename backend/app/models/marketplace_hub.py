"""Enterprise AI Marketplace & Asset Hub (Sprint 19).

Named `marketplace_hub`, not `marketplace` — `app/models/platform.py` already
owns `MarketplaceListing` (Sprint 1's install-a-real-object marketplace over
four kinds: agent/tool/workflow/crew), and `app/models/integration.py`
already owns `AssetInstallation`/`AssetRating` for the Sprint 7 layer on top
of it. Reusing those names would shadow working tables. Every SQLAlchemy
class here is prefixed `Hub` for the same reason.

This module is a *governed catalog* layer, conceptually distinct from (and
additive to) the Sprint 1/7 marketplace: it exists to track the full
enterprise lifecycle — Draft, Review, Certified, Published, Deprecated,
Archived — plus versions, certification history, ratings, curated
collections and executive reporting, across the ten asset types the
platform's other modules already produce (agents, prompts, workflows,
models, datasets, knowledge packs, connectors, evaluation suites, policies,
UI templates). `HubAsset.source_module`/`source_id` optionally point at the
real object elsewhere in the platform the catalog entry documents (an
`Agent`, a `Workflow`, an `llmops.AIModel`, an `llmops.Dataset`, ...) —
publishing a Hub asset does not fabricate a second copy of that object, it
governs and surfaces it. Ratings, versions, certifications, downloads and
report summaries are all real rows a real actor created or real counts
derived from them; nothing here is randomly generated.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class HubAsset(Base):
    __tablename__ = "marketplace_hub_assets"

    id: Mapped[int] = mapped_column(primary_key=True)
    asset_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    documentation: Mapped[str] = mapped_column(Text, default="")
    # Agent | Prompt | Workflow | Model | Dataset | KnowledgePack | Connector |
    # EvaluationSuite | Policy | UITemplate
    asset_type: Mapped[str] = mapped_column(String(24), default="Agent", index=True)
    # Draft | Review | Certified | Published | Deprecated | Archived
    status: Mapped[str] = mapped_column(String(16), default="Draft", index=True)
    # Private | Team | Organization | Public
    visibility: Mapped[str] = mapped_column(String(16), default="Organization")

    publisher: Mapped[str] = mapped_column(String(160), default="")
    current_version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    license: Mapped[str] = mapped_column(String(120), default="")
    tags: Mapped[list] = mapped_column(JSON, default=list)

    # Optional pointer at the real object elsewhere in the platform this
    # catalog entry documents — see the module docstring.
    source_module: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_id: Mapped[str | None] = mapped_column(String(40), nullable=True)

    downloads: Mapped[int] = mapped_column(Integer, default=0)
    rating: Mapped[float] = mapped_column(Float, default=0.0)
    ratings_count: Mapped[int] = mapped_column(Integer, default=0)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class HubAssetVersion(Base):
    __tablename__ = "marketplace_hub_asset_versions"

    id: Mapped[int] = mapped_column(primary_key=True)
    version_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    asset_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("marketplace_hub_assets.asset_id", ondelete="CASCADE"), index=True
    )
    version: Mapped[str] = mapped_column(String(20), nullable=False)
    release_notes: Mapped[str] = mapped_column(Text, default="")
    # sha256 of asset_id + version + publish time — a real, reproducible
    # integrity value, not a fabricated one, even though nothing yet uploads
    # a binary artifact for it to check.
    checksum: Mapped[str] = mapped_column(String(64), default="")

    published_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class HubCertification(Base):
    __tablename__ = "marketplace_hub_certifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    certification_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    asset_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("marketplace_hub_assets.asset_id", ondelete="CASCADE"), index=True
    )
    reviewer: Mapped[str] = mapped_column(String(160), default="")
    # Pending | Approved | Rejected
    status: Mapped[str] = mapped_column(String(16), default="Pending")
    comments: Mapped[str] = mapped_column(Text, default="")

    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class HubRating(Base):
    __tablename__ = "marketplace_hub_ratings"
    __table_args__ = (UniqueConstraint("asset_id", "reviewer", name="uq_hub_rating_asset_reviewer"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    rating_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    asset_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("marketplace_hub_assets.asset_id", ondelete="CASCADE"), index=True
    )
    reviewer: Mapped[str] = mapped_column(String(160), default="")
    stars: Mapped[int] = mapped_column(Integer, default=5)
    review: Mapped[str] = mapped_column(Text, default="")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class HubCollection(Base):
    __tablename__ = "marketplace_hub_collections"

    id: Mapped[int] = mapped_column(primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # Team | Department | Industry | StarterKit | SolutionBundle
    type: Mapped[str] = mapped_column(String(20), default="Team", index=True)
    owner: Mapped[str] = mapped_column(String(160), default="")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class HubCollectionItem(Base):
    __tablename__ = "marketplace_hub_collection_items"
    __table_args__ = (UniqueConstraint("collection_id", "asset_id", name="uq_hub_collection_asset"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    collection_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("marketplace_hub_collections.collection_id", ondelete="CASCADE"), index=True
    )
    asset_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("marketplace_hub_assets.asset_id", ondelete="CASCADE"), index=True
    )
    added_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class HubInstallation(Base):
    """One real install event. `asset_catalog_service`/dashboard/report code
    derive downloads and adoption trends from these rows rather than trusting
    a counter alone, so a trend chart can be built later without a schema
    change."""

    __tablename__ = "marketplace_hub_installations"

    id: Mapped[int] = mapped_column(primary_key=True)
    installation_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    asset_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("marketplace_hub_assets.asset_id", ondelete="CASCADE"), index=True
    )
    installed_by: Mapped[str] = mapped_column(String(160), default="system")
    installed_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class HubReport(Base):
    __tablename__ = "marketplace_hub_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    # Executive | Marketplace | Downloads | Adoption | Publisher | Governance
    report_type: Mapped[str] = mapped_column(String(20), default="Executive")
    summary: Mapped[str] = mapped_column(Text, default="")
    generated_by: Mapped[str] = mapped_column(String(160), default="system")
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
