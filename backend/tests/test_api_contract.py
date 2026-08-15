"""API surface: routing, auth enforcement and the response contract.

These are deliberately not end-to-end request tests — the app talks to the real
database. They assert the contract the frontend is written against: that every
route resolves, is protected, and publishes the field names the TypeScript
types expect.

Ported from the FastAPI version. Route existence now goes through Django's
resolver, and the field assertions read the Pydantic schemas directly rather
than a generated OpenAPI document — one less layer between the test and the
thing that actually serialises the response.
"""

import pytest
from django.urls import Resolver404, resolve

from app.schemas.knowledge import MemorySearchRequest
from app.schemas.runtime import RuntimeExecutionOut
from app.schemas.workflow import WorkflowRunOut


def _resolves(path: str) -> bool:
    try:
        resolve(path)
        return True
    except Resolver404:
        return False


class TestRoutesExist:
    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/workflows",
            "/api/v1/workflows/wf_1",
            "/api/v1/workflows/wf_1/execute",
            "/api/v1/workflows/statistics",
            "/api/v1/workflows/health",
            "/api/v1/workflows/runs/run_1/pause",
            "/api/v1/workflows/runs/run_1/resume",
            "/api/v1/workflows/runs/run_1/cancel",
        ],
    )
    def test_workflow_routes(self, path):
        assert _resolves(path)

    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/approvals",
            "/api/v1/approvals/queue",
            "/api/v1/approvals/apr_1/approve",
            "/api/v1/approvals/apr_1/reject",
            "/api/v1/approvals/apr_1/escalate",
        ],
    )
    def test_approval_routes(self, path):
        assert _resolves(path)

    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/knowledge",
            "/api/v1/knowledge/kb_1/documents",
            "/api/v1/knowledge/statistics",
            "/api/v1/knowledge/health",
            "/api/v1/documents/doc_1/reindex",
            "/api/v1/chatflows",
            "/api/v1/chatflows/cf_1/execute",
            "/api/v1/evaluation",
            "/api/v1/evaluation/run",
        ],
    )
    def test_knowledge_routes(self, path):
        assert _resolves(path)

    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/runtime/dashboard",
            "/api/v1/runtime/metrics",
            "/api/v1/runtime/health",
            "/api/v1/runtime/statistics",
            "/api/v1/runtime/executions",
            "/api/v1/runtime/executions/ex_1",
            "/api/v1/runtime/executions/ex_1/timeline",
            "/api/v1/runtime/executions/ex_1/logs",
            "/api/v1/runtime/executions/ex_1/trace",
            "/api/v1/runtime/executions/ex_1/retry",
            "/api/v1/runtime/events",
            "/api/v1/runtime/events/stream",
            "/api/v1/runtime/alerts",
            "/api/v1/runtime/alerts/al_1/acknowledge",
        ],
    )
    def test_runtime_routes(self, path):
        assert _resolves(path)

    def test_literal_segments_beat_captures(self):
        """`/workflows/statistics` must not be captured as a workflow id.

        URL order is load-bearing in Django; this is the assertion that catches
        someone reordering the table.
        """
        from core.views import workflows

        match = resolve("/api/v1/workflows/statistics")
        assert match.func.view_class is workflows.WorkflowStatisticsView


class TestContract:
    """Field names the frontend types depend on."""

    def test_execution_exposes_cost_and_usage_fields(self):
        props = RuntimeExecutionOut.model_json_schema()["properties"]
        for field in ("tokenUsage", "estimatedCost", "toolInvocations", "progress"):
            assert field in props

    def test_search_request_supports_hybrid_and_threshold(self):
        props = MemorySearchRequest.model_json_schema()["properties"]
        for field in ("hybridSearch", "similarityThreshold", "includeMetadata"):
            assert field in props

    def test_run_status_includes_paused(self):
        """Paused was added with the runtime controls; the enum must carry it."""
        schema = WorkflowRunOut.model_json_schema()
        assert "Paused" in str(schema)


class TestSecurity:
    """Auth is enforced by DRF permission classes on each view."""

    # Endpoints that are unauthenticated by design.
    PUBLIC = {
        "/api/v1/auth/login",
        "/api/v1/auth/refresh",
        # SSO endpoints are the login path itself, so they cannot require an
        # existing session. Each is protected by its own mechanism: /login and
        # /callback are bound by PKCE + state + nonce, and /status discloses
        # only whether SSO is configured, never the client secret.
        "/api/v1/auth/sso/status",
        "/api/v1/auth/sso/login",
        "/api/v1/auth/sso/callback",
        # SSE cannot send an Authorization header; it validates a token query
        # parameter inside the handler instead.
        "/api/v1/runtime/events/stream",
        # Prometheus scrapers cannot authenticate either; guarded by the
        # METRICS_TOKEN query parameter when that setting is configured.
        "/api/v1/monitoring/metrics",
        # Liveness probe.
        "/api/v1/health",
    }

    def _permission_classes(self, view) -> list:
        cls = getattr(view, "view_class", None)
        if cls is not None:
            return list(getattr(cls, "permission_classes", []))
        # Function views built by @api_view carry the DRF class on the wrapper.
        return list(getattr(getattr(view, "cls", None), "permission_classes", []))

    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/agents",
            "/api/v1/tools",
            "/api/v1/workflows",
            "/api/v1/crew",
            "/api/v1/approvals",
            "/api/v1/knowledge",
            "/api/v1/memory",
            "/api/v1/runtime/dashboard",
            "/api/v1/marketplace",
            "/api/v1/dashboard/overview",
            "/api/v1/auth/me",
        ],
    )
    def test_protected_routes_require_a_user(self, path):
        from rest_framework.permissions import AllowAny

        assert path not in self.PUBLIC
        classes = self._permission_classes(resolve(path).func)
        assert classes, f"{path} declares no permission classes"
        assert AllowAny not in classes, f"{path} is public but should not be"

    @pytest.mark.parametrize(
        "path",
        ["/api/v1/admin/overview", "/api/v1/admin/audit", "/api/v1/admin/users"],
    )
    def test_admin_routes_require_the_admin_role(self, path):
        from core.permissions import IsAdmin

        assert IsAdmin in self._permission_classes(resolve(path).func)
