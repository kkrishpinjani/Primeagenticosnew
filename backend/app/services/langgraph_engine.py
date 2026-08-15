"""LangGraph workflow engine.

Compiles the saved node/edge graph into a real `StateGraph` and executes it with
a SQLite checkpointer. This is a genuinely better fit than a hand-rolled walk for
one reason: LangGraph's `interrupt()` pauses a run *inside* the graph and the
checkpointer persists that position, which is exactly what an approval gate is.
Resuming with `Command(resume=...)` continues from the interrupt rather than
replaying the graph.

The native engine remains the default because it produces a richer per-node
trace and does not need a checkpoint store. This engine is selected per workflow.
"""

import logging
import time
from pathlib import Path
from typing import Annotated, Any, TypedDict

from app.core.errors import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import Agent, Crew
from app.models.workflow import Workflow, WorkflowRun
from app.schemas.agent import AgentExecutionRequest
from app.services import langsmith_tracing
from app.services.event_bus import event_bus
from app.services.integrations import dify_client, n8n_client
from app.services.tool_loader import tool_loader

log = logging.getLogger(__name__)

CHECKPOINT_DB = Path(__file__).resolve().parents[2] / "langgraph_checkpoints.sqlite"


def _unavailable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)


def available() -> bool:
    try:
        import langgraph  # noqa: F401
        return True
    except ImportError:
        return False


def status_report() -> dict:
    if not available():
        return {
            "engine": "langgraph",
            "available": False,
            "detail": "langgraph is not installed. Run: pip install langgraph",
        }
    try:
        from langgraph.version import __version__ as version
    except Exception:  # noqa: BLE001
        version = "installed"
    return {
        "engine": "langgraph",
        "available": True,
        "version": version,
        "detail": (
            "Executes the graph as a LangGraph StateGraph. Approval gates use "
            "interrupt() with a persisted checkpoint."
        ),
    }


def _append(existing: list, new: list) -> list:
    """Reducer: node results accumulate rather than overwrite."""
    return (existing or []) + (new or [])


class GraphState(TypedDict):
    """State carried between nodes."""

    input: str
    steps: Annotated[list, _append]
    last_output: str
    # Set when an approval gate is rejected. A plain edge out of the gate would
    # otherwise fire regardless of the decision and run the rest of the graph.
    halted: bool


class LangGraphEngine:
    # ------------------------------------------------------------- helpers
    def _node_runner(self, db: Session, wf: Workflow, run: WorkflowRun, node: dict):
        """Build the callable LangGraph executes for one node."""
        data = node.get("data", {})
        kind = data.get("kind", "notification")
        label = data.get("label", kind.title())
        node_id = node["id"]

        def record(detail: str, ok: bool = True, skipped: bool = False, ms: int = 1) -> dict:
            return {
                "nodeId": node_id,
                "label": label,
                "kind": kind,
                "status": "skipped" if skipped else ("ok" if ok else "error"),
                "durationMs": ms,
                "detail": detail,
            }

        def unconfigured(reason: str) -> bool:
            return any(
                m in reason.lower()
                for m in ("not configured", "no memory store", "is wired in phase")
            )

        def run_node(state: GraphState) -> dict:
            started = time.perf_counter()
            text = state.get("input") or label

            if kind == "trigger":
                step = record(f"Triggered via {run.trigger}")

            elif kind == "agent":
                from app.services.agent_factory import agent_factory

                ref = data.get("ref")
                agent = (
                    db.query(Agent).filter(Agent.agent_id == ref).first() if ref else None
                )
                if not agent:
                    step = record("No agent bound to this node", ok=False)
                else:
                    try:
                        res = agent_factory.execute(
                            db, agent.agent_id, AgentExecutionRequest(input=text)
                        )
                        step = record(
                            f"{agent.name}: {res.toolCalls} tool call(s), {res.durationMs} ms",
                            ok=res.success,
                            ms=res.durationMs,
                        )
                        state = {**state, "last_output": res.output}
                    except HTTPException as exc:
                        step = record(f"{agent.name}: {exc.detail}", ok=False)

            elif kind == "crew":
                from app.services.dynamic_crew import dynamic_crew

                ref = data.get("ref")
                crew = db.query(Crew).filter(Crew.crew_id == ref).first() if ref else None
                if not crew:
                    step = record("No crew bound to this node", ok=False)
                else:
                    try:
                        res = dynamic_crew.execute(db, crew.crew_id, text)
                        step = record(
                            f"{crew.name}: {len(res.steps)} agent(s), {res.totalDurationMs} ms",
                            ok=res.success,
                            ms=res.totalDurationMs,
                        )
                    except HTTPException as exc:
                        step = record(f"{crew.name}: {exc.detail}", ok=False)

            elif kind == "tool":
                ref = data.get("ref")
                tool = tool_loader.get(db, ref) if ref else None
                if not tool:
                    step = record("No tool bound to this node", ok=False)
                else:
                    res = tool_loader.execute(db, tool, tool_loader.default_payload(tool))
                    if res.success:
                        step = record(
                            f"{tool.name} responded in {res.durationMs} ms", ms=res.durationMs
                        )
                    else:
                        reason = res.error or "unknown error"
                        step = record(
                            f"{tool.name} {'skipped' if unconfigured(reason) else 'failed'} â€” {reason}",
                            ok=False,
                            skipped=unconfigured(reason),
                        )

            elif kind == "n8n":
                res = n8n_client.trigger(
                    data.get("ref") or label,
                    {"runId": run.run_id, "workflow": wf.name, "input": text},
                )
                step = record(res.detail, ok=res.success, skipped=unconfigured(res.detail))

            elif kind == "dify":
                res = dify_client.run(data.get("ref") or label, {}, query=text)
                step = record(res.detail, ok=res.success, skipped=unconfigured(res.detail))

            elif kind == "notification":
                step = record(
                    f"Notification to '{data.get('ref') or label}' skipped â€” no delivery "
                    "channel configured.",
                    ok=False,
                    skipped=True,
                )

            elif kind == "end":
                step = record("Workflow finished")

            else:
                step = record(f"Executed {kind}")

            step["durationMs"] = max(step["durationMs"], int((time.perf_counter() - started) * 1000))

            event_bus.publish(
                f"{wf.name} Â· {step['label']}: {step['detail']}",
                channel="workflow",
                level={"error": "error", "skipped": "warning"}.get(step["status"], "info"),
                source=wf.name,
                meta={"runId": run.run_id, "nodeId": node_id, "engine": "langgraph"},
            )
            return {"steps": [step], "last_output": state.get("last_output", "")}

        return run_node

    def _approval_node(self, db: Session, wf: Workflow, run: WorkflowRun, node: dict):
        """A node that halts the graph until a human decides."""
        from langgraph.types import interrupt

        data = node.get("data", {})
        label = data.get("label", "Approval")
        node_id = node["id"]

        def gate(state: GraphState) -> dict:
            # interrupt() raises out of the graph; the checkpointer stores the
            # exact position so resume continues here rather than replaying.
            decision = interrupt(
                {
                    "nodeId": node_id,
                    "label": label,
                    "workflow": wf.name,
                    "runId": run.run_id,
                    "input": state.get("input", ""),
                }
            )

            approved = bool(decision.get("approved")) if isinstance(decision, dict) else bool(decision)
            note = decision.get("note", "") if isinstance(decision, dict) else ""
            verdict = "Approved" if approved else "Rejected"

            return {
                "steps": [
                    {
                        "nodeId": node_id,
                        "label": label,
                        "kind": "approval",
                        "status": "ok" if approved else "error",
                        "durationMs": 0,
                        "detail": f"{verdict} â€” {note}" if note else verdict,
                    }
                ],
                "last_output": state.get("last_output", ""),
                "halted": not approved,
            }

        return gate

    # --------------------------------------------------------------- build
    def compile_graph(self, db: Session, wf: Workflow, run: WorkflowRun):
        try:
            from langgraph.graph import END, START, StateGraph
        except ImportError as exc:
            raise _unavailable("langgraph is not installed.") from exc

        nodes = {n["id"]: n for n in wf.nodes}
        if not nodes:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This workflow has no nodes.",
            )

        builder = StateGraph(GraphState)
        for node_id, node in nodes.items():
            kind = node.get("data", {}).get("kind")
            builder.add_node(
                node_id,
                self._approval_node(db, wf, run, node)
                if kind == "approval"
                else self._node_runner(db, wf, run, node),
            )

        targets = {e["target"] for e in wf.edges}
        starts = [n for n in nodes if n not in targets] or [next(iter(nodes))]
        for node_id in starts:
            builder.add_edge(START, node_id)

        outgoing: dict[str, list[str]] = {}
        for edge in wf.edges:
            if edge["source"] in nodes and edge["target"] in nodes:
                outgoing.setdefault(edge["source"], []).append(edge["target"])

        for node_id, node in nodes.items():
            targets = outgoing.get(node_id, [])
            if not targets:
                builder.add_edge(node_id, END)
                continue

            if node.get("data", {}).get("kind") == "approval":
                # A rejected gate must end the run. A plain edge would fire
                # regardless of the decision, so route on the halted flag.
                def _router(state: GraphState, _targets=targets):
                    return END if state.get("halted") else _targets

                builder.add_conditional_edges(node_id, _router, [END, *targets])
            else:
                for target in targets:
                    builder.add_edge(node_id, target)

        from langgraph.checkpoint.sqlite import SqliteSaver

        # A run's position must survive a restart, so the checkpointer is on
        # disk rather than in memory.
        self._checkpointer_cm = SqliteSaver.from_conn_string(str(CHECKPOINT_DB))
        checkpointer = self._checkpointer_cm.__enter__()
        return builder.compile(checkpointer=checkpointer)

    def _close(self) -> None:
        cm = getattr(self, "_checkpointer_cm", None)
        if cm is not None:
            try:
                cm.__exit__(None, None, None)
            except Exception:  # noqa: BLE001
                pass
            self._checkpointer_cm = None

    # ----------------------------------------------------------- execution
    @staticmethod
    def _thread(run: WorkflowRun) -> dict:
        # One LangGraph thread per run; this is the key the checkpointer uses
        # to find where an interrupted run left off.
        return {"configurable": {"thread_id": run.run_id}}

    def _persist(self, db: Session, run: WorkflowRun, state: dict) -> None:
        steps = state.get("steps", [])
        run.steps = list(steps)
        run.duration_ms = sum(s.get("durationMs", 0) for s in steps)
        db.commit()

    def _finish(self, db: Session, wf: Workflow, run: WorkflowRun, interrupted: bool) -> None:
        from app.services.workflow_executor import _now, workflow_executor

        steps = run.steps or []
        if interrupted:
            run.status = "AwaitingApproval"
            db.commit()
            return

        failed = [s for s in steps if s.get("status") == "error"]
        skipped = [s for s in steps if s.get("status") == "skipped"]

        run.status = "Failed" if failed else "Completed"
        run.current_node = None
        run.finished_at = _now()
        run.error = (
            failed[0]["detail"]
            if failed
            else (
                f"{len(skipped)} step(s) skipped â€” no backing system configured: "
                + ", ".join(s["label"] for s in skipped)
                if skipped
                else None
            )
        )
        db.commit()

        event_bus.publish(
            f"{wf.name} {'failed' if failed else 'completed'} in {run.duration_ms} ms "
            f"(LangGraph)",
            channel="workflow",
            level="error" if failed else ("warning" if skipped else "success"),
            source=wf.name,
            meta={"runId": run.run_id, "engine": "langgraph"},
        )
        workflow_executor._record_outcome(
            db, wf, success=not failed, duration=run.duration_ms
        )

    def execute(self, db: Session, wf: Workflow, run: WorkflowRun) -> WorkflowRun:
        langsmith_tracing.configure()
        graph = self.compile_graph(db, wf, run)

        event_bus.publish(
            f"{wf.name} started on LangGraph",
            channel="workflow",
            source=wf.name,
            meta={"runId": run.run_id, "engine": "langgraph"},
        )

        try:
            config = {
                **self._thread(run),
                **langsmith_tracing.run_metadata("langgraph", workflow=wf.name),
            }
            result = graph.invoke(
                {"input": run.input or "", "steps": [], "last_output": ""}, config
            )
            self._persist(db, run, result)

            snapshot = graph.get_state(self._thread(run))
            interrupted = bool(snapshot.interrupts)

            if interrupted:
                payload = snapshot.interrupts[0].value or {}
                node_id = payload.get("nodeId")
                run.current_node = node_id
                run.steps = list(run.steps or []) + [
                    {
                        "nodeId": node_id,
                        "label": payload.get("label", "Approval"),
                        "kind": "approval",
                        "status": "waiting",
                        "durationMs": 0,
                        "detail": "Waiting for a human decision",
                    }
                ]
                db.commit()
                node = next((n for n in wf.nodes if n["id"] == node_id), None)
                if node:
                    from app.services.workflow_executor import workflow_executor

                    workflow_executor._raise_approval(db, wf, run, node)

            self._finish(db, wf, run, interrupted)
        finally:
            self._close()

        db.refresh(run)
        return run

    def resume(self, db: Session, run: WorkflowRun, *, approved: bool, note: str) -> None:
        """Continue an interrupted graph from its checkpoint."""
        from langgraph.types import Command

        wf = run.workflow
        langsmith_tracing.configure()
        graph = self.compile_graph(db, wf, run)

        # Drop the placeholder 'waiting' row; the gate node emits the real one.
        run.steps = [
            s for s in (run.steps or []) if not (s.get("status") == "waiting")
        ]
        db.commit()

        try:
            result = graph.invoke(
                Command(resume={"approved": approved, "note": note}),
                {
                    **self._thread(run),
                    **langsmith_tracing.run_metadata("langgraph", workflow=wf.name),
                },
            )
            # invoke() returns only this leg's state; merge with what ran before.
            merged = list(run.steps or []) + list(result.get("steps", []))
            run.steps = merged
            run.duration_ms = sum(s.get("durationMs", 0) for s in merged)
            db.commit()

            snapshot = graph.get_state(self._thread(run))
            if snapshot.interrupts:
                # Another gate further down the graph.
                payload = snapshot.interrupts[0].value or {}
                run.current_node = payload.get("nodeId")
                db.commit()
                node = next((n for n in wf.nodes if n["id"] == run.current_node), None)
                if node:
                    from app.services.workflow_executor import workflow_executor

                    workflow_executor._raise_approval(db, wf, run, node)
                self._finish(db, wf, run, True)
                return

            if not approved:
                from app.services.workflow_executor import _now, workflow_executor

                run.status = "Cancelled"
                run.current_node = None
                run.finished_at = _now()
                db.commit()
                workflow_executor._record_outcome(
                    db, wf, success=False, duration=run.duration_ms
                )
                return

            self._finish(db, wf, run, False)
        finally:
            self._close()


langgraph_engine = LangGraphEngine()
