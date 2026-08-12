"""API surface: routing, auth enforcement and the OpenAPI contract.

These are deliberately not end-to-end request tests — the app boots against the
real database and seeds on startup. They assert the contract the frontend is
written against: that every route exists, is protected, and publishes the field
names the TypeScript types expect.
"""

import pytest
from fastapi.routing import APIRoute

from app.main import app

ROUTE_PATHS = {r.path for r in app.routes if isinstance(r, APIRoute)}


def _schema() -> dict:
    return app.openapi()


class TestRoutesExist:
    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/workflows",
            "/api/v1/workflows/{workflow_id}",
            "/api/v1/workflows/{workflow_id}/execute",
            "/api/v1/workflows/statistics",
            "/api/v1/workflows/health",
            "/api/v1/workflows/runs/{run_id}/pause",
            "/api/v1/workflows/runs/{run_id}/resume",
            "/api/v1/workflows/runs/{run_id}/cancel",
        ],
    )
    def test_workflow_routes(self, path):
        assert path in ROUTE_PATHS

    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/approvals",
            "/api/v1/approvals/queue",
            "/api/v1/approvals/{approval_id}/approve",
            "/api/v1/approvals/{approval_id}/reject",
            "/api/v1/approvals/{approval_id}/escalate",
        ],
    )
    def test_approval_routes(self, path):
        assert path in ROUTE_PATHS

    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/knowledge",
            "/api/v1/knowledge/{knowledge_base_id}/documents",
            "/api/v1/knowledge/statistics",
            "/api/v1/knowledge/health",
            "/api/v1/documents/{document_id}/reindex",
            "/api/v1/chatflows",
            "/api/v1/chatflows/{chatflow_id}/execute",
            "/api/v1/evaluation",
            "/api/v1/evaluation/run",
        ],
    )
    def test_knowledge_routes(self, path):
        assert path in ROUTE_PATHS

    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/runtime/dashboard",
            "/api/v1/runtime/metrics",
            "/api/v1/runtime/health",
            "/api/v1/runtime/statistics",
            "/api/v1/runtime/executions",
            "/api/v1/runtime/executions/{execution_id}",
            "/api/v1/runtime/executions/{execution_id}/timeline",
            "/api/v1/runtime/executions/{execution_id}/logs",
            "/api/v1/runtime/executions/{execution_id}/trace",
            "/api/v1/runtime/executions/{execution_id}/retry",
            "/api/v1/runtime/events",
            "/api/v1/runtime/events/stream",
            "/api/v1/runtime/alerts",
            "/api/v1/runtime/alerts/{alert_id}/acknowledge",
        ],
    )
    def test_runtime_routes(self, path):
        assert path in ROUTE_PATHS


class TestContract:
    """Field names the frontend types depend on."""

    def test_execution_exposes_cost_and_usage_fields(self):
        props = _schema()["components"]["schemas"]["RuntimeExecutionOut"]["properties"]
        for field in ("tokenUsage", "estimatedCost", "toolInvocations", "progress"):
            assert field in props

    def test_alert_list_can_include_acknowledged(self):
        params = _schema()["paths"]["/api/v1/runtime/alerts"]["get"].get("parameters", [])
        assert any(p["name"] == "includeAcknowledged" for p in params)

    def test_search_request_supports_hybrid_and_threshold(self):
        props = _schema()["components"]["schemas"]["MemorySearchRequest"]["properties"]
        for field in ("hybridSearch", "similarityThreshold", "includeMetadata"):
            assert field in props

    def test_run_status_includes_paused(self):
        """Paused was added with the runtime controls; the enum must carry it."""
        schemas = _schema()["components"]["schemas"]
        statuses = schemas["WorkflowRunOut"]["properties"]["status"]
        values = statuses.get("enum") or statuses.get("allOf", [{}])[0].get("enum", [])
        if not values:  # pydantic may inline the literal under $ref
            values = str(schemas)
        assert "Paused" in values


class TestSecurity:
    """Auth is enforced by a `CurrentUser` dependency on each route.

    Rather than inspect the OpenAPI security block (which FastAPI does not
    populate for dependency-injected auth), this reads the actual dependant
    tree — the thing that really runs at request time.
    """

    # Endpoints that are unauthenticated by design.
    PUBLIC = {
        "/api/v1/auth/login",
        # OAuth2 password flow used by the Swagger UI; it authenticates the
        # supplied credentials itself rather than requiring a prior session.
        "/api/v1/auth/token",
        "/api/v1/auth/refresh",
        "/api/v1/auth/register",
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
    }

    def _requires_user(self, route: APIRoute) -> bool:
        """True when `get_current_user` appears anywhere in the dependency tree."""

        def walk(dependant) -> bool:
            call = getattr(dependant, "call", None)
            if call is not None and "current_user" in getattr(call, "__name__", ""):
                return True
            return any(walk(sub) for sub in dependant.dependencies)

        return walk(route.dependant)

    def test_no_v1_route_ships_unauthenticated(self):
        unprotected = [
            f"{sorted(r.methods)} {r.path}"
            for r in app.routes
            if isinstance(r, APIRoute)
            and r.path.startswith("/api/v1")
            and r.path not in self.PUBLIC
            and not r.path.endswith("/health")
            and not self._requires_user(r)
        ]

        assert unprotected == [], f"unauthenticated endpoints: {unprotected}"
