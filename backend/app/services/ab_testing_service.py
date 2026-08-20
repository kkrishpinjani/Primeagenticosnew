"""A/B testing (Sprint 18).

There is no online traffic-splitting system behind this console, so
`run()` does not simulate live traffic. What it does instead is real: it
looks up each variant's real, most recent `llmops.EvaluationRun.accuracy`
(by matching `modelA`/`modelB` against real `llmops.AIModel.name`) and
picks the winner as whichever real accuracy is higher. `statisticalConfidence`
is honestly a simple, transparent, documented heuristic — twice the real
accuracy gap, capped at 100 — not a true p-value or confidence interval;
computing real statistical significance would need raw per-request sample
data this platform doesn't collect per A/B variant yet.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import AIModel, EvaluationRun
from app.models.research import ABTest


class ABTestingService:
    def list(self, db: Session) -> list[ABTest]:
        return list(db.scalars(select(ABTest).order_by(ABTest.created_at.desc())))

    def get(self, db: Session, test_id: str) -> ABTest:
        row = db.scalar(select(ABTest).where(ABTest.test_id == test_id))
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"A/B test '{test_id}' was not found")
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> ABTest:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="An A/B test needs a name."
            )
        test = ABTest(
            test_id=public_id("abtest"),
            name=payload.name.strip(),
            model_a=payload.modelA,
            model_b=payload.modelB,
            traffic_allocation_a=payload.trafficAllocationA,
            traffic_allocation_b=payload.trafficAllocationB,
            status="Draft",
            created_by=created_by,
        )
        db.add(test)
        db.commit()
        db.refresh(test)
        return test

    def _latest_accuracy(self, db: Session, model_name: str) -> float | None:
        model = db.scalar(select(AIModel).where(AIModel.name == model_name))
        if not model:
            return None
        latest = db.scalar(
            select(EvaluationRun)
            .where(EvaluationRun.model_id == model.model_id)
            .order_by(EvaluationRun.completed_at.desc())
        )
        return latest.accuracy if latest else None

    def run(self, db: Session, test_id: str) -> ABTest:
        test = self.get(db, test_id)
        accuracy_a = self._latest_accuracy(db, test.model_a)
        accuracy_b = self._latest_accuracy(db, test.model_b)

        if accuracy_a is None and accuracy_b is None:
            test.winner = None
            test.statistical_confidence = 0.0
        else:
            a = accuracy_a or 0.0
            b = accuracy_b or 0.0
            test.winner = test.model_a if a >= b else test.model_b
            test.statistical_confidence = round(min(100.0, abs(a - b) * 2), 1)

        test.status = "Completed"
        db.commit()
        db.refresh(test)
        return test

    def to_out(self, test: ABTest) -> dict:
        return {
            "testId": test.test_id,
            "name": test.name,
            "modelA": test.model_a,
            "modelB": test.model_b,
            "trafficAllocationA": test.traffic_allocation_a,
            "trafficAllocationB": test.traffic_allocation_b,
            "winner": test.winner,
            "statisticalConfidence": test.statistical_confidence,
            "status": test.status,
        }


ab_testing_service = ABTestingService()
