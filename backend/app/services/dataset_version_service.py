"""Dataset version comparison (Sprint 18) — derived live from real
`llmops.Dataset` rows, never duplicated. `status` is always `Active` since
nothing upstream tracks dataset archival — reporting `Archived` for any row
would be inventing a state nobody set.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.llmops import Dataset


class DatasetVersionService:
    def versions(self, db: Session) -> list[dict]:
        return [
            {
                "datasetVersionId": dataset.dataset_id,
                "datasetName": dataset.name,
                "version": dataset.version,
                "recordCount": dataset.record_count,
                "status": "Active",
            }
            for dataset in db.scalars(select(Dataset).order_by(Dataset.updated_at.desc()))
        ]


dataset_version_service = DatasetVersionService()
