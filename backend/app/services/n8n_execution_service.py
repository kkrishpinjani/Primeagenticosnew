"""Embedded n8n Workflow Automation Studio — execution and cross-engine
invocation (Sprint 21).

Every execution's authoritative state, duration and node-level result lives
in n8n itself and is read live through `n8n_client`; this module adds only
what n8n's API cannot express — which AgenticOS actor, agent or Dify app
started a given run — by writing a lightweight `N8nExecutionRecord` at the
moment *we* trigger one. n8n's public API has no "execute this workflow now"
endpoint, so a run is started the same way `n8n_client.trigger()` already
does it for the Workflow Studio "n8n" node: a real POST to the workflow's own
webhook path. A workflow with no active webhook trigger genuinely cannot be
run from here — that is reported honestly rather than faked.
"""

from __future__ import annotations

from datetime import UTC, datetime

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.n8n import N8nAuditEvent, N8nExecutionRecord
from app.services.integrations import n8n_client
from app.services.n8n_governance_service import n8n_governance_service
from app.services.platform_service import record_audit

_STATUS_MAP = {
    "success": "success",
    "error": "failed",
    "failed": "failed",
    "crashed": "failed",
    "canceled": "cancelled",
    "cancelled": "cancelled",
    "running": "running",
    "new": "waiting",
    "waiting": "waiting",
}


def _now() -> datetime:
    return datetime.now(UTC)


class N8nExecutionService:
    # --------------------------------------------------------------- execute
    def execute(self, db, payload, actor: str) -> dict:
        from app.services.n8n_workflow_service import n8n_workflow_service

        conn = n8n_workflow_service.get_connection(db)
        n8n_workflow_service._require_connected(conn)
        workflow = n8n_workflow_service.get_workflow(db, payload.workflowId)
        environment = payload.environment or conn.environment

        allowed, reason = n8n_governance_service.check_execution_allowed(db, environment=environment, workflow=workflow)
        if not allowed:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=reason)

        trigger = workflow.get("trigger")
        if not workflow["active"] or not trigger or trigger.get("type") != "webhook" or not trigger.get("webhookPath"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{workflow['name']}' cannot be run from AgenticOS — it must be active with a Webhook trigger node. Configure its trigger in the n8n console.",
            )

        result = n8n_client.trigger(trigger["webhookPath"], payload.input or {})

        record = N8nExecutionRecord(
            record_id=public_id("n8nrec"),
            workflow_id=workflow["id"],
            workflow_name=workflow["name"],
            source="user",
            source_id=payload.initiatedBy or "",
            environment=environment,
            requires_approval=False,
            accepted=result.success,
            error_message="" if result.success else result.detail,
            actor=actor,
        )
        db.add(record)
        db.commit()

        self._audit(
            db, "Workflow executed", actor, "info" if result.success else "critical",
            f"Ran '{workflow['name']}' ({environment})", resource_type="execution", resource_id=workflow["id"], resource_name=workflow["name"],
        )
        record_audit(db, actor=actor, action="n8n.execution.run", target=workflow["name"], resource="n8n_workflow", resource_id=workflow["id"])

        return {
            "accepted": result.success,
            "executionId": "",
            "status": "running" if result.success else "failed",
            "output": result.payload if isinstance(result.payload, dict) else {},
            "error": "" if result.success else result.detail,
        }

    # ----------------------------------------------------------------- read
    def list_executions(self, db, *, workflow_id: str = "", exec_status: str = "", limit: int = 100) -> list[dict]:
        from app.services.n8n_workflow_service import n8n_workflow_service

        conn = n8n_workflow_service.get_connection(db)
        if not (conn.base_url and conn.enabled):
            return []
        result = n8n_client.list_executions(base_url=conn.base_url, api_key=conn.api_key, limit=limit, workflow_id=workflow_id, status=exec_status)
        if not result.success:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Could not reach n8n: {result.detail}")

        # n8n's `/executions` list response omits `workflowData.name` (only
        # the detailed single-execution fetch includes it) — resolved here
        # from the already-fetched real workflow list rather than issuing
        # one extra n8n API call per execution row.
        names = {w["id"]: w["name"] for w in n8n_workflow_service.list_workflows(db)}
        executions = []
        for raw in n8n_workflow_service._extract_items(result.payload):
            mapped = self._map_execution(raw)
            if not mapped["workflowName"]:
                mapped["workflowName"] = names.get(mapped["workflowId"], "")
            executions.append(self._finalize(mapped, conn))
        return executions

    def get_execution(self, db, execution_id: str) -> dict:
        from app.services.n8n_workflow_service import n8n_workflow_service

        conn = n8n_workflow_service.get_connection(db)
        if not conn.base_url:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="n8n is not connected.")
        result = n8n_client.get_execution(base_url=conn.base_url, api_key=conn.api_key, execution_id=execution_id)
        if not result.success:
            code = status.HTTP_404_NOT_FOUND if result.status_code == 404 else status.HTTP_502_BAD_GATEWAY
            raise HTTPException(status_code=code, detail=f"Could not fetch execution '{execution_id}': {result.detail}")
        return self._finalize(self._map_execution(result.payload, detailed=True), conn)

    def retry(self, db, execution_id: str, actor: str) -> dict:
        from app.services.n8n_workflow_service import n8n_workflow_service

        conn = n8n_workflow_service.get_connection(db)
        n8n_workflow_service._require_connected(conn)
        result = n8n_client.retry_execution(base_url=conn.base_url, api_key=conn.api_key, execution_id=execution_id)
        self._audit(db, "Execution retry attempted", actor, "info" if result.success else "warning", result.detail, resource_type="execution", resource_id=execution_id)
        if not result.success:
            code = status.HTTP_501_NOT_IMPLEMENTED if result.status_code in (404, 405) else status.HTTP_502_BAD_GATEWAY
            raise HTTPException(status_code=code, detail=result.detail)
        return {"accepted": True, "executionId": execution_id, "status": "running", "output": {}, "error": ""}

    def cancel(self, db, execution_id: str, actor: str) -> dict:
        from app.services.n8n_workflow_service import n8n_workflow_service

        conn = n8n_workflow_service.get_connection(db)
        n8n_workflow_service._require_connected(conn)
        result = n8n_client.cancel_execution(base_url=conn.base_url, api_key=conn.api_key, execution_id=execution_id)
        self._audit(db, "Execution cancel attempted", actor, "info" if result.success else "warning", result.detail, resource_type="execution", resource_id=execution_id)
        if not result.success:
            code = status.HTTP_501_NOT_IMPLEMENTED if result.status_code in (404, 405) else status.HTTP_502_BAD_GATEWAY
            raise HTTPException(status_code=code, detail=result.detail)
        return {"accepted": True, "executionId": execution_id, "status": "cancelled", "output": {}, "error": ""}

    # -------------------------------------------------------------- metrics
    def today_metrics(self, db, conn) -> dict:
        empty = {
            "executionsToday": 0, "successfulExecutionsToday": 0, "failedExecutionsToday": 0, "runningExecutions": 0,
            "averageExecutionTimeMs": 0.0, "successRate": 0.0, "executionsThisMonth": 0, "failedExecutionsThisMonth": 0,
        }
        if not (conn.base_url and conn.enabled):
            return empty
        result = n8n_client.list_executions(base_url=conn.base_url, api_key=conn.api_key, limit=250)
        if not result.success:
            return empty

        from app.services.n8n_workflow_service import n8n_workflow_service

        executions = [self._map_execution(e) for e in n8n_workflow_service._extract_items(result.payload)]
        today = _now().date()
        month = _now().strftime("%Y-%m")

        def parsed(value: str | None):
            if not value:
                return None
            try:
                return datetime.fromisoformat(value.replace("Z", "+00:00"))
            except ValueError:
                return None

        today_execs = [e for e in executions if (d := parsed(e["startedAt"])) and d.date() == today]
        month_execs = [e for e in executions if e["startedAt"] and e["startedAt"][:7] == month]
        succeeded = [e for e in today_execs if e["status"] == "success"]
        failed_today = [e for e in today_execs if e["status"] == "failed"]
        running = [e for e in executions if e["status"] == "running"]
        completed_today = [e for e in today_execs if e["status"] in ("success", "failed")]
        durations = [e["durationMs"] for e in completed_today if e.get("durationMs")]

        return {
            "executionsToday": len(today_execs),
            "successfulExecutionsToday": len(succeeded),
            "failedExecutionsToday": len(failed_today),
            "runningExecutions": len(running),
            "averageExecutionTimeMs": round(sum(durations) / len(durations), 1) if durations else 0.0,
            "successRate": round(len(succeeded) / len(completed_today) * 100, 1) if completed_today else 0.0,
            "executionsThisMonth": len(month_execs),
            "failedExecutionsThisMonth": sum(1 for e in month_execs if e["status"] == "failed"),
        }

    # ------------------------------------------------------------- helpers
    def _finalize(self, execution: dict, conn) -> dict:
        execution["environment"] = conn.environment
        return execution

    def _map_execution(self, raw: dict, *, detailed: bool = False) -> dict:
        mode_raw = raw.get("mode", "unknown")
        data = raw.get("data") if isinstance(raw.get("data"), dict) else {}
        result_data = data.get("resultData") if isinstance(data, dict) else {}
        status_value = self._infer_status(raw, result_data if isinstance(result_data, dict) else {})

        error = None
        if isinstance(result_data, dict) and result_data.get("error"):
            err = result_data["error"]
            node = err.get("node") if isinstance(err.get("node"), dict) else {}
            error = {
                "message": err.get("message", "Execution failed"),
                "name": err.get("name", ""),
                "nodeName": node.get("name", ""),
                "nodeType": node.get("type", ""),
            }

        node_results: list[dict] = []
        if detailed and isinstance(result_data, dict):
            for node_name, runs in (result_data.get("runData") or {}).items():
                if not runs:
                    continue
                last = runs[-1]
                node_error = last.get("error")
                items = ((last.get("data") or {}).get("main") or [[]])
                node_results.append({
                    "nodeId": node_name,
                    "nodeName": node_name,
                    "status": "failed" if node_error else "success",
                    "startedAt": None,
                    "stoppedAt": None,
                    "durationMs": last.get("executionTime"),
                    "itemCount": len(items[0]) if items and isinstance(items[0], list) else None,
                    "error": {"message": node_error.get("message", "")} if node_error else None,
                })

        started_at, stopped_at = raw.get("startedAt"), raw.get("stoppedAt")
        duration_ms = None
        if started_at and stopped_at:
            try:
                start = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
                stop = datetime.fromisoformat(stopped_at.replace("Z", "+00:00"))
                duration_ms = int((stop - start).total_seconds() * 1000)
            except ValueError:
                duration_ms = None

        workflow_data = raw.get("workflowData") if isinstance(raw.get("workflowData"), dict) else {}
        trigger_type = "webhook" if mode_raw == "webhook" else "manual" if mode_raw == "manual" else "schedule" if mode_raw == "trigger" else "unknown"

        return {
            "id": str(raw.get("id", "")),
            "workflowId": str(raw.get("workflowId", "")),
            "workflowName": workflow_data.get("name", ""),
            "status": status_value,
            "mode": mode_raw if mode_raw in ("manual", "webhook", "trigger", "errorTrigger", "integrated", "retry") else "unknown",
            "triggerType": trigger_type,
            "startedAt": started_at,
            "stoppedAt": stopped_at,
            "durationMs": duration_ms,
            "retryOfExecutionId": str(raw.get("retryOf") or ""),
            "userId": "",
            "userName": "",
            "source": "n8n",
            "error": error,
            "nodeResults": node_results,
            "dataAvailable": bool(raw.get("data")),
        }

    @staticmethod
    def _infer_status(raw: dict, result_data: dict) -> str:
        n8n_status = raw.get("status")
        if n8n_status:
            return _STATUS_MAP.get(n8n_status, "unknown")
        if raw.get("finished") is True:
            return "failed" if result_data.get("error") else "success"
        if raw.get("stoppedAt"):
            return "cancelled"
        return "running"

    def _audit(
        self, db, action: str, actor: str, severity: str, description: str,
        *, resource_type: str = "execution", resource_id: str = "", resource_name: str = "",
    ) -> None:
        db.add(
            N8nAuditEvent(
                event_id=public_id("n8naud"), action=action, actor=actor, severity=severity, description=description,
                resource_type=resource_type, resource_id=resource_id, resource_name=resource_name,
            )
        )
        db.commit()

    # ------------------------------------------------ cross-engine invoke
    def invoke(self, db, payload, actor: str) -> dict:
        """The AgenticOS-wide entry point for triggering an n8n workflow from
        another platform component (a Dify agent, the runtime engine, or a
        system job) — the AgenticOS→n8n half of the Dify↔AgenticOS↔n8n loop.
        n8n→Dify already works today through `dify/apps/<id>/invoke`, which
        accepts `source: "n8n"`."""
        from app.schemas.n8n import N8nExecuteWorkflowRequest

        invocation_id = public_id("n8ninv")
        started_at = _now()

        exec_payload = N8nExecuteWorkflowRequest(
            workflowId=payload.workflowId, input=payload.input, environment=payload.environment, initiatedBy=payload.sourceId,
        )

        if payload.requiresApproval:
            self._audit(
                db, "Invocation held for approval", actor, "warning", f"{payload.source} requested '{payload.workflowId}' ({payload.environment})",
                resource_type="execution", resource_id=payload.workflowId,
            )
            return {
                "invocationId": invocation_id, "executionId": "", "status": "waiting",
                "output": {}, "error": "This invocation requires approval before it can run.",
                "startedAt": started_at, "completedAt": None,
            }

        result = self.execute(db, exec_payload, actor=f"{payload.source}:{payload.sourceId or actor}")
        return {
            "invocationId": invocation_id,
            "executionId": result.get("executionId", ""),
            "status": result["status"],
            "output": result.get("output", {}),
            "error": result.get("error", ""),
            "startedAt": started_at,
            "completedAt": _now(),
        }


n8n_execution_service = N8nExecutionService()
