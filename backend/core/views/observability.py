"""AI Observability & Reliability Center. Sprint 10."""

from app.services.observability_service import observability_service
from core.db import ServiceView
from rest_framework.response import Response


# ----------------------------------------------------------------- Dashboard
class ObservabilityDashboardView(ServiceView):
    def get(self, request):
        return Response(observability_service.dashboard(self.db))


# -------------------------------------------------------------------- Traces
class TraceListView(ServiceView):
    def get(self, request):
        try:
            limit = min(200, max(1, int(request.query_params.get("limit", 100))))
        except (TypeError, ValueError):
            limit = 100
        traces = observability_service.traces(
            self.db, limit=limit, search=request.query_params.get("q", "")
        )
        return Response({"traces": traces})


class TraceDetailView(ServiceView):
    def get(self, request, trace_id):
        return Response(observability_service.trace(self.db, trace_id))


class TraceSpansView(ServiceView):
    def get(self, request, trace_id):
        return Response({"spans": observability_service.spans(self.db, trace_id)})


class TraceTimelineView(ServiceView):
    def get(self, request, trace_id):
        return Response({"steps": observability_service.timeline(self.db, trace_id)})


class TraceExportView(ServiceView):
    def get(self, request, trace_id):
        return Response(observability_service.export_trace(self.db, trace_id))


# ------------------------------------------------------------------ Sessions
class ReplaySessionListView(ServiceView):
    def get(self, request):
        try:
            limit = min(200, max(1, int(request.query_params.get("limit", 50))))
        except (TypeError, ValueError):
            limit = 50
        return Response({"sessions": observability_service.sessions(self.db, limit=limit)})


class ReplaySessionReplayView(ServiceView):
    def get(self, request, session_id):
        return Response(observability_service.replay(self.db, session_id))


# ------------------------------------------------------------- Cost & tokens
class CostMetricListView(ServiceView):
    def get(self, request):
        return Response({"costs": observability_service.costs(self.db)})


class TokenMetricListView(ServiceView):
    def get(self, request):
        return Response({"tokens": observability_service.token_metrics(self.db)})


# -------------------------------------------------------------------- Safety
class SafetyEventListView(ServiceView):
    def get(self, request):
        return Response({"events": observability_service.safety_events(self.db)})


class GuardrailViolationListView(ServiceView):
    def get(self, request):
        return Response({"violations": observability_service.guardrail_violations(self.db)})


# -------------------------------------------------------------------- Alerts
class ObservabilityAlertListView(ServiceView):
    def get(self, request):
        return Response({"alerts": observability_service.alerts(self.db)})


class ObservabilityAlertAcknowledgeView(ServiceView):
    def post(self, request, alert_id):
        user = getattr(request.user, "full_name", None) or "operator"
        return Response(observability_service.acknowledge_alert(self.db, alert_id, user))


# --------------------------------------------------------------------- Audit
class ObservabilityAuditView(ServiceView):
    def get(self, request):
        try:
            limit = min(1000, max(1, int(request.query_params.get("limit", 200))))
        except (TypeError, ValueError):
            limit = 200
        return Response({"records": observability_service.audit(self.db, limit=limit)})


# -------------------------------------------------------------------- Search
class ObservabilitySearchView(ServiceView):
    def get(self, request):
        return Response(observability_service.search(self.db, request.query_params.get("q", "")))
