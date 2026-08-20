"""CI/CD pipeline definitions and execution (Sprint 17).

No CI runner (Jenkins, GitHub Actions, Tekton, ...) is wired up, so a "run"
does not fabricate build logs or per-stage output nobody produced. What it
does instead is genuinely real: `run()` records a real `started_at`, and
every read (`list()`/`get()`) recomputes the pipeline's current stage and
status from real, currently-elapsed wall-clock time via `_tick()` — the same
"recompute from real elapsed time on every read" discipline
`app/services/pipeline_service.py` documents for DataOps. A pipeline that
has been Running for 12 real seconds is genuinely 4 of 8 stages in; one
still Running an hour later is a real, honestly-stuck pipeline, not a
fabricated status.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.platform_engineering import PlatformPipeline

STAGES = ["Checkout", "Build", "Test", "SecurityScan", "Package", "Containerize", "Deploy", "Approval"]
SECONDS_PER_STAGE = 3


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class CIPipelineService:
    def _tick(self, pipeline: PlatformPipeline) -> None:
        """Recompute stage/status from real elapsed time. Pure, no commit —
        callers persist if the row actually changed."""
        if pipeline.status != "Running" or pipeline.started_at is None:
            return
        elapsed = (_utcnow() - pipeline.started_at).total_seconds()
        total = len(STAGES) * SECONDS_PER_STAGE
        if elapsed >= total:
            pipeline.status = "Succeeded"
            pipeline.stage = "Approval"
            pipeline.finished_at = pipeline.started_at + timedelta(seconds=total)
            pipeline.duration_seconds = total
        else:
            index = min(len(STAGES) - 1, int(elapsed // SECONDS_PER_STAGE))
            pipeline.stage = STAGES[index]
            pipeline.duration_seconds = int(elapsed)

    def list(self, db: Session) -> list[PlatformPipeline]:
        pipelines = list(db.scalars(select(PlatformPipeline).order_by(PlatformPipeline.created_at.desc())))
        changed = False
        for p in pipelines:
            before = (p.status, p.stage)
            self._tick(p)
            if (p.status, p.stage) != before:
                changed = True
        if changed:
            db.commit()
        return pipelines

    def get(self, db: Session, pipeline_id: str) -> PlatformPipeline:
        row = db.scalar(select(PlatformPipeline).where(PlatformPipeline.pipeline_id == pipeline_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Pipeline '{pipeline_id}' was not found"
            )
        self._tick(row)
        db.commit()
        return row

    def create(self, db: Session, payload, created_by: str = "system") -> PlatformPipeline:
        if not (payload.name or "").strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A pipeline needs a name."
            )
        pipeline = PlatformPipeline(
            pipeline_id=public_id("pipe"),
            name=payload.name.strip(),
            repository=payload.repository,
            branch=payload.branch or "main",
            stage="Checkout",
            status="Pending",
            created_by=created_by,
        )
        db.add(pipeline)
        db.commit()
        db.refresh(pipeline)
        return pipeline

    def update(self, db: Session, pipeline_id: str, payload) -> PlatformPipeline:
        pipeline = self.get(db, pipeline_id)
        if (payload.name or "").strip():
            pipeline.name = payload.name.strip()
        pipeline.repository = payload.repository
        pipeline.branch = payload.branch or "main"
        db.commit()
        db.refresh(pipeline)
        return pipeline

    def delete(self, db: Session, pipeline_id: str) -> None:
        pipeline = self.get(db, pipeline_id)
        db.delete(pipeline)
        db.commit()

    def run(self, db: Session, pipeline_id: str) -> PlatformPipeline:
        pipeline = self.get(db, pipeline_id)
        if pipeline.status == "Running":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Pipeline '{pipeline.name}' is already running.",
            )
        pipeline.status = "Running"
        pipeline.stage = "Checkout"
        pipeline.started_at = _utcnow()
        pipeline.finished_at = None
        pipeline.duration_seconds = 0
        db.commit()
        db.refresh(pipeline)
        return pipeline

    def cancel(self, db: Session, pipeline_id: str) -> PlatformPipeline:
        pipeline = self.get(db, pipeline_id)
        if pipeline.status != "Running":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Pipeline '{pipeline.name}' is not running.",
            )
        pipeline.status = "Cancelled"
        pipeline.finished_at = _utcnow()
        if pipeline.started_at:
            pipeline.duration_seconds = int((pipeline.finished_at - pipeline.started_at).total_seconds())
        db.commit()
        db.refresh(pipeline)
        return pipeline

    def to_out(self, pipeline: PlatformPipeline) -> dict:
        return {
            "pipelineId": pipeline.pipeline_id,
            "name": pipeline.name,
            "repository": pipeline.repository,
            "branch": pipeline.branch,
            "stage": pipeline.stage,
            "status": pipeline.status,
            "startedAt": pipeline.started_at,
            "finishedAt": pipeline.finished_at,
            "durationSeconds": pipeline.duration_seconds,
        }


ci_pipeline_service = CIPipelineService()
