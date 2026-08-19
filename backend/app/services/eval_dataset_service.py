"""Evaluation Dataset Manager (Sprint 11): CRUD over `EvaluationDataset`.

Plain CRUD, same shape as `llmops.dataset_service` — `total_cases` is kept in
sync with the real `len(cases)` whenever cases are supplied, so the two can
never drift apart the way a hand-typed count could.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.eval_center import EvaluationDataset
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)


class EvalDatasetService:
    def list(self, db: Session) -> list[EvaluationDataset]:
        return list(
            db.scalars(select(EvaluationDataset).order_by(EvaluationDataset.created_at.desc()))
        )

    def get(self, db: Session, dataset_id: str) -> EvaluationDataset:
        row = db.scalar(select(EvaluationDataset).where(EvaluationDataset.dataset_id == dataset_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Evaluation dataset '{dataset_id}' was not found",
            )
        return row

    def _clean_cases(self, cases: list[dict] | None) -> list[dict]:
        out = []
        for case in cases or []:
            text = (case.get("input") or "").strip()
            if not text:
                continue
            out.append(
                {
                    "caseId": case.get("caseId") or public_id("case"),
                    "input": text,
                    "expectedOutput": (case.get("expectedOutput") or "").strip(),
                    "referenceAnswer": (case.get("referenceAnswer") or "").strip(),
                    "metadata": case.get("metadata") or {},
                }
            )
        return out

    def create(self, db: Session, payload: dict, created_by: str = "system") -> EvaluationDataset:
        name = (payload.get("name") or "").strip()
        if not name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="An evaluation dataset needs a name.",
            )
        cases = self._clean_cases(payload.get("cases"))
        dataset = EvaluationDataset(
            dataset_id=public_id("evds"),
            name=name,
            description=(payload.get("description") or "").strip(),
            version=payload.get("version") or "1.0.0",
            domain=(payload.get("domain") or "General").strip() or "General",
            format=payload.get("format") or "JSONL",
            tags=payload.get("tags") or [],
            cases=cases,
            total_cases=len(cases),
        )
        db.add(dataset)
        db.commit()
        db.refresh(dataset)
        event_bus.publish(
            f"Evaluation dataset '{dataset.name}' created ({dataset.total_cases} cases)",
            channel="platform", source="eval-center",
            meta={"datasetId": dataset.dataset_id},
        )
        return dataset

    def update(self, db: Session, dataset_id: str, payload: dict) -> EvaluationDataset:
        dataset = self.get(db, dataset_id)
        if (payload.get("name") or "").strip():
            dataset.name = payload["name"].strip()
        if "description" in payload:
            dataset.description = (payload.get("description") or "").strip()
        if payload.get("version"):
            dataset.version = payload["version"]
        if (payload.get("domain") or "").strip():
            dataset.domain = payload["domain"].strip()
        if payload.get("format"):
            dataset.format = payload["format"]
        if "tags" in payload:
            dataset.tags = payload.get("tags") or []
        if "cases" in payload:
            cases = self._clean_cases(payload.get("cases"))
            dataset.cases = cases
            dataset.total_cases = len(cases)
        db.commit()
        db.refresh(dataset)
        return dataset

    def delete(self, db: Session, dataset_id: str) -> None:
        dataset = self.get(db, dataset_id)
        db.delete(dataset)
        db.commit()
        event_bus.publish(
            f"Evaluation dataset '{dataset.name}' deleted", channel="platform",
            level="warning", source="eval-center",
        )

    def to_out(self, dataset: EvaluationDataset) -> dict:
        return {
            "datasetId": dataset.dataset_id,
            "name": dataset.name,
            "description": dataset.description,
            "version": dataset.version,
            "domain": dataset.domain,
            "format": dataset.format,
            "totalCases": dataset.total_cases,
            "tags": dataset.tags or [],
            "createdAt": dataset.created_at,
            # Included directly on every read (list and detail alike) since
            # the Dataset Manager edits a dataset straight from its list row
            # — there is no separate "load full dataset" round trip to fetch
            # case content from.
            "cases": dataset.cases or [],
        }


eval_dataset_service = EvalDatasetService()
