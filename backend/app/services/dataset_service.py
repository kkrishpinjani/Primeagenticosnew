"""Dataset Manager (Sprint 8): training, validation, testing, evaluation and
synthetic datasets. Plain CRUD — the interesting lifecycle in this sprint is
in deployment and evaluation, not here."""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import Dataset
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)


class DatasetService:
    def list(self, db: Session) -> list[Dataset]:
        return list(db.scalars(select(Dataset).order_by(Dataset.created_at.desc())))

    def get(self, db: Session, dataset_id: str) -> Dataset:
        row = db.scalar(select(Dataset).where(Dataset.dataset_id == dataset_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Dataset '{dataset_id}' was not found",
            )
        return row

    def upload(self, db: Session, payload, created_by: str = "system") -> Dataset:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A dataset needs a name."
            )
        records = [r.model_dump() for r in payload.records]
        dataset = Dataset(
            dataset_id=public_id("ds"),
            name=payload.name.strip(),
            type=payload.type,
            version=payload.version or "1.0.0",
            # The real record count wins over a manually typed one whenever
            # records are actually supplied, so the two can't drift apart.
            record_count=len(records) if records else payload.recordCount,
            size_mb=payload.sizeMB,
            owner=payload.owner or created_by,
            records=records,
        )
        db.add(dataset)
        db.commit()
        db.refresh(dataset)
        event_bus.publish(
            f"Dataset '{dataset.name}' uploaded", channel="platform", source="llmops",
            meta={"datasetId": dataset.dataset_id},
        )
        return dataset

    def update(self, db: Session, dataset_id: str, payload) -> Dataset:
        dataset = self.get(db, dataset_id)
        if (payload.name or "").strip():
            dataset.name = payload.name.strip()
        dataset.type = payload.type
        if payload.version:
            dataset.version = payload.version
        records = [r.model_dump() for r in payload.records]
        dataset.records = records
        dataset.record_count = len(records) if records else payload.recordCount
        dataset.size_mb = payload.sizeMB
        if payload.owner:
            dataset.owner = payload.owner
        db.commit()
        db.refresh(dataset)
        return dataset

    def delete(self, db: Session, dataset_id: str) -> None:
        dataset = self.get(db, dataset_id)
        db.delete(dataset)
        db.commit()
        event_bus.publish(
            f"Dataset '{dataset.name}' deleted", channel="platform",
            level="warning", source="llmops",
        )

    def to_out(self, dataset: Dataset) -> dict:
        return {
            "datasetId": dataset.dataset_id,
            "name": dataset.name,
            "type": dataset.type,
            "version": dataset.version,
            "recordCount": dataset.record_count,
            "sizeMB": dataset.size_mb,
            "owner": dataset.owner,
            "createdAt": dataset.created_at,
            "records": dataset.records or [],
        }


dataset_service = DatasetService()
