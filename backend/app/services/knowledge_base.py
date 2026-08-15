"""Knowledge base management and document ingestion.

Ingestion is a four-stage pipeline, and the document row records which stage it
reached so a failure is diagnosable rather than just "Failed":

    Uploaded -> Parsing -> Chunking -> Embedding -> Indexed

Chunks are embedded through `memory_service`, which means they land in the same
Qdrant collection the Memory Explorer and agent recall already query. There is
one vector index for the whole platform; a document chunk is simply a memory
that knows which document it came from.
"""

import json
import logging
import re
from datetime import UTC, datetime

from app.core.errors import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import public_id
from app.models.knowledge import DocumentChunk, KnowledgeBase, KnowledgeDocument
from app.models.memory import MemoryEntry
from app.services.event_bus import event_bus
from app.services.memory_service import memory_service
from app.services.vector_store import vector_store

log = logging.getLogger(__name__)

# Plain-text formats, decoded directly.
TEXT_SUFFIXES = (".txt", ".md", ".markdown", ".csv", ".json", ".html", ".htm", ".log", ".rst")

# Binary formats with a real parser behind them.
PDF_SUFFIXES = (".pdf",)
DOCX_SUFFIXES = (".docx",)

# Legacy/unsupported binaries â€” no parser exists for these, so they are
# rejected with a clear message rather than indexed as mojibake.
UNSUPPORTED_SUFFIXES = (".doc", ".pptx", ".xlsx", ".xls", ".ppt")

MAX_UPLOAD_BYTES = 5 * 1024 * 1024


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _strip_html(raw: str) -> str:
    without_scripts = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", raw)
    return re.sub(r"(?s)<[^>]+>", " ", without_scripts)


class KnowledgeBaseService:
    # ------------------------------------------------------------ KB CRUD
    def list_bases(self, db: Session) -> list[KnowledgeBase]:
        return list(
            db.scalars(select(KnowledgeBase).order_by(KnowledgeBase.updated_at.desc()))
        )

    def get_base(self, db: Session, knowledge_base_id: str) -> KnowledgeBase:
        kb = db.scalar(
            select(KnowledgeBase).where(
                KnowledgeBase.knowledge_base_id == knowledge_base_id
            )
        )
        if not kb:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Knowledge base '{knowledge_base_id}' was not found",
            )
        return kb

    def create_base(self, db: Session, payload, created_by: str = "system") -> KnowledgeBase:
        kb = KnowledgeBase(
            knowledge_base_id=public_id("kb"),
            name=payload.name,
            description=payload.description,
            provider=payload.provider,
            # The embedding model, not the chat model â€” this is what determines
            # whether a base's vectors are comparable with each other.
            embedding_model=settings.OLLAMA_EMBED_MODEL,
            vector_store=str(vector_store.health().get("provider") or "qdrant"),
            chunk_size=payload.chunkSize,
            chunk_overlap=payload.chunkOverlap,
            created_by=created_by,
        )
        db.add(kb)
        db.commit()
        db.refresh(kb)
        event_bus.publish(
            f"Knowledge base '{kb.name}' created", channel="knowledge", source="studio"
        )
        return kb

    def update_base(self, db: Session, knowledge_base_id: str, payload) -> KnowledgeBase:
        kb = self.get_base(db, knowledge_base_id)
        kb.name = payload.name
        kb.description = payload.description
        kb.provider = payload.provider
        kb.chunk_size = payload.chunkSize
        kb.chunk_overlap = payload.chunkOverlap
        db.commit()
        db.refresh(kb)
        return kb

    def delete_base(self, db: Session, knowledge_base_id: str) -> None:
        kb = self.get_base(db, knowledge_base_id)
        # Drop each document properly so its vectors leave the index too;
        # a plain cascade would orphan them in Qdrant.
        for document in list(kb.documents):
            self._purge_document_vectors(db, document)
        db.delete(kb)
        db.commit()

    def base_out(self, db: Session, kb: KnowledgeBase) -> dict:
        totals = db.execute(
            select(
                func.count(KnowledgeDocument.id),
                func.coalesce(func.sum(KnowledgeDocument.chunk_count), 0),
                func.coalesce(func.sum(KnowledgeDocument.embedded_count), 0),
            ).where(KnowledgeDocument.kb_pk == kb.id)
        ).one()

        return {
            "knowledgeBaseId": kb.knowledge_base_id,
            "name": kb.name,
            "description": kb.description,
            "provider": kb.provider,
            "embeddingModel": kb.embedding_model,
            "vectorStore": kb.vector_store,
            "status": kb.status,
            "documentCount": totals[0],
            "chunkCount": int(totals[1]),
            "vectorCount": int(totals[2]),
            "chunkSize": kb.chunk_size,
            "chunkOverlap": kb.chunk_overlap,
            "createdBy": kb.created_by,
            "createdAt": kb.created_at,
            "updatedAt": kb.updated_at,
        }

    # ---------------------------------------------------------- Documents
    def list_documents(self, db: Session, knowledge_base_id: str) -> list[KnowledgeDocument]:
        kb = self.get_base(db, knowledge_base_id)
        return list(
            db.scalars(
                select(KnowledgeDocument)
                .where(KnowledgeDocument.kb_pk == kb.id)
                .order_by(KnowledgeDocument.uploaded_at.desc())
            )
        )

    def get_document(self, db: Session, document_id: str) -> KnowledgeDocument:
        doc = db.scalar(
            select(KnowledgeDocument).where(KnowledgeDocument.document_id == document_id)
        )
        if not doc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Document '{document_id}' was not found",
            )
        return doc

    def document_out(self, doc: KnowledgeDocument) -> dict:
        return {
            "documentId": doc.document_id,
            "knowledgeBaseId": doc.knowledge_base.knowledge_base_id,
            "filename": doc.filename,
            "contentType": doc.content_type,
            "sizeBytes": doc.size_bytes,
            "status": doc.status,
            "error": doc.error,
            "chunkCount": doc.chunk_count,
            "embeddedCount": doc.embedded_count,
            "uploadedBy": doc.uploaded_by,
            "uploadedAt": doc.uploaded_at,
            "indexedAt": doc.indexed_at,
        }

    def chunk_out(self, chunk: DocumentChunk) -> dict:
        return {
            "chunkId": chunk.chunk_id,
            "documentId": chunk.document.document_id,
            "chunkIndex": chunk.chunk_index,
            "text": chunk.text,
            "tokenCount": chunk.token_count,
            "memoryId": chunk.memory_id,
            "meta": chunk.meta or {},
        }

    # ---------------------------------------------------------- Ingestion
    @staticmethod
    def _extract_pdf(filename: str, raw: bytes) -> str:
        """Page-by-page text. A scanned PDF has no text layer and yields nothing."""
        from io import BytesIO

        from pypdf import PdfReader

        try:
            reader = PdfReader(BytesIO(raw))
            pages = [(page.extract_text() or "").strip() for page in reader.pages]
        except Exception as exc:  # noqa: BLE001 - surfaced to the operator
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Could not read '{filename}' as a PDF: {exc}",
            ) from exc

        text = "\n\n".join(p for p in pages if p)
        if not text.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"'{filename}' has no extractable text. If it is a scan, it "
                    "needs OCR before it can be indexed."
                ),
            )
        return text

    @staticmethod
    def _extract_docx(filename: str, raw: bytes) -> str:
        """Paragraphs and table cells â€” tables often hold the real content."""
        from io import BytesIO

        import docx

        try:
            document = docx.Document(BytesIO(raw))
        except Exception as exc:  # noqa: BLE001 - surfaced to the operator
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Could not read '{filename}' as a Word document: {exc}",
            ) from exc

        blocks = [p.text.strip() for p in document.paragraphs if p.text.strip()]
        for table in document.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    blocks.append(" | ".join(cells))
        return "\n\n".join(blocks)

    def _extract_text(self, filename: str, content_type: str, raw: bytes) -> str:
        lower = filename.lower()

        if lower.endswith(UNSUPPORTED_SUFFIXES):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail=(
                    f"'{filename}' is a legacy Office format with no parser. "
                    "Save it as .docx, PDF, or plain text and upload again."
                ),
            )

        if lower.endswith(PDF_SUFFIXES):
            return self._extract_pdf(filename, raw)

        if lower.endswith(DOCX_SUFFIXES):
            return self._extract_docx(filename, raw)

        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            try:
                text = raw.decode("latin-1")
            except UnicodeDecodeError as exc:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail=f"Could not decode '{filename}' as text.",
                ) from exc

        if lower.endswith((".html", ".htm")) or "html" in content_type:
            text = _strip_html(text)
        elif lower.endswith(".json"):
            # Pretty-print so chunk boundaries fall on readable lines rather
            # than mid-way through one long minified string.
            try:
                text = json.dumps(json.loads(text), indent=2)
            except json.JSONDecodeError:
                pass

        return re.sub(r"\n{3,}", "\n\n", text).strip()

    def _chunk(self, text: str, size: int, overlap: int) -> list[str]:
        """Split on paragraph boundaries, packing up to `size` characters."""
        if not text:
            return []

        paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
        chunks: list[str] = []
        current = ""

        for para in paragraphs:
            # A single oversized paragraph is hard-split rather than dropped.
            if len(para) > size:
                if current:
                    chunks.append(current)
                    current = ""
                for i in range(0, len(para), size):
                    chunks.append(para[i : i + size])
                continue

            if len(current) + len(para) + 2 <= size:
                current = f"{current}\n\n{para}" if current else para
            else:
                chunks.append(current)
                # Carry a tail of the previous chunk so context spanning a
                # boundary is still retrievable.
                tail = current[-overlap:] if overlap else ""
                current = f"{tail}\n\n{para}".strip() if tail else para

        if current:
            chunks.append(current)
        return chunks

    def ingest(
        self,
        db: Session,
        knowledge_base_id: str,
        *,
        filename: str,
        content_type: str,
        raw: bytes,
        uploaded_by: str = "system",
    ) -> KnowledgeDocument:
        kb = self.get_base(db, knowledge_base_id)

        if len(raw) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=(
                    f"'{filename}' is {len(raw) // 1024} KB; the limit is "
                    f"{MAX_UPLOAD_BYTES // 1024} KB."
                ),
            )

        doc = KnowledgeDocument(
            document_id=public_id("doc"),
            kb_pk=kb.id,
            filename=filename,
            content_type=content_type or "text/plain",
            size_bytes=len(raw),
            status="Parsing",
            uploaded_by=uploaded_by,
        )
        db.add(doc)
        db.commit()
        db.refresh(doc)

        try:
            text = self._extract_text(filename, content_type, raw)
        except HTTPException as exc:
            doc.status = "Failed"
            doc.error = str(exc.detail)
            db.commit()
            db.refresh(doc)
            # The row is kept so the failure is visible in the document list.
            return doc

        if not text.strip():
            doc.status = "Failed"
            doc.error = "No readable text was extracted from this file."
            db.commit()
            db.refresh(doc)
            return doc

        doc.text = text
        doc.status = "Chunking"
        db.commit()

        pieces = self._chunk(text, kb.chunk_size, kb.chunk_overlap)
        doc.chunk_count = len(pieces)
        doc.status = "Embedding"
        kb.status = "Indexing"
        db.commit()

        embedded = 0
        for index, piece in enumerate(pieces):
            chunk = DocumentChunk(
                chunk_id=public_id("chk"),
                document_pk=doc.id,
                chunk_index=index,
                text=piece,
                # Rough proxy â€” good enough to show relative chunk weight.
                token_count=max(1, len(piece) // 4),
                meta={
                    "filename": doc.filename,
                    "knowledgeBase": kb.name,
                    "chunkIndex": index,
                },
            )
            db.add(chunk)
            db.commit()
            db.refresh(chunk)

            # Reuse the memory pipeline so the chunk is searchable by the same
            # semantic query path as everything else.
            try:
                entry = memory_service.create(
                    db,
                    content=piece,
                    kind="vector",
                    source=f"{kb.name}/{doc.filename}",
                    tags=["document", kb.knowledge_base_id],
                    meta={
                        "documentId": doc.document_id,
                        "knowledgeBaseId": kb.knowledge_base_id,
                        "chunkId": chunk.chunk_id,
                        "chunkIndex": index,
                        "filename": doc.filename,
                    },
                )
                chunk.memory_id = entry.memory_id
                if entry.embedded:
                    embedded += 1
                db.commit()
            except HTTPException as exc:
                log.warning("Chunk %s stored but not embedded: %s", chunk.chunk_id, exc.detail)

        doc.embedded_count = embedded
        doc.indexed_at = _now()
        # Partial embedding is reported honestly rather than as a clean success.
        # The text is stored either way, so a failure here is recoverable with
        # Reindex once the embedding model is back.
        if pieces and embedded == len(pieces):
            doc.status = "Indexed"
            doc.error = None
        else:
            doc.status = "Failed"
            doc.error = (
                f"{embedded} of {len(pieces)} chunk(s) embedded. The text is stored â€” "
                "use Reindex once the embedding model is available."
            )
        kb.status = "Ready"
        db.commit()
        db.refresh(doc)

        event_bus.publish(
            f"Indexed '{doc.filename}' into {kb.name}: {embedded}/{len(pieces)} chunk(s)",
            channel="knowledge",
            level="success" if doc.status == "Indexed" else "warning",
            source=kb.name,
            meta={"documentId": doc.document_id},
        )
        return doc

    def reindex(self, db: Session, document_id: str) -> KnowledgeDocument:
        """Re-chunk and re-embed from the stored text, without a re-upload."""
        doc = self.get_document(db, document_id)
        if not doc.text.strip():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This document has no stored text to reindex.",
            )
        # Snapshot everything needed before the row is removed below.
        kb_id = doc.knowledge_base.knowledge_base_id
        raw = doc.text.encode("utf-8")
        filename = doc.filename
        content_type = doc.content_type
        uploaded_by = doc.uploaded_by

        # Drop the old chunks and vectors, then the row itself, so the
        # re-ingest produces a single clean document rather than a duplicate.
        self._purge_document_vectors(db, doc)

        return self.ingest(
            db,
            kb_id,
            filename=filename,
            content_type=content_type,
            raw=raw,
            uploaded_by=uploaded_by,
        )

    def _purge_document_vectors(self, db: Session, doc: KnowledgeDocument) -> None:
        """Remove a document, its chunks, and their embeddings from the index."""
        memory_ids = [c.memory_id for c in doc.chunks if c.memory_id]
        for memory_id in memory_ids:
            try:
                vector_store.delete(memory_id)
            except Exception:  # pragma: no cover - index may be unreachable
                log.warning("Could not remove vector %s", memory_id)
            entry = db.scalar(
                select(MemoryEntry).where(MemoryEntry.memory_id == memory_id)
            )
            if entry:
                db.delete(entry)

        for chunk in list(doc.chunks):
            db.delete(chunk)

        db.delete(doc)
        db.commit()

    def delete_document(self, db: Session, document_id: str) -> None:
        doc = self.get_document(db, document_id)
        self._purge_document_vectors(db, doc)

    # ---------------------------------------------------------- Dashboard
    def dashboard(self, db: Session) -> dict:
        bases = db.scalar(select(func.count()).select_from(KnowledgeBase)) or 0
        documents = db.scalar(select(func.count()).select_from(KnowledgeDocument)) or 0
        chunks = db.scalar(select(func.count()).select_from(DocumentChunk)) or 0
        indexed = (
            db.scalar(
                select(func.count())
                .select_from(KnowledgeDocument)
                .where(KnowledgeDocument.status == "Indexed")
            )
            or 0
        )
        return {
            "knowledgeBases": bases,
            "documents": documents,
            "indexedDocuments": indexed,
            "failedDocuments": documents - indexed,
            "chunks": chunks,
        }


knowledge_base_service = KnowledgeBaseService()
