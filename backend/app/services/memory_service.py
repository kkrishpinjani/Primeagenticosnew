"""Memory service â€” vector, semantic and episodic.

Embeddings are real: text is sent to the local embedding model and the resulting
768-dim vector is stored in Qdrant. Similarity search is a genuine cosine query
against that index, not a string match.

The three kinds share one store but mean different things:
  vector    â€” raw recalled chunks, the classic RAG payload
  semantic  â€” distilled facts the platform believes to be true
  episodic  â€” what happened, when: run outcomes and decisions
"""

import logging
import re
from datetime import UTC, datetime

from app.core.errors import HTTPException, status
from sqlalchemy import func, or_, select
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
    def _keyword_rank(
        self, db: Session, query: str, kind: str | None, limit: int
    ) -> list[MemoryEntry]:
        """
        Lexical shortlist, ordered by how many query terms a record contains.

        Vector search misses exact tokens â€” product codes, surnames, error
        strings â€” because an embedding blurs them into the surrounding meaning.
        A plain term match catches precisely those cases.
        """
        terms = [t for t in re.split(r"\W+", query.lower()) if len(t) > 2][:8]
        if not terms:
            return []

        stmt = select(MemoryEntry).where(
            or_(*[MemoryEntry.content.ilike(f"%{t}%") for t in terms])
        )
        if kind and kind in KINDS:
            stmt = stmt.where(MemoryEntry.kind == kind)

        candidates = list(db.scalars(stmt.limit(200)))
        # Rank by distinct terms matched, then by term frequency.
        def score(entry: MemoryEntry) -> tuple[int, int]:
            text = entry.content.lower()
            present = sum(1 for t in terms if t in text)
            frequency = sum(text.count(t) for t in terms)
            return (present, frequency)

        candidates.sort(key=score, reverse=True)
        return candidates[:limit]

    def search(
        self,
        db: Session,
        query: str,
        kind: str | None = None,
        limit: int = 8,
        *,
        hybrid: bool = False,
        threshold: float | None = None,
    ) -> list[dict]:
        """
        Semantic search, optionally fused with a keyword pass.

        `hybrid` blends the two rankings with Reciprocal Rank Fusion, which
        combines orderings without needing the two score scales to be
        comparable â€” cosine similarity and term counts are not.
        """
        # Over-fetch when fusing so the blend has candidates to work with.
        fetch = limit * 3 if hybrid else limit

        try:
            vectors = llm_service.embed([query])
            hits = (
                vector_store.search(vectors[0], limit=fetch, kind=kind)
                if vectors
                else []
            )
        except HTTPException:
            # In hybrid mode the keyword pass needs no embeddings, so a vector
            # outage degrades the ranking instead of failing the search. Pure
            # semantic search has nothing to fall back on.
            if not hybrid:
                raise
            log.warning("Vector search unavailable; falling back to keyword only.")
            hits = []

        ids = [h["memoryId"] for h in hits if h.get("memoryId")]
        rows = {
            m.memory_id: m
            for m in db.scalars(select(MemoryEntry).where(MemoryEntry.memory_id.in_(ids)))
        }

        scored: list[dict] = []
        for hit in hits:
            entry = rows.get(hit["memoryId"])
            if not entry:
                continue  # vector without a row: stale index entry
            scored.append({"entry": entry, "score": hit["score"], "match": "semantic"})

        if hybrid:
            keyword = self._keyword_rank(db, query, kind, fetch)
            scored = self._fuse(scored, keyword)

        # Applied after fusion so a strong keyword hit is not filtered out by a
        # threshold that only describes cosine distance.
        if threshold is not None:
            scored = [s for s in scored if s["score"] >= threshold]

        results = scored[:limit]
        for item in results:
            entry = item["entry"]
            entry.access_count += 1
            entry.accessed_at = _now()

        db.commit()
        return results

    @staticmethod
    def _fuse(
        semantic: list[dict], keyword: list[MemoryEntry], k: int = 60
    ) -> list[dict]:
        """Reciprocal Rank Fusion: weight 1/(k + rank) from each list."""
        combined: dict[str, dict] = {}

        for rank, item in enumerate(semantic):
            memory_id = item["entry"].memory_id
            combined[memory_id] = {
                "entry": item["entry"],
                "rrf": 1 / (k + rank + 1),
                "score": item["score"],
                "match": "semantic",
            }

        for rank, entry in enumerate(keyword):
            existing = combined.get(entry.memory_id)
            if existing:
                existing["rrf"] += 1 / (k + rank + 1)
                existing["match"] = "hybrid"
            else:
                combined[entry.memory_id] = {
                    "entry": entry,
                    "rrf": 1 / (k + rank + 1),
                    # No vector hit, so there is no cosine score to report.
                    "score": 0.0,
                    "match": "keyword",
                }

        ordered = sorted(combined.values(), key=lambda item: item["rrf"], reverse=True)
        return [
            {"entry": i["entry"], "score": i["score"], "match": i["match"]}
            for i in ordered
        ]


memory_service = MemoryService()
