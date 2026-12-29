"""Embedded n8n Workflow Automation Studio endpoints (Sprint 21).

Everything lives under `/api/v1/n8n/*`. Read access (dashboard, workflows,
executions, credentials, projects, users, tags, webhooks, governance status,
audit log) is open to any signed-in user; connecting/updating the instance,
creating/updating/deleting/activating a workflow, writing governance policy
and rotating a credential require the administrator role — same convention
as `dify.py`. Running a workflow, testing the connection or a credential, and
invoking a workflow from another AgenticOS component are actions any
signed-in user (or an internal caller acting on a user's behalf) takes on
their own behalf.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response

from app.schemas.n8n import (
    N8nTemplateImportRequest,
    AgenticN8nInvocationRequest,
    N8nConnectionUpdateRequest,
    N8nCreateWorkflowRequest,
    N8nExecuteWorkflowRequest,
    N8nGovernancePolicyRequest,
    N8nUpdateWorkflowRequest,
)
from app.services.n8n_demo_service import n8n_demo_service
from app.services.n8n_credential_service import n8n_credential_service
from app.services.n8n_execution_service import n8n_execution_service
from app.services.n8n_governance_service import n8n_governance_service
from app.services.n8n_template_service import n8n_template_service
from app.services.n8n_workflow_service import n8n_workflow_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class N8nView(ServiceView):
    """Read access for any signed-in user; write routes add `IsAdmin` via
    `AdminN8nView`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminN8nView(N8nView):
    permission_classes = [IsAdmin]


def _forbidden() -> Response:
    return Response({"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN)


# ============================================================== Dashboard
class N8nDashboardView(N8nView):
    def get(self, request):
        return Response(n8n_workflow_service.dashboard(self.db))


class N8nHealthView(N8nView):
    def get(self, request):
        return Response(n8n_workflow_service.health(self.db))


class N8nSearchView(N8nView):
    def get(self, request):
        return Response(n8n_workflow_service.search(self.db, request.query_params.get("q", "")))


# ============================================================== Connection
class N8nConnectionView(N8nView):
    def get(self, request):
        return Response(n8n_workflow_service.instance_out(n8n_workflow_service.get_connection(self.db)))

    def put(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        conn = n8n_workflow_service.update_connection(self.db, parse(N8nConnectionUpdateRequest, request), self.actor)
        return Response(n8n_workflow_service.instance_out(conn))

    patch = put


class N8nConnectionTestView(N8nView):
    def post(self, request):
        return Response(n8n_workflow_service.test_connection(self.db, self.actor))


# ============================================================== Workflows
class N8nWorkflowListView(N8nView):
    def get(self, request):
        params = request.query_params
        workflows = n8n_workflow_service.list_workflows(
            self.db,
            search=params.get("search", ""),
            status_filter=params.get("status", ""),
            active=(params.get("active") == "true") if "active" in params else None,
        )
        return Response({"workflows": workflows, "total": len(workflows)})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        workflow = n8n_workflow_service.create_workflow(self.db, parse(N8nCreateWorkflowRequest, request), self.actor)
        return Response(workflow, status=status.HTTP_201_CREATED)


class N8nWorkflowDetailView(N8nView):
    def get(self, request, workflow_id):
        return Response(n8n_workflow_service.get_workflow(self.db, workflow_id))

    def put(self, request, workflow_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        workflow = n8n_workflow_service.update_workflow(self.db, workflow_id, parse(N8nUpdateWorkflowRequest, request), self.actor)
        return Response(workflow)

    patch = put

    def delete(self, request, workflow_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        n8n_workflow_service.delete_workflow(self.db, workflow_id, self.actor)
        return Response(status=status.HTTP_204_NO_CONTENT)


class N8nWorkflowActivateView(AdminN8nView):
    def post(self, request, workflow_id):
        return Response(n8n_workflow_service.set_active(self.db, workflow_id, True, self.actor))


class N8nWorkflowDeactivateView(AdminN8nView):
    def post(self, request, workflow_id):
        return Response(n8n_workflow_service.set_active(self.db, workflow_id, False, self.actor))


# ============================================================== Executions
class N8nExecutionListView(N8nView):
    def get(self, request):
        params = request.query_params
        executions = n8n_execution_service.list_executions(
            self.db, workflow_id=params.get("workflowId", ""), exec_status=params.get("status", ""),
            limit=int(params.get("limit", 100)),
        )
        return Response({"executions": executions, "total": len(executions)})

    def post(self, request):
        result = n8n_execution_service.execute(self.db, parse(N8nExecuteWorkflowRequest, request), self.actor)
        return Response(result, status=status.HTTP_202_ACCEPTED)


class N8nExecutionDetailView(N8nView):
    def get(self, request, execution_id):
        return Response(n8n_execution_service.get_execution(self.db, execution_id))


class N8nExecutionRetryView(N8nView):
    def post(self, request, execution_id):
        return Response(n8n_execution_service.retry(self.db, execution_id, self.actor))


class N8nExecutionCancelView(N8nView):
    def post(self, request, execution_id):
        return Response(n8n_execution_service.cancel(self.db, execution_id, self.actor))


# ============================================================== Credentials
class N8nCredentialListView(N8nView):
    def get(self, request):
        credentials = n8n_credential_service.list_credentials(self.db)
        return Response({"credentials": credentials, "total": len(credentials)})


class N8nCredentialDetailView(N8nView):
    def get(self, request, credential_id):
        return Response(n8n_credential_service.get_credential(self.db, credential_id))


class N8nCredentialTestView(N8nView):
    def post(self, request, credential_id):
        return Response(n8n_credential_service.test_credential(self.db, credential_id, self.actor))


class N8nCredentialRotateView(AdminN8nView):
    def post(self, request, credential_id):
        return Response(n8n_credential_service.rotate_credential(self.db, credential_id, self.actor))


# ================================================================ Catalog
class N8nProjectListView(N8nView):
    def get(self, request):
        return Response({"projects": n8n_workflow_service.projects(self.db)})


class N8nUserListView(N8nView):
    def get(self, request):
        return Response({"users": n8n_workflow_service.users(self.db)})


class N8nTagListView(N8nView):
    def get(self, request):
        return Response({"tags": n8n_workflow_service.tags(self.db)})


class N8nWebhookListView(N8nView):
    def get(self, request):
        return Response({"webhooks": n8n_workflow_service.webhooks(self.db, request.query_params.get("workflowId", ""))})


# =============================================================== Governance
class N8nGovernanceView(N8nView):
    def get(self, request):
        return Response(n8n_governance_service.to_out(n8n_governance_service.get_config(self.db)))

    def put(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        config = n8n_governance_service.save_config(self.db, parse(N8nGovernancePolicyRequest, request), self.actor)
        return Response(n8n_governance_service.to_out(config))

    patch = put


class N8nGovernanceAuditView(N8nView):
    def get(self, request):
        events = n8n_governance_service.audit_log(self.db, limit=int(request.query_params.get("limit", 100)))
        return Response({"events": [n8n_governance_service.audit_out(e) for e in events]})


# ============================================================ Cross-engine
class N8nAgenticInvokeView(N8nView):
    """The AgenticOS→n8n half of the Dify↔AgenticOS↔n8n loop — a Dify agent,
    the runtime engine or a system job invokes an n8n workflow through this
    endpoint rather than calling n8n directly."""

    def post(self, request):
        result = n8n_execution_service.invoke(self.db, parse(AgenticN8nInvocationRequest, request), self.actor)
        return Response(result, status=status.HTTP_202_ACCEPTED)


# ======================================================= Template library
class N8nTemplateListView(N8nView):
    """Sales & Marketing template catalogue — read-only, any signed-in user."""

    def get(self, request):
        qp = request.query_params
        ai = qp.get("ai")

        def _int(key: str, default: int) -> int:
            try:
                return int(qp.get(key, default))
            except (TypeError, ValueError):
                return default

        return Response(
            n8n_template_service.list_templates(
                q=qp.get("q", ""),
                category=qp.get("category", ""),
                tag=qp.get("tag", ""),
                integration=qp.get("integration", ""),
                ai=None if ai in (None, "") else ai.lower() in ("1", "true", "yes"),
                limit=_int("limit", 24),
                offset=_int("offset", 0),
            )
        )


class N8nTemplateFacetsView(N8nView):
    def get(self, request):
        return Response(n8n_template_service.facets())


class N8nTemplateDetailView(N8nView):
    def get(self, request, template_id):
        return Response(n8n_template_service.get_template(template_id))


class N8nTemplateImportView(AdminN8nView):
    """Copies a template into the connected n8n as an inactive workflow."""

    def post(self, request, template_id):
        body = parse(N8nTemplateImportRequest, request)
        result = n8n_template_service.import_template(self.db, template_id, self.actor, body.name)
        return Response(result, status=status.HTTP_201_CREATED)


# ============================================================== One-click demos
class N8nDemoListView(N8nView):
    def get(self, request):
        return Response(n8n_demo_service.list_demos())


class N8nDemoRunView(N8nView):
    """Runs one showcase workflow through its live n8n webhook."""

    def post(self, request, slug):
        data = request.data if isinstance(request.data, dict) else {}
        return Response(n8n_demo_service.run(self.db, slug, data.get("inputs") or {}, data.get("sessionId")))
