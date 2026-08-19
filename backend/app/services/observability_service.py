"""AI Observability & Reliability Center.

Nothing here stores a second copy of execution history. A "Trace" is a real
`WorkflowRun` or a real standalone `AgentRun` (one not spawned by a workflow
or crew — see `AgentRun.triggered_by`) seen through an AI-operator's lens; a
"Span" is a real `TraceSpan` (Sprint 5) enriched with the model/provider the
bound agent was configured with, or — for a standalone agent run, which has
no sub-steps to report — a single span synthesised from that run's own
fields. Cost and token analytics are aggregated straight from `AgentRun`,
which is the one place every LLM call in the platform is actually recorded
(direct Agent Studio runs, workflow "agent" nodes, and crew members all go
through `agent_factory.execute()`), so nothing is double-counted between a
workflow's rollup and its own agent-node steps.

Safety events and guardrail violations are the one genuinely new data source
this sprint adds — see `guardrail_service`. Alerts and audit records reuse
`runtime_service` (Sprint 5) and `administration.audit_service` (Sprint 6)
outright rather than re-implementing them.
"""

from datetime import UTC, datetime, timedelta

from app.core.errors import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.agent import Agent, AgentRun
from app.models.observability import SafetyEvent
from app.models.runtime import RuntimeAlert
from app.models.workflow import WorkflowRun
from app.services.guardrail_service import guardrail_service
from app.services.runtime_service import runtime_service

TERMINAL = ("Completed", "Failed", "Cancelled")

SPAN_TYPE_BY_KIND = {
    "trigger": "System",
    "agent": "Agent",
    "crew": "Agent",
    "tool": "Tool",
    "n8n": "MCP",
    "dify": "MCP",
    "notification": "Tool",
    "approval": "System",
    "end": "System",
}


def _now() -> datetime:
    """Naive UTC — matches how every other service in this codebase compares
    against the (naive) DateTime columns, e.g. `runtime_service._now()`."""
    return datetime.now(UTC).replace(tzinfo=None)


def _naive(value: datetime | None) -> datetime | None:
    """Strip tzinfo so a `WorkflowRun` timestamp (naive) and an `AgentRun`
    timestamp (tz-aware, per `app/models/agent.py`) never collide when sorted
    or compared together in Python."""
    if value is None:
        return None
    return value.replace(tzinfo=None) if value.tzinfo is not None else value


class ObservabilityService:
    # ------------------------------------------------------------- helpers
    def _workflow_trace(self, run: WorkflowRun) -> dict:
        execution = runtime_service.execution_out(run)
        return {
            "traceId": execution["executionId"],
            "sessionId": execution["executionId"],
            "requestId": execution["executionId"],
            "application": execution["workflowName"],
            "userId": None,
            "status": execution["status"],
            "startTime": _naive(execution["startedAt"]),
            "endTime": _naive(execution["completedAt"]),
            "durationMs": execution["durationMs"],
            "totalTokens": execution["tokenUsage"],
            "totalCost": execution["estimatedCost"],
        }

    def _agent_window(self, run: AgentRun) -> tuple[datetime | None, datetime | None]:
        end = _naive(run.created_at)
        start = end - timedelta(milliseconds=run.duration_ms or 0) if end else None
        return start, end

    def _standalone_agent_trace(self, run: AgentRun) -> dict:
        agent = run.agent
        start, end = self._agent_window(run)
        return {
            "traceId": run.run_id,
            "sessionId": run.run_id,
            "requestId": run.run_id,
            "application": f"Agent · {agent.name}" if agent else "Agent",
            "userId": None,
            "status": "Completed" if run.success else "Failed",
            "startTime": start,
            "endTime": end,
            "durationMs": run.duration_ms,
            "totalTokens": run.tokens_used,
            "totalCost": runtime_service.cost_for(run.tokens_used),
        }

    def _node_lookup(self, run: WorkflowRun) -> dict:
        return {n["id"]: n for n in (run.workflow.nodes or [])}

    # -------------------------------------------------------------- traces
    def traces(self, db: Session, limit: int = 100, search: str = "") -> list[dict]:
        items = [
            self._workflow_trace(r)
            for r in db.scalars(
                select(WorkflowRun).order_by(WorkflowRun.started_at.desc()).limit(limit)
            )
        ]
        items += [
            self._standalone_agent_trace(r)
            for r in db.scalars(
                select(AgentRun)
                .where(AgentRun.triggered_by.is_(None))
                .order_by(AgentRun.created_at.desc())
                .limit(limit)
            )
        ]

        if search:
            needle = search.lower().strip()
            items = [
                t
                for t in items
                if needle in t["application"].lower() or needle in t["traceId"].lower()
            ]

        items.sort(key=lambda t: t["startTime"] or datetime.min, reverse=True)
        return items[:limit]

    def trace(self, db: Session, trace_id: str) -> dict:
        from app.services.workflow_executor import workflow_executor

        try:
            run = workflow_executor.get_run(db, trace_id)
            return self._workflow_trace(run)
        except HTTPException:
            pass

        agent_run = db.scalar(select(AgentRun).where(AgentRun.run_id == trace_id))
        if agent_run:
            return self._standalone_agent_trace(agent_run)

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Trace '{trace_id}' was not found"
        )

    # --------------------------------------------------------------- spans
    def spans(self, db: Session, trace_id: str) -> list[dict]:
        from app.services.workflow_executor import workflow_executor

        try:
            run = workflow_executor.get_run(db, trace_id)
        except HTTPException:
            run = None

        if run is not None:
            nodes = self._node_lookup(run)
            out = []
            for span in runtime_service.trace(db, trace_id):
                node = nodes.get(span.node_id or "", {})
                data = node.get("data", {})
                kind = data.get("kind", span.component)

                model = provider = None
                if kind == "agent" and data.get("ref"):
                    bound = db.scalar(select(Agent).where(Agent.agent_id == data["ref"]))
                    if bound:
                        model, provider = bound.llm_model, bound.llm_provider

                out.append(
                    {
                        "spanId": span.span_id,
                        "traceId": span.run_id,
                        "parentSpanId": span.parent_span_id,
                        "name": span.operation,
                        "type": SPAN_TYPE_BY_KIND.get(kind, "System"),
                        "status": span.status,
                        "startTime": _naive(span.started_at),
                        "endTime": _naive(span.finished_at),
                        "durationMs": span.duration_ms,
                        "model": model,
                        "provider": provider,
                    }
                )
            return out

        agent_run = db.scalar(select(AgentRun).where(AgentRun.run_id == trace_id))
        if not agent_run:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Trace '{trace_id}' was not found"
            )
        agent = agent_run.agent
        start, end = self._agent_window(agent_run)
        return [
            {
                "spanId": f"{agent_run.run_id}-agent",
                "traceId": agent_run.run_id,
                "parentSpanId": None,
                "name": agent.name if agent else "Agent",
                "type": "Agent",
                "status": "Completed" if agent_run.success else "Failed",
                "startTime": start,
                "endTime": end,
                "durationMs": agent_run.duration_ms,
                "model": agent.llm_model if agent else None,
                "provider": agent.llm_provider if agent else None,
            }
        ]

    # ------------------------------------------------------------ timeline
    def timeline(self, db: Session, trace_id: str) -> list[dict]:
        from app.services.workflow_executor import workflow_executor

        try:
            workflow_executor.get_run(db, trace_id)
            steps = runtime_service.timeline(db, trace_id)
            return [
                {
                    "stepId": s["stepId"],
                    "traceId": s["executionId"],
                    "sequence": i + 1,
                    "title": s["nodeName"] or s["nodeType"],
                    "description": s["detail"],
                    "startedAt": _naive(s["startedAt"]),
                    "completedAt": _naive(s["completedAt"]),
                    "durationMs": s["durationMs"],
                }
                for i, s in enumerate(steps)
            ]
        except HTTPException:
            pass

        agent_run = db.scalar(select(AgentRun).where(AgentRun.run_id == trace_id))
        if not agent_run:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Trace '{trace_id}' was not found"
            )
        agent = agent_run.agent
        start, end = self._agent_window(agent_run)
        description = agent_run.error or (agent_run.output or "")[:200]
        return [
            {
                "stepId": f"{agent_run.run_id}-1",
                "traceId": agent_run.run_id,
                "sequence": 1,
                "title": agent.name if agent else "Agent execution",
                "description": description,
                "startedAt": start,
                "completedAt": end,
                "durationMs": agent_run.duration_ms,
            }
        ]

    # ------------------------------------------------------------ sessions
    def sessions(self, db: Session, limit: int = 50) -> list[dict]:
        items = []
        for run in db.scalars(
            select(WorkflowRun).order_by(WorkflowRun.started_at.desc()).limit(limit)
        ):
            items.append(
                {
                    "sessionId": run.run_id,
                    "title": f"{run.workflow.name} · {run.trigger or 'manual'}",
                    "startedAt": _naive(run.started_at),
                    "endedAt": _naive(run.finished_at),
                    "userId": None,
                    "totalRequests": len(run.steps or []) or 1,
                }
            )
        for run in db.scalars(
            select(AgentRun)
            .where(AgentRun.triggered_by.is_(None))
            .order_by(AgentRun.created_at.desc())
            .limit(limit)
        ):
            start, end = self._agent_window(run)
            agent = run.agent
            preview = (run.input or "").strip().replace("\n", " ")[:60]
            items.append(
                {
                    "sessionId": run.run_id,
                    "title": f"{agent.name if agent else 'Agent'} · {preview}",
                    "startedAt": start,
                    "endedAt": end,
                    "userId": None,
                    "totalRequests": 1,
                }
            )
        items.sort(key=lambda s: s["startedAt"] or datetime.min, reverse=True)
        return items[:limit]

    def replay(self, db: Session, session_id: str) -> dict:
        from app.services.administration import audit_service

        return {
            "trace": self.trace(db, session_id),
            "spans": self.spans(db, session_id),
            "timeline": self.timeline(db, session_id),
            "logs": [runtime_service.log_out(e) for e in runtime_service.logs(db, session_id)],
            "auditTrail": [
                self._audit_out(r)
                for r in audit_service.query(db, search=session_id, limit=50)
            ],
        }

    # ---------------------------------------------------- cost / token ledger
    def costs(self, db: Session) -> list[dict]:
        buckets: dict[tuple[str, str], dict] = {}
        for run in db.scalars(select(AgentRun).order_by(AgentRun.id.desc()).limit(5000)):
            agent = run.agent
            provider = (agent.llm_provider if agent else "") or "unknown"
            model = (agent.llm_model if agent else "") or "unknown"
            bucket = buckets.setdefault(
                (provider, model),
                {"inputTokens": 0, "outputTokens": 0, "totalCost": 0.0},
            )
            bucket["inputTokens"] += run.prompt_tokens or 0
            bucket["outputTokens"] += run.completion_tokens or 0
            bucket["totalCost"] += runtime_service.cost_for(run.tokens_used or 0)

        return [
            {
                "provider": provider,
                "model": model,
                "inputTokens": bucket["inputTokens"],
                "outputTokens": bucket["outputTokens"],
                # No response caching is implemented against the local
                # provider, so this is genuinely 0 rather than an estimate.
                "cachedTokens": 0,
                "totalCost": round(bucket["totalCost"], 4),
                "currency": "USD",
            }
            for (provider, model), bucket in sorted(buckets.items())
        ]

    def token_metrics(self, db: Session) -> list[dict]:
        buckets: dict[str, dict] = {}
        for run in db.scalars(select(AgentRun).order_by(AgentRun.id.desc()).limit(5000)):
            agent = run.agent
            model = (agent.llm_model if agent else "") or "unknown"
            bucket = buckets.setdefault(
                model, {"promptTokens": 0, "completionTokens": 0, "totalTokens": 0}
            )
            bucket["promptTokens"] += run.prompt_tokens or 0
            bucket["completionTokens"] += run.completion_tokens or 0
            bucket["totalTokens"] += run.tokens_used or 0

        return [
            {
                "model": model,
                "promptTokens": bucket["promptTokens"],
                "completionTokens": bucket["completionTokens"],
                "totalTokens": bucket["totalTokens"],
            }
            for model, bucket in sorted(buckets.items())
        ]

    # -------------------------------------------------------------- safety
    def safety_events(self, db: Session) -> list[dict]:
        return [guardrail_service.event_out(e) for e in guardrail_service.events(db)]

    def guardrail_violations(self, db: Session) -> list[dict]:
        return [guardrail_service.violation_out(v) for v in guardrail_service.violations(db)]

    # -------------------------------------------------------------- alerts
    def _alert_out(self, alert: RuntimeAlert) -> dict:
        d = runtime_service.alert_out(alert)
        return {
            "alertId": d["alertId"],
            "title": d["title"],
            "severity": d["severity"],
            "source": d["source"],
            "triggeredAt": d["createdAt"],
            "acknowledged": d["acknowledged"],
        }

    def alerts(self, db: Session) -> list[dict]:
        runtime_service.evaluate_alerts(db)
        guardrail_service.scan_recent(db)
        return [self._alert_out(a) for a in runtime_service.alerts(db, limit=100)]

    def acknowledge_alert(self, db: Session, alert_id: str, user: str = "operator") -> dict:
        return self._alert_out(runtime_service.acknowledge(db, alert_id, user))

    # --------------------------------------------------------------- audit
    def _audit_out(self, row) -> dict:
        return {
            "auditId": row.event_id,
            "traceId": row.resource_id or None,
            "actor": row.actor,
            "action": row.action,
            "timestamp": row.created_at,
            "metadata": row.meta or {},
        }

    def audit(self, db: Session, limit: int = 200) -> list[dict]:
        from app.services.administration import audit_service

        return [self._audit_out(r) for r in audit_service.query(db, limit=limit)]

    # -------------------------------------------------------------- search
    def search(self, db: Session, query: str) -> dict:
        needle = query.lower().strip()
        if not needle:
            return {"traces": [], "sessions": []}
        return {
            "traces": [t for t in self.traces(db, limit=200, search=needle)][:50],
            "sessions": [
                s
                for s in self.sessions(db, limit=200)
                if needle in s["title"].lower() or needle in s["sessionId"].lower()
            ][:50],
        }

    # -------------------------------------------------------------- export
    def export_trace(self, db: Session, trace_id: str) -> dict:
        return {
            "trace": self.trace(db, trace_id),
            "spans": self.spans(db, trace_id),
            "timeline": self.timeline(db, trace_id),
        }

    # ----------------------------------------------------------- dashboard
    def dashboard(self, db: Session) -> dict:
        runtime_service.evaluate_alerts(db)
        guardrail_service.scan_recent(db)

        active_traces = (
            db.scalar(
                select(func.count())
                .select_from(WorkflowRun)
                .where(WorkflowRun.status.notin_(TERMINAL))
            )
            or 0
        )

        wf_durations = [d for d in db.scalars(select(WorkflowRun.duration_ms)) if d]
        agent_durations = [d for d in db.scalars(select(AgentRun.duration_ms)) if d]
        all_durations = wf_durations + agent_durations
        average_latency = int(sum(all_durations) / len(all_durations)) if all_durations else 0

        wf_total = db.scalar(select(func.count()).select_from(WorkflowRun)) or 0
        wf_completed = (
            db.scalar(
                select(func.count())
                .select_from(WorkflowRun)
                .where(WorkflowRun.status == "Completed")
            )
            or 0
        )
        agent_total = db.scalar(select(func.count()).select_from(AgentRun)) or 0
        agent_success = (
            db.scalar(
                select(func.count()).select_from(AgentRun).where(AgentRun.success.is_(True))
            )
            or 0
        )
        finished = wf_total + agent_total
        successful = wf_completed + agent_success
        success_rate = round(successful / finished * 100, 1) if finished else 100.0

        day_ago = _now() - timedelta(hours=24)
        tokens_today = (
            db.scalar(
                select(func.coalesce(func.sum(AgentRun.tokens_used), 0)).where(
                    AgentRun.created_at >= day_ago
                )
            )
            or 0
        )
        safety_today = (
            db.scalar(
                select(func.count())
                .select_from(SafetyEvent)
                .where(SafetyEvent.detected_at >= day_ago)
            )
            or 0
        )
        active_alerts = (
            db.scalar(
                select(func.count())
                .select_from(RuntimeAlert)
                .where(RuntimeAlert.acknowledged.is_(False))
            )
            or 0
        )

        return {
            "activeTraces": active_traces,
            "averageLatencyMs": average_latency,
            "successRate": success_rate,
            "totalTokensToday": int(tokens_today),
            "totalCostToday": runtime_service.cost_for(int(tokens_today)),
            "safetyEventsToday": safety_today,
            "activeAlerts": active_alerts,
        }


observability_service = ObservabilityService()
