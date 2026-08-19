"""Runtime Operations Center: observability over workflow execution.

This service does not run anything. It reads what the executor already recorded
and presents it as an operator would want it: executions with progress, a
per-step timeline, logs, a trace tree, and alerts for conditions worth chasing.

Two deliberate choices:

* **Alerts are derived, then persisted.** `evaluate_alerts()` scans current
  state and raises anything new, keyed by a fingerprint so a condition that is
  still true does not raise a duplicate every time the dashboard refreshes.
* **Timeline is projected from run steps.** The executor already writes a step
  per node; re-deriving the timeline from that single source avoids a second
  representation that could disagree with the run itself.
"""

import logging
from datetime import UTC, datetime, timedelta

from app.core.errors import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import public_id
from app.models.runtime import RuntimeAlert, RuntimeLog, TraceSpan
from app.models.workflow import Approval, Workflow, WorkflowRun
from app.services.event_bus import event_bus
from app.services.metrics import metrics_sampler
from app.services.workflow_executor import workflow_executor

log = logging.getLogger(__name__)

# A run still Running past this is almost certainly wedged, not slow.
LONG_RUNNING_MINUTES = 15

# Terminal states â€” nothing further will happen to these runs.
TERMINAL = ("Completed", "Failed", "Cancelled")

# Step status -> runtime status, so the timeline speaks the same language as
# the execution it belongs to.
STEP_STATUS = {
    "ok": "Completed",
    "error": "Failed",
    "waiting": "Waiting",
    "skipped": "Cancelled",
}


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class RuntimeService:
    # ------------------------------------------------------------- Logging
    def write_log(
        self,
        db: Session,
        run_id: str,
        message: str,
        *,
        level: str = "INFO",
        component: str = "executor",
        details: dict | None = None,
    ) -> RuntimeLog:
        entry = RuntimeLog(
            log_id=public_id("log"),
            run_id=run_id,
            level=level,
            component=component,
            message=message,
            details=details or {},
        )
        db.add(entry)
        db.commit()
        return entry

    def logs(self, db: Session, run_id: str, limit: int = 500) -> list[RuntimeLog]:
        return list(
            db.scalars(
                select(RuntimeLog)
                .where(RuntimeLog.run_id == run_id)
                .order_by(RuntimeLog.created_at.asc())
                .limit(limit)
            )
        )

    def log_out(self, entry: RuntimeLog) -> dict:
        return {
            "logId": entry.log_id,
            "executionId": entry.run_id,
            "timestamp": entry.created_at,
            "level": entry.level,
            "component": entry.component,
            "message": entry.message,
            "details": entry.details or {},
        }

    # --------------------------------------------------------------- Trace
    def start_span(
        self,
        db: Session,
        run_id: str,
        operation: str,
        *,
        component: str = "executor",
        parent_span_id: str | None = None,
        node_id: str | None = None,
        metadata: dict | None = None,
    ) -> TraceSpan:
        span = TraceSpan(
            span_id=public_id("spn"),
            parent_span_id=parent_span_id,
            run_id=run_id,
            operation=operation,
            component=component,
            node_id=node_id,
            status="Running",
            span_metadata=metadata or {},
        )
        db.add(span)
        db.commit()
        db.refresh(span)
        return span

    def end_span(
        self,
        db: Session,
        span: TraceSpan,
        *,
        status_value: str = "Completed",
        duration_ms: int | None = None,
        metadata: dict | None = None,
    ) -> TraceSpan:
        span.finished_at = _now()
        span.status = status_value
        span.duration_ms = (
            duration_ms
            if duration_ms is not None
            else int((span.finished_at - span.started_at).total_seconds() * 1000)
        )
        if metadata:
            span.span_metadata = {**(span.span_metadata or {}), **metadata}
        db.commit()
        db.refresh(span)
        return span

    def trace(self, db: Session, run_id: str) -> list[TraceSpan]:
        return list(
            db.scalars(
                select(TraceSpan)
                .where(TraceSpan.run_id == run_id)
                .order_by(TraceSpan.started_at.asc())
            )
        )

    def span_out(self, span: TraceSpan) -> dict:
        return {
            "spanId": span.span_id,
            "parentSpanId": span.parent_span_id,
            "executionId": span.run_id,
            "operation": span.operation,
            "component": span.component,
            "nodeId": span.node_id,
            "startedAt": span.started_at,
            "completedAt": span.finished_at,
            "durationMs": span.duration_ms,
            "status": span.status,
            "metadata": span.span_metadata or {},
        }

    # ---------------------------------------------------------- Executions
    def _progress(self, run: WorkflowRun) -> float:
        """Fraction of the graph walked, 0â€“1."""
        total = len(run.workflow.nodes or [])
        if run.status == "Completed":
            return 1.0
        if not total:
            return 0.0
        done = len([s for s in (run.steps or []) if s.get("status") != "waiting"])
        return round(min(done / total, 1.0), 3)

    @staticmethod
    def _tokens(steps: list[dict]) -> int:
        """Tokens a run actually consumed, summed from its steps."""
        return sum(int(s.get("tokens") or 0) for s in steps)

    @staticmethod
    def _tool_calls(steps: list[dict]) -> int:
        """Tool invocations a run made, summed from its steps."""
        return sum(int(s.get("toolCalls") or 0) for s in steps)

    @staticmethod
    def cost_for(tokens: int) -> float:
        """
        USD for a token count, at the configured rate.

        Returns 0.0 on the default local provider â€” that is the true marginal
        cost, not a missing value.
        """
        return round(tokens / 1000 * settings.LLM_COST_PER_1K_TOKENS, 4)

    def execution_out(self, run: WorkflowRun) -> dict:
        steps = run.steps or []
        tokens = self._tokens(steps)
        return {
            "executionId": run.run_id,
            "workflowId": run.workflow.workflow_id,
            "workflowName": run.workflow.name,
            "version": str(run.workflow.executions or 0),
            "status": run.status,
            "startedAt": run.started_at,
            "completedAt": run.finished_at,
            "durationMs": run.duration_ms,
            "triggeredBy": run.trigger,
            "triggerType": (run.trigger or "manual").capitalize(),
            "currentNodeId": run.current_node,
            "progress": self._progress(run),
            "stepCount": len(steps),
            "failedSteps": len([s for s in steps if s.get("status") == "error"]),
            "skippedSteps": len([s for s in steps if s.get("status") == "skipped"]),
            "tokenUsage": tokens,
            "estimatedCost": self.cost_for(tokens),
            "toolInvocations": self._tool_calls(steps),
            "engine": run.workflow.engine,
            "error": run.error,
            "input": run.input,
        }

    def executions(
        self, db: Session, limit: int = 50, status_filter: str | None = None
    ) -> list[WorkflowRun]:
        stmt = select(WorkflowRun).order_by(WorkflowRun.started_at.desc()).limit(limit)
        if status_filter and status_filter != "All":
            stmt = stmt.where(WorkflowRun.status == status_filter)
        return list(db.scalars(stmt))

    def timeline(self, db: Session, run_id: str) -> list[dict]:
        """Per-node steps projected as timeline entries."""
        run = workflow_executor.get_run(db, run_id)
        steps = run.steps or []
        cursor = run.started_at
        timeline: list[dict] = []

        for index, step in enumerate(steps):
            duration = int(step.get("durationMs") or 0)
            started = cursor
            finished = started + timedelta(milliseconds=duration)
            cursor = finished
            timeline.append(
                {
                    "stepId": f"{run.run_id}-{index}",
                    "executionId": run.run_id,
                    "nodeId": step.get("nodeId", ""),
                    "nodeName": step.get("label", ""),
                    "nodeType": step.get("kind", ""),
                    "startedAt": started,
                    "completedAt": finished if step.get("status") != "waiting" else None,
                    "durationMs": duration,
                    "status": STEP_STATUS.get(step.get("status", ""), "Running"),
                    "detail": step.get("detail", ""),
                    "retryCount": int(step.get("retryCount") or 0),
                }
            )
        return timeline

    def inspect(self, db: Session, run_id: str) -> dict:
        """Everything known about one execution, in a single payload."""
        run = workflow_executor.get_run(db, run_id)
        return {
            "execution": self.execution_out(run),
            "timeline": self.timeline(db, run_id),
            "logs": [self.log_out(entry) for entry in self.logs(db, run_id)],
            "trace": [self.span_out(span) for span in self.trace(db, run_id)],
            "events": self.events(db, run_id=run_id),
        }

    def retry(self, db: Session, run_id: str) -> WorkflowRun:
        """Re-run a finished execution with the same input."""
        original = workflow_executor.get_run(db, run_id)
        if original.status not in TERMINAL:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Run '{run_id}' is {original.status}; only a finished run can be retried.",
            )

        workflow_id = original.workflow.workflow_id
        payload = type(
            "RetryPayload", (), {"input": original.input, "trigger": original.trigger}
        )()

        self.write_log(
            db,
            run_id,
            f"Retry requested; starting a new run of '{original.workflow.name}'.",
            component="runtime",
        )
        return workflow_executor.execute(db, workflow_id, payload)

    # -------------------------------------------------------------- Events
    def events(self, db: Session, run_id: str | None = None, limit: int = 100) -> list[dict]:
        """
        Recent bus events, shaped for the runtime UI.

        The bus is in-memory and platform-wide; when a run is named we filter to
        events that carry its id in their metadata.
        """
        raw = event_bus.recent(limit if not run_id else 500)
        severity = {"info": "Info", "success": "Info", "warning": "Warning", "error": "Error"}

        shaped = []
        for item in raw:
            meta = item.get("meta") or {}
            if run_id and meta.get("runId") != run_id:
                continue
            shaped.append(
                {
                    "eventId": f"evt-{item.get('seq')}",
                    "executionId": meta.get("runId"),
                    "timestamp": item.get("at"),
                    "type": item.get("channel", "system"),
                    "source": item.get("source", "platform"),
                    "severity": severity.get(item.get("level", "info"), "Info"),
                    "message": item.get("message", ""),
                    "payload": meta,
                }
            )
        return shaped[-limit:]

    # ------------------------------------------------------------- Metrics
    @staticmethod
    def _memory_utilisation(db: Session) -> dict:
        """
        Memory *service* utilisation â€” records stored and how many are indexed.

        The gap between the two is what matters operationally: an unembedded
        record is invisible to retrieval, so a falling coverage figure explains
        why agents suddenly "forget" things.
        """
        try:
            from app.services.memory_service import memory_service

            stats = memory_service.stats(db)
        except Exception:  # noqa: BLE001 - memory is optional to the runtime
            return {"total": 0, "embedded": 0, "coverage": 0.0, "available": False}

        total = int(stats.get("total") or 0)
        embedded = int(stats.get("embedded") or 0)
        return {
            "total": total,
            "embedded": embedded,
            "unembedded": int(stats.get("unembedded") or 0),
            "approxVectorBytes": int(stats.get("approxVectorBytes") or 0),
            "coverage": round(embedded / total * 100, 1) if total else 100.0,
            "available": True,
        }

    def metrics(self, db: Session) -> dict:
        runs = list(db.scalars(select(WorkflowRun)))
        by_status: dict[str, int] = {}
        for run in runs:
            by_status[run.status] = by_status.get(run.status, 0) + 1

        completed = by_status.get("Completed", 0)
        failed = by_status.get("Failed", 0)
        finished = completed + failed + by_status.get("Cancelled", 0)
        durations = [r.duration_ms for r in runs if r.duration_ms]

        # Throughput over the trailing hour â€” the window an operator watches.
        hour_ago = _now() - timedelta(hours=1)
        recent = [r for r in runs if r.started_at and r.started_at >= hour_ago]

        sample = metrics_sampler.sample(db)
        tokens = sum(self._tokens(r.steps or []) for r in runs)
        tool_calls = sum(self._tool_calls(r.steps or []) for r in runs)

        return {
            "tokenUsage": tokens,
            "estimatedCost": self.cost_for(tokens),
            "costPer1kTokens": settings.LLM_COST_PER_1K_TOKENS,
            "toolInvocations": tool_calls,
            # Distinct from "memory" below, which is host RAM. This is the
            # memory *service*: how much the platform actually remembers.
            "memoryStore": self._memory_utilisation(db),
            "runningExecutions": by_status.get("Running", 0),
            "queuedExecutions": by_status.get("Paused", 0),
            "waitingExecutions": by_status.get("AwaitingApproval", 0),
            "completedExecutions": completed,
            "failedExecutions": failed,
            "cancelledExecutions": by_status.get("Cancelled", 0),
            "totalExecutions": len(runs),
            "averageExecutionMs": int(sum(durations) / len(durations)) if durations else 0,
            "successRate": round(completed / finished * 100, 1) if finished else 100.0,
            "workflowThroughput": len(recent),
            "agentThroughput": sample.get("runningAgents", 0),
            "queueDepth": sample.get("queueDepth", 0),
            "cpu": sample.get("cpu", 0),
            "memory": sample.get("memory", 0),
            "pendingApprovals": sample.get("pendingApprovals", 0),
        }

    # -------------------------------------------------------------- Alerts
    def _raise_alert(
        self,
        db: Session,
        *,
        fingerprint: str,
        severity: str,
        title: str,
        description: str,
        source: str,
        run_id: str | None = None,
        workflow_id: str | None = None,
    ) -> RuntimeAlert | None:
        """Create an alert unless an unacknowledged one already exists for it."""
        existing = db.scalar(
            select(RuntimeAlert).where(
                RuntimeAlert.fingerprint == fingerprint,
                RuntimeAlert.acknowledged.is_(False),
            )
        )
        if existing:
            return None

        alert = RuntimeAlert(
            alert_id=public_id("alr"),
            fingerprint=fingerprint,
            severity=severity,
            title=title,
            description=description,
            source=source,
            run_id=run_id,
            workflow_id=workflow_id,
        )
        db.add(alert)
        db.commit()
        db.refresh(alert)
        return alert

    def evaluate_alerts(self, db: Session) -> list[RuntimeAlert]:
        """
        Scan runtime state and raise alerts for anything an operator should see.

        Idempotent by fingerprint: a condition that is still true does not raise
        a second alert, so the list stays actionable rather than becoming noise.
        """
        raised: list[RuntimeAlert] = []
        cutoff = _now() - timedelta(minutes=LONG_RUNNING_MINUTES)

        # Failed runs.
        for run in db.scalars(
            select(WorkflowRun).where(WorkflowRun.status == "Failed").limit(50)
        ):
            alert = self._raise_alert(
                db,
                fingerprint=f"run-failed:{run.run_id}",
                severity="Error",
                title=f"Workflow failed: {run.workflow.name}",
                description=run.error or "The run ended in a failed state.",
                source="workflow_executor",
                run_id=run.run_id,
                workflow_id=run.workflow.workflow_id,
            )
            if alert:
                raised.append(alert)

        # Wedged runs.
        for run in db.scalars(
            select(WorkflowRun).where(
                WorkflowRun.status == "Running", WorkflowRun.started_at < cutoff
            )
        ):
            alert = self._raise_alert(
                db,
                fingerprint=f"run-stuck:{run.run_id}",
                severity="Warning",
                title=f"Long-running execution: {run.workflow.name}",
                description=(
                    f"Running for over {LONG_RUNNING_MINUTES} minutes without finishing."
                ),
                source="runtime",
                run_id=run.run_id,
                workflow_id=run.workflow.workflow_id,
            )
            if alert:
                raised.append(alert)

        # Approval SLA breaches.
        for approval in db.scalars(
            select(Approval).where(
                Approval.status == "Pending", Approval.sla_due_at.is_not(None)
            )
        ):
            if approval.sla_due_at and approval.sla_due_at < _now():
                alert = self._raise_alert(
                    db,
                    fingerprint=f"sla:{approval.approval_id}",
                    severity="Critical",
                    title=f"Approval SLA breached: {approval.title}",
                    description="This request passed its SLA window without a decision.",
                    source="approval_engine",
                    run_id=approval.run_id,
                )
                if alert:
                    raised.append(alert)

        return raised

    def raise_alert(
        self,
        db: Session,
        *,
        fingerprint: str,
        severity: str,
        title: str,
        description: str,
        source: str,
        run_id: str | None = None,
        workflow_id: str | None = None,
    ) -> RuntimeAlert | None:
        """Public entry point for other services (e.g. `guardrail_service`) to
        raise an alert through the same deduplicated-by-fingerprint path the
        runtime's own alert evaluation uses."""
        return self._raise_alert(
            db,
            fingerprint=fingerprint,
            severity=severity,
            title=title,
            description=description,
            source=source,
            run_id=run_id,
            workflow_id=workflow_id,
        )

    def alerts(
        self, db: Session, include_acknowledged: bool = False, limit: int = 100
    ) -> list[RuntimeAlert]:
        stmt = select(RuntimeAlert).order_by(RuntimeAlert.created_at.desc()).limit(limit)
        if not include_acknowledged:
            stmt = stmt.where(RuntimeAlert.acknowledged.is_(False))
        return list(db.scalars(stmt))

    def acknowledge(self, db: Session, alert_id: str, user: str = "operator") -> RuntimeAlert:
        alert = db.scalar(select(RuntimeAlert).where(RuntimeAlert.alert_id == alert_id))
        if not alert:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Alert '{alert_id}' was not found",
            )
        alert.acknowledged = True
        alert.acknowledged_by = user
        alert.acknowledged_at = _now()
        db.commit()
        db.refresh(alert)
        return alert

    def alert_out(self, alert: RuntimeAlert) -> dict:
        return {
            "alertId": alert.alert_id,
            "severity": alert.severity,
            "title": alert.title,
            "description": alert.description,
            "source": alert.source,
            "executionId": alert.run_id,
            "workflowId": alert.workflow_id,
            "acknowledged": alert.acknowledged,
            "acknowledgedBy": alert.acknowledged_by,
            "createdAt": alert.created_at,
        }

    # ----------------------------------------------------------- Dashboard
    def dashboard(self, db: Session) -> dict:
        # Refresh derived alerts so the dashboard reflects current state.
        self.evaluate_alerts(db)

        active = [
            self.execution_out(run)
            for run in db.scalars(
                select(WorkflowRun)
                .where(WorkflowRun.status.notin_(TERMINAL))
                .order_by(WorkflowRun.started_at.desc())
                .limit(20)
            )
        ]
        return {
            "metrics": self.metrics(db),
            "activeExecutions": active,
            "activeAlerts": [self.alert_out(a) for a in self.alerts(db, limit=20)],
            "recentEvents": self.events(db, limit=30),
        }

    def health(self, db: Session) -> dict:
        open_runs = (
            db.scalar(
                select(func.count())
                .select_from(WorkflowRun)
                .where(WorkflowRun.status.notin_(TERMINAL))
            )
            or 0
        )
        unacked = (
            db.scalar(
                select(func.count())
                .select_from(RuntimeAlert)
                .where(RuntimeAlert.acknowledged.is_(False))
            )
            or 0
        )
        critical = (
            db.scalar(
                select(func.count())
                .select_from(RuntimeAlert)
                .where(
                    RuntimeAlert.acknowledged.is_(False),
                    RuntimeAlert.severity == "Critical",
                )
            )
            or 0
        )
        return {
            "status": "critical" if critical else ("degraded" if unacked else "ok"),
            "openExecutions": open_runs,
            "unacknowledgedAlerts": unacked,
            "criticalAlerts": critical,
            "eventBufferSize": len(event_bus.recent(500)),
            "at": _now().isoformat(),
        }

    def statistics(self, db: Session) -> dict:
        workflows = db.scalar(select(func.count()).select_from(Workflow)) or 0
        logs = db.scalar(select(func.count()).select_from(RuntimeLog)) or 0
        spans = db.scalar(select(func.count()).select_from(TraceSpan)) or 0
        return {
            **self.metrics(db),
            "workflows": workflows,
            "logEntries": logs,
            "traceSpans": spans,
        }


runtime_service = RuntimeService()
