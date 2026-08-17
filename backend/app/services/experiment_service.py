"""Experiment Tracking (Sprint 8).

An experiment here is a tracked run, not an orchestrated one — same relationship
MLflow has to the training job it records. `create` and `stop` validate that
the model and dataset referenced actually exist, which is the one piece of real
integrity this layer can offer without a training backend to drive.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import Dataset, Experiment
from app.services.event_bus import event_bus
from app.services.model_registry_service import model_registry_service

log = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class ExperimentService:
    def list(self, db: Session) -> list[Experiment]:
        return list(db.scalars(select(Experiment).order_by(Experiment.started_at.desc())))

    def get(self, db: Session, experiment_id: str) -> Experiment:
        row = db.scalar(select(Experiment).where(Experiment.experiment_id == experiment_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Experiment '{experiment_id}' was not found",
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> Experiment:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="An experiment needs a name.",
            )
        model_registry_service.get(db, payload.modelId)
        if not db.scalar(select(Dataset).where(Dataset.dataset_id == payload.datasetId)):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Dataset '{payload.datasetId}' was not found",
            )

        experiment = Experiment(
            experiment_id=public_id("exp"),
            name=payload.name.strip(),
            model_id=payload.modelId,
            dataset_id=payload.datasetId,
            status="Running",
            created_by=created_by,
        )
        db.add(experiment)
        db.commit()
        db.refresh(experiment)
        event_bus.publish(
            f"Experiment '{experiment.name}' started", channel="platform", source="llmops",
            meta={"experimentId": experiment.experiment_id},
        )
        return experiment

    def stop(self, db: Session, experiment_id: str) -> Experiment:
        """A user-initiated stop is recorded as Failed — an aborted run never
        produced the result a Completed status would claim, the same
        convention MLflow uses for a cancelled run."""
        experiment = self.get(db, experiment_id)
        if experiment.status != "Running":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Experiment '{experiment_id}' is not running.",
            )
        experiment.status = "Failed"
        experiment.completed_at = _now()
        db.commit()
        db.refresh(experiment)
        event_bus.publish(
            f"Experiment '{experiment.name}' stopped", channel="platform",
            level="warning", source="llmops",
        )
        return experiment

    def to_out(self, experiment: Experiment) -> dict:
        return {
            "experimentId": experiment.experiment_id,
            "name": experiment.name,
            "modelId": experiment.model_id,
            "datasetId": experiment.dataset_id,
            "status": experiment.status,
            "startedAt": experiment.started_at,
            "completedAt": experiment.completed_at,
        }


experiment_service = ExperimentService()
