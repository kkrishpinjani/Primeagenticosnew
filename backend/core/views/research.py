"""AI Experimentation & Research Studio endpoints (Sprint 18).

Everything lives under `/api/v1/research/*` (not `/experiments/*` — that
name is heavily overloaded already by Sprint 8's `llmops/experiments` and
Sprint 11's `eval-center/experiments`). Same read/write split as every
prior sprint: any signed-in user can read; only an administrator can
create, change, run, or generate.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response

from app.schemas.research import (
    ABTestRequest,
    ExperimentReportRequest,
    ExperimentRequest,
    HyperparameterTrialRequest,
)
from app.services.ab_testing_service import ab_testing_service
from app.services.dataset_version_service import dataset_version_service
from app.services.hyperparameter_service import hyperparameter_service
from app.services.prompt_experiment_service import prompt_experiment_service
from app.services.research_dashboard_service import research_dashboard_service
from app.services.research_experiment_service import research_experiment_service
from app.services.research_report_service import research_report_service
from app.services.research_run_service import research_run_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class ResearchView(ServiceView):
    """Read access for any signed-in user; the write routes add `IsAdmin`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminResearchView(ResearchView):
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
class ResearchDashboardView(ResearchView):
    def get(self, request):
        return Response(research_dashboard_service.dashboard(self.db))


# ================================================================== Experiments
class ExperimentListView(ResearchView):
    def get(self, request):
        return Response(
            {"experiments": [research_experiment_service.to_out(e) for e in research_experiment_service.list(self.db)]}
        )

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        experiment = research_experiment_service.create(self.db, parse(ExperimentRequest, request), self.actor)
        return Response(research_experiment_service.to_out(experiment), status=status.HTTP_201_CREATED)


class ExperimentDetailView(AdminResearchView):
    def get(self, request, experiment_id):
        return Response(research_experiment_service.to_out(research_experiment_service.get(self.db, experiment_id)))

    def put(self, request, experiment_id):
        experiment = research_experiment_service.update(self.db, experiment_id, parse(ExperimentRequest, request))
        return Response(research_experiment_service.to_out(experiment))

    patch = put

    def delete(self, request, experiment_id):
        research_experiment_service.delete(self.db, experiment_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ExperimentRunView(AdminResearchView):
    def post(self, request, experiment_id):
        run = research_run_service.run(self.db, experiment_id)
        return Response(research_run_service.to_out(run))


class ExperimentArchiveView(AdminResearchView):
    def post(self, request, experiment_id):
        experiment = research_experiment_service.archive(self.db, experiment_id)
        return Response(research_experiment_service.to_out(experiment))


# ======================================================================== Runs
class ExperimentRunListView(ResearchView):
    def get(self, request):
        experiment_id = request.query_params.get("experimentId")
        return Response(
            {"runs": [research_run_service.to_out(r) for r in research_run_service.list(self.db, experiment_id)]}
        )


# =============================================================== Hyperparameter
class HyperparameterTrialListView(ResearchView):
    def get(self, request):
        return Response({"trials": hyperparameter_service.list_out(self.db)})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        trial = hyperparameter_service.create(self.db, parse(HyperparameterTrialRequest, request), self.actor)
        best = {trial.experiment_id: trial.objective_value}
        return Response(hyperparameter_service.to_out(trial, best), status=status.HTTP_201_CREATED)


# =================================================================== Prompt Variants
class PromptVariantListView(ResearchView):
    def get(self, request):
        return Response({"prompts": prompt_experiment_service.variants(self.db)})


# =================================================================== Dataset Versions
class DatasetVersionListView(ResearchView):
    def get(self, request):
        return Response({"datasets": dataset_version_service.versions(self.db)})


# =========================================================================== A/B Tests
class ABTestListView(ResearchView):
    def get(self, request):
        return Response({"tests": [ab_testing_service.to_out(t) for t in ab_testing_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        test = ab_testing_service.create(self.db, parse(ABTestRequest, request), self.actor)
        return Response(ab_testing_service.to_out(test), status=status.HTTP_201_CREATED)


class ABTestRunView(AdminResearchView):
    def post(self, request, test_id):
        test = ab_testing_service.run(self.db, test_id)
        return Response(ab_testing_service.to_out(test))


# ======================================================================= Reports
class ExperimentReportListView(ResearchView):
    def get(self, request):
        return Response({"reports": [report_out(r) for r in research_report_service.list(self.db)]})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        payload = parse(ExperimentReportRequest, request)
        report = research_report_service.generate(self.db, payload.reportType, self.actor)
        return Response(report_out(report), status=status.HTTP_201_CREATED)


class ExperimentReportDetailView(ResearchView):
    def get(self, request, report_id):
        return Response(report_out(research_report_service.get(self.db, report_id)))


def _forbidden() -> Response:
    return Response(
        {"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN
    )
