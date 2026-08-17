"""LLMOps & AI Model Lifecycle endpoints (Sprint 8).

Everything lives under `/api/v1/llmops/*`, matching the paths
`frontend/services/llmops.ts` calls. Same read/write split as Sprint 7's
Integration Hub: any signed-in user can read the registry, deployments,
experiments, datasets, prompts and evaluations; only an administrator can
register a model, deploy it, delete it, or otherwise change what the platform
serves.
"""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from sqlalchemy import func, select

from app.models.llmops import AIModel, Dataset, EvaluationRun, Experiment, ModelDeployment, PromptTemplate
from app.schemas.llmops import (
    AIModelRequest,
    DatasetRequest,
    EvaluationRunRequest,
    ExperimentRequest,
    ModelDeploymentRequest,
    PromptTemplateRequest,
    PromptVersionRequest,
)
from app.services.dataset_service import dataset_service
from app.services.deployment_service import deployment_service
from app.services.evaluation_service import evaluation_service
from app.services.experiment_service import experiment_service
from app.services.infrastructure_service import infrastructure_service
from app.services.model_registry_service import model_registry_service
from app.services.prompt_service import prompt_service
from core.api import parse
from core.db import ServiceView
from core.permissions import IsAdmin


class LLMOpsView(ServiceView):
    """Read access for any signed-in user; the write routes add `IsAdmin`."""

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system") or "system"


class AdminLLMOpsView(LLMOpsView):
    permission_classes = [IsAdmin]


def _model_names(db) -> dict[str, str]:
    return {m.model_id: m.name for m in db.scalars(select(AIModel))}


# ==================================================================== Dashboard
class LLMOpsDashboardView(LLMOpsView):
    def get(self, request):
        db = self.db
        return Response(
            {
                "registeredModels": db.scalar(select(func.count(AIModel.id))) or 0,
                "activeDeployments": db.scalar(
                    select(func.count(ModelDeployment.id)).where(
                        ModelDeployment.status == "Running"
                    )
                )
                or 0,
                "runningExperiments": db.scalar(
                    select(func.count(Experiment.id)).where(Experiment.status == "Running")
                )
                or 0,
                "datasets": db.scalar(select(func.count(Dataset.id))) or 0,
                "promptTemplates": db.scalar(select(func.count(PromptTemplate.id))) or 0,
                "evaluations": db.scalar(select(func.count(EvaluationRun.id))) or 0,
            }
        )


# ======================================================================= Models
class ModelListView(LLMOpsView):
    def get(self, request):
        models = [model_registry_service.to_out(m) for m in model_registry_service.list(self.db)]
        return Response({"models": models})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        model = model_registry_service.register(self.db, parse(AIModelRequest, request), self.actor)
        return Response(model_registry_service.to_out(model), status=status.HTTP_201_CREATED)


class ModelDetailView(AdminLLMOpsView):
    def put(self, request, model_id):
        model = model_registry_service.update(self.db, model_id, parse(AIModelRequest, request))
        return Response(model_registry_service.to_out(model))

    patch = put

    def delete(self, request, model_id):
        model_registry_service.delete(self.db, model_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ================================================================= Deployments
class DeploymentListView(LLMOpsView):
    def get(self, request):
        names = _model_names(self.db)
        deployments = [
            deployment_service.to_out(d, names.get(d.model_id, d.model_id))
            for d in deployment_service.list(self.db)
        ]
        return Response({"deployments": deployments})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        deployment = deployment_service.deploy(
            self.db, parse(ModelDeploymentRequest, request), self.actor
        )
        names = _model_names(self.db)
        return Response(
            deployment_service.to_out(deployment, names.get(deployment.model_id, "")),
            status=status.HTTP_201_CREATED,
        )


class DeploymentDetailView(AdminLLMOpsView):
    def put(self, request, deployment_id):
        deployment = deployment_service.update(
            self.db, deployment_id, parse(ModelDeploymentRequest, request)
        )
        names = _model_names(self.db)
        return Response(deployment_service.to_out(deployment, names.get(deployment.model_id, "")))

    patch = put

    def delete(self, request, deployment_id):
        deployment_service.delete(self.db, deployment_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DeploymentStopView(AdminLLMOpsView):
    def post(self, request, deployment_id):
        deployment = deployment_service.stop(self.db, deployment_id)
        return Response(deployment_service.to_out(deployment))


class DeploymentRestartView(AdminLLMOpsView):
    def post(self, request, deployment_id):
        deployment = deployment_service.restart(self.db, deployment_id)
        return Response(deployment_service.to_out(deployment))


# ================================================================= Experiments
class ExperimentListView(LLMOpsView):
    def get(self, request):
        experiments = [experiment_service.to_out(e) for e in experiment_service.list(self.db)]
        return Response({"experiments": experiments})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        experiment = experiment_service.create(
            self.db, parse(ExperimentRequest, request), self.actor
        )
        return Response(experiment_service.to_out(experiment), status=status.HTTP_201_CREATED)


class ExperimentStopView(AdminLLMOpsView):
    def post(self, request, experiment_id):
        experiment = experiment_service.stop(self.db, experiment_id)
        return Response(experiment_service.to_out(experiment))


# ==================================================================== Datasets
class DatasetListView(LLMOpsView):
    def get(self, request):
        datasets = [dataset_service.to_out(d) for d in dataset_service.list(self.db)]
        return Response({"datasets": datasets})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        dataset = dataset_service.upload(self.db, parse(DatasetRequest, request), self.actor)
        return Response(dataset_service.to_out(dataset), status=status.HTTP_201_CREATED)


class DatasetDetailView(AdminLLMOpsView):
    def put(self, request, dataset_id):
        dataset = dataset_service.update(self.db, dataset_id, parse(DatasetRequest, request))
        return Response(dataset_service.to_out(dataset))

    patch = put

    def delete(self, request, dataset_id):
        dataset_service.delete(self.db, dataset_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ===================================================================== Prompts
class PromptTemplateListView(LLMOpsView):
    def get(self, request):
        templates = [prompt_service.to_out(t) for t in prompt_service.list_templates(self.db)]
        return Response({"templates": templates})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        template = prompt_service.create_template(
            self.db, parse(PromptTemplateRequest, request), self.actor
        )
        return Response(prompt_service.to_out(template), status=status.HTTP_201_CREATED)


class PromptVersionListView(LLMOpsView):
    def get(self, request, template_id):
        versions = [
            prompt_service.version_out(v) for v in prompt_service.list_versions(self.db, template_id)
        ]
        return Response({"versions": versions})

    def post(self, request, template_id):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        version = prompt_service.create_version(
            self.db, template_id, parse(PromptVersionRequest, request), self.actor
        )
        return Response(prompt_service.version_out(version), status=status.HTTP_201_CREATED)


# ================================================================== Evaluation
class EvaluationListView(LLMOpsView):
    def get(self, request):
        names = _model_names(self.db)
        evaluations = [
            evaluation_service.to_out(e, names.get(e.model_id, e.model_id))
            for e in evaluation_service.list(self.db)
        ]
        return Response({"evaluations": evaluations})

    def post(self, request):
        if not IsAdmin().has_permission(request, self):
            return _forbidden()
        evaluation = evaluation_service.run(
            self.db, parse(EvaluationRunRequest, request), self.actor
        )
        names = _model_names(self.db)
        return Response(
            evaluation_service.to_out(evaluation, names.get(evaluation.model_id, "")),
            status=status.HTTP_201_CREATED,
        )


class BenchmarkListView(LLMOpsView):
    def get(self, request):
        return Response({"benchmarks": evaluation_service.benchmarks(self.db)})


# ============================================================== Infrastructure
class GPUResourceListView(LLMOpsView):
    def get(self, request):
        resources = [infrastructure_service.to_out(g) for g in infrastructure_service.list(self.db)]
        return Response({"resources": resources})


def _forbidden() -> Response:
    return Response(
        {"detail": "Administrator role required."}, status=status.HTTP_403_FORBIDDEN
    )
