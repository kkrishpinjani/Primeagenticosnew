"""Memory service — vector, semantic and episodic.

Embeddings are real: text is sent to the local embedding model and the resulting
768-dim vector is stored in Qdrant. Similarity search is a genuine cosine query
against that index, not a string match.

The three kinds share one store but mean different things:
  vector    — raw recalled chunks, the classic RAG payload
  semantic  — distilled facts the platform believes to be true
  episodic  — what happened, when: run outcomes and decisions
"""

import logging
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.memory import MemoryEntry
from app.services.llm import llm_service
from app.services.vector_store import vector_store

log = logging.getLogger(__name__)

KINDS = ("vector", "semantic", "episodic")


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class MemoryService:
    # -------------------------------------------------------------- health
    def health(self) -> dict:
        store = vector_store.health()
        llm = llm_service.health()
        return {
            "vectorStore": store,
            "embeddingModel": {
                "model": llm.get("defaultModel"),
                "available": llm.get("available", False),
            },
        }

    # --------------------------------------------------------------- reads
    def list_memories(
        self,
        db: Session,
        kind: str | None = None,
        query: str | None = None,
        limit: int = 100,
    ) -> list[MemoryEntry]:
        stmt = select(MemoryEntry).order_by(MemoryEntry.created_at.desc()).limit(limit)
        if kind and kind in KINDS:
            stmt = stmt.where(MemoryEntry.kind == kind)
        if query:
            like = f"%{query.strip()}%"
            stmt = stmt.where(MemoryEntry.content.ilike(like))
        return list(db.scalars(stmt))

    def get(self, db: Session, memory_id: str) -> MemoryEntry:
        entry = db.scalar(select(MemoryEntry).where(MemoryEntry.memory_id == memory_id))
        if not entry:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Memory '{memory_id}' was not found",
            )
        return entry

    def stats(self, db: Session) -> dict:
        rows = db.execute(
            select(MemoryEntry.kind, func.count()).group_by(MemoryEntry.kind)
        ).all()
        counts = {k: 0 for k in KINDS}
        for kind, total in rows:
            counts[kind] = total

        embedded = db.scalar(
            select(func.count()).select_from(MemoryEntry).where(MemoryEntry.embedded.is_(True))
        ) or 0
        total = sum(counts.values())

        return {
            "counts": counts,
            "total": total,
            "embedded": embedded,
            "unembedded": total - embedded,
            # Rough on-disk footprint: 768 float32s per vector plus the text.
            "approxVectorBytes": embedded * vector_store.dimensions * 4,
        }

    # -------------------------------------------------------------- writes
    def create(
        self,
        db: Session,
        *,
        content: str,
        kind: str = "vector",
        source: str = "manual",
        agent_id: str | None = None,
        tags: list[str] | None = None,
        meta: dict | None = None,
        importance: float = 0.5,
    ) -> MemoryEntry:
        if kind not in KINDS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"kind must be one of {', '.join(KINDS)}",
            )

        entry = MemoryEntry(
            memory_id=public_id("mem"),
            kind=kind,
            content=content.strip(),
            summary=content.strip()[:280],
            source=source,
            agent_id=agent_id,
            tags=tags or [],
            meta=meta or {},
            importance=importance,
        )
        db.add(entry)
        db.commit()
        db.refresh(entry)

        # Embed immediately so the entry is searchable the moment it appears.
        try:
            self.embed(db, entry)
        except HTTPException as exc:
            # The memory is still stored and listable; it just is not yet
            # searchable. Surfaced through `embedded=false` in the UI.
            log.warning("Stored %s but could not embed: %s", entry.memory_id, exc.detail)

        return entry

    def embed(self, db: Session, entry: MemoryEntry) -> MemoryEntry:
        vectors = llm_service.embed([entry.content])
        if not vectors:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The embedding model returned no vector.",
            )
        vector = vectors[0]

        vector_store.upsert(
            entry.memory_id,
            vector,
            {
                "kind": entry.kind,
                "source": entry.source,
                "agentId": entry.agent_id,
                "tags": entry.tags,
                "summary": entry.summary,
                "createdAt": entry.created_at.isoformat(),
            },
        )

        entry.embedded = True
        entry.dimensions = len(vector)
        db.commit()
        db.refresh(entry)
        return entry

    def reembed_all(self, db: Session) -> dict:
        pending = list(db.scalars(select(MemoryEntry).where(MemoryEntry.embedded.is_(False))))
        done, failed = 0, 0
        for entry in pending:
            try:
                self.embed(db, entry)
                done += 1
            except HTTPException:
                failed += 1
        return {"embedded": done, "failed": failed, "remaining": failed}

    def delete(self, db: Session, memory_id: str) -> None:
        entry = self.get(db, memory_id)
        vector_store.delete(memory_id)
        db.delete(entry)
        db.commit()

    # -------------------------------------------------------------- search
    def search(
        self, db: Session, query: str, kind: str | None = None, limit: int = 8
    ) -> list[dict]:
        """Real cosine similarity over the embedding index."""
        vectors = llm_service.embed([query])
        if not vectors:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Could not embed the search query.",
            )

        hits = vector_store.search(vectors[0], limit=limit, kind=kind)
        if not hits:
            return []

        ids = [h["memoryId"] for h in hits if h.get("memoryId")]
        rows = {
            m.memory_id: m
            for m in db.scalars(select(MemoryEntry).where(MemoryEntry.memory_id.in_(ids)))
        }

        results = []
        for hit in hits:
            entry = rows.get(hit["memoryId"])
            if not entry:
                continue  # vector without a row: stale index entry
            entry.access_count += 1
            entry.accessed_at = _now()
            results.append({"entry": entry, "score": hit["score"]})

        db.commit()
        return results


memory_service = MemoryService()
