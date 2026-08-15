"""Knowledge base: chunking, ingestion, reindexing and evaluation metrics.

Embedding needs a live model, which tests must not depend on. The pipeline is
built to degrade honestly when it is unavailable — the text is still stored and
the document is marked Failed with a recoverable message — so these tests assert
that behaviour rather than mocking the model away.
"""

import math
from types import SimpleNamespace

import pytest
from app.core.errors import HTTPException

from app.services.evaluation import (
    evaluation_service,
    ndcg_at_k,
    precision_at_k,
    recall_at_k,
    reciprocal_rank,
)
from app.services.knowledge_base import knowledge_base_service as kb_service


@pytest.fixture()
def base(db):
    def _make(**kwargs):
        payload = SimpleNamespace(
            name=kwargs.pop("name", "Contracts"),
            description=kwargs.pop("description", ""),
            provider=kwargs.pop("provider", "Local"),
            chunkSize=kwargs.pop("chunkSize", 300),
            chunkOverlap=kwargs.pop("chunkOverlap", 50),
        )
        return kb_service.create_base(db, payload, created_by="tester")

    return _make


class TestChunking:
    def test_splits_on_paragraph_boundaries(self, db):
        text = "\n\n".join(["Alpha clause. " * 8, "Beta clause. " * 8])
        chunks = kb_service._chunk(text, size=200, overlap=20)

        assert len(chunks) >= 2
        assert all(chunk.strip() for chunk in chunks)

    def test_oversized_paragraph_is_hard_split_not_dropped(self, db):
        text = "x" * 1000
        chunks = kb_service._chunk(text, size=300, overlap=0)

        assert len(chunks) == math.ceil(1000 / 300)
        assert sum(len(c) for c in chunks) == 1000

    def test_empty_text_yields_no_chunks(self, db):
        assert kb_service._chunk("", size=300, overlap=20) == []


class TestExtraction:
    def test_strips_html_including_scripts(self, db):
        raw = b"<html><body><script>evil()</script><p>Hello world</p></body></html>"
        text = kb_service._extract_text("page.html", "text/html", raw)

        assert "Hello world" in text
        assert "evil()" not in text

    def test_pretty_prints_json_for_readable_chunks(self, db):
        text = kb_service._extract_text("data.json", "application/json", b'{"a":1,"b":2}')
        assert "\n" in text

    def test_legacy_office_formats_are_rejected_clearly(self, db):
        with pytest.raises(HTTPException) as exc:
            kb_service._extract_text("old.doc", "application/msword", b"\xd0\xcf\x11\xe0")

        assert exc.value.status_code == 415
        assert "legacy Office format" in str(exc.value.detail)

    def test_extracts_text_from_a_real_pdf(self, db):
        pypdf = pytest.importorskip("pypdf")
        from io import BytesIO

        writer = pypdf.PdfWriter()
        writer.add_blank_page(width=200, height=200)
        buffer = BytesIO()
        writer.write(buffer)

        # A blank page has no text layer, which must be reported rather than
        # silently indexed as an empty document.
        with pytest.raises(HTTPException) as exc:
            kb_service._extract_text("blank.pdf", "application/pdf", buffer.getvalue())
        assert exc.value.status_code == 422
        assert "no extractable text" in str(exc.value.detail)

    def test_corrupt_pdf_fails_with_a_clear_message(self, db):
        pytest.importorskip("pypdf")
        with pytest.raises(HTTPException) as exc:
            kb_service._extract_text("broken.pdf", "application/pdf", b"not a pdf at all")
        assert exc.value.status_code == 422

    def test_extracts_paragraphs_and_tables_from_docx(self, db):
        docx = pytest.importorskip("docx")
        from io import BytesIO

        document = docx.Document()
        document.add_paragraph("Indemnity is capped at 12 million.")
        table = document.add_table(rows=1, cols=2)
        table.rows[0].cells[0].text = "Term"
        table.rows[0].cells[1].text = "36 months"
        buffer = BytesIO()
        document.save(buffer)

        text = kb_service._extract_text("contract.docx", "", buffer.getvalue())

        assert "Indemnity is capped" in text
        # Table content is often where the real terms live.
        assert "Term | 36 months" in text


class TestIngestion:
    def test_stores_text_and_chunks_the_document(self, db, base):
        kb = base()
        raw = ("Indemnity clause. " * 30).encode()
        doc = kb_service.ingest(db, kb.knowledge_base_id, filename="c.md",
                                content_type="text/markdown", raw=raw)

        assert doc.chunk_count > 0
        assert doc.text, "the extracted text is kept so a reindex needs no re-upload"

    def test_reports_failure_honestly_when_embedding_is_unavailable(self, db, base):
        """Without an embedding model the run must not claim success."""
        kb = base()
        doc = kb_service.ingest(db, kb.knowledge_base_id, filename="c.md",
                                content_type="text/markdown",
                                raw=("Clause. " * 40).encode())

        if doc.embedded_count < doc.chunk_count:
            assert doc.status == "Failed"
            assert "Reindex" in (doc.error or "")
        else:
            assert doc.status == "Indexed"

    def test_unreadable_file_fails_without_crashing(self, db, base):
        kb = base()
        doc = kb_service.ingest(db, kb.knowledge_base_id, filename="empty.txt",
                                content_type="text/plain", raw=b"   ")

        assert doc.status == "Failed"
        assert doc.error

    def test_oversized_upload_is_rejected(self, db, base):
        kb = base()
        with pytest.raises(HTTPException) as exc:
            kb_service.ingest(db, kb.knowledge_base_id, filename="big.txt",
                              content_type="text/plain",
                              raw=b"x" * (6 * 1024 * 1024))
        assert exc.value.status_code == 413

    def test_reindex_replaces_rather_than_duplicates(self, db, base):
        kb = base()
        doc = kb_service.ingest(db, kb.knowledge_base_id, filename="c.md",
                                content_type="text/markdown",
                                raw=("Clause. " * 40).encode())

        reindexed = kb_service.reindex(db, doc.document_id)

        assert reindexed.document_id != doc.document_id
        assert len(kb_service.list_documents(db, kb.knowledge_base_id)) == 1

    def test_deleting_a_document_leaves_no_orphans(self, db, base):
        kb = base()
        doc = kb_service.ingest(db, kb.knowledge_base_id, filename="c.md",
                                content_type="text/markdown",
                                raw=("Clause. " * 40).encode())
        kb_service.delete_document(db, doc.document_id)

        assert kb_service.list_documents(db, kb.knowledge_base_id) == []
        assert kb_service.dashboard(db)["chunks"] == 0


class TestKnowledgeBaseCrud:
    def test_records_the_embedding_model_not_the_chat_model(self, db, base):
        from app.core.config import settings

        kb = base()
        assert kb_service.base_out(db, kb)["embeddingModel"] == settings.OLLAMA_EMBED_MODEL

    def test_unknown_base_is_404(self, db):
        with pytest.raises(HTTPException) as exc:
            kb_service.get_base(db, "kb_missing")
        assert exc.value.status_code == 404

    def test_counts_roll_up_onto_the_base(self, db, base):
        kb = base()
        kb_service.ingest(db, kb.knowledge_base_id, filename="c.md",
                          content_type="text/markdown", raw=("Clause. " * 40).encode())

        out = kb_service.base_out(db, kb)
        assert out["documentCount"] == 1
        assert out["chunkCount"] > 0


class TestRetrievalMetrics:
    """Hand-checked values — these are the numbers the UI reports as quality."""

    RELEVANT = {"a", "b"}
    RETRIEVED = ["x", "a", "y", "b"]  # relevant at ranks 2 and 4

    def test_precision(self):
        assert precision_at_k(self.RETRIEVED, self.RELEVANT) == 0.5

    def test_recall(self):
        assert recall_at_k(self.RETRIEVED, self.RELEVANT) == 1.0

    def test_reciprocal_rank_uses_the_first_hit(self):
        assert reciprocal_rank(self.RETRIEVED, self.RELEVANT) == 0.5

    def test_ndcg_matches_the_manual_calculation(self):
        dcg = 1 / math.log2(3) + 1 / math.log2(5)
        idcg = 1 / math.log2(2) + 1 / math.log2(3)
        assert ndcg_at_k(self.RETRIEVED, self.RELEVANT) == pytest.approx(dcg / idcg)

    def test_perfect_ordering_scores_one(self):
        assert ndcg_at_k(["a", "b"], self.RELEVANT) == 1.0

    def test_no_hits_scores_zero(self):
        assert precision_at_k(["x", "y"], self.RELEVANT) == 0.0
        assert reciprocal_rank(["x", "y"], self.RELEVANT) == 0.0

    def test_no_ground_truth_does_not_divide_by_zero(self):
        assert recall_at_k(self.RETRIEVED, set()) == 0.0
        assert ndcg_at_k(self.RETRIEVED, set()) == 0.0

    def test_unjudged_run_is_recorded_but_not_scored(self, db):
        row = evaluation_service.run(db, query="anything", expected_ids=[], top_k=3)

        assert row.judged is False
        assert (row.precision, row.recall, row.mrr, row.ndcg) == (0.0, 0.0, 0.0, 0.0)

    def test_summary_ignores_unjudged_runs(self, db):
        """Zeroed unjudged runs must not drag the averages down."""
        evaluation_service.run(db, query="a", expected_ids=[], top_k=3)

        summary = evaluation_service.summary(db)
        assert summary["runs"] == 1
        assert summary["judgedRuns"] == 0
