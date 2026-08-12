"""Knowledge base and document ingestion models.

A knowledge base groups uploaded documents. Each document is split into chunks,
and every chunk is embedded through the same pipeline the Memory Explorer uses —
there is one vector index, not two. The link is `DocumentChunk.memory_id`, which
points at the `MemoryEntry` holding the embedding.

Keeping the relational rows means the Knowledge Studio can list bases, documents
and chunks without touching Qdrant, and can report ingestion progress per stage.
"""

from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class KnowledgeBase(Base):
    __tablename__ = "knowledge_bases"

    id: Mapped[int] = mapped_column(primary_key=True)
    knowledge_base_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")

    # Local = this app's Qdrant + embedding model. Dify/Custom are placeholders
    # for externally-hosted bases wired in a later phase.
    provider: Mapped[str] = mapped_column(String(20), default="Local")
    embedding_model: Mapped[str] = mapped_column(String(120), default="")
    vector_store: Mapped[str] = mapped_column(String(60), default="qdrant")

    # Ready | Indexing | Error
    status: Mapped[str] = mapped_column(String(20), default="Ready", index=True)

    # Ingestion settings applied to documents added to this base.
    chunk_size: Mapped[int] = mapped_column(Integer, default=1200)
    chunk_overlap: Mapped[int] = mapped_column(Integer, default=150)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=_utcnow, onupdate=_utcnow
    )

    documents: Mapped[list["KnowledgeDocument"]] = relationship(
        back_populates="knowledge_base", cascade="all, delete-orphan"
    )


class KnowledgeDocument(Base):
    __tablename__ = "knowledge_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    kb_pk: Mapped[int] = mapped_column(
        ForeignKey("knowledge_bases.id", ondelete="CASCADE"), index=True
    )

    filename: Mapped[str] = mapped_column(String(400), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), default="text/plain")
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)

    # Uploaded | Parsing | Chunking | Embedding | Indexed | Failed
    status: Mapped[str] = mapped_column(String(20), default="Uploaded", index=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    embedded_count: Mapped[int] = mapped_column(Integer, default=0)

    # Extracted plain text, kept so a document can be re-chunked without a
    # re-upload.
    text: Mapped[str] = mapped_column(Text, default="")

    uploaded_by: Mapped[str] = mapped_column(String(160), default="system")
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    indexed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    knowledge_base: Mapped[KnowledgeBase] = relationship(
        back_populates="documents", lazy="joined"
    )
    chunks: Mapped[list["DocumentChunk"]] = relationship(
        back_populates="document", cascade="all, delete-orphan"
    )


class Chatflow(Base):
    """A knowledge base bound to an LLM for grounded question answering.

    Retrieval settings live here rather than on the request so a chatflow is a
    reproducible configuration: the same question asked twice retrieves the same
    way.
    """

    __tablename__ = "chatflows"

    id: Mapped[int] = mapped_column(primary_key=True)
    chatflow_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")

    # Optional: an unbound chatflow searches every memory.
    knowledge_base_id: Mapped[str | None] = mapped_column(
        String(40), nullable=True, index=True
    )

    llm: Mapped[str] = mapped_column(String(120), default="")
    temperature: Mapped[float] = mapped_column(Float, default=0.2)
    system_prompt: Mapped[str] = mapped_column(Text, default="")

    top_k: Mapped[int] = mapped_column(Integer, default=5)
    hybrid_search: Mapped[bool] = mapped_column(Boolean, default=True)

    executions: Mapped[int] = mapped_column(Integer, default=0)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=_utcnow, onupdate=_utcnow
    )


class RetrievalEvaluation(Base):
    """One scored retrieval run.

    Metrics are computed against the chunk ids marked relevant for the query.
    Without those judgements the run is still recorded, but precision/recall
    are meaningless — `judged` says which case this is.
    """

    __tablename__ = "retrieval_evaluations"

    id: Mapped[int] = mapped_column(primary_key=True)
    evaluation_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    query: Mapped[str] = mapped_column(Text, default="")
    knowledge_base_id: Mapped[str | None] = mapped_column(String(40), nullable=True)

    # Memory ids the operator marked relevant, and what retrieval returned.
    expected_ids: Mapped[list] = mapped_column(JSON, default=list)
    retrieved_ids: Mapped[list] = mapped_column(JSON, default=list)

    precision: Mapped[float] = mapped_column(Float, default=0.0)
    recall: Mapped[float] = mapped_column(Float, default=0.0)
    mrr: Mapped[float] = mapped_column(Float, default=0.0)
    ndcg: Mapped[float] = mapped_column(Float, default=0.0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)

    top_k: Mapped[int] = mapped_column(Integer, default=5)
    hybrid: Mapped[bool] = mapped_column(Boolean, default=False)
    # False when no ground truth was supplied — the scores are then not usable.
    judged: Mapped[bool] = mapped_column(Boolean, default=False)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class DocumentChunk(Base):
    __tablename__ = "document_chunks"

    id: Mapped[int] = mapped_column(primary_key=True)
    chunk_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    document_pk: Mapped[int] = mapped_column(
        ForeignKey("knowledge_documents.id", ondelete="CASCADE"), index=True
    )

    chunk_index: Mapped[int] = mapped_column(Integer, default=0)
    text: Mapped[str] = mapped_column(Text, default="")
    token_count: Mapped[int] = mapped_column(Integer, default=0)

    # The MemoryEntry carrying this chunk's embedding, so retrieval hits can be
    # traced back to their source document.
    memory_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    meta: Mapped[dict] = mapped_column(JSON, default=dict)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)

    document: Mapped[KnowledgeDocument] = relationship(
        back_populates="chunks", lazy="joined"
    )
