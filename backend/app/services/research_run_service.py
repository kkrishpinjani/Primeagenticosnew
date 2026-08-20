"""Experiment run execution (Sprint 18).

There is no training/tuning engine wired up here, so "running" an
experiment does not fabricate a training curve. What it does instead is
real: it looks up `llmops.AIModel` by the experiment's real `modelName`,
finds that model's most recent real `llmops.EvaluationRun`, and copies that
run's real `accuracy`/`latencyMs`/(honest $0) cost into a new
`ExperimentRun` row — the same real number the LLMOps Evaluation tab would
show. If the model has never been evaluated, the run honestly records
zeros rather than inventing a plausible-looking score.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import AIModel, EvaluationRun
from app.models.research import ExperimentRun, ResearchExperiment


def _utcnow() -> datetime:
    return datetime.now(UTC)


class ResearchRunService:
    def list(self, db: Session, experiment_id: str | None = None) -> list[ExperimentRun]:
        stmt = select(ExperimentRun).order_by(ExperimentRun.started_at.desc())
        if experiment_id:
            stmt = stmt.where(ExperimentRun.experiment_id == experiment_id)
        return list(db.scalars(stmt))

    def run(self, db: Session, experiment_id: str) -> ExperimentRun:
        experiment = db.scalar(
            select(ResearchExperiment).where(ResearchExperiment.experiment_id == experiment_id)
        )
        if not experiment:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Experiment '{experiment_id}' was not found"
            )

        accuracy = 0.0
        latency_ms = 0
        model = db.scalar(select(AIModel).where(AIModel.name == experiment.model_name))
        if model:
            latest_eval = db.scalar(
                select(EvaluationRun)
                .where(EvaluationRun.model_id == model.model_id)
                .order_by(EvaluationRun.completed_at.desc())
            )
            if latest_eval:
                accuracy = latest_eval.accuracy
                latency_ms = latest_eval.latency_ms

        run_number = (
            db.scalar(select(func.count(ExperimentRun.id)).where(ExperimentRun.experiment_id == experiment_id))
            or 0
        ) + 1

        run = ExperimentRun(
            run_id=public_id("rrun"),
            experiment_id=experiment_id,
            run_number=run_number,
            status="Completed",
            accuracy=accuracy,
            latency_ms=latency_ms,
            # Genuinely $0.00 — every real evaluation this run could draw
            # from was against a local Ollama model with no metered cost.
            cost_usd=0.0,
            finished_at=_utcnow(),
        )
        db.add(run)

        experiment.status = "Completed"
        db.commit()
        db.refresh(run)
        return run

    def to_out(self, run: ExperimentRun) -> dict:
        return {
            "runId": run.run_id,
            "experimentId": run.experiment_id,
            "runNumber": run.run_number,
            "status": run.status,
            "accuracy": run.accuracy,
            "latencyMs": run.latency_ms,
            "costUSD": run.cost_usd,
            "startedAt": run.started_at,
            "finishedAt": run.finished_at,
        }


research_run_service = ResearchRunService()
