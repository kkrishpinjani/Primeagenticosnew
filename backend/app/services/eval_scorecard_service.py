"""Quality Scorecards & Reports (Sprint 11).

Both tables are written exactly once, by `eval_runner_service` right after a
run finishes grading — this module is the read/output side plus the two
`create*` calls the runner makes, kept separate so the runner's own module
stays focused on execution rather than persistence shape.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.eval_center import EvaluationReport, QualityScorecard


class EvalScorecardService:
    def list(self, db: Session) -> list[QualityScorecard]:
        return list(db.scalars(select(QualityScorecard).order_by(QualityScorecard.created_at.desc())))

    def get_by_run(self, db: Session, run_id: str) -> QualityScorecard:
        row = db.scalar(select(QualityScorecard).where(QualityScorecard.evaluation_run_id == run_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"No scorecard exists yet for evaluation run '{run_id}'",
            )
        return row

    def create(self, db: Session, run_id: str, metrics: dict) -> QualityScorecard:
        scorecard = QualityScorecard(
            scorecard_id=public_id("esc"),
            evaluation_run_id=run_id,
            accuracy=metrics["accuracy"],
            faithfulness=metrics["faithfulness"],
            grounding=metrics["grounding"],
            relevance=metrics["relevance"],
            hallucination_score=metrics["hallucinationScore"],
            toxicity_score=metrics["toxicityScore"],
            latency_score=metrics["latencyScore"],
            cost_score=metrics["costScore"],
            overall_score=metrics["overallScore"],
        )
        db.add(scorecard)
        db.commit()
        db.refresh(scorecard)
        return scorecard

    def to_out(self, scorecard: QualityScorecard) -> dict:
        return {
            "scorecardId": scorecard.scorecard_id,
            "evaluationRunId": scorecard.evaluation_run_id,
            "accuracy": scorecard.accuracy,
            "faithfulness": scorecard.faithfulness,
            "grounding": scorecard.grounding,
            "relevance": scorecard.relevance,
            "hallucinationScore": scorecard.hallucination_score,
            "toxicityScore": scorecard.toxicity_score,
            "latencyScore": scorecard.latency_score,
            "costScore": scorecard.cost_score,
            "overallScore": scorecard.overall_score,
        }

    # ------------------------------------------------------------- reports
    def list_reports(self, db: Session) -> list[EvaluationReport]:
        return list(db.scalars(select(EvaluationReport).order_by(EvaluationReport.generated_at.desc())))

    def get_report(self, db: Session, report_id: str) -> EvaluationReport:
        row = db.scalar(select(EvaluationReport).where(EvaluationReport.report_id == report_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Report '{report_id}' was not found"
            )
        return row

    def create_report(self, db: Session, run_id: str, summary: str) -> EvaluationReport:
        report = EvaluationReport(
            report_id=public_id("erep"), evaluation_run_id=run_id, summary=summary
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        return report

    def report_out(self, report: EvaluationReport) -> dict:
        return {
            "reportId": report.report_id,
            "evaluationRunId": report.evaluation_run_id,
            "summary": report.summary,
            "generatedAt": report.generated_at,
        }

    def export_report(self, db: Session, report_id: str) -> dict:
        report = self.get_report(db, report_id)
        scorecard = db.scalar(
            select(QualityScorecard).where(
                QualityScorecard.evaluation_run_id == report.evaluation_run_id
            )
        )
        return {
            "report": self.report_out(report),
            "scorecard": self.to_out(scorecard) if scorecard else None,
        }


eval_scorecard_service = EvalScorecardService()
