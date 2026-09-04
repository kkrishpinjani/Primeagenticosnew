"""DSPy pillar endpoints (Sprint 23): program/signature/dataset CRUD, real
execution/evaluation/optimization against the `.venv-dspy` sidecar, plus
dashboard, insights, engine status and the durable event log — same shape as
`core/views/crewai.py`, but CRUD-heavy because nothing pre-existing models a
DSPy program the way `/crew`/`/agents` already modelled crews and agents.
"""

from rest_framework import status
from rest_framework.response import Response

from app.schemas.dspy import DspyDatasetIn, DspyEvaluateRequest, DspyExecuteRequest, DspyOptimizeRequest, DspyProgramIn
from app.services.dspy_dashboard_service import dspy_dashboard_service
from app.services.dspy_engine import dspy_engine
from app.services.dspy_service import dspy_service
from core.api import parse
from core.db import ServiceView


class DspyDashboardView(ServiceView):
    def get(self, request):
        return Response(dspy_dashboard_service.dashboard(self.db).model_dump(mode="json"))


class DspyEngineStatusView(ServiceView):
    def get(self, request):
        return Response(dspy_dashboard_service.engine_status().model_dump(mode="json"))


class DspyInsightsView(ServiceView):
    def get(self, request):
        return Response(dspy_dashboard_service.insights(self.db).model_dump(mode="json"))


class DspyLogsView(ServiceView):
    def get(self, request):
        params = request.query_params
        before_id = params.get("beforeId")
        limit = int(params.get("limit", 100))
        result = dspy_dashboard_service.logs(self.db, int(before_id) if before_id else None, limit)
        return Response(result.model_dump(mode="json"))


# ------------------------------------------------------------------ Programs
class DspyProgramListView(ServiceView):
    def get(self, request):
        programs = [dspy_service.program_out(p).model_dump(mode="json") for p in dspy_service.list_programs(self.db)]
        return Response({"programs": programs})

    def post(self, request):
        program = dspy_service.create(self.db, parse(DspyProgramIn, request))
        return Response(dspy_service.program_out(program).model_dump(mode="json"), status=status.HTTP_201_CREATED)


class DspyProgramDetailView(ServiceView):
    def get(self, request, program_id):
        program = dspy_service.get(self.db, program_id)
        return Response(dspy_service.program_out(program).model_dump(mode="json"))

    def put(self, request, program_id):
        program = dspy_service.update(self.db, program_id, parse(DspyProgramIn, request))
        return Response(dspy_service.program_out(program).model_dump(mode="json"))

    def delete(self, request, program_id):
        dspy_service.delete(self.db, program_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DspyProgramExecuteView(ServiceView):
    def post(self, request, program_id):
        program = dspy_service.get(self.db, program_id)
        body = parse(DspyExecuteRequest, request)
        execution = dspy_engine.execute(self.db, program, body.inputs)
        return Response(dspy_engine.execution_out(execution).model_dump(mode="json"))


class DspyProgramExecutionsView(ServiceView):
    def get(self, request, program_id):
        program = dspy_service.get(self.db, program_id)
        executions = [dspy_engine.execution_out(e).model_dump(mode="json") for e in program.executions_log]
        return Response({"executions": executions, "total": len(executions)})


class DspyProgramEvaluateView(ServiceView):
    def post(self, request, program_id):
        program = dspy_service.get(self.db, program_id)
        body = parse(DspyEvaluateRequest, request)
        dataset = dspy_service.get_dataset(self.db, body.datasetId)
        run = dspy_engine.evaluate(self.db, program, dataset, body.metric)
        return Response(dspy_engine.evaluation_out(run).model_dump(mode="json"))


class DspyProgramEvaluationsView(ServiceView):
    def get(self, request, program_id):
        program = dspy_service.get(self.db, program_id)
        runs = [dspy_engine.evaluation_out(r).model_dump(mode="json") for r in program.evaluation_runs]
        return Response({"runs": runs})


class DspyProgramOptimizeView(ServiceView):
    def post(self, request, program_id):
        program = dspy_service.get(self.db, program_id)
        body = parse(DspyOptimizeRequest, request)
        dataset = dspy_service.get_dataset(self.db, body.datasetId)
        run = dspy_engine.optimize(self.db, program, dataset, body.optimizer, body.metric, body.maxDemos)
        return Response(dspy_engine.optimization_out(run).model_dump(mode="json"))


class DspyProgramOptimizationsView(ServiceView):
    def get(self, request, program_id):
        program = dspy_service.get(self.db, program_id)
        runs = [dspy_engine.optimization_out(r).model_dump(mode="json") for r in program.optimization_runs]
        return Response({"runs": runs})


# ------------------------------------------------------------- Global traces
class DspyExecutionListView(ServiceView):
    def get(self, request):
        from sqlalchemy import select

        from app.models.dspy import DspyExecution

        params = request.query_params
        page = max(int(params.get("page", 1)), 1)
        page_size = int(params.get("pageSize", 50))
        rows = list(self.db.scalars(select(DspyExecution).order_by(DspyExecution.created_at.desc())))
        total = len(rows)
        start = (page - 1) * page_size
        page_rows = rows[start : start + page_size]
        executions = [dspy_engine.execution_out(e).model_dump(mode="json") for e in page_rows]
        return Response({"executions": executions, "total": total})


# ------------------------------------------------------------------ Datasets
class DspyDatasetListView(ServiceView):
    def get(self, request):
        datasets = [dspy_service.dataset_out(d).model_dump(mode="json") for d in dspy_service.list_datasets(self.db)]
        return Response({"datasets": datasets})

    def post(self, request):
        dataset = dspy_service.create_dataset(self.db, parse(DspyDatasetIn, request))
        return Response(dspy_service.dataset_out(dataset).model_dump(mode="json"), status=status.HTTP_201_CREATED)


class DspyDatasetDetailView(ServiceView):
    def get(self, request, dataset_id):
        dataset = dspy_service.get_dataset(self.db, dataset_id)
        return Response(dspy_service.dataset_out(dataset).model_dump(mode="json"))

    def put(self, request, dataset_id):
        dataset = dspy_service.update_dataset(self.db, dataset_id, parse(DspyDatasetIn, request))
        return Response(dspy_service.dataset_out(dataset).model_dump(mode="json"))

    def delete(self, request, dataset_id):
        dspy_service.delete_dataset(self.db, dataset_id)
        return Response(status=status.HTTP_204_NO_CONTENT)
