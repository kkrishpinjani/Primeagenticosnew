"""Workflow execution: walks the saved node/edge graph.

The graph the React Flow canvas saves IS the execution plan — there is no second
representation. Execution starts at the trigger node and follows outgoing edges
breadth-first, executing each node by its `data.kind`.

Approval nodes are the interesting case: hitting one creates an Approval record,
parks the run as `AwaitingApproval` with `current_node` set, and returns. The
approval engine calls `resume()` on a decision, which continues from that node —
so a paused run survives a server restart, because the position is in the row,
not in memory.
"""

import time
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent, Crew, public_id
from app.models.workflow import Approval, Workflow, WorkflowRun
from app.schemas.agent import AgentExecutionRequest
from app.services.agent_factory import agent_factory
from app.services.dynamic_crew import dynamic_crew
from app.services.event_bus import event_bus
from app.services.integrations import dify_client, n8n_client
from app.services.tool_loader import tool_loader

# A run may not exceed this many node visits — cheap protection against a
# cycle drawn on the canvas.
MAX_NODE_VISITS = 60


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class WorkflowExecutor:
    # ---------------------------------------------------------------- CRUD
    def list_workflows(self, db: Session) -> list[Workflow]:
        return list(db.scalars(select(Workflow).order_by(Workflow.updated_at.desc())))

    def get(self, db: Session, workflow_id: str) -> Workflow:
        wf = db.scalar(select(Workflow).where(Workflow.workflow_id == workflow_id))
        if not wf:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Workflow '{workflow_id}' was not found",
            )
        return wf

    def create(self, db: Session, data) -> Workflow:
        wf = Workflow(
            workflow_id=public_id("wf"),
            name=data.name,
            description=data.description,
            trigger=data.trigger,
            engine=getattr(data, "engine", "native"),
            nodes=[n.model_dump() for n in data.nodes],
            edges=[e.model_dump() for e in data.edges],
        )
        db.add(wf)
        db.commit()
        db.refresh(wf)
        event_bus.publish(f"Workflow '{wf.name}' created", channel="workflow", source="studio")
        return wf

    def update(self, db: Session, workflow_id: str, data) -> Workflow:
        wf = self.get(db, workflow_id)
        wf.name = data.name
        wf.description = data.description
        wf.trigger = data.trigger
        wf.status = data.status
        wf.engine = data.engine
        wf.nodes = [n.model_dump() for n in data.nodes]
        wf.edges = [e.model_dump() for e in data.edges]
        db.commit()
        db.refresh(wf)
        event_bus.publish(f"Workflow '{wf.name}' saved", channel="workflow", source="studio")
        return wf

    def delete(self, db: Session, workflow_id: str) -> None:
        wf = self.get(db, workflow_id)
        db.delete(wf)
        db.commit()

    # ------------------------------------------------------------ Traversal
    def _index(self, wf: Workflow) -> tuple[dict, dict]:
        nodes = {n["id"]: n for n in wf.nodes}
        outgoing: dict[str, list[str]] = {n_id: [] for n_id in nodes}
        for edge in wf.edges:
            if edge["source"] in outgoing:
                outgoing[edge["source"]].append(edge["target"])
        return nodes, outgoing

    def _start_node(self, nodes: dict) -> str | None:
        for node_id, node in nodes.items():
            if node.get("data", {}).get("kind") == "trigger":
                return node_id
        return next(iter(nodes), None)

    # ------------------------------------------------------------ Node work
    def _run_node(self, db: Session, node: dict, run: WorkflowRun) -> dict:
        data = node.get("data", {})
        kind = data.get("kind", "notification")
        label = data.get("label", kind.title())
        wf_name = run.workflow.name
        started = time.perf_counter()

        def done(detail: str, ok: bool = True, skipped: bool = False) -> dict:
            """
            `skipped` separates "this step has no backing system configured"
            from "this step broke". A missing integration should not abort an
            otherwise healthy run — the operator sees exactly what did not
            happen and the pipeline carries on. A genuine error still halts.
            """
            return {
                "nodeId": node["id"],
                "label": label,
                "kind": kind,
                "status": "skipped" if skipped else ("ok" if ok else "error"),
                "durationMs": int((time.perf_counter() - started) * 1000) or 1,
                "detail": detail,
            }

        def unconfigured(reason: str) -> bool:
            return any(
                marker in reason.lower()
                for marker in ("not configured", "no memory store", "is wired in phase")
            )

        if kind == "trigger":
            return done(f"Triggered via {run.trigger}")

        if kind == "agent":
            ref = data.get("ref")
            agent = db.scalar(select(Agent).where(Agent.agent_id == ref)) if ref else None
            if not agent:
                return done("No agent bound to this node", ok=False)
            try:
                result = agent_factory.execute(
                    db, agent.agent_id, AgentExecutionRequest(input=run.input or label)
                )
                return done(
                    f"{agent.name}: {result.toolCalls} tool call(s), "
                    f"{result.durationMs} ms",
                    ok=result.success,
                )
            except HTTPException as exc:
                return done(f"{agent.name}: {exc.detail}", ok=False)

        if kind == "crew":
            ref = data.get("ref")
            crew = db.scalar(select(Crew).where(Crew.crew_id == ref)) if ref else None
            if not crew:
                return done("No crew bound to this node", ok=False)
            try:
                result = dynamic_crew.execute(db, crew.crew_id, run.input or label)
                return done(
                    f"{crew.name}: {len(result.steps)} agent(s), {result.totalDurationMs} ms",
                    ok=result.success,
                )
            except HTTPException as exc:
                return done(f"{crew.name}: {exc.detail}", ok=False)

        if kind == "tool":
            ref = data.get("ref")
            tool = tool_loader.get(db, ref) if ref else None
            if not tool:
                return done("No tool bound to this node", ok=False)
            result = tool_loader.execute(db, tool, tool_loader.default_payload(tool))
            if result.success:
                return done(f"{tool.name} responded in {result.durationMs} ms")
            reason = result.error or "unknown error"
            return done(
                f"{tool.name} skipped — {reason}" if unconfigured(reason)
                else f"{tool.name} failed: {reason}",
                ok=False,
                skipped=unconfigured(reason),
            )

        if kind == "n8n":
            target = data.get("ref") or label
            result = n8n_client.trigger(
                target, {"runId": run.run_id, "workflow": wf_name, "input": run.input}
            )
            return done(
                result.detail, ok=result.success, skipped=unconfigured(result.detail)
            )

        if kind == "dify":
            target = data.get("ref") or label
            result = dify_client.run(target, {}, query=run.input or label)
            return done(
                result.detail, ok=result.success, skipped=unconfigured(result.detail)
            )

        if kind == "notification":
            # Email and Slack need credentials we do not have; say so rather
            # than reporting a delivery that never happened.
            target = data.get("ref") or label
            return done(
                f"Notification to '{target}' skipped — no delivery channel is "
                "configured (set SMTP_* or SLACK_BOT_TOKEN to actually send).",
                ok=False,
                skipped=True,
            )

        if kind == "end":
            return done("Workflow finished")

        return done(f"Executed {kind}")

    def _raise_approval(self, db: Session, wf: Workflow, run: WorkflowRun, node: dict) -> Approval:
        data = node.get("data", {})
        priority = data.get("priority", "High")
        approval = Approval(
            approval_id=public_id("apr"),
            title=data.get("label") or f"Approval required — {wf.name}",
            description=data.get("ref")
            or f"Workflow '{wf.name}' is paused at an approval gate and needs a decision.",
            requester=f"Workflow · {wf.name}",
            category="Workflow",
            status="Pending",
            priority=priority,
            risk_score=int(data.get("risk", 55)),
            payload={
                "workflow": wf.name,
                "workflowId": wf.workflow_id,
                "runId": run.run_id,
                "node": data.get("label", node["id"]),
                "input": run.input or "—",
            },
            run_id=run.run_id,
            node_id=node["id"],
            sla_due_at=_now() + timedelta(hours=4),
        )
        db.add(approval)
        db.commit()
        event_bus.publish(
            f"Approval required: {approval.title}",
            channel="approval",
            level="warning",
            source=wf.name,
            meta={"approvalId": approval.approval_id, "runId": run.run_id},
        )
        return approval

    # ------------------------------------------------------------ Execution
    def _walk(self, db: Session, wf: Workflow, run: WorkflowRun, from_node: str) -> None:
        """Continue a run from `from_node`. Commits progress as it goes."""
        nodes, outgoing = self._index(wf)
        steps: list[dict] = list(run.steps or [])
        queue = [from_node]
        seen: set[str] = {s["nodeId"] for s in steps}
        visits = 0

        while queue:
            node_id = queue.pop(0)
            node = nodes.get(node_id)
            if not node or node_id in seen:
                continue

            visits += 1
            if visits > MAX_NODE_VISITS:
                run.status = "Failed"
                run.error = "Execution stopped: node limit exceeded (is the graph cyclic?)"
                run.finished_at = _now()
                run.steps = steps
                db.commit()
                return

            kind = node.get("data", {}).get("kind")

            if kind == "approval":
                # Park the run; approval_engine.resume() picks it up from here.
                run.status = "AwaitingApproval"
                run.current_node = node_id
                run.steps = steps + [
                    {
                        "nodeId": node_id,
                        "label": node.get("data", {}).get("label", "Approval"),
                        "kind": "approval",
                        "status": "waiting",
                        "durationMs": 0,
                        "detail": "Waiting for a human decision",
                    }
                ]
                db.commit()
                self._raise_approval(db, wf, run, node)
                return

            seen.add(node_id)
            step = self._run_node(db, node, run)
            steps.append(step)
            run.steps = list(steps)
            run.current_node = node_id
            db.commit()

            event_bus.publish(
                f"{wf.name} · {step['label']}: {step['detail']}",
                channel="workflow",
                level={"error": "error", "skipped": "warning"}.get(step["status"], "info"),
                source=wf.name,
                meta={"runId": run.run_id, "nodeId": node_id},
            )

            # A skipped step is not a failure — carry on down the graph.
            if step["status"] == "error":
                run.status = "Failed"
                run.error = step["detail"]
                run.finished_at = _now()
                run.duration_ms = sum(s["durationMs"] for s in steps)
                db.commit()
                event_bus.publish(
                    f"{wf.name} failed at {step['label']}",
                    channel="workflow",
                    level="error",
                    source=wf.name,
                    meta={"runId": run.run_id},
                )
                self._record_outcome(db, wf, success=False, duration=run.duration_ms)
                return

            queue.extend(outgoing.get(node_id, []))

        skipped = [s for s in steps if s["status"] == "skipped"]

        run.status = "Completed"
        run.current_node = None
        run.finished_at = _now()
        run.duration_ms = sum(s["durationMs"] for s in steps)
        run.steps = steps
        # Surfaced on the run so the UI can say what did not happen, without
        # pretending the whole pipeline failed.
        run.error = (
            f"{len(skipped)} step(s) skipped — no backing system configured: "
            + ", ".join(s["label"] for s in skipped)
            if skipped
            else None
        )
        db.commit()

        event_bus.publish(
            f"{wf.name} completed in {run.duration_ms} ms"
            + (f" ({len(skipped)} step(s) skipped)" if skipped else ""),
            channel="workflow",
            level="warning" if skipped else "success",
            source=wf.name,
            meta={"runId": run.run_id},
        )
        self._record_outcome(db, wf, success=True, duration=run.duration_ms)

    def _record_outcome(self, db: Session, wf: Workflow, *, success: bool, duration: int) -> None:
        prior = wf.executions
        wf.avg_duration_ms = int((wf.avg_duration_ms * prior + duration) / (prior + 1))
        wf.success_rate = round(
            (wf.success_rate * prior + (100 if success else 0)) / (prior + 1), 1
        )
        wf.executions = prior + 1
        db.commit()

    def execute(self, db: Session, workflow_id: str, payload) -> WorkflowRun:
        wf = self.get(db, workflow_id)

        if not wf.nodes:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This workflow has no nodes. Add a trigger and at least one step.",
            )
        if not wf.is_enabled:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Workflow '{wf.name}' is disabled.",
            )

        run = WorkflowRun(
            run_id=public_id("wfr"),
            workflow_pk=wf.id,
            status="Running",
            trigger=payload.trigger,
            input=payload.input,
            steps=[],
        )
        db.add(run)
        db.commit()
        db.refresh(run)

        if wf.engine == "langgraph":
            # Imported here so langgraph stays out of the import graph when the
            # native engine is in use.
            from app.services.langgraph_engine import langgraph_engine

            return langgraph_engine.execute(db, wf, run)

        event_bus.publish(
            f"{wf.name} started",
            channel="workflow",
            source=wf.name,
            meta={"runId": run.run_id},
        )

        nodes, _ = self._index(wf)
        start = self._start_node(nodes)
        if not start:
            run.status = "Failed"
            run.error = "No start node"
            db.commit()
            return run

        self._walk(db, wf, run, start)
        db.refresh(run)
        return run

    def resume(self, db: Session, run: WorkflowRun, *, approved: bool, note: str) -> None:
        """Continue a parked run after an approval decision."""
        wf = run.workflow

        if wf.engine == "langgraph":
            from app.services.langgraph_engine import langgraph_engine

            langgraph_engine.resume(db, run, approved=approved, note=note)
            return

        paused_at = run.current_node

        verdict = "Approved" if approved else "Rejected"
        detail = f"{verdict} — {note}" if note else verdict

        # Rebuild the list with fresh dicts rather than mutating the loaded ones:
        # a JSON column is compared by value against the last loaded state, so an
        # in-place edit emits no UPDATE and is then discarded when commit expires
        # the instance.
        run.steps = [
            {**step, "status": "ok" if approved else "error", "detail": detail}
            if step["nodeId"] == paused_at and step["status"] == "waiting"
            else step
            for step in (run.steps or [])
        ]
        steps = list(run.steps)
        db.commit()

        if not approved:
            run.status = "Cancelled"
            run.current_node = None
            run.finished_at = _now()
            run.duration_ms = sum(s["durationMs"] for s in steps)
            db.commit()
            event_bus.publish(
                f"{wf.name} cancelled by reviewer",
                channel="workflow",
                level="warning",
                source=wf.name,
                meta={"runId": run.run_id},
            )
            self._record_outcome(db, wf, success=False, duration=run.duration_ms)
            return

        run.status = "Running"
        db.commit()

        # Continue with whatever the approval node points at.
        _, outgoing = self._index(wf)
        nexts = outgoing.get(paused_at or "", [])
        if not nexts:
            run.status = "Completed"
            run.current_node = None
            run.finished_at = _now()
            run.duration_ms = sum(s["durationMs"] for s in steps)
            db.commit()
            self._record_outcome(db, wf, success=True, duration=run.duration_ms)
            return

        for node_id in nexts:
            self._walk(db, wf, run, node_id)
            if run.status in ("Failed", "AwaitingApproval"):
                return

    # ----------------------------------------------------------------- Runs
    def runs(self, db: Session, workflow_id: str | None = None, limit: int = 25):
        stmt = select(WorkflowRun).order_by(WorkflowRun.started_at.desc()).limit(limit)
        if workflow_id:
            wf = self.get(db, workflow_id)
            stmt = stmt.where(WorkflowRun.workflow_pk == wf.id)
        return list(db.scalars(stmt))

    def get_run(self, db: Session, run_id: str) -> WorkflowRun:
        run = db.scalar(select(WorkflowRun).where(WorkflowRun.run_id == run_id))
        if not run:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Run '{run_id}' was not found",
            )
        return run

    def to_out(self, run: WorkflowRun) -> dict:
        return {
            "runId": run.run_id,
            "workflowId": run.workflow.workflow_id,
            "workflowName": run.workflow.name,
            "status": run.status,
            "trigger": run.trigger,
            "input": run.input,
            "steps": run.steps or [],
            "currentNode": run.current_node,
            "durationMs": run.duration_ms,
            "error": run.error,
            "startedAt": run.started_at,
            "finishedAt": run.finished_at,
        }


workflow_executor = WorkflowExecutor()
