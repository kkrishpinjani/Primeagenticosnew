"""Workflow Studio endpoints."""

from fastapi import APIRouter, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.workflow import (
    ExecuteWorkflowRequest,
    RunControlRequest,
    WorkflowCreate,
    WorkflowListResponse,
    WorkflowOut,
    WorkflowRunListResponse,
    WorkflowRunOut,
    WorkflowUpdate,
)
from app.services.workflow_executor import workflow_executor
from app.worker import dispatch_workflow, task_status

router = APIRouter(prefix="/workflows", tags=["Workflows"])


@router.get("", response_model=WorkflowListResponse, summary="List workflows")
def list_workflows(db: DbSession, user: CurrentUser) -> WorkflowListResponse:
    return WorkflowListResponse(
        workflows=[
            WorkflowOut.model_validate(w) for w in workflow_executor.list_workflows(db)
        ]
    )


@router.post("", response_model=WorkflowOut, status_code=status.HTTP_201_CREATED,
             summary="Create a workflow")
def create_workflow(
    payload: WorkflowCreate, db: DbSession, user: CurrentUser
) -> WorkflowOut:
    return WorkflowOut.model_validate(workflow_executor.create(db, payload))


@router.get("/statistics", summary="Aggregate workflow and run counters")
def statistics(db: DbSession, user: CurrentUser) -> dict:
    return workflow_executor.statistics(db)


@router.get("/health", summary="Workflow runtime health")
def health(db: DbSession, user: CurrentUser) -> dict:
    return workflow_executor.health(db)


@router.get("/runs", response_model=WorkflowRunListResponse,
            summary="Recent runs across all workflows")
def all_runs(db: DbSession, user: CurrentUser) -> WorkflowRunListResponse:
    return WorkflowRunListResponse(
        runs=[
            WorkflowRunOut(**workflow_executor.to_out(r))
            for r in workflow_executor.runs(db)
        ]
    )


@router.get("/runs/{run_id}", response_model=WorkflowRunOut, summary="Get one run")
def get_run(run_id: str, db: DbSession, user: CurrentUser) -> WorkflowRunOut:
    return WorkflowRunOut(**workflow_executor.to_out(workflow_executor.get_run(db, run_id)))


@router.post("/runs/{run_id}/pause", response_model=WorkflowRunOut, summary="Pause a run")
def pause_run(
    run_id: str, db: DbSession, user: CurrentUser, payload: RunControlRequest | None = None
) -> WorkflowRunOut:
    run = workflow_executor.pause(db, run_id, (payload.note if payload else ""))
    return WorkflowRunOut(**workflow_executor.to_out(run))


@router.post("/runs/{run_id}/resume", response_model=WorkflowRunOut, summary="Resume a run")
def resume_run(run_id: str, db: DbSession, user: CurrentUser) -> WorkflowRunOut:
    run = workflow_executor.resume_paused(db, run_id)
    return WorkflowRunOut(**workflow_executor.to_out(run))


@router.post("/runs/{run_id}/cancel", response_model=WorkflowRunOut, summary="Cancel a run")
def cancel_run(
    run_id: str, db: DbSession, user: CurrentUser, payload: RunControlRequest | None = None
) -> WorkflowRunOut:
    run = workflow_executor.cancel(db, run_id, (payload.note if payload else ""))
    return WorkflowRunOut(**workflow_executor.to_out(run))


@router.get("/tasks/{task_id}", summary="Status of a queued run")
def queued_task_status(task_id: str, user: CurrentUser) -> dict:
    return task_status(task_id)


@router.get("/{workflow_id}", response_model=WorkflowOut, summary="Get one workflow")
def get_workflow(workflow_id: str, db: DbSession, user: CurrentUser) -> WorkflowOut:
    return WorkflowOut.model_validate(workflow_executor.get(db, workflow_id))


@router.put("/{workflow_id}", response_model=WorkflowOut, summary="Save a workflow")
def update_workflow(
    workflow_id: str, payload: WorkflowUpdate, db: DbSession, user: CurrentUser
) -> WorkflowOut:
    return WorkflowOut.model_validate(workflow_executor.update(db, workflow_id, payload))


@router.delete("/{workflow_id}", status_code=status.HTTP_204_NO_CONTENT,
               summary="Delete a workflow")
def delete_workflow(workflow_id: str, db: DbSession, user: CurrentUser) -> None:
    workflow_executor.delete(db, workflow_id)


@router.post("/{workflow_id}/execute", response_model=WorkflowRunOut,
             summary="Run a workflow")
def execute_workflow(
    workflow_id: str,
    payload: ExecuteWorkflowRequest,
    db: DbSession,
    user: CurrentUser,
) -> WorkflowRunOut:
    run = workflow_executor.execute(db, workflow_id, payload)
    return WorkflowRunOut(**workflow_executor.to_out(run))


@router.post("/{workflow_id}/execute-async",
             summary="Queue a workflow run (falls back to inline without a queue)")
def execute_workflow_async(
    workflow_id: str,
    payload: ExecuteWorkflowRequest,
    db: DbSession,
    user: CurrentUser,
) -> dict:
    """
    Hand the run to a worker instead of blocking the request.

    When no queue is configured this executes inline and says so via
    `queued: false`, so a caller never has to know which mode is active.
    """
    return dispatch_workflow(db, workflow_id, payload)


@router.get("/{workflow_id}/runs", response_model=WorkflowRunListResponse,
            summary="Runs for one workflow")
def workflow_runs(
    workflow_id: str, db: DbSession, user: CurrentUser
) -> WorkflowRunListResponse:
    return WorkflowRunListResponse(
        runs=[
            WorkflowRunOut(**workflow_executor.to_out(r))
            for r in workflow_executor.runs(db, workflow_id)
        ]
    )
