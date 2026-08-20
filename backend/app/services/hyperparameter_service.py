"""Hyperparameter trial logging (Sprint 18).

No optimizer (Optuna, Ray Tune, ...) is wired up, so trials are not
generated automatically — a trial is a real result someone actually
produced (in a notebook, a training script, wherever) and is logging here.
`bestTrial` is computed live as the highest `objectiveValue` per experiment
— never stored redundantly, same reasoning `llmops.evaluation_service`
documents for its benchmark leaderboard.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.research import HyperparameterTrial


class HyperparameterService:
    def list(self, db: Session) -> list[HyperparameterTrial]:
        return list(
            db.scalars(select(HyperparameterTrial).order_by(HyperparameterTrial.created_at.desc()))
        )

    def create(self, db: Session, payload, created_by: str = "system") -> HyperparameterTrial:
        if not (payload.experimentId or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A trial must reference an experiment.",
            )
        trial = HyperparameterTrial(
            trial_id=public_id("trial"),
            experiment_id=payload.experimentId,
            strategy=payload.strategy or "GridSearch",
            parameters=payload.parameters or {},
            objective_value=payload.objectiveValue,
            created_by=created_by,
        )
        db.add(trial)
        db.commit()
        db.refresh(trial)
        return trial

    def to_out(self, trial: HyperparameterTrial, best_by_experiment: dict[str, float]) -> dict:
        best = best_by_experiment.get(trial.experiment_id)
        return {
            "trialId": trial.trial_id,
            "experimentId": trial.experiment_id,
            "strategy": trial.strategy,
            "parameters": trial.parameters or {},
            "objectiveValue": trial.objective_value,
            "bestTrial": best is not None and trial.objective_value == best,
        }

    def list_out(self, db: Session) -> list[dict]:
        trials = self.list(db)
        best_by_experiment: dict[str, float] = {}
        for trial in trials:
            current = best_by_experiment.get(trial.experiment_id)
            if current is None or trial.objective_value > current:
                best_by_experiment[trial.experiment_id] = trial.objective_value
        return [self.to_out(t, best_by_experiment) for t in trials]


hyperparameter_service = HyperparameterService()
