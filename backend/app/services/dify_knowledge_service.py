"""Embedded Dify AI Application Studio — Knowledge / RAG (Sprint 20).

Every operation here calls Dify's real, documented Knowledge (Dataset) API —
`POST /datasets`, `.../document/create-by-file`, `.../hit-testing` — with the
base URL / API key supplied when the knowledge base was created. A dataset
that Dify rejects is never recorded as if it had been created.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.dify import DifyKnowledgeBase, DifyKnowledgeDocument
from app.services.integrations import dify_client
from app.services.platform_service import record_audit

RETRIEVAL_TO_INDEXING = {"vector": "high_quality", "hybrid": "high_quality", "keyword": "economy"}
RETRIEVAL_TO_SEARCH_METHOD = {"semantic": "semantic_search", "keyword": "keyword_search", "hybrid": "hybrid_search"}


def _now() -> datetime:
    return datetime.now(UTC)


class DifyKnowledgeService:
    # --------------------------------------------------------------- reads
    def list(self, db: Session) -> list[DifyKnowledgeBase]:
        return list(db.scalars(select(DifyKnowledgeBase).order_by(DifyKnowledgeBase.created_at.desc())))

    def get(self, db: Session, knowledge_id: str) -> DifyKnowledgeBase:
        row = db.scalar(select(DifyKnowledgeBase).where(DifyKnowledgeBase.knowledge_id == knowledge_id))
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Knowledge base '{knowledge_id}' was not found")
        return row

    def to_out(self, kb: DifyKnowledgeBase) -> dict:
        return {
            "knowledgeId": kb.knowledge_id,
            "name": kb.name,
            "description": kb.description,
            "workspace": kb.workspace,
            "documentCount": kb.document_count,
            "chunkCount": kb.chunk_count,
            "status": kb.status,
            "embeddingModel": kb.embedding_model,
            "retrievalMode": kb.retrieval_mode,
            "visibility": kb.visibility,
            "governanceStatus": kb.governance_status,
            "baseUrl": kb.base_url,
            "createdAt": kb.created_at,
            "updatedAt": kb.updated_at,
        }

    def document_to_out(self, doc: DifyKnowledgeDocument) -> dict:
        return {
            "documentId": doc.document_id,
            "knowledgeId": doc.knowledge_id,
            "name": doc.name,
            "mimeType": doc.mime_type,
            "sizeBytes": doc.size_bytes,
            "status": doc.status,
            "chunkCount": doc.chunk_count,
            "indexedAt": doc.indexed_at,
            "createdAt": doc.created_at,
        }

    # ------------------------------------------------------------- create
    def create(self, db: Session, payload, actor: str) -> DifyKnowledgeBase:
        indexing_technique = RETRIEVAL_TO_INDEXING.get(payload.retrievalMode, "high_quality")
        result = dify_client.create_dataset(
            base_url=payload.baseUrl, api_key=payload.apiKey, name=payload.name, indexing_technique=indexing_technique
        )
        if not result.success:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Could not create the dataset in Dify: {result.detail}")

        dify_dataset_id = (result.payload or {}).get("id", "") if isinstance(result.payload, dict) else ""

        kb = DifyKnowledgeBase(
            knowledge_id=public_id("difykb"),
            dify_dataset_id=dify_dataset_id,
            name=payload.name,
            description=payload.description,
            status="ready",
            embedding_model=payload.embeddingModel,
            retrieval_mode=payload.retrievalMode,
            visibility=payload.visibility,
            base_url=payload.baseUrl.rstrip("/"),
            api_key=payload.apiKey,
            created_by=actor,
        )
        db.add(kb)
        db.commit()
        db.refresh(kb)
        record_audit(db, actor=actor, action="dify.knowledge.create", target=kb.name, resource="dify_knowledge_base", resource_id=kb.knowledge_id)
        return kb

    def delete(self, db: Session, knowledge_id: str, actor: str) -> None:
        kb = self.get(db, knowledge_id)
        if kb.dify_dataset_id:
            dify_client.delete_dataset(base_url=kb.base_url, api_key=kb.api_key, dataset_id=kb.dify_dataset_id)
        name = kb.name
        db.delete(kb)
        db.commit()
        record_audit(db, actor=actor, action="dify.knowledge.delete", target=name, resource="dify_knowledge_base", resource_id=knowledge_id)

    # ----------------------------------------------------------- documents
    def documents(self, db: Session, knowledge_id: str) -> list[DifyKnowledgeDocument]:
        self.get(db, knowledge_id)
        return list(
            db.scalars(
                select(DifyKnowledgeDocument)
                .where(DifyKnowledgeDocument.knowledge_id == knowledge_id)
                .order_by(DifyKnowledgeDocument.created_at.desc())
            )
        )

    def upload_document(self, db: Session, knowledge_id: str, filename: str, content: bytes, mime_type: str, actor: str) -> DifyKnowledgeDocument:
        kb = self.get(db, knowledge_id)
        if not kb.dify_dataset_id:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This knowledge base has no linked Dify dataset.")

        indexing_technique = RETRIEVAL_TO_INDEXING.get(kb.retrieval_mode, "high_quality")
        result = dify_client.create_document_by_file(
            base_url=kb.base_url, api_key=kb.api_key, dataset_id=kb.dify_dataset_id,
            filename=filename, content=content, indexing_technique=indexing_technique,
        )
        if not result.success:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Dify rejected the document: {result.detail}")

        body = result.payload if isinstance(result.payload, dict) else {}
        document_info = body.get("document", {}) if isinstance(body.get("document"), dict) else {}

        doc = DifyKnowledgeDocument(
            document_id=public_id("difydoc"),
            knowledge_id=knowledge_id,
            dify_document_id=document_info.get("id", ""),
            name=filename,
            mime_type=mime_type,
            size_bytes=len(content),
            status="indexing",
        )
        db.add(doc)
        kb.document_count += 1
        db.commit()
        db.refresh(doc)
        record_audit(db, actor=actor, action="dify.knowledge.document.upload", target=filename, resource="dify_knowledge_document", resource_id=doc.document_id)
        return doc

    def delete_document(self, db: Session, knowledge_id: str, document_id: str, actor: str) -> None:
        kb = self.get(db, knowledge_id)
        doc = db.scalar(
            select(DifyKnowledgeDocument).where(
                DifyKnowledgeDocument.document_id == document_id, DifyKnowledgeDocument.knowledge_id == knowledge_id
            )
        )
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Document '{document_id}' was not found")

        if kb.dify_dataset_id and doc.dify_document_id:
            dify_client.delete_document(base_url=kb.base_url, api_key=kb.api_key, dataset_id=kb.dify_dataset_id, document_id=doc.dify_document_id)

        db.delete(doc)
        kb.document_count = max(0, kb.document_count - 1)
        db.commit()
        record_audit(db, actor=actor, action="dify.knowledge.document.delete", target=doc.name, resource="dify_knowledge_document", resource_id=document_id)

    # ----------------------------------------------------------- retrieval
    def test_retrieval(self, db: Session, knowledge_id: str, payload) -> list[dict]:
        kb = self.get(db, knowledge_id)
        if not kb.dify_dataset_id:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This knowledge base has no linked Dify dataset.")

        search_method = RETRIEVAL_TO_SEARCH_METHOD.get(payload.searchMode, "hybrid_search")
        result = dify_client.hit_testing(
            base_url=kb.base_url, api_key=kb.api_key, dataset_id=kb.dify_dataset_id,
            query=payload.query, top_k=payload.topK, score_threshold=payload.scoreThreshold, search_method=search_method,
        )
        if not result.success:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Retrieval test failed: {result.detail}")

        body = result.payload if isinstance(result.payload, dict) else {}
        records = body.get("records", []) if isinstance(body.get("records"), list) else []

        out: list[dict] = []
        for record in records:
            segment = record.get("segment", {}) if isinstance(record, dict) else {}
            out.append(
                {
                    "documentName": (segment.get("document") or {}).get("name", "Unknown document"),
                    "score": float(record.get("score") or 0.0),
                    "content": segment.get("content", ""),
                    "metadata": segment.get("keywords") and {"keywords": ", ".join(segment.get("keywords", []))} or {},
                }
            )
        return out


dify_knowledge_service = DifyKnowledgeService()
