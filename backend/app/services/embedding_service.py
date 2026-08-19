"""Vectorization Center (Sprint 15).

There is no separate embedding/vector-index subsystem for DataOps to manage
— Sprint 4's Knowledge Studio already runs the real chunking + embedding
pipeline (`knowledge_base_service`) against real `knowledge.KnowledgeBase` /
`knowledge.KnowledgeDocument` rows. Rather than duplicate that state into a
second `VectorizationJob` table that could drift out of sync, every document
already in the platform IS a vectorization job: this module only projects
those real rows into the shape the Vectorization Center expects, and
`run()` calls the real `knowledge_base_service.reindex()` — the same
re-chunk/re-embed path Knowledge Studio's own "Reindex" button uses.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.knowledge import KnowledgeBase, KnowledgeDocument
from app.services.knowledge_base import knowledge_base_service

_STATUS_MAP = {
    "Uploaded": "Pending",
    "Parsing": "Pending",
    "Chunking": "Running",
    "Embedding": "Running",
    "Indexed": "Completed",
    "Failed": "Failed",
}


class EmbeddingService:
    def _job_out(self, kb: KnowledgeBase, doc: KnowledgeDocument) -> dict:
        return {
            "jobId": doc.document_id,
            "assetId": f"{kb.name}: {doc.filename}",
            "embeddingModel": kb.embedding_model or "text-embedding-3-small",
            "vectorStore": kb.vector_store or "qdrant",
            "chunkCount": doc.chunk_count,
            "embeddingCount": doc.embedded_count,
            "status": _STATUS_MAP.get(doc.status, "Pending"),
            "startedAt": doc.uploaded_at,
            "completedAt": doc.indexed_at,
        }

    def jobs(self, db: Session) -> list[dict]:
        bases = list(db.scalars(select(KnowledgeBase)))
        out: list[dict] = []
        for kb in bases:
            for doc in kb.documents:
                out.append(self._job_out(kb, doc))
        out.sort(key=lambda j: j["startedAt"] or "", reverse=True)
        return out

    def run(self, db: Session, job_id: str) -> dict:
        """`job_id` is a real `KnowledgeDocument.document_id` — re-chunk and
        re-embed it through the same pipeline Knowledge Studio uses."""
        doc = knowledge_base_service.reindex(db, job_id)
        kb = db.scalar(select(KnowledgeBase).where(KnowledgeBase.id == doc.kb_pk))
        return self._job_out(kb, doc)


embedding_service = EmbeddingService()
