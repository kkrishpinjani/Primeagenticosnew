"""Runtime Operations Center endpoints."""

import asyncio
import json

import jwt
from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import StreamingResponse

from app.core.deps import CurrentUser, DbSession
from app.core.security import decode_token
from app.services.event_bus import event_bus
from app.schemas.runtime import (
    AlertResponse,
    EventResponse,
    ExecutionInspectionOut,
    ExecutionListResponse,
    LogResponse,
    MetricsResponse,
    RuntimeAlertOut,
    RuntimeDashboardOut,
    RuntimeExecutionOut,
    TimelineResponse,
    TraceResponse,
)
from app.services.runtime_service import runtime_service
from app.services.workflow_executor import workflow_executor

router = APIRouter(prefix="/runtime", tags=["Runtime"])

# How often the SSE stream polls the bus for new events.
STREAM_INTERVAL_SECONDS = 2.0

SEVERITY_BY_LEVEL = {
    "info": "Info",
    "success": "Info",
    "warning": "Warning",
    "error": "Error",
}


# ----------------------------------------------------------------- Dashboard
@router.get("/dashboard", response_model=RuntimeDashboardOut,
            summary="Runtime overview: metrics, active runs and open alerts")
def dashboard(db: DbSession, user: CurrentUser) -> RuntimeDashboardOut:
    return RuntimeDashboardOut(**runtime_service.dashboard(db))


@router.get("/metrics", response_model=MetricsResponse, summary="Runtime metrics")
def metrics(db: DbSession, user: CurrentUser) -> MetricsResponse:
    return MetricsResponse(metrics=runtime_service.metrics(db))


@router.get("/health", summary="Runtime health")
def health(db: DbSession, user: CurrentUser) -> dict:
    return runtime_service.health(db)


@router.get("/statistics", summary="Runtime counters")
def statistics(db: DbSession, user: CurrentUser) -> dict:
    return runtime_service.statistics(db)


# ---------------------------------------------------------------- Executions
@router.get("/executions", response_model=ExecutionListResponse,
            summary="Recent executions")
def executions(
    db: DbSession,
    user: CurrentUser,
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
) -> ExecutionListResponse:
    runs = runtime_service.executions(db, limit=limit, status_filter=status_filter)
    return ExecutionListResponse(
        executions=[RuntimeExecutionOut(**runtime_service.execution_out(r)) for r in runs]
    )


@router.get("/executions/{execution_id}", response_model=ExecutionInspectionOut,
            summary="Full diagnostics for one execution")
def inspect(execution_id: str, db: DbSession, user: CurrentUser) -> ExecutionInspectionOut:
    return ExecutionInspectionOut(**runtime_service.inspect(db, execution_id))


@router.get("/executions/{execution_id}/timeline", response_model=TimelineResponse,
            summary="Node-by-node timeline")
def timeline(execution_id: str, db: DbSession, user: CurrentUser) -> TimelineResponse:
    return TimelineResponse(timeline=runtime_service.timeline(db, execution_id))


@router.get("/executions/{execution_id}/logs", response_model=LogResponse,
            summary="Logs for one execution")
def logs(execution_id: str, db: DbSession, user: CurrentUser) -> LogResponse:
    return LogResponse(
        logs=[runtime_service.log_out(e) for e in runtime_service.logs(db, execution_id)]
    )


@router.get("/executions/{execution_id}/trace", response_model=TraceResponse,
            summary="Trace spans for one execution")
def trace(execution_id: str, db: DbSession, user: CurrentUser) -> TraceResponse:
    return TraceResponse(
        spans=[runtime_service.span_out(s) for s in runtime_service.trace(db, execution_id)]
    )


@router.get("/executions/{execution_id}/events", response_model=EventResponse,
            summary="Events emitted by one execution")
def execution_events(
    execution_id: str, db: DbSession, user: CurrentUser
) -> EventResponse:
    return EventResponse(events=runtime_service.events(db, run_id=execution_id))


@router.post("/executions/{execution_id}/cancel", summary="Cancel a running execution")
def cancel(execution_id: str, db: DbSession, user: CurrentUser) -> dict:
    run = workflow_executor.cancel(db, execution_id, "Cancelled from the Runtime Center")
    return runtime_service.execution_out(run)


@router.post("/executions/{execution_id}/retry", summary="Re-run a finished execution")
def retry(execution_id: str, db: DbSession, user: CurrentUser) -> dict:
    run = runtime_service.retry(db, execution_id)
    return runtime_service.execution_out(run)


# -------------------------------------------------------------------- Events
@router.get("/events", response_model=EventResponse, summary="Recent platform events")
def events(
    db: DbSession,
    user: CurrentUser,
    limit: int = Query(default=100, ge=1, le=500),
) -> EventResponse:
    return EventResponse(events=runtime_service.events(db, limit=limit))


@router.get("/events/stream", summary="Server-Sent Events feed of runtime events")
async def event_stream(token: str = Query(default="")) -> StreamingResponse:
    """
    SSE alternative to the monitoring WebSocket.

    EventSource cannot set an Authorization header, so the access token arrives
    as a query parameter and is validated before the stream opens — the same
    approach the WebSocket feed uses.
    """
    try:
        decode_token(token, expected_type="access")
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from None

    async def publish():
        # Start at the tail so a new subscriber is not flooded with backlog.
        cursor = event_bus.latest_seq()
        try:
            while True:
                new_events = event_bus.since(cursor)
                if new_events:
                    cursor = new_events[-1]["seq"]
                    for item in new_events:
                        meta = item.get("meta") or {}
                        payload = {
                            "eventId": f"evt-{item.get('seq')}",
                            "executionId": meta.get("runId"),
                            "timestamp": item.get("at"),
                            "type": item.get("channel", "system"),
                            "source": item.get("source", "platform"),
                            "severity": SEVERITY_BY_LEVEL.get(
                                item.get("level", "info"), "Info"
                            ),
                            "message": item.get("message", ""),
                            "payload": meta,
                        }
                        yield f"data: {json.dumps(payload)}\n\n"
                else:
                    # Comment frame keeps proxies from closing an idle stream.
                    yield ": keep-alive\n\n"
                await asyncio.sleep(STREAM_INTERVAL_SECONDS)
        except asyncio.CancelledError:  # pragma: no cover - client disconnected
            return

    return StreamingResponse(
        publish(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# -------------------------------------------------------------------- Alerts
@router.get("/alerts", response_model=AlertResponse, summary="Operational alerts")
def alerts(
    db: DbSession,
    user: CurrentUser,
    includeAcknowledged: bool = Query(default=False),
) -> AlertResponse:
    # Re-evaluate first so the list reflects current state, not the last visit.
    runtime_service.evaluate_alerts(db)
    return AlertResponse(
        alerts=[
            RuntimeAlertOut(**runtime_service.alert_out(a))
            for a in runtime_service.alerts(db, include_acknowledged=includeAcknowledged)
        ]
    )


@router.put("/alerts/{alert_id}/acknowledge", response_model=RuntimeAlertOut,
            summary="Acknowledge an alert")
def acknowledge(alert_id: str, db: DbSession, user: CurrentUser) -> RuntimeAlertOut:
    alert = runtime_service.acknowledge(db, alert_id, user.full_name)
    return RuntimeAlertOut(**runtime_service.alert_out(alert))


@router.post("/alerts/evaluate", response_model=AlertResponse,
             status_code=status.HTTP_200_OK,
             summary="Force an alert evaluation pass")
def evaluate(db: DbSession, user: CurrentUser) -> AlertResponse:
    raised = runtime_service.evaluate_alerts(db)
    return AlertResponse(
        alerts=[RuntimeAlertOut(**runtime_service.alert_out(a)) for a in raised]
    )
