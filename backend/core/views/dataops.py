"""AI DataOps & Enterprise Data Platform endpoints (Sprint 15).

Everything lives under `/api/v1/dataops/*`, matching the paths
`frontend/services/dataops.ts` calls. Same read/write split as every prior
sprint: any signed-in user can read; only an administrator can create,
change, delete, run, or generate.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response

from app.models.dataops import DataAsset, DataPipeline, SemanticObject
from app.schemas.dataops import (
    DataAssetRequest,
    DataOpsReportRequest,
    DataPipelineRequest,
    SemanticObjectRequest,
)
from app.services.catalog_service import catalog_service
from app.services.dataops_dashboard_service import dataops_dashboard_service
from app.services.dataops_report_service import dataops_report_service
from app.services.dataops_search_service import dataops_search_service
from app.services.embedding_service import embedding_service
from app.services.lineage_service import lineage_service
from app.services.pipeline_service import pipeline_service
from app.services.quality_service import quality_service
from app.services.semantic_service import semantic_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class DataOpsView(ServiceView):
    """Read access for any signed-in user; the write routes add `IsAdmin`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminDataOpsView(DataOpsView):
    permission_classes = [IsAdmin]


def asset_out(asset: DataAsset) -> dict:
    return {
        "assetId": asset.asset_id,
        "name": asset.name,
        "description": asset.description,
        "assetType": asset.asset_type,
        "owner": asset.owner,
        "sourceSystem": asset.source_system,
        "classification": asset.classification,
        "tags": asset.tags or [],
        "linkedKnowledgeBaseId": asset.linked_knowledge_base_id,
        "createdAt": asset.created_at,
        "updatedAt": asset.updated_at,
    }


def pipeline_out(pipeline: DataPipeline) -> dict:
    return {
        "pipelineId": pipeline.pipeline_id,
        "name": pipeline.name,
        "type": pipeline.type,
        "owner": pipeline.owner,
        "status": pipeline.status,
        "schedule": pipeline.schedule,
        "source": pipeline.source,
        "destination": pipeline.destination,
        "lastRun": pipeline.last_run,
        "nextRun": pipeline.next_run,
        "runCount": pipeline.run_count,
    }


def semantic_out(obj: SemanticObject) -> dict:
    return {
        "objectId": obj.object_id,
        "name": obj.name,
        "description": obj.description,
        "objectType": obj.object_type,
        "owner": obj.owner,
    }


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
class DataOpsDashboardView(DataOpsView):
    def get(self, request):
        return Response(dataops_dashboard_service.dashboard(self.db))


# ======================================================================= Assets
class DataAssetListView(DataOpsView):
    def get(self, request):
        return Response({"assets": [asset_out(a) for a in catalog_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        asset = catalog_service.create(self.db, parse(DataAssetRequest, request), self.actor)
        return Response(asset_out(asset), status=status.HTTP_201_CREATED)


class DataAssetDetailView(AdminDataOpsView):
    def put(self, request, asset_id):
        asset = catalog_service.update(self.db, asset_id, parse(DataAssetRequest, request))
        return Response(asset_out(asset))

    patch = put

    def delete(self, request, asset_id):
        catalog_service.delete(self.db, asset_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ===================================================================== Pipelines
class PipelineListView(DataOpsView):
    def get(self, request):
        return Response({"pipelines": [pipeline_out(p) for p in pipeline_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        pipeline = pipeline_service.create(self.db, parse(DataPipelineRequest, request), self.actor)
        return Response(pipeline_out(pipeline), status=status.HTTP_201_CREATED)


class PipelineDetailView(AdminDataOpsView):
    def put(self, request, pipeline_id):
        pipeline = pipeline_service.update(self.db, pipeline_id, parse(DataPipelineRequest, request))
        return Response(pipeline_out(pipeline))

    patch = put

    def delete(self, request, pipeline_id):
        pipeline_service.delete(self.db, pipeline_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PipelineRunView(AdminDataOpsView):
    def post(self, request, pipeline_id):
        pipeline = pipeline_service.run(self.db, pipeline_id)
        return Response(pipeline_out(pipeline))


# ================================================================= Data Quality
class QualityMetricsView(DataOpsView):
    def get(self, request):
        return Response({"metrics": quality_service.metrics(self.db)})


# ===================================================================== Lineage
class LineageView(DataOpsView):
    def get(self, request):
        return Response({"lineage": lineage_service.all(self.db)})


# ==================================================================== Semantic
class SemanticObjectListView(DataOpsView):
    def get(self, request):
        return Response({"semanticObjects": [semantic_out(o) for o in semantic_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        obj = semantic_service.create(self.db, parse(SemanticObjectRequest, request), self.actor)
        return Response(semantic_out(obj), status=status.HTTP_201_CREATED)


class SemanticObjectDetailView(AdminDataOpsView):
    def put(self, request, object_id):
        obj = semantic_service.update(self.db, object_id, parse(SemanticObjectRequest, request))
        return Response(semantic_out(obj))

    patch = put

    def delete(self, request, object_id):
        semantic_service.delete(self.db, object_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ================================================================ Vectorization
class VectorizationListView(DataOpsView):
    def get(self, request):
        return Response({"jobs": embedding_service.jobs(self.db)})


class VectorizationRunView(AdminDataOpsView):
    def post(self, request, job_id):
        return Response(embedding_service.run(self.db, job_id))


# ======================================================================= Reports
class DataOpsReportListView(DataOpsView):
    def get(self, request):
        return Response({"reports": [report_out(r) for r in dataops_report_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        payload = parse(DataOpsReportRequest, request)
        report = dataops_report_service.generate(self.db, payload.reportType, self.actor)
        return Response(report_out(report), status=status.HTTP_201_CREATED)


class DataOpsReportDetailView(DataOpsView):
    def get(self, request, report_id):
        return Response(report_out(dataops_report_service.get(self.db, report_id)))


class DataOpsReportExportView(DataOpsView):
    def get(self, request, report_id):
        return Response(report_out(dataops_report_service.get(self.db, report_id)))


# ========================================================================= Search
class DataOpsSearchView(DataOpsView):
    def get(self, request):
        query = request.query_params.get("q", "")
        return Response({"results": dataops_search_service.search(self.db, query)})


def _forbidden() -> Response:
    return Response(
        {"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN
    )
