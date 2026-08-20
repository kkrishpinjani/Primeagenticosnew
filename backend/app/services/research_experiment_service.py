"""Research experiment CRUD (Sprint 18)."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.research import ResearchExperiment


class ResearchExperimentService:
    def list(self, db: Session) -> list[ResearchExperiment]:
        return list(db.scalars(select(ResearchExperiment).order_by(ResearchExperiment.created_at.desc())))

    def get(self, db: Session, experiment_id: str) -> ResearchExperiment:
        row = db.scalar(select(ResearchExperiment).where(ResearchExperiment.experiment_id == experiment_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Experiment '{experiment_id}' was not found"
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> ResearchExperiment:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="An experiment needs a name."
            )
        experiment = ResearchExperiment(
            experiment_id=public_id("rexp"),
            name=payload.name.strip(),
            description=payload.description,
            type=payload.type or "Model",
            owner=payload.owner or created_by,
            status="Draft",
            dataset_version=payload.datasetVersion,
            model_name=payload.modelName,
        )
        db.add(experiment)
        db.commit()
        db.refresh(experiment)
        return experiment

    def update(self, db: Session, experiment_id: str, payload) -> ResearchExperiment:
        experiment = self.get(db, experiment_id)
        if (payload.name or "").strip():
            experiment.name = payload.name.strip()
        experiment.description = payload.description
        if payload.type:
            experiment.type = payload.type
        if payload.owner:
            experiment.owner = payload.owner
        experiment.dataset_version = payload.datasetVersion
        experiment.model_name = payload.modelName
        db.commit()
        db.refresh(experiment)
        return experiment

    def delete(self, db: Session, experiment_id: str) -> None:
        experiment = self.get(db, experiment_id)
        db.delete(experiment)
        db.commit()

    def archive(self, db: Session, experiment_id: str) -> ResearchExperiment:
        experiment = self.get(db, experiment_id)
        experiment.status = "Archived"
        db.commit()
        db.refresh(experiment)
        return experiment

    def to_out(self, experiment: ResearchExperiment) -> dict:
        return {
            "experimentId": experiment.experiment_id,
            "name": experiment.name,
            "description": experiment.description,
            "type": experiment.type,
            "owner": experiment.owner,
            "status": experiment.status,
            "datasetVersion": experiment.dataset_version,
            "modelName": experiment.model_name,
            "createdAt": experiment.created_at,
        }


research_experiment_service = ResearchExperimentService()
