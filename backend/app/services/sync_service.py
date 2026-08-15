"""Connector synchronisation jobs (Sprint 7).

A sync is a real read of the connector's own inventory endpoints — GitHub's
repositories, ServiceNow's incidents, a PostgreSQL catalogue — through the
drivers in `connector_service`. The job records how many records each endpoint
returned and how long it took, and that count is what the Integration Monitor
reports. It is not a number the platform made up: if the vendor call fails, the
job is `Failed` and carries the vendor's own error text.

Jobs run inline. A connector read is seconds, not minutes, and the platform's
Celery worker is optional (`CELERY_ENABLED` defaults to false) — queueing work
that may never be picked up would leave jobs stuck at `Running` for ever.
"""

from __future__ import annotations

import logging
import time
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.integration import Connector, SyncJob
from app.services.connector_service import ConnectorError, connector_service
from app.services.event_bus import event_bus
from app.services.platform_service import record_audit

log = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class SyncService:
    # ---------------------------------------------------------------- reads
    def jobs(self, db: Session, connector_id: str | None = None, limit: int = 100) -> list[SyncJob]:
        stmt = select(SyncJob).order_by(SyncJob.started_at.desc()).limit(limit)
        if connector_id:
            stmt = stmt.where(SyncJob.connector_id == connector_id)
        return list(db.scalars(stmt))

    def get(self, db: Session, job_id: str) -> SyncJob:
        row = db.scalar(select(SyncJob).where(SyncJob.job_id == job_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Sync job '{job_id}' was not found.",
            )
        return row

    def to_out(self, db: Session, row: SyncJob) -> dict:
        connector = db.scalar(
            select(Connector).where(Connector.connector_id == row.connector_id)
        )
        return {
            "jobId": row.job_id,
            "connectorId": row.connector_id,
            "status": row.status,
            "startedAt": row.started_at,
            "completedAt": row.completed_at,
            "recordsProcessed": row.records_processed,
            "errorMessage": row.error_message,
            "connectorName": connector.name if connector else row.connector_id,
            "durationMs": row.duration_ms,
            "detail": row.detail or [],
            "triggeredBy": row.triggered_by,
        }

    # ----------------------------------------------------------------- run
    def run(self, db: Session, connector_id: str, actor: str = "system") -> SyncJob:
        connector = connector_service.get(db, connector_id)

        if connector.status == "Disabled":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{connector.name}' is disabled. Enable it before synchronising.",
            )

        job = SyncJob(
            job_id=public_id("sync"),
            connector_id=connector.connector_id,
            status="Running",
            started_at=_now(),
            triggered_by=actor,
        )
        db.add(job)
        # `Syncing` is visible to anyone polling the catalogue while this runs.
        connector.status = "Syncing"
        db.commit()
        db.refresh(job)

        started = time.perf_counter()
        try:
            results = connector_service.read_inventory(connector)
        except ConnectorError as exc:
            elapsed = max(int((time.perf_counter() - started) * 1000), 1)
            job.status = "Failed"
            job.completed_at = _now()
            job.duration_ms = elapsed
            job.error_message = str(exc)
            connector.status = "Error"
            connector.last_error = str(exc)
            db.commit()
            db.refresh(job)

            event_bus.publish(
                f"Sync failed for '{connector.name}': {exc}",
                channel="platform",
                level="error",
                source="integrations",
                meta={"connectorId": connector.connector_id, "jobId": job.job_id},
            )
            self._dispatch(db, "connector.sync.failed", connector, job)
            record_audit(
                db,
                actor=actor,
                action="connector.sync",
                target=connector.name,
                outcome="failed",
                resource="connector",
                resource_id=connector.connector_id,
                detail=str(exc)[:400],
            )
            return job

        elapsed = max(int((time.perf_counter() - started) * 1000), 1)
        total = sum(int(item.get("records", 0)) for item in results)

        job.status = "Completed"
        job.completed_at = _now()
        job.duration_ms = elapsed
        job.records_processed = total
        job.detail = results
        job.error_message = None

        connector.status = "Installed"
        connector.last_error = None
        connector.last_sync_at = _now()
        connector.last_sync_records = total
        db.commit()
        db.refresh(job)

        event_bus.publish(
            f"Synchronised '{connector.name}' — {total} record(s)",
            channel="platform",
            level="success",
            source="integrations",
            meta={"connectorId": connector.connector_id, "jobId": job.job_id},
        )
        self._dispatch(db, "connector.sync.completed", connector, job)
        record_audit(
            db,
            actor=actor,
            action="connector.sync",
            target=connector.name,
            resource="connector",
            resource_id=connector.connector_id,
            detail=f"{total} record(s) in {elapsed} ms",
        )
        return job

    def run_due(self, db: Session, actor: str = "scheduler") -> list[SyncJob]:
        """Synchronise every connector whose interval has elapsed.

        Called by the scheduler; also exposed on the API so an operator can
        trigger the whole sweep without waiting for the next tick.
        """
        now = _now()
        due: list[Connector] = []
        for connector in connector_service.installed(db):
            if connector.sync_interval_minutes <= 0 or connector.status == "Disabled":
                continue
            if connector.last_sync_at is None:
                due.append(connector)
                continue
            if connector.last_sync_at + timedelta(minutes=connector.sync_interval_minutes) <= now:
                due.append(connector)

        return [self.run(db, connector.connector_id, actor) for connector in due]

    # ------------------------------------------------------------- summary
    def statistics(self, db: Session) -> dict:
        running = db.scalar(
            select(func.count()).select_from(SyncJob).where(SyncJob.status == "Running")
        ) or 0
        failed = db.scalar(
            select(func.count()).select_from(SyncJob).where(SyncJob.status == "Failed")
        ) or 0
        completed = db.scalar(
            select(func.count()).select_from(SyncJob).where(SyncJob.status == "Completed")
        ) or 0
        finished = completed + failed
        last = db.scalar(select(func.max(SyncJob.completed_at)))

        return {
            "running": running,
            "failed": failed,
            "completed": completed,
            "successRate": round(completed / finished * 100, 2) if finished else 100.0,
            "lastSyncAt": last,
        }

    @staticmethod
    def _dispatch(db: Session, event: str, connector: Connector, job: SyncJob) -> None:
        """Fan the sync result out to subscribed outgoing webhooks.

        Imported here rather than at module scope: `webhook_service` is a peer
        and neither should own the other's import order.
        """
        from app.services.webhook_service import webhook_service

        try:
            webhook_service.dispatch(
                db,
                event,
                {
                    "connectorId": connector.connector_id,
                    "connector": connector.name,
                    "jobId": job.job_id,
                    "status": job.status,
                    "recordsProcessed": job.records_processed,
                    "error": job.error_message,
                },
            )
        except Exception:  # noqa: BLE001 - a webhook must never fail the sync
            log.warning("Webhook dispatch failed for %s", event, exc_info=True)


sync_service = SyncService()
