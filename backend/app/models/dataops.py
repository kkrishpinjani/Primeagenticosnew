"""AI DataOps & Enterprise Data Platform (Sprint 15).

`DataAsset`, `DataPipeline`, `SemanticObject` and `DataOpsReport` are genuine
new storage — a catalog entry, a pipeline definition, a business-glossary
term and a generated report are all real content someone registers, the same
reasoning `app/models/governance.py` documents for `GovernancePolicy` and
`app/models/finops.py` documents for `Budget`.

Everything else Sprint 15 calls for is deliberately **not** given a table,
because the real data already exists elsewhere and storing a second copy
would just be a place for it to go stale:

* **DataQualityMetric** is computed live, per asset, from that asset's own
  real registered metadata (and, for KnowledgeBase-linked assets, from real
  `knowledge.KnowledgeDocument` indexing state) by `quality_service` — see
  that module's docstring for the exact formula. No data-profiling engine is
  wired up, so this is honestly a metadata-quality score, not a sampled
  content-quality score.
* **DataLineage** is derived live from real `DataPipeline` rows whose
  `source`/`destination` reference an asset, by `lineage_service`.
* **VectorizationJob** is a live projection of real `knowledge.KnowledgeBase`
  / `knowledge.KnowledgeDocument` rows — the same chunking/embedding
  pipeline Sprint 4's Knowledge Studio already runs — by `embedding_service`.
  Running a job calls the real `knowledge_base_service.reindex()`.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class DataAsset(Base):
    __tablename__ = "dataops_assets"

    id: Mapped[int] = mapped_column(primary_key=True)
    asset_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # Table | View | File | Document | API | Stream | VectorIndex | KnowledgeBase
    asset_type: Mapped[str] = mapped_column(String(24), default="Table", index=True)
    owner: Mapped[str] = mapped_column(String(160), default="")
    source_system: Mapped[str] = mapped_column(String(160), default="")
    # Public | Internal | Confidential | Restricted
    classification: Mapped[str] = mapped_column(String(20), default="Internal", index=True)
    tags: Mapped[list] = mapped_column(JSON, default=list)

    # Optional link to a real Sprint-4 knowledge base, so quality/lineage/
    # vectorization can derive real signal instead of a metadata-only one.
    linked_knowledge_base_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class DataPipeline(Base):
    __tablename__ = "dataops_pipelines"

    id: Mapped[int] = mapped_column(primary_key=True)
    pipeline_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    # ETL | ELT | Streaming | Batch | Vectorization
    type: Mapped[str] = mapped_column(String(20), default="ETL", index=True)
    owner: Mapped[str] = mapped_column(String(160), default="")
    # Draft | Running | Succeeded | Failed | Paused
    status: Mapped[str] = mapped_column(String(20), default="Draft", index=True)
    schedule: Mapped[str] = mapped_column(String(120), default="")
    source: Mapped[str] = mapped_column(String(200), default="")
    destination: Mapped[str] = mapped_column(String(200), default="")

    last_run: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    next_run: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    run_count: Mapped[int] = mapped_column(Integer, default=0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class SemanticObject(Base):
    __tablename__ = "dataops_semantic_objects"

    id: Mapped[int] = mapped_column(primary_key=True)
    object_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # Entity | Metric | Dimension | Relationship
    object_type: Mapped[str] = mapped_column(String(20), default="Entity", index=True)
    owner: Mapped[str] = mapped_column(String(160), default="")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class DataOpsReport(Base):
    __tablename__ = "dataops_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    report_type: Mapped[str] = mapped_column(String(80), default="Executive DataOps Report")
    summary: Mapped[str] = mapped_column(Text, default="")
    generated_by: Mapped[str] = mapped_column(String(160), default="system")
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
