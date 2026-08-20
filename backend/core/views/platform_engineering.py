"""AI Platform Engineering & DevOps endpoints (Sprint 17).

Everything lives under `/api/v1/platform-engineering/*` (not `/platform/*` —
that prefix already belongs to Sprint 6/7's MCP/marketplace/admin routes).
Same read/write split as every prior sprint: any signed-in user can read;
only an administrator can create, change, run, deploy, or generate.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response

from app.schemas.platform_engineering import PipelineRequest, PlatformEngineeringReportRequest
from app.services.ci_pipeline_service import ci_pipeline_service
from app.services.gitops_service import gitops_service
from app.services.kubernetes_service import kubernetes_service
from app.services.platform_dashboard_service import platform_dashboard_service
from app.services.platform_deployment_service import platform_deployment_service
from app.services.platform_report_service import platform_report_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class PlatformEngineeringView(ServiceView):
    """Read access for any signed-in user; the write routes add `IsAdmin`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminPlatformEngineeringView(PlatformEngineeringView):
    permission_classes = [IsAdmin]


def report_out(report) -> dict:
    return {
        "reportId": report.report_id,
        "title": report.title,
        "reportType": report.report_type,
        "generatedAt": report.generated_at,
        "generatedBy": report.generated_by,
        "summary": report.summary,
    }


# ==================================================================== Dashboard
class PlatformEngineeringDashboardView(PlatformEngineeringView):
    def get(self, request):
        return Response(platform_dashboard_service.dashboard(self.db))


# ==================================================================== Pipelines
class PipelineListView(PlatformEngineeringView):
    def get(self, request):
        return Response(
            {"pipelines": [ci_pipeline_service.to_out(p) for p in ci_pipeline_service.list(self.db)]}
        )

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        pipeline = ci_pipeline_service.create(self.db, parse(PipelineRequest, request), self.actor)
        return Response(ci_pipeline_service.to_out(pipeline), status=status.HTTP_201_CREATED)


class PipelineDetailView(AdminPlatformEngineeringView):
    def get(self, request, pipeline_id):
        return Response(ci_pipeline_service.to_out(ci_pipeline_service.get(self.db, pipeline_id)))

    def put(self, request, pipeline_id):
        pipeline = ci_pipeline_service.update(self.db, pipeline_id, parse(PipelineRequest, request))
        return Response(ci_pipeline_service.to_out(pipeline))

    patch = put

    def delete(self, request, pipeline_id):
        ci_pipeline_service.delete(self.db, pipeline_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PipelineRunView(AdminPlatformEngineeringView):
    def post(self, request, pipeline_id):
        pipeline = ci_pipeline_service.run(self.db, pipeline_id)
        return Response(ci_pipeline_service.to_out(pipeline))


class PipelineCancelView(AdminPlatformEngineeringView):
    def post(self, request, pipeline_id):
        pipeline = ci_pipeline_service.cancel(self.db, pipeline_id)
        return Response(ci_pipeline_service.to_out(pipeline))


# ======================================================================= GitOps
class GitRepositoryListView(PlatformEngineeringView):
    def get(self, request):
        return Response({"repositories": gitops_service.repositories(self.db)})


class GitRepositorySyncView(AdminPlatformEngineeringView):
    def post(self, request, repository_id):
        repos = gitops_service.sync(self.db)
        match = next((r for r in repos if r["repositoryId"] == repository_id), None)
        if not match:
            return Response({"detail": f"Repository '{repository_id}' was not found"}, status=404)
        return Response(match)


# =================================================================== Deployments
class DeploymentListView(PlatformEngineeringView):
    def get(self, request):
        return Response({"deployments": platform_deployment_service.deployments(self.db)})


class DeploymentDeployView(AdminPlatformEngineeringView):
    def post(self, request, deployment_id):
        return Response(platform_deployment_service.deploy(self.db, deployment_id))


class DeploymentRollbackView(AdminPlatformEngineeringView):
    def post(self, request, deployment_id):
        return Response(platform_deployment_service.rollback(self.db, deployment_id))


# ==================================================================== Kubernetes
class KubernetesClusterListView(PlatformEngineeringView):
    def get(self, request):
        return Response({"clusters": kubernetes_service.clusters(self.db)})


class KubernetesClusterRefreshView(AdminPlatformEngineeringView):
    def post(self, request, cluster_id):
        clusters = kubernetes_service.refresh(self.db)
        match = next((c for c in clusters if c["clusterId"] == cluster_id), None)
        if not match:
            return Response({"detail": f"Cluster '{cluster_id}' was not found"}, status=404)
        return Response(match)


# ======================================================================= Reports
class PlatformEngineeringReportListView(PlatformEngineeringView):
    def get(self, request):
        return Response({"reports": [report_out(r) for r in platform_report_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        payload = parse(PlatformEngineeringReportRequest, request)
        report = platform_report_service.generate(self.db, payload.reportType, self.actor)
        return Response(report_out(report), status=status.HTTP_201_CREATED)


class PlatformEngineeringReportDetailView(PlatformEngineeringView):
    def get(self, request, report_id):
        return Response(report_out(platform_report_service.get(self.db, report_id)))


def _forbidden() -> Response:
    return Response(
        {"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN
    )
