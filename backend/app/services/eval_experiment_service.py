"""Experiment Tracking (Sprint 11).

An `EvalExperiment` is created automatically by `eval_runner_service` for
every evaluation it executes, carrying that run's real status — there is no
separate "declare an experiment" step a user has to remember, and no
experiment ever exists without a real run behind it.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import public_id
from app.models.eval_center import EvalExperiment


class EvalExperimentService:
    def list(self, db: Session) -> list[EvalExperiment]:
        return list(db.scalars(select(EvalExperiment).order_by(EvalExperiment.created_at.desc())))

    def create_for_run(
        self, db: Session, *, run_id: str, name: str, owner: str, status: str
    ) -> EvalExperiment:
        experiment = EvalExperiment(
            experiment_id=public_id("eexp"),
            name=f"Evaluation · {name}",
            description=f"Auto-tracked experiment for evaluation run {run_id}",
            owner=owner,
            run_id=run_id,
            status=status,
        )
        db.add(experiment)
        db.commit()
        db.refresh(experiment)
        return experiment

    def sync_status(self, db: Session, run_id: str, status: str) -> None:
        experiment = db.scalar(select(EvalExperiment).where(EvalExperiment.run_id == run_id))
        if experiment:
            experiment.status = status
            db.commit()

    def to_out(self, experiment: EvalExperiment) -> dict:
        return {
            "experimentId": experiment.experiment_id,
            "name": experiment.name,
            "description": experiment.description,
            "owner": experiment.owner,
            "createdAt": experiment.created_at,
            "status": experiment.status,
        }


eval_experiment_service = EvalExperimentService()
