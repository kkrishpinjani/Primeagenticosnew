"""Embedded Dify AI Application Studio — execution log (Sprint 20).

Every row here is written once, by `dify_app_service.invoke`, from a real
Dify API response. There is no background poller fabricating a "running"
state: Dify is called in blocking mode, so an execution is `succeeded` or
`failed` the instant its row exists. `stop` therefore only ever affects a
genuinely still-running workflow task (async workflow runs kept their
`dify_task_id`); anything already terminal is left alone and told so.
"""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.dify import DifyApplication, DifyExecution
from app.services.integrations import dify_client
from app.services.platform_service import record_audit

TERMINAL = ("succeeded", "failed", "cancelled")


class DifyExecutionService:
    def list(self, db: Session, page: int = 1, page_size: int = 50, app_id: str | None = None) -> tuple[list[DifyExecution], int]:
        query = select(DifyExecution)
        if app_id:
            query = query.where(DifyExecution.app_id == app_id)
        total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
        rows = list(
            db.scalars(
                query.order_by(DifyExecution.started_at.desc()).offset((page - 1) * page_size).limit(page_size)
            )
        )
        return rows, total

    def get(self, db: Session, execution_id: str) -> DifyExecution:
        row = db.scalar(select(DifyExecution).where(DifyExecution.execution_id == execution_id))
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Execution '{execution_id}' was not found")
        return row

    def to_out(self, db: Session, execution: DifyExecution) -> dict:
        app = db.scalar(select(DifyApplication).where(DifyApplication.app_id == execution.app_id))
        return {
            "executionId": execution.execution_id,
            "appId": execution.app_id,
            "appName": app.name if app else execution.app_id,
            "workflowId": execution.workflow_id,
            "status": execution.status,
            "startedAt": execution.started_at,
            "completedAt": execution.completed_at,
            "durationMs": execution.duration_ms,
            "inputTokens": execution.input_tokens,
            "outputTokens": execution.output_tokens,
            "totalTokens": execution.total_tokens,
            "estimatedCost": round(execution.estimated_cost, 5),
            "errorMessage": execution.error_message,
            "triggeredBy": execution.triggered_by,
            "actor": execution.actor,
            "traceId": execution.trace_id,
            "model": execution.model,
            "conversationId": execution.conversation_id,
            "inputs": execution.inputs or {},
            "query": execution.query,
            "output": execution.output,
            "steps": execution.steps or [],
        }

    def stop(self, db: Session, execution_id: str, actor: str) -> DifyExecution:
        execution = self.get(db, execution_id)
        if execution.status in TERMINAL:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Execution '{execution_id}' already finished ({execution.status}); there is nothing to stop.",
            )

        app = db.scalar(select(DifyApplication).where(DifyApplication.app_id == execution.app_id))
        if app and execution.dify_task_id:
            dify_client.stop_workflow(base_url=app.base_url, api_key=app.api_key, task_id=execution.dify_task_id, user=actor)

        execution.status = "cancelled"
        db.commit()
        db.refresh(execution)
        record_audit(
            db, actor=actor, action="dify.execution.stop", target=execution.execution_id,
            resource="dify_execution", resource_id=execution.execution_id,
        )
        return execution


dify_execution_service = DifyExecutionService()
