"""Celery application and background tasks.

Execution is queued rather than run inline when `CELERY_ENABLED` is set. That
matters for more than latency: a queued run is owned by a worker process, so it
can be revoked mid-flight — which is what makes genuine pause and cancel
possible instead of only at approval gates.

The API never imports a task's implementation directly. It calls
`dispatch_workflow()`, which submits to the queue when one is configured and
otherwise executes inline. A deployment without Redis therefore behaves exactly
as it did before this module existed.
"""

import logging

from celery import Celery

from app.core.config import settings
from app.db.session import SessionLocal

log = logging.getLogger(__name__)

celery_app = Celery(
    "primeagenticos",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    # A worker that dies mid-task returns the message to the queue rather than
    # losing the run. Duplicates are possible on crash, which is the right
    # trade for an operator-visible workflow.
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    # One task at a time per worker process. A workflow run holds a database
    # session and can spend minutes in inference; prefetching would leave later
    # tasks queued behind a long one on an otherwise idle worker.
    worker_prefetch_multiplier=1,
    # Ceiling matched to the LLM timeout, so a wedged model cannot pin a slot.
    task_soft_time_limit=settings.LLM_TIMEOUT_SECONDS * 4,
    task_time_limit=settings.LLM_TIMEOUT_SECONDS * 4 + 60,
    result_expires=3600,
)


@celery_app.task(bind=True, name="workflows.execute")
def execute_workflow_task(self, workflow_id: str, payload: dict) -> dict:
    """Run a workflow in a worker process.

    Opens its own session: the one that queued this task belongs to an HTTP
    request that returned long ago.
    """
    from app.schemas.workflow import ExecuteWorkflowRequest
    from app.services.workflow_executor import workflow_executor

    with SessionLocal() as db:
        request = ExecuteWorkflowRequest(**payload)
        try:
            run = workflow_executor.execute(db, workflow_id, request)
            return workflow_executor.to_out(run)
        except Exception as exc:  # noqa: BLE001 - reported, not retried
            # Retrying automatically would re-run side effects (emails, SAP
            # postings) that already happened. A failed run is surfaced to the
            # operator, who can retry deliberately from the Runtime Center.
            log.exception("Workflow %s failed in worker", workflow_id)
            return {"error": str(exc), "workflowId": workflow_id}


@celery_app.task(name="runtime.evaluate_alerts")
def evaluate_alerts_task() -> int:
    """Periodic alert sweep, so conditions surface without a dashboard visit."""
    from app.services.runtime_service import runtime_service

    with SessionLocal() as db:
        return len(runtime_service.evaluate_alerts(db))


@celery_app.task(name="knowledge.reembed_pending")
def reembed_pending_task() -> dict:
    """Embed anything the model was unavailable for at ingestion time."""
    from app.services.memory_service import memory_service

    with SessionLocal() as db:
        return memory_service.reembed_all(db)


# Alerts are cheap to evaluate and stale ones are the whole problem, so this
# runs often. Re-embedding is expensive, so it runs rarely and mostly exists to
# recover from an outage.
celery_app.conf.beat_schedule = {
    "evaluate-alerts": {
        "task": "runtime.evaluate_alerts",
        "schedule": 60.0,
    },
    "reembed-pending": {
        "task": "knowledge.reembed_pending",
        "schedule": 900.0,
    },
}


def queue_available() -> bool:
    """True when the platform is configured to use the queue."""
    return bool(settings.CELERY_ENABLED and settings.REDIS_URL)


def dispatch_workflow(db, workflow_id: str, payload) -> dict:
    """
    Run a workflow, queued or inline.

    Returns the run when executed inline, or a task handle when queued. The
    caller distinguishes them by the `queued` flag rather than by shape.
    """
    from app.services.workflow_executor import workflow_executor

    if not queue_available():
        run = workflow_executor.execute(db, workflow_id, payload)
        return {"queued": False, "run": workflow_executor.to_out(run)}

    try:
        task = execute_workflow_task.delay(
            workflow_id, {"input": payload.input, "trigger": payload.trigger}
        )
    except Exception as exc:  # noqa: BLE001 - broker unreachable
        # A queue that cannot be reached must not silently drop the request;
        # fall back to inline so the run still happens, and say so.
        log.warning("Could not queue workflow %s (%s); running inline", workflow_id, exc)
        run = workflow_executor.execute(db, workflow_id, payload)
        return {"queued": False, "run": workflow_executor.to_out(run), "queueError": str(exc)}

    return {"queued": True, "taskId": task.id, "workflowId": workflow_id}


def task_status(task_id: str) -> dict:
    """Inspect a queued run."""
    result = celery_app.AsyncResult(task_id)
    return {
        "taskId": task_id,
        "state": result.state,
        "ready": result.ready(),
        # `.result` on a failed task is the exception instance, so it is
        # stringified rather than returned raw.
        "result": result.result if result.successful() else None,
        "error": str(result.result) if result.failed() else None,
    }
