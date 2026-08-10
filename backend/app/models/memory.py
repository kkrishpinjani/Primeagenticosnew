"""Memory records.

The canonical row lives in the relational database; the embedding lives in
Qdrant keyed by the same `memory_id`. Keeping both means the Memory Explorer can
list, filter and page over memories without a vector query, and fall back to
plain text search if the vector service is down.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime, Float, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class MemoryEntry(Base):
    __tablename__ = "memory_entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    memory_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    # vector | semantic | episodic
    kind: Mapped[str] = mapped_column(String(20), default="vector", index=True)
    content: Mapped[str] = mapped_column(Text, default="")
    summary: Mapped[str] = mapped_column(String(400), default="")

    source: Mapped[str] = mapped_column(String(160), default="manual")
    agent_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    tags: Mapped[list] = mapped_column(JSON, default=list)
    meta: Mapped[dict] = mapped_column(JSON, default=dict)

    # Populated when the embedding is written to the vector store.
    embedded: Mapped[bool] = mapped_column(default=False)
    dimensions: Mapped[int] = mapped_column(Integer, default=0)
    importance: Mapped[float] = mapped_column(Float, default=0.5)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    accessed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    access_count: Mapped[int] = mapped_column(Integer, default=0)
