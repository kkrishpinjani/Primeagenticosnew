"""Workflow Studio endpoints."""

from fastapi import APIRouter, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.workflow import (
    ExecuteWorkflowRequest,
    WorkflowCreate,
    WorkflowListResponse,
    WorkflowOut,
    WorkflowRunListResponse,
    WorkflowRunOut,
    WorkflowUpdate,
)
from app.services.workflow_executor import workflow_executor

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
