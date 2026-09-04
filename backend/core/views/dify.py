"""Embedded Dify AI Application Studio endpoints (Sprint 20).

Everything lives under `/api/v1/dify/*`. Read access (dashboard, apps,
executions, knowledge, models, governance status, audit log) is open to any
signed-in user; connecting, updating, deleting, publishing, disabling an
application, writing governance policy and rotating keys require the
administrator role — same convention as `marketplace.py` and `governance.py`.
Invoking an application and running a retrieval test are actions any signed-in
user takes on their own behalf.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response

from app.core.errors import HTTPException
from app.schemas.dify import (
    DifyAppConnectRequest,
    DifyAppUpdateRequest,
    DifyGovernanceConfigRequest,
    DifyInvokeRequest,
    DifyKnowledgeCreateRequest,
    DifyRetrievalRequest,
)
from app.services.dify_app_service import dify_app_service
from app.services.dify_execution_service import dify_execution_service
from app.services.dify_governance_service import dify_governance_service
from app.services.dify_knowledge_service import dify_knowledge_service
from app.services.integrations import dify_client
from app.services.model_registry_service import model_registry_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class DifyView(ServiceView):
    """Read access for any signed-in user; write routes add `IsAdmin` via
    `AdminDifyView`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminDifyView(DifyView):
    permission_classes = [IsAdmin]


def _forbidden() -> Response:
    return Response({"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN)


# ============================================================== Dashboard
class DifyDashboardView(DifyView):
    def get(self, request):
        return Response(dify_app_service.dashboard(self.db))


# ================================================================== Apps
class DifyAppListView(DifyView):
    def get(self, request):
        q = request.query_params.get("q")
        apps = dify_app_service.search(self.db, q) if q else dify_app_service.list(self.db)
        return Response({"apps": [dify_app_service.to_out(a) for a in apps], "total": len(apps), "page": 1, "pageSize": len(apps) or 25})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        app = dify_app_service.connect(self.db, parse(DifyAppConnectRequest, request), self.actor)
        return Response(dify_app_service.to_out(app), status=status.HTTP_201_CREATED)


class DifyAppDetailView(DifyView):
    def get(self, request, app_id):
        return Response(dify_app_service.to_out(dify_app_service.get(self.db, app_id)))

    def put(self, request, app_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        app = dify_app_service.update(self.db, app_id, parse(DifyAppUpdateRequest, request), self.actor)
        return Response(dify_app_service.to_out(app))

    patch = put

    def delete(self, request, app_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        dify_app_service.delete(self.db, app_id, self.actor)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DifyAppPublishView(AdminDifyView):
    def post(self, request, app_id):
        return Response(dify_app_service.to_out(dify_app_service.publish(self.db, app_id, self.actor)))


class DifyAppDisableView(AdminDifyView):
    def post(self, request, app_id):
        return Response(dify_app_service.to_out(dify_app_service.disable(self.db, app_id, self.actor)))


class DifyAppInvokeView(DifyView):
    def post(self, request, app_id):
        payload = parse(DifyInvokeRequest, request)
        return Response(dify_app_service.invoke(self.db, app_id, payload, self.actor))


class DifyAppGovernanceView(DifyView):
    def get(self, request, app_id):
        return Response(dify_governance_service.result(self.db, app_id))


class DifyAppGovernanceSubmitView(DifyView):
    def post(self, request, app_id):
        return Response(dify_governance_service.submit_for_review(self.db, app_id, self.actor))


# ============================================================== Workflows
class DifyWorkflowListView(DifyView):
    """Derived, read-only view of each workflow-mode application — Dify's
    public API has one workflow graph per app, not a separate catalog."""

    def get(self, request):
        app_id = request.query_params.get("appId")
        apps = [dify_app_service.get(self.db, app_id)] if app_id else dify_app_service.list(self.db)
        workflows = [
            {
                "workflowId": f"wf_{a.app_id}",
                "appId": a.app_id,
                "name": f"{a.name} Workflow",
                "description": a.description,
                "version": "1.0.0",
                "status": a.status,
                "published": a.status == "published",
                "nodeCount": 0,
                "triggerType": "api",
                "createdAt": a.created_at,
                "updatedAt": a.updated_at,
            }
            for a in apps
            if a.mode in ("workflow", "advanced-chat")
        ]
        return Response({"workflows": workflows, "total": len(workflows)})


# ============================================================== Executions
class DifyExecutionListView(DifyView):
    def get(self, request):
        params = request.query_params
        page = int(params.get("page", 1))
        page_size = int(params.get("pageSize", 50))
        app_id = params.get("appId")
        rows, total = dify_execution_service.list(self.db, page, page_size, app_id)
        return Response(
            {
                "executions": [dify_execution_service.to_out(self.db, r) for r in rows],
                "total": total,
                "page": page,
                "pageSize": page_size,
            }
        )


class DifyExecutionDetailView(DifyView):
    def get(self, request, execution_id):
        return Response(dify_execution_service.to_out(self.db, dify_execution_service.get(self.db, execution_id)))


class DifyExecutionStopView(DifyView):
    def post(self, request, execution_id):
        execution = dify_execution_service.stop(self.db, execution_id, self.actor)
        return Response(dify_execution_service.to_out(self.db, execution))


# ================================================================ Knowledge
class DifyKnowledgeListView(DifyView):
    def get(self, request):
        bases = dify_knowledge_service.list(self.db)
        return Response({"knowledgeBases": [dify_knowledge_service.to_out(k) for k in bases], "total": len(bases)})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        kb = dify_knowledge_service.create(self.db, parse(DifyKnowledgeCreateRequest, request), self.actor)
        return Response(dify_knowledge_service.to_out(kb), status=status.HTTP_201_CREATED)


class DifyKnowledgeDetailView(DifyView):
    def get(self, request, knowledge_id):
        return Response(dify_knowledge_service.to_out(dify_knowledge_service.get(self.db, knowledge_id)))

    def delete(self, request, knowledge_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        dify_knowledge_service.delete(self.db, knowledge_id, self.actor)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DifyKnowledgeDocumentListView(DifyView):
    def get(self, request, knowledge_id):
        docs = dify_knowledge_service.documents(self.db, knowledge_id)
        return Response({"documents": [dify_knowledge_service.document_to_out(d) for d in docs]})

    def post(self, request, knowledge_id):
        upload = request.FILES.get("file")
        if upload is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A file is required")
        doc = dify_knowledge_service.upload_document(
            self.db, knowledge_id, filename=upload.name or "untitled", content=upload.read(),
            mime_type=upload.content_type or "application/octet-stream", actor=self.actor,
        )
        return Response(dify_knowledge_service.document_to_out(doc), status=status.HTTP_201_CREATED)


class DifyKnowledgeDocumentDetailView(DifyView):
    def delete(self, request, knowledge_id, document_id):
        dify_knowledge_service.delete_document(self.db, knowledge_id, document_id, self.actor)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DifyKnowledgeRetrievalView(DifyView):
    def post(self, request, knowledge_id):
        results = dify_knowledge_service.test_retrieval(self.db, knowledge_id, parse(DifyRetrievalRequest, request))
        return Response({"results": results})


# ================================================================== Models
class DifyModelListView(DifyView):
    """Sourced from the platform's own Model Registry — see
    `app/schemas/dify.py::DifyModelOut`."""

    def get(self, request):
        models = [
            {
                "modelId": m.model_id,
                "provider": m.provider,
                "name": m.name,
                "type": m.type,
                "contextWindow": m.context_window,
                "enabled": True,
                "governed": True,
            }
            for m in model_registry_service.list(self.db)
        ]
        return Response({"models": models})


# =============================================================== Governance
class DifyGovernanceConfigView(DifyView):
    def get(self, request, app_id):
        return Response(dify_governance_service.to_out(dify_governance_service.get_config(self.db, app_id)))

    def put(self, request, app_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        config = dify_governance_service.save_config(self.db, app_id, parse(DifyGovernanceConfigRequest, request), self.actor)
        return Response(dify_governance_service.to_out(config))

    patch = put


class DifyGovernanceTestConnectionView(DifyView):
    def post(self, request, app_id):
        return Response(dify_governance_service.test_connection(self.db, app_id, self.actor))


class DifyGovernanceRotateKeyView(AdminDifyView):
    def post(self, request, app_id):
        api_key = (request.data or {}).get("apiKey", "")
        if not api_key:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A new API key is required")
        app = dify_governance_service.rotate_key(self.db, app_id, api_key, self.actor)
        return Response(dify_app_service.to_out(app))


class DifyGovernanceAuditView(DifyView):
    def get(self, request):
        app_id = request.query_params.get("appId")
        events = dify_governance_service.audit_log(self.db, app_id)
        return Response({"events": [dify_governance_service.audit_out(e) for e in events]})


# ================================================================== Search
class DifySearchView(DifyView):
    def get(self, request):
        query = request.query_params.get("q", "")
        apps = dify_app_service.search(self.db, query)
        return Response([dify_app_service.to_out(a) for a in apps])
