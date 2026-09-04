"""
Isolated CrewAI execution process.

WHY THIS IS A SEPARATE PROCESS
------------------------------
CrewAI's dependency tree requires starlette >= 1.5, while FastAPI 0.115 pins
starlette < 0.42. Installing CrewAI into the API's environment silently breaks
the API. So CrewAI lives in its own virtualenv (`.venv-crewai`) and is invoked
as a subprocess: a JSON spec on stdin, a JSON result on stdout.

The tool implementations are NOT duplicated — this process imports the very same
`app.services.tools` registry the native engine uses, so Calculator, SQL Query,
Python Sandbox and the rest behave identically under both engines.

Contract
--------
stdin  : {"model", "baseUrl", "process", "agents": [...], "tasks": [...]}
stdout : {"success", "steps": [...], "summary", "raw"} — or {"success": false, "error"}
Anything CrewAI prints to stderr is left there; only stdout carries the result.
"""

import contextlib
import io
import json
import os
import sys
import time
import traceback
import uuid
from pathlib import Path
from typing import Any

# The API package lives one directory up; import it for the tool registry.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# CrewAI phones home and prints banners by default; a demo box needs neither.
os.environ.setdefault("CREWAI_TELEMETRY_OPT_OUT", "true")
os.environ.setdefault("CREWAI_TRACING_ENABLED", "false")
os.environ.setdefault("OTEL_SDK_DISABLED", "true")

# CrewAI (and its Rich console) writes banners to stdout. Fencing our payload
# means the caller can always find it regardless of what else got printed.
BEGIN = "<<<PRIMEAGENTIC_RESULT_BEGIN>>>"
END = "<<<PRIMEAGENTIC_RESULT_END>>>"

# Real stdout, captured before anything can redirect it.
_STDOUT = sys.stdout


def _emit(payload: dict) -> None:
    _STDOUT.write(BEGIN)
    json.dump(payload, _STDOUT, default=str)
    _STDOUT.write(END)
    _STDOUT.flush()


def _fail(message: str, detail: str = "") -> None:
    _emit({"success": False, "error": message, "detail": detail})
    sys.exit(0)  # a failed crew is data, not a crashed process


try:
    from crewai import Agent, Crew, LLM, Process, Task
    from crewai.tools import BaseTool
    # `step_callback` is a documented Agent/Crew field but does not actually
    # fire in the installed version (1.15.x) for this LLM's execution path —
    # verified empirically (0 calls across a real Ollama-backed run). CrewAI's
    # own console output goes through its typed event bus instead, so that is
    # what live logging hooks into. AgentAction/AgentFinish are the payload
    # types carried by AgentLogsExecutionEvent.formatted_answer below — not
    # part of crewai's public top-level API, but the real location in this
    # installed version.
    from crewai.agents.parser import AgentAction, AgentFinish
    from crewai.events import (
        AgentLogsExecutionEvent,
        AgentLogsStartedEvent,
        ToolUsageErrorEvent,
        ToolUsageFinishedEvent,
        crewai_event_bus,
    )
    from pydantic import BaseModel, Field, create_model
except Exception as exc:  # noqa: BLE001
    _fail(f"CrewAI is not installed in the sidecar environment: {exc}")

try:
    from app.services.tools import registry as tool_registry
except Exception as exc:  # noqa: BLE001
    _fail(f"Could not import the shared tool registry: {exc}")


# ---------------------------------------------------------------------------
# Tool bridging
# ---------------------------------------------------------------------------

_JSON_TO_PY = {
    "string": str,
    "integer": int,
    "number": float,
    "boolean": bool,
    "object": dict,
    "array": list,
}


def _args_model(tool_key: str, parameters: dict) -> type[BaseModel]:
    """Build a pydantic args schema from the tool's JSON schema."""
    props = parameters.get("properties", {})
    required = set(parameters.get("required", []))
    fields: dict[str, Any] = {}
    for name, spec in props.items():
        py_type = _JSON_TO_PY.get(spec.get("type", "string"), str)
        description = spec.get("description", "")
        if name in required:
            fields[name] = (py_type, Field(..., description=description))
        else:
            fields[name] = (py_type | None, Field(default=None, description=description))
    return create_model(f"{tool_key.title().replace('_', '')}Args", **fields)


def build_tool(display_name: str, db_session) -> BaseTool | None:
    """Wrap one registry tool as a CrewAI tool."""
    spec = tool_registry.TOOL_REGISTRY.get(display_name)
    if not spec:
        return None

    schema = tool_registry.tool_schema(display_name)
    if not schema:
        return None

    args_model = _args_model(spec.key, spec.parameters)
    needs_db = spec.needs_db

    class RegistryTool(BaseTool):
        name: str = display_name
        description: str = tool_registry.describe(spec)
        args_schema: type[BaseModel] = args_model

        def _run(self, **kwargs: Any) -> str:
            # Drop the nulls pydantic filled in for optional fields.
            cleaned = {k: v for k, v in kwargs.items() if v is not None}
            outcome = tool_registry.run_tool(
                display_name, cleaned, db_session if needs_db else None
            )
            if not outcome.success:
                return f"Tool error: {outcome.error}"
            return json.dumps(outcome.output, default=str)[:4000]

    return RegistryTool()


# CrewAI's event bus dispatches sync handlers on its own ThreadPoolExecutor —
# concurrently with the main thread running crew.kickoff() — so a live-logging
# write can never reuse the main thread's `open_session()` handle. Each write
# instead opens a short-lived Session off this dedicated, lazily-created
# engine; engines are thread-safe to share, Sessions are not.
_event_sessionmaker = None


def _event_session_factory(database_url: str):
    global _event_sessionmaker
    if _event_sessionmaker is None:
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker

        connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
        engine = create_engine(database_url, connect_args=connect_args, pool_pre_ping=True)
        _event_sessionmaker = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    return _event_sessionmaker


def _log_live_step(database_url: str, source: str, message: str, *, level: str = "info", meta: dict | None = None) -> None:
    """Write one execution step straight into `event_records` (channel="crew").

    The sidecar has no route back to the API process's in-memory event bus,
    but it can open its own connection to the same database `event_bus.
    publish()` persists to. Inserting directly here is what turns the Logs
    tab from a start/finish bookend into real per-step CrewAI activity, at
    the actual cadence the crew runs at, not a poll-then-fake. A logging
    failure must never take down a real crew run.
    """
    if not database_url or not message:
        return
    try:
        from app.models.workflow import EventRecord

        session = _event_session_factory(database_url)()
        try:
            session.add(
                EventRecord(
                    event_id=f"ev_{uuid.uuid4().hex[:12]}",
                    channel="crew",
                    level=level,
                    source=source[:80],
                    message=message[:4000],
                    meta=meta or {},
                )
            )
            session.commit()
        finally:
            session.close()
    except Exception:  # noqa: BLE001 - a logging hiccup must not fail the run
        pass


def _register_live_log_handlers(database_url: str, crew_name: str) -> None:
    """Subscribe to CrewAI's real event bus for the lifetime of this process.

    Verified against a real run (Ollama qwen2.5, which advertises native tool
    calling): a tool round-trip never surfaces as an `AgentAction` there — it
    only fires `ToolUsageFinishedEvent`/`ToolUsageErrorEvent`, bypassing
    `AgentLogsExecutionEvent` entirely. So both are wired: ToolUsage* is what
    actually fires for this deployment's models; the AgentAction branch below
    is kept for the classic ReAct loop older/non-function-calling models use,
    where CrewAI's own verbose output would come from the same object.
    `AgentLogsExecutionEvent`'s AgentFinish branch (the agent's final answer)
    fires on every execution path CrewAI has and was verified live for both.
    """

    @crewai_event_bus.on(AgentLogsStartedEvent)
    def _on_started(source: Any, event: AgentLogsStartedEvent) -> None:  # noqa: ANN401
        description = (event.task_description or "").strip()
        if description:
            _log_live_step(
                database_url,
                event.agent_role,
                f"Starting: {description[:300]}",
                meta={"engine": "crewai", "crew": crew_name, "kind": "start"},
            )

    @crewai_event_bus.on(AgentLogsExecutionEvent)
    def _on_execution(source: Any, event: AgentLogsExecutionEvent) -> None:  # noqa: ANN401
        answer = event.formatted_answer

        if isinstance(answer, AgentFinish):
            text = (answer.thought or "").strip() or str(answer.text or answer.output or "").strip()
            if text:
                _log_live_step(
                    database_url,
                    event.agent_role,
                    f"Finished: {text[:300]}",
                    meta={"engine": "crewai", "crew": crew_name, "kind": "finish"},
                )
            return

        if isinstance(answer, AgentAction):
            thought = (answer.thought or "").strip()[:300]
            tool_input = str(answer.tool_input or "")[:200]
            result = str(answer.result or "").strip()[:300]
            is_error = result.startswith("Tool error:")
            pieces = [p for p in (thought, f"used {answer.tool}({tool_input})") if p]
            if result:
                pieces.append(f"→ {result}")
            _log_live_step(
                database_url,
                event.agent_role,
                " — ".join(pieces),
                level="warning" if is_error else "info",
                meta={"engine": "crewai", "crew": crew_name, "kind": "action", "tool": answer.tool},
            )

    @crewai_event_bus.on(ToolUsageFinishedEvent)
    def _on_tool_finished(source: Any, event: ToolUsageFinishedEvent) -> None:  # noqa: ANN401
        args = event.tool_args
        args_str = ", ".join(f"{k}={v}" for k, v in args.items()) if isinstance(args, dict) else str(args)
        output = str(event.output)[:300]
        failed = event.failure is not None
        _log_live_step(
            database_url,
            event.agent_role or crew_name,
            f"used {event.tool_name}({args_str[:200]}) → {output}",
            level="warning" if failed else "info",
            meta={"engine": "crewai", "crew": crew_name, "kind": "tool", "tool": event.tool_name},
        )

    @crewai_event_bus.on(ToolUsageErrorEvent)
    def _on_tool_error(source: Any, event: ToolUsageErrorEvent) -> None:  # noqa: ANN401
        _log_live_step(
            database_url,
            event.agent_role or crew_name,
            f"tool error in {event.tool_name}: {str(event.error)[:300]}",
            level="error",
            meta={"engine": "crewai", "crew": crew_name, "kind": "tool_error", "tool": event.tool_name},
        )


def open_session(database_url: str):
    """A session only if some tool actually needs one."""
    if not database_url:
        return None
    try:
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker

        connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
        engine = create_engine(database_url, connect_args=connect_args, pool_pre_ping=True)
        return sessionmaker(bind=engine, autoflush=False, autocommit=False)()
    except Exception:  # noqa: BLE001 - SQL tools will report the failure themselves
        return None


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main() -> None:
    try:
        # lstrip the BOM: harmless from the API, but present if a spec is piped
        # in from a file written by a Windows editor.
        spec = json.loads(sys.stdin.read().lstrip("﻿").strip())
    except Exception as exc:  # noqa: BLE001
        _fail(f"Invalid input spec: {exc}")

    model = spec.get("model") or "qwen2.5:7b"
    base_url = spec.get("baseUrl") or "http://127.0.0.1:11434"
    process_name = (spec.get("process") or "sequential").lower()
    crew_name = spec.get("crewName") or "Crew"
    agent_specs = spec.get("agents") or []
    task_specs = spec.get("tasks") or []

    if not agent_specs:
        _fail("No agents supplied")

    # LiteLLM routes the `ollama/` prefix at the local server — no API key.
    llm = LLM(
        model=f"ollama/{model}",
        base_url=base_url,
        temperature=spec.get("temperature", 0.3),
    )

    database_url = spec.get("databaseUrl", "")
    session = open_session(database_url)
    _register_live_log_handlers(database_url, crew_name)

    agents: dict[str, Agent] = {}
    for a in agent_specs:
        tools = []
        for tool_name in a.get("tools", []):
            built = build_tool(tool_name, session)
            if built:
                tools.append(built)

        # A small local model rambles and asks the human for input when left
        # open-ended, so the operating rules are stated explicitly.
        backstory = (a.get("backstory") or "").strip()
        guardrails = (
            "Work only from the information in the task. Never ask the user for "
            "documents or clarification — if something is missing, state the "
            "assumption you are making and continue. Answer in at most four "
            "sentences."
        )

        agents[a["key"]] = Agent(
            role=a.get("role") or a["key"],
            goal=a.get("goal") or f"Carry out your duties as {a.get('role')}.",
            backstory=f"{backstory}\n\n{guardrails}".strip(),
            llm=llm,
            tools=tools,
            verbose=False,
            allow_delegation=False,
            max_iter=spec.get("maxIter", 3),
            max_rpm=None,
        )

    tasks: list[Task] = []
    for t in task_specs:
        owner = agents.get(t["agentKey"])
        if not owner:
            continue
        task = Task(
            description=t["description"],
            expected_output=t.get("expectedOutput") or "A concise, complete answer.",
            agent=owner,
        )
        # Chain sequential tasks onto the previous one. Without this every
        # member answers the same brief from scratch and the crew produces the
        # same answer N times instead of building on itself.
        if tasks:
            task.context = [tasks[-1]]
        tasks.append(task)

    if not tasks:
        _fail("No runnable tasks were produced")

    process = Process.sequential
    manager = None
    if process_name == "hierarchical":
        # CrewAI's hierarchical process adds a manager that plans and delegates.
        # That costs an extra LLM round per task and, on a small local model,
        # frequently degenerates into failed delegation attempts. Callers can
        # still choose it; `downgradeHierarchical` lets the API opt out.
        if spec.get("downgradeHierarchical", False):
            process_name = "sequential"
        else:
            process = Process.hierarchical
            manager = llm

    # CrewAI exposes no per-task wall time, but `task_callback` fires as each
    # one finishes — timestamping there gives real durations instead of an
    # average that makes every member look identically fast.
    finished_at: list[float] = []

    def _on_task_complete(_output: Any) -> None:
        finished_at.append(time.perf_counter())

    crew_kwargs: dict[str, Any] = {
        "agents": list(agents.values()),
        "tasks": tasks,
        "process": process,
        "verbose": False,
        "task_callback": _on_task_complete,
    }
    if manager is not None:
        crew_kwargs["manager_llm"] = manager

    started = time.perf_counter()
    noise = io.StringIO()
    try:
        # Swallow CrewAI's console output so it cannot interleave with ours.
        with contextlib.redirect_stdout(noise):
            crew = Crew(**crew_kwargs)
            result = crew.kickoff()
    except Exception as exc:  # noqa: BLE001
        _fail(f"CrewAI execution failed: {exc}", traceback.format_exc()[-1500:])
    finally:
        if session is not None:
            session.close()

    total_ms = int((time.perf_counter() - started) * 1000)

    # Per-task output, so the UI timeline matches the native engine's shape.
    steps = []
    for index, task in enumerate(tasks):
        out = getattr(task, "output", None)
        text = ""
        if out is not None:
            text = getattr(out, "raw", None) or str(out)

        # Elapsed between this task finishing and the one before it. If the
        # callback did not fire for every task, report null rather than an
        # invented figure.
        duration: int | None = None
        if index < len(finished_at):
            previous = finished_at[index - 1] if index else started
            duration = int((finished_at[index] - previous) * 1000)

        steps.append(
            {
                "index": index,
                "agentKey": task_specs[index]["agentKey"],
                "description": task.description,
                "output": (text or "").strip(),
                "durationMs": duration,
                "success": bool(text),
            }
        )

    usage = {}
    try:
        metrics = getattr(result, "token_usage", None)
        if metrics:
            usage = {
                "promptTokens": getattr(metrics, "prompt_tokens", 0) or 0,
                "completionTokens": getattr(metrics, "completion_tokens", 0) or 0,
                "totalTokens": getattr(metrics, "total_tokens", 0) or 0,
            }
    except Exception:  # noqa: BLE001
        usage = {}

    _emit(
        {
            "success": all(s["success"] for s in steps),
            "engine": "crewai",
            "process": process_name,
            "model": model,
            "totalDurationMs": total_ms,
            "steps": steps,
            "usage": usage,
            "summary": str(getattr(result, "raw", result))[:2000],
        }
    )


if __name__ == "__main__":
    main()
