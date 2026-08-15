"""Retrieval evaluation: precision, recall, MRR and nDCG.

These are standard information-retrieval metrics, and all four need ground
truth â€” the set of records a human considers correct for a query. Without that
set the numbers are arithmetic on nothing, so a run with no judgements is
recorded with `judged=false` and zeroed scores rather than a flattering
fabrication.

Definitions used here, with K = the number of results retrieved:
  precision@K  relevant retrieved / retrieved
  recall@K     relevant retrieved / all known relevant
  MRR          1 / rank of the first relevant hit
  nDCG@K       discounted gain, normalised against the ideal ordering
"""

import math
import time
from datetime import UTC, datetime

from app.core.errors import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.knowledge import RetrievalEvaluation
from app.services.memory_service import memory_service


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def precision_at_k(retrieved: list[str], relevant: set[str]) -> float:
    if not retrieved:
        return 0.0
    return sum(1 for r in retrieved if r in relevant) / len(retrieved)


def recall_at_k(retrieved: list[str], relevant: set[str]) -> float:
    if not relevant:
        return 0.0
    return sum(1 for r in retrieved if r in relevant) / len(relevant)


def reciprocal_rank(retrieved: list[str], relevant: set[str]) -> float:
    for index, item in enumerate(retrieved, start=1):
        if item in relevant:
            return 1.0 / index
    return 0.0


def ndcg_at_k(retrieved: list[str], relevant: set[str]) -> float:
    """Binary-relevance nDCG: gain 1 for a relevant hit, 0 otherwise."""
    if not relevant:
        return 0.0

    dcg = sum(
        1.0 / math.log2(index + 1)
        for index, item in enumerate(retrieved, start=1)
        if item in relevant
    )
    # Ideal ordering: every relevant item packed at the top, capped at K.
    ideal_hits = min(len(relevant), len(retrieved))
    idcg = sum(1.0 / math.log2(i + 1) for i in range(1, ideal_hits + 1))
    return dcg / idcg if idcg else 0.0


class EvaluationService:
    def list_evaluations(
        self, db: Session, limit: int = 50
    ) -> list[RetrievalEvaluation]:
        return list(
            db.scalars(
                select(RetrievalEvaluation)
                .order_by(RetrievalEvaluation.created_at.desc())
                .limit(limit)
            )
        )

    def get(self, db: Session, evaluation_id: str) -> RetrievalEvaluation:
        row = db.scalar(
            select(RetrievalEvaluation).where(
                RetrievalEvaluation.evaluation_id == evaluation_id
            )
        )
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Evaluation '{evaluation_id}' was not found",
            )
        return row

    def delete(self, db: Session, evaluation_id: str) -> None:
        db.delete(self.get(db, evaluation_id))
        db.commit()

    def run(
        self,
        db: Session,
        *,
        query: str,
        expected_ids: list[str] | None = None,
        top_k: int = 5,
        hybrid: bool = False,
        knowledge_base_id: str | None = None,
    ) -> RetrievalEvaluation:
        """Run one retrieval and score it against the supplied ground truth."""
        started = time.perf_counter()
        try:
            results = memory_service.search(db, query, None, top_k, hybrid=hybrid)
        except HTTPException:
            # A retrieval outage is itself a result worth recording: the run is
            # stored with nothing retrieved, which scores zero honestly.
            results = []
        latency = int((time.perf_counter() - started) * 1000)

        retrieved = [item["entry"].memory_id for item in results]
        relevant = set(expected_ids or [])
        judged = bool(relevant)

        row = RetrievalEvaluation(
            evaluation_id=public_id("eval"),
            query=query,
            knowledge_base_id=knowledge_base_id,
            expected_ids=list(relevant),
            retrieved_ids=retrieved,
            # Scores stay at zero when there is nothing to score against, so an
            # unjudged run can never be mistaken for a perfect one.
            precision=round(precision_at_k(retrieved, relevant), 4) if judged else 0.0,
            recall=round(recall_at_k(retrieved, relevant), 4) if judged else 0.0,
            mrr=round(reciprocal_rank(retrieved, relevant), 4) if judged else 0.0,
            ndcg=round(ndcg_at_k(retrieved, relevant), 4) if judged else 0.0,
            latency_ms=latency,
            top_k=top_k,
            hybrid=hybrid,
            judged=judged,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return row

    def summary(self, db: Session) -> dict:
        """Averages across judged runs only â€” unjudged rows would drag them to zero."""
        rows = [r for r in self.list_evaluations(db, limit=200) if r.judged]
        total = len(rows)
        # `runs` counts everything recorded; only the averages are restricted to
        # judged rows. Reporting 0 runs while unjudged ones exist would make the
        # evaluation history look empty when it is not.
        all_runs = len(self.list_evaluations(db, limit=200))

        if not total:
            return {
                "runs": all_runs,
                "judgedRuns": 0,
                "avgPrecision": 0.0,
                "avgRecall": 0.0,
                "avgMrr": 0.0,
                "avgNdcg": 0.0,
                "avgLatencyMs": 0,
            }

        return {
            "runs": all_runs,
            "judgedRuns": total,
            "avgPrecision": round(sum(r.precision for r in rows) / total, 4),
            "avgRecall": round(sum(r.recall for r in rows) / total, 4),
            "avgMrr": round(sum(r.mrr for r in rows) / total, 4),
            "avgNdcg": round(sum(r.ndcg for r in rows) / total, 4),
            "avgLatencyMs": int(sum(r.latency_ms for r in rows) / total),
        }

    def to_out(self, row: RetrievalEvaluation) -> dict:
        return {
            "evaluationId": row.evaluation_id,
            "query": row.query,
            "knowledgeBaseId": row.knowledge_base_id,
            "expectedIds": row.expected_ids or [],
            "retrievedIds": row.retrieved_ids or [],
            "precision": row.precision,
            "recall": row.recall,
            "mrr": row.mrr,
            "ndcg": row.ndcg,
            "latencyMs": row.latency_ms,
            "topK": row.top_k,
            "hybrid": row.hybrid,
            "judged": row.judged,
            "createdAt": row.created_at,
        }


evaluation_service = EvaluationService()
