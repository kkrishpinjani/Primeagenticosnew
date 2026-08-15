"""CrewAI execution engine.

Runs a crew through the real CrewAI library. Because CrewAI's dependency tree is
incompatible with this app's FastAPI pin (it wants starlette >= 1.5, FastAPI
0.115 wants < 0.42), CrewAI lives in a separate virtualenv and is driven as a
subprocess â€” see `crewai_runner/runner.py` for the contract.

Results are normalised into the same `CrewStepResult` shape the native engine
produces, so the UI renders both engines identically.
"""

import json
import logging
import subprocess
import sys
import time
from pathlib import Path

from app.core.errors import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.agent import Crew
from app.schemas.agent import CrewExecutionResult, CrewStepResult
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)

BACKEND_ROOT = Path(__file__).resolve().parents[2]
RUNNER = BACKEND_ROOT / "crewai_runner" / "runner.py"
SIDECAR_PYTHON = BACKEND_ROOT / ".venv-crewai" / "Scripts" / "python.exe"
SIDECAR_PYTHON_POSIX = BACKEND_ROOT / ".venv-crewai" / "bin" / "python"

# A local crew of several agents, each doing multiple LLM turns, is slow.
SUBPROCESS_TIMEOUT = 1800

# Must match the sentinels in crewai_runner/runner.py.
RESULT_BEGIN = "<<<PRIMEAGENTIC_RESULT_BEGIN>>>"
RESULT_END = "<<<PRIMEAGENTIC_RESULT_END>>>"


class CrewAIEngine:
    # -------------------------------------------------------------- Status
    def _python(self) -> Path | None:
        for candidate in (SIDECAR_PYTHON, SIDECAR_PYTHON_POSIX):
            if candidate.exists():
                return candidate
        return None

    @property
    def available(self) -> bool:
        return self._python() is not None and RUNNER.exists()

    def status(self) -> dict:
        interpreter = self._python()
        if not interpreter:
            return {
                "engine": "crewai",
                "available": False,
                "detail": (
                    "CrewAI sidecar environment is missing. Create it with: "
                    "python -m venv backend/.venv-crewai && "
                    ".venv-crewai/Scripts/pip install crewai sqlalchemy httpx pypdf python-docx PyMySQL"
                ),
            }
        try:
            probe = subprocess.run(  # noqa: S603 - explicit interpreter, no shell
                [str(interpreter), "-c", "import crewai; print(crewai.__version__)"],
                capture_output=True,
                text=True,
                timeout=90,
                shell=False,
            )
            version = probe.stdout.strip()
            return {
                "engine": "crewai",
                "available": probe.returncode == 0,
                "version": version,
                "interpreter": str(interpreter),
                "detail": version or probe.stderr.strip()[:300],
            }
        except Exception as exc:  # noqa: BLE001
            return {"engine": "crewai", "available": False, "detail": str(exc)}

    # ------------------------------------------------------------ Mapping
    def _build_spec(self, db: Session, crew: Crew, brief: str) -> dict:
        """Translate DB rows into the runner's JSON contract."""
        from app.services.agent_factory import agent_factory
        from app.services.llm import llm_service

        members = list(crew.members)
        agents: list[dict] = []
        tasks: list[dict] = []
        seen: set[str] = set()

        # The sidecar is a separate process with no database session, so it
        # cannot recall for itself. Without this a crew asked to "review the
        # Contoso MSA" answers "provide the document text" — every member,
        # every time — while the document sits indexed in memory. Recalled once
        # against the brief and handed to each member, so both engines ground
        # their answers in the same context.
        recalled = agent_factory._recall(db, brief) if crew.shared_memory else ""

        for member in members:
            agent = member.agent
            key = agent.agent_id

            if key not in seen:
                seen.add(key)
                agents.append(
                    {
                        "key": key,
                        "role": f"{agent.role} ({member.role})",
                        "goal": agent.description
                        or f"Fulfil your responsibilities as {agent.role}.",
                        "backstory": agent.system_prompt or "",
                        # Only tools that are loaded AND have an implementation.
                        "tools": [t.name for t in agent.tools if t.status == "Loaded"],
                    }
                )

            if agent.status == "Disabled":
                # Mirrors the native engine: a disabled member is a skipped step.
                continue

            if tasks:
                # Everyone after the first sees the previous member's output as
                # context. Told only the bare brief they each answer it from
                # scratch, and the crew returns the same answer N times.
                description = (
                    f"{brief}\n\nYour role in this crew: {member.role}.\n"
                    "Your colleague's output is provided as context. Build on it "
                    "from your own specialism â€” add, correct or challenge. Do not "
                    "restate it."
                )
                expected = f"Your {member.role} contribution, not a rewrite of the input."
            else:
                description = f"{brief}\n\nYour role in this crew: {member.role}."
                expected = "A concise, complete answer addressing your role."

            if recalled:
                description = f"{recalled}\n\n---\n\n{description}"

            tasks.append(
                {
                    "agentKey": key,
                    "description": description,
                    "expectedOutput": expected,
                }
            )

        # One model for the whole crew; CrewAI binds the LLM per agent, and the
        # manager in hierarchical mode reuses it.
        model = llm_service.resolve_model(
            members[0].agent.llm_model if members else None
        )

        return {
            "model": model,
            "baseUrl": settings.OLLAMA_BASE_URL,
            "process": crew.execution_order
            if crew.execution_order in ("sequential", "hierarchical")
            else "sequential",
            "temperature": members[0].agent.temperature if members else 0.3,
            "databaseUrl": settings.DATABASE_URL,
            "maxIter": settings.LLM_MAX_TOOL_ITERATIONS,
            "agents": agents,
            "tasks": tasks,
        }

    # ---------------------------------------------------------- Execution
    def execute(self, db: Session, crew: Crew, brief: str) -> CrewExecutionResult:
        interpreter = self._python()
        if not interpreter:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=self.status()["detail"],
            )

        spec = self._build_spec(db, crew, brief)
        if not spec["tasks"]:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Every member of this crew is disabled â€” nothing to run.",
            )

        crew.status = "Running"
        db.commit()

        event_bus.publish(
            f"{crew.name} dispatched to CrewAI ({spec['process']}, {spec['model']})",
            channel="crew",
            source=crew.name,
            meta={"engine": "crewai", "crewId": crew.crew_id},
        )

        started = time.perf_counter()
        try:
            completed = subprocess.run(  # noqa: S603 - explicit interpreter, no shell
                [str(interpreter), str(RUNNER)],
                input=json.dumps(spec),
                capture_output=True,
                text=True,
                timeout=SUBPROCESS_TIMEOUT,
                cwd=str(BACKEND_ROOT),
                shell=False,
            )
        except subprocess.TimeoutExpired:
            crew.status = "Failed"
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail=f"CrewAI run exceeded {SUBPROCESS_TIMEOUT}s and was terminated.",
            ) from None

        elapsed = int((time.perf_counter() - started) * 1000)

        if completed.returncode != 0:
            crew.status = "Failed"
            db.commit()
            log.error("CrewAI sidecar exited %s: %s", completed.returncode, completed.stderr[-1500:])
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"CrewAI sidecar failed: {completed.stderr.strip()[-300:] or 'no output'}",
            )

        # CrewAI and Rich print banners to stdout, so the runner fences its
        # payload between sentinels; extract that rather than parsing the lot.
        raw = completed.stdout or ""
        start = raw.find(RESULT_BEGIN)
        finish = raw.find(RESULT_END)
        if start == -1 or finish == -1:
            crew.status = "Failed"
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=(
                    "CrewAI produced no result payload. "
                    f"stderr: {completed.stderr.strip()[-200:] or 'empty'}"
                ),
            )
        try:
            payload = json.loads(raw[start + len(RESULT_BEGIN) : finish])
        except json.JSONDecodeError:
            crew.status = "Failed"
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="CrewAI returned an unparseable result payload.",
            ) from None

        if not payload.get("success") and payload.get("error"):
            crew.status = "Failed"
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"CrewAI: {payload['error']}",
            )

        # Map back onto the shared result shape.
        by_key = {m.agent.agent_id: m for m in crew.members}
        steps: list[CrewStepResult] = []
        for raw in payload.get("steps", []):
            member = by_key.get(raw.get("agentKey", ""))
            steps.append(
                CrewStepResult(
                    agentId=raw.get("agentKey", ""),
                    agentName=member.agent.name if member else raw.get("agentKey", ""),
                    role=member.role if member else "Worker",
                    output=raw.get("output", ""),
                    durationMs=raw.get("durationMs"),
                    toolCalls=0,  # CrewAI does not expose per-task tool counts
                    success=raw.get("success", False),
                )
            )

        # Disabled members produce an explicit skipped step, as in the native engine.
        for member in crew.members:
            if member.agent.status == "Disabled":
                steps.append(
                    CrewStepResult(
                        agentId=member.agent.agent_id,
                        agentName=member.agent.name,
                        role=member.role,
                        output="Step skipped â€” this agent is disabled.",
                        durationMs=0,
                        toolCalls=0,
                        success=False,
                    )
                )

        success = bool(steps) and all(s.success for s in steps)
        crew.status = "Idle" if success else "Failed"
        crew.executions += 1
        db.commit()

        usage = payload.get("usage") or {}
        token_note = (
            f", {usage.get('totalTokens')} tokens" if usage.get("totalTokens") else ""
        )
        summary = (
            f"CrewAI ran {len(payload.get('steps', []))} task(s) in "
            f"{payload.get('process', 'sequential')} mode on {payload.get('model')} "
            f"in {elapsed} ms{token_note}. "
            f"{'All tasks succeeded.' if success else 'One or more tasks failed.'}"
        )

        event_bus.publish(
            summary,
            channel="crew",
            level="success" if success else "warning",
            source=crew.name,
            meta={"engine": "crewai", "crewId": crew.crew_id},
        )

        return CrewExecutionResult(
            crewId=crew.crew_id,
            success=success,
            totalDurationMs=elapsed,
            steps=steps,
            summary=summary,
        )


crewai_engine = CrewAIEngine()
