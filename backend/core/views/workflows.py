"""Workflow Studio endpoints. Ported from `app/api/v1/workflows.py`."""

from rest_framework import status
from rest_framework.response import Response

from app.schemas.workflow import (
    ExecuteWorkflowRequest,
    RunControlRequest,
    WorkflowCreate,
    WorkflowOut,
    WorkflowRunOut,
    WorkflowUpdate,
)
from app.services.workflow_executor import workflow_executor
from app.worker import dispatch_workflow, task_status
from core.api import dump, dump_many, parse
from core.db import ServiceView


def _run_out(run) -> dict:
    return WorkflowRunOut(**workflow_executor.to_out(run)).model_dump(mode="json")


class WorkflowListView(ServiceView):
    def get(self, request):
        return Response(
            {"workflows": dump_many(WorkflowOut, workflow_executor.list_workflows(self.db))}
        )

    def post(self, request):
        wf = workflow_executor.create(self.db, parse(WorkflowCreate, request))
        return Response(dump(WorkflowOut, wf), status=status.HTTP_201_CREATED)


class WorkflowStatisticsView(ServiceView):
    def get(self, request):
        return Response(workflow_executor.statistics(self.db))


class WorkflowHealthView(ServiceView):
    def get(self, request):
        return Response(workflow_executor.health(self.db))


class WorkflowAllRunsView(ServiceView):
    def get(self, request):
        return Response({"runs": [_run_out(r) for r in workflow_executor.runs(self.db)]})


class WorkflowRunDetailView(ServiceView):
    def get(self, request, run_id):
        return Response(_run_out(workflow_executor.get_run(self.db, run_id)))


class WorkflowRunPauseView(ServiceView):
    def post(self, request, run_id):
        note = parse(RunControlRequest, request).note if request.data else ""
        return Response(_run_out(workflow_executor.pause(self.db, run_id, note)))


class WorkflowRunResumeView(ServiceView):
    def post(self, request, run_id):
        return Response(_run_out(workflow_executor.resume_paused(self.db, run_id)))


class WorkflowRunCancelView(ServiceView):
    def post(self, request, run_id):
        note = parse(RunControlRequest, request).note if request.data else ""
        return Response(_run_out(workflow_executor.cancel(self.db, run_id, note)))


class WorkflowTaskStatusView(ServiceView):
    def get(self, request, task_id):
        return Response(task_status(task_id))


class WorkflowDetailView(ServiceView):
    def get(self, request, workflow_id):
        return Response(dump(WorkflowOut, workflow_executor.get(self.db, workflow_id)))

    def put(self, request, workflow_id):
        wf = workflow_executor.update(self.db, workflow_id, parse(WorkflowUpdate, request))
        return Response(dump(WorkflowOut, wf))

    def delete(self, request, workflow_id):
        workflow_executor.delete(self.db, workflow_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class WorkflowExecuteView(ServiceView):
    def post(self, request, workflow_id):
        payload = parse(ExecuteWorkflowRequest, request)
        return Response(_run_out(workflow_executor.execute(self.db, workflow_id, payload)))


class WorkflowExecuteAsyncView(ServiceView):
    def post(self, request, workflow_id):
        payload = parse(ExecuteWorkflowRequest, request)
        return Response(dispatch_workflow(self.db, workflow_id, payload))


class WorkflowRunsForWorkflowView(ServiceView):
    def get(self, request, workflow_id):
        runs = workflow_executor.runs(self.db, workflow_id)
        return Response({"runs": [_run_out(r) for r in runs]})
