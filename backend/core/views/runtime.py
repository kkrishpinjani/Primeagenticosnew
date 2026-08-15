"""Runtime Operations Center. Ported from `app/api/v1/runtime.py`."""

import asyncio
import json

import jwt
from django.http import StreamingHttpResponse
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from app.core.errors import HTTPException
from app.core.security import decode_token
from app.services.event_bus import event_bus
from app.services.runtime_service import runtime_service
from app.services.workflow_executor import workflow_executor
from core.db import ServiceView

STREAM_INTERVAL_SECONDS = 2.0

SEVERITY_BY_LEVEL = {
    "info": "Info",
    "success": "Info",
    "warning": "Warning",
    "error": "Error",
}


# ----------------------------------------------------------------- Dashboard
class RuntimeDashboardView(ServiceView):
    def get(self, request):
        return Response(runtime_service.dashboard(self.db))


class RuntimeMetricsView(ServiceView):
    def get(self, request):
        return Response({"metrics": runtime_service.metrics(self.db)})


class RuntimeHealthView(ServiceView):
    def get(self, request):
        return Response(runtime_service.health(self.db))


class RuntimeStatisticsView(ServiceView):
    def get(self, request):
        return Response(runtime_service.statistics(self.db))


# ---------------------------------------------------------------- Executions
class ExecutionListView(ServiceView):
    def get(self, request):
        try:
            limit = min(200, max(1, int(request.query_params.get("limit", 50))))
        except (TypeError, ValueError):
            limit = 50
        runs = runtime_service.executions(
            self.db, limit=limit, status_filter=request.query_params.get("status")
        )
        return Response(
            {"executions": [runtime_service.execution_out(r) for r in runs]}
        )


class ExecutionDetailView(ServiceView):
    def get(self, request, execution_id):
        return Response(runtime_service.inspect(self.db, execution_id))


class ExecutionTimelineView(ServiceView):
    def get(self, request, execution_id):
        return Response({"timeline": runtime_service.timeline(self.db, execution_id)})


class ExecutionLogsView(ServiceView):
    def get(self, request, execution_id):
        logs = runtime_service.logs(self.db, execution_id)
        return Response({"logs": [runtime_service.log_out(e) for e in logs]})


class ExecutionTraceView(ServiceView):
    def get(self, request, execution_id):
        spans = runtime_service.trace(self.db, execution_id)
        return Response({"spans": [runtime_service.span_out(s) for s in spans]})


class ExecutionEventsView(ServiceView):
    def get(self, request, execution_id):
        return Response({"events": runtime_service.events(self.db, run_id=execution_id)})


class ExecutionCancelView(ServiceView):
    def post(self, request, execution_id):
        run = workflow_executor.cancel(
            self.db, execution_id, "Cancelled from the Runtime Center"
        )
        return Response(runtime_service.execution_out(run))


class ExecutionRetryView(ServiceView):
    def post(self, request, execution_id):
        run = runtime_service.retry(self.db, execution_id)
        return Response(runtime_service.execution_out(run))


# -------------------------------------------------------------------- Events
class RuntimeEventsView(ServiceView):
    def get(self, request):
        try:
            limit = min(500, max(1, int(request.query_params.get("limit", 100))))
        except (TypeError, ValueError):
            limit = 100
        return Response({"events": runtime_service.events(self.db, limit=limit)})


@api_view(["GET"])
@permission_classes([AllowAny])
def event_stream(request):
    """Server-Sent Events feed.

    EventSource cannot set an Authorization header, so the access token arrives
    as a query parameter and is validated before the stream opens — the same
    approach the WebSocket feed uses.
    """
    try:
        decode_token(request.query_params.get("token", ""), expected_type="access")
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
                            "severity": SEVERITY_BY_LEVEL.get(item.get("level", "info"), "Info"),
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

    response = StreamingHttpResponse(publish(), content_type="text/event-stream")
    response["Cache-Control"] = "no-cache"
    response["X-Accel-Buffering"] = "no"
    return response


# -------------------------------------------------------------------- Alerts
class RuntimeAlertsView(ServiceView):
    def get(self, request):
        include = request.query_params.get("includeAcknowledged", "").lower() in {
            "1",
            "true",
            "yes",
        }
        # Re-evaluate first so the list reflects current state, not the last visit.
        runtime_service.evaluate_alerts(self.db)
        alerts = runtime_service.alerts(self.db, include_acknowledged=include)
        return Response({"alerts": [runtime_service.alert_out(a) for a in alerts]})


class RuntimeAlertAcknowledgeView(ServiceView):
    def put(self, request, alert_id):
        alert = runtime_service.acknowledge(self.db, alert_id, request.user.full_name)
        return Response(runtime_service.alert_out(alert))


class RuntimeAlertEvaluateView(ServiceView):
    def post(self, request):
        raised = runtime_service.evaluate_alerts(self.db)
        return Response({"alerts": [runtime_service.alert_out(a) for a in raised]})
