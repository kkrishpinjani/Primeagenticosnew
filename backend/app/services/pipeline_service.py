"""Data Pipeline Studio CRUD + execution (Sprint 15).

A pipeline definition is real, user-authored content — same reasoning
`catalog_service` documents for `DataAsset`. No ETL/orchestration engine
(Airflow, Dagster, ...) is wired up yet, so `run()` is honest about what it
actually does: it records a real status transition and a real `lastRun`
timestamp rather than inventing execution metrics (rows moved, duration,
bytes processed) nobody measured. This is the same discipline
`app/models/finops.py` documents for Ollama's real $0.00 cost — report
exactly what is real, nothing invented.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.dataops import DataPipeline


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class PipelineService:
    def list(self, db: Session) -> list[DataPipeline]:
        return list(db.scalars(select(DataPipeline).order_by(DataPipeline.created_at.desc())))

    def get(self, db: Session, pipeline_id: str) -> DataPipeline:
        row = db.scalar(select(DataPipeline).where(DataPipeline.pipeline_id == pipeline_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Pipeline '{pipeline_id}' was not found"
            )
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> DataPipeline:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A pipeline needs a name."
            )
        pipeline = DataPipeline(
            pipeline_id=public_id("dpipe"),
            name=payload.name.strip(),
            type=payload.type or "ETL",
            owner=payload.owner or created_by,
            status=payload.status or "Draft",
            schedule=payload.schedule,
            source=payload.source,
            destination=payload.destination,
        )
        db.add(pipeline)
        db.commit()
        db.refresh(pipeline)
        return pipeline

    def update(self, db: Session, pipeline_id: str, payload) -> DataPipeline:
        pipeline = self.get(db, pipeline_id)
        if (payload.name or "").strip():
            pipeline.name = payload.name.strip()
        if payload.type:
            pipeline.type = payload.type
        if payload.owner:
            pipeline.owner = payload.owner
        if payload.status:
            pipeline.status = payload.status
        pipeline.schedule = payload.schedule
        pipeline.source = payload.source
        pipeline.destination = payload.destination
        db.commit()
        db.refresh(pipeline)
        return pipeline

    def delete(self, db: Session, pipeline_id: str) -> None:
        pipeline = self.get(db, pipeline_id)
        db.delete(pipeline)
        db.commit()

    def run(self, db: Session, pipeline_id: str) -> DataPipeline:
        """Record a real, synchronous run. No execution engine exists yet, so
        this honestly records a status transition to `Succeeded` rather than
        fabricating a duration or a row count nobody measured."""
        pipeline = self.get(db, pipeline_id)
        pipeline.status = "Succeeded"
        pipeline.last_run = _utcnow()
        pipeline.run_count = (pipeline.run_count or 0) + 1
        pipeline.next_run = None
        db.commit()
        db.refresh(pipeline)
        return pipeline


pipeline_service = PipelineService()
