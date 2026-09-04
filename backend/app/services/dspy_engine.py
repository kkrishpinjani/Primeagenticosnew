"""DSPy execution engine.

Runs a real `dspy` program through the sidecar subprocess — see
`dspy_runner/runner.py` for the JSON-on-stdin/stdout contract this drives,
and that module's own docstring for why DSPy is isolated the same way
`crewai_engine.py` isolates CrewAI. Every execute/evaluate/optimize call here
is a genuine subprocess run against the real DSPy library; nothing is
fabricated when the sidecar is unavailable — callers get a clear 503 instead.
"""

import json
import logging
import subprocess
import sys
import time
from pathlib import Path
from threading import Lock

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import HTTPException, status
from app.models.dspy import DspyDataset, DspyEvaluationRun, DspyExecution, DspyOptimizationRun, DspyProgram
from app.models.dspy import public_id
from app.schemas.dspy import (
    DspyEvaluationExampleResult,
    DspyEvaluationRunOut,
    DspyExecutionOut,
    DspyOptimizationRunOut,
)
from app.services.event_bus import event_bus

log = logging.getLogger(__name__)

BACKEND_ROOT = Path(__file__).resolve().parents[2]
RUNNER = BACKEND_ROOT / "dspy_runner" / "runner.py"
SIDECAR_PYTHON = BACKEND_ROOT / ".venv-dspy" / "Scripts" / "python.exe"
SIDECAR_PYTHON_POSIX = BACKEND_ROOT / ".venv-dspy" / "bin" / "python"

# Optimization compiles a program over several examples with multiple LLM
# calls per candidate — genuinely slow on a local model, same order of
# magnitude as a CrewAI crew run.
EXECUTE_TIMEOUT = 300
OPTIMIZE_TIMEOUT = 1800

RESULT_BEGIN = "<<<PRIMEAGENTIC_RESULT_BEGIN>>>"
RESULT_END = "<<<PRIMEAGENTIC_RESULT_END>>>"


class DspyEngine:
    def __init__(self) -> None:
        self._status_cache: dict | None = None
        self._status_cached_at: float = 0.0
        self._status_lock = Lock()

    def _python(self) -> Path | None:
        for candidate in (SIDECAR_PYTHON, SIDECAR_PYTHON_POSIX):
            if candidate.exists():
                return candidate
        return None

    @property
    def available(self) -> bool:
        return self._python() is not None and RUNNER.exists()

    # Same rationale as `CrewAIEngine.status`: a fresh interpreter import is
    # real work (~1-2s), cached briefly so one dashboard render calling it
    # more than once doesn't pay for it twice.
    STATUS_TTL_SECONDS = 60.0

    def status(self) -> dict:
        with self._status_lock:
            if self._status_cache is not None and (time.monotonic() - self._status_cached_at) < self.STATUS_TTL_SECONDS:
                return self._status_cache
            fresh = self._probe_status()
            self._status_cache = fresh
            self._status_cached_at = time.monotonic()
            return fresh

    def _probe_status(self) -> dict:
        interpreter = self._python()
        if not interpreter:
            return {
                "engine": "dspy",
                "available": False,
                "detail": (
                    "DSPy sidecar environment is missing. Create it with: "
                    "python -m venv backend/.venv-dspy && "
                    ".venv-dspy/Scripts/pip install dspy sqlalchemy httpx PyMySQL"
                ),
            }
        try:
            probe = subprocess.run(  # noqa: S603 - explicit interpreter, no shell
                [str(interpreter), "-c", "import dspy; print(dspy.__version__)"],
                capture_output=True,
                text=True,
                timeout=60,
                shell=False,
            )
            version = probe.stdout.strip()
            return {
                "engine": "dspy",
                "available": probe.returncode == 0,
                "version": version,
                "interpreter": str(interpreter),
                "detail": version or probe.stderr.strip()[:300],
            }
        except Exception as exc:  # noqa: BLE001
            return {"engine": "dspy", "available": False, "detail": str(exc)}

    # ------------------------------------------------------------ Mapping
    def _signature_spec(self, program: DspyProgram) -> dict:
        sig = program.signature
        return {
            "name": sig.name or program.name,
            "instructions": sig.instructions,
            "inputFields": sig.input_fields,
            "outputFields": sig.output_fields,
        }

    def _base_spec(self, program: DspyProgram) -> dict:
        return {
            "model": program.llm_model,
            "baseUrl": settings.OLLAMA_BASE_URL,
            "temperature": program.temperature,
            "maxTokens": program.max_tokens,
            "moduleType": program.module_type,
            "signature": self._signature_spec(program),
            "compiledState": program.compiled_state,
        }

    def _run_subprocess(self, spec: dict, timeout: int) -> dict:
        interpreter = self._python()
        if not interpreter:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=self.status()["detail"])

        try:
            completed = subprocess.run(  # noqa: S603 - explicit interpreter, no shell
                [str(interpreter), str(RUNNER)],
                input=json.dumps(spec),
                capture_output=True,
                text=True,
                timeout=timeout,
                cwd=str(BACKEND_ROOT),
                shell=False,
            )
        except subprocess.TimeoutExpired:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail=f"DSPy run exceeded {timeout}s and was terminated.",
            ) from None

        if completed.returncode != 0:
            log.error("DSPy sidecar exited %s: %s", completed.returncode, completed.stderr[-1500:])
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"DSPy sidecar failed: {completed.stderr.strip()[-300:] or 'no output'}",
            )

        raw = completed.stdout or ""
        start = raw.find(RESULT_BEGIN)
        finish = raw.find(RESULT_END)
        if start == -1 or finish == -1:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"DSPy produced no result payload. stderr: {completed.stderr.strip()[-200:] or 'empty'}",
            )
        try:
            return json.loads(raw[start + len(RESULT_BEGIN) : finish])
        except json.JSONDecodeError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY, detail="DSPy returned an unparseable result payload."
            ) from None

    # ---------------------------------------------------------- Execution
    def execute(self, db: Session, program: DspyProgram, inputs: dict, triggered_by: str | None = None) -> DspyExecution:
        spec = {**self._base_spec(program), "mode": "execute", "inputs": inputs}

        program.status = "Running"
        db.commit()

        started = time.perf_counter()
        payload = self._run_subprocess(spec, EXECUTE_TIMEOUT)
        elapsed = int((time.perf_counter() - started) * 1000)

        success = bool(payload.get("success"))
        usage = payload.get("usage") or {}
        execution = DspyExecution(
            run_id=public_id("dspyrun"),
            program_pk=program.id,
            input=inputs,
            output=payload.get("output") or {},
            success=success,
            duration_ms=payload.get("durationMs") or elapsed,
            tokens_used=usage.get("totalTokens") or 0,
            prompt_tokens=usage.get("promptTokens"),
            completion_tokens=usage.get("completionTokens"),
            trace=payload.get("trace") or [],
            error=None if success else (payload.get("error") or "Execution failed"),
            triggered_by=triggered_by,
        )
        db.add(execution)

        program.status = "Ready" if success else "Failed"
        program.executions += 1
        prior_total = program.avg_duration_ms * (program.executions - 1)
        program.avg_duration_ms = int((prior_total + execution.duration_ms) / program.executions)
        recent = list(program.executions_log)[:49] + [execution]
        successes = sum(1 for e in recent if e.success)
        program.success_rate = round(100 * successes / len(recent), 1) if recent else 100.0
        db.commit()
        db.refresh(execution)

        event_bus.publish(
            f"{program.name} {'executed' if success else 'failed'} on DSPy ({program.module_type}, {program.llm_model}) in {execution.duration_ms} ms.",
            channel="dspy",
            level="success" if success else "error",
            source=program.name,
            meta={"engine": "dspy", "programId": program.program_id},
        )
        return execution

    # ---------------------------------------------------------- Evaluate
    def evaluate(self, db: Session, program: DspyProgram, dataset: DspyDataset, metric: str) -> DspyEvaluationRun:
        run = DspyEvaluationRun(
            run_id=public_id("dspyeval"),
            program_pk=program.id,
            dataset_pk=dataset.id,
            metric=metric,
            status="Running",
            total_examples=len(dataset.examples or []),
        )
        db.add(run)
        db.commit()

        spec = {**self._base_spec(program), "mode": "evaluate", "dataset": dataset.examples, "metric": metric}
        started = time.perf_counter()
        try:
            payload = self._run_subprocess(spec, EXECUTE_TIMEOUT)
        except HTTPException as exc:
            run.status = "Failed"
            run.error = str(exc.detail)
            run.duration_ms = int((time.perf_counter() - started) * 1000)
            db.commit()
            raise

        success = bool(payload.get("success"))
        run.status = "Completed" if success else "Failed"
        run.score = payload.get("score")
        run.total_examples = payload.get("totalExamples") or run.total_examples
        run.correct_examples = payload.get("correctExamples") or 0
        run.duration_ms = payload.get("durationMs") or int((time.perf_counter() - started) * 1000)
        run.details = payload.get("details") or []
        run.error = None if success else (payload.get("error") or "Evaluation failed")
        db.commit()
        db.refresh(run)

        event_bus.publish(
            f"{program.name} evaluated on '{dataset.name}' ({metric}) — score {run.score if run.score is not None else 'n/a'}.",
            channel="dspy",
            level="success" if success else "error",
            source=program.name,
            meta={"engine": "dspy", "programId": program.program_id},
        )
        return run

    # --------------------------------------------------------- Optimize
    def optimize(
        self, db: Session, program: DspyProgram, dataset: DspyDataset, optimizer: str, metric: str, max_demos: int
    ) -> DspyOptimizationRun:
        run = DspyOptimizationRun(
            run_id=public_id("dspyopt"),
            program_pk=program.id,
            dataset_pk=dataset.id,
            optimizer=optimizer,
            metric=metric,
            status="Running",
        )
        db.add(run)
        program.status = "Running"
        db.commit()

        spec = {
            **self._base_spec(program),
            "mode": "optimize",
            "dataset": dataset.examples,
            "metric": metric,
            "optimizer": optimizer,
            "maxDemos": max_demos,
        }
        started = time.perf_counter()
        try:
            payload = self._run_subprocess(spec, OPTIMIZE_TIMEOUT)
        except HTTPException as exc:
            run.status = "Failed"
            run.error = str(exc.detail)
            run.completed_at = run.started_at
            run.duration_ms = int((time.perf_counter() - started) * 1000)
            program.status = "Failed"
            db.commit()
            raise

        success = bool(payload.get("success"))
        run.status = "Completed" if success else "Failed"
        run.baseline_score = payload.get("baselineScore")
        run.optimized_score = payload.get("optimizedScore")
        run.demos_count = payload.get("demosCount")
        run.duration_ms = payload.get("durationMs") or int((time.perf_counter() - started) * 1000)
        run.log = payload.get("log") or ""
        run.error = None if success else (payload.get("error") or "Optimization failed")

        if success and payload.get("compiledState"):
            program.compiled_state = payload["compiledState"]
            program.compiled_optimizer = optimizer
            program.version += 1
            if run.optimized_score is not None:
                program.best_score = max(run.optimized_score, program.best_score or 0.0)
            program.status = "Ready"
        else:
            program.status = "Failed"

        from datetime import UTC, datetime

        run.completed_at = datetime.now(UTC)
        db.commit()
        db.refresh(run)

        event_bus.publish(
            f"{program.name} optimized with {optimizer} on '{dataset.name}': "
            f"{run.baseline_score if run.baseline_score is not None else '—'} → "
            f"{run.optimized_score if run.optimized_score is not None else '—'}.",
            channel="dspy",
            level="success" if success else "error",
            source=program.name,
            meta={"engine": "dspy", "programId": program.program_id},
        )
        return run

    # ------------------------------------------------------------- Shaping
    def execution_out(self, execution: DspyExecution) -> DspyExecutionOut:
        return DspyExecutionOut(
            runId=execution.run_id,
            programId=execution.program.program_id,
            programName=execution.program.name,
            input=execution.input,
            output=execution.output,
            success=execution.success,
            durationMs=execution.duration_ms,
            tokensUsed=execution.tokens_used,
            promptTokens=execution.prompt_tokens,
            completionTokens=execution.completion_tokens,
            trace=execution.trace,
            error=execution.error,
            triggeredBy=execution.triggered_by,
            createdAt=execution.created_at,
        )

    def evaluation_out(self, run: DspyEvaluationRun) -> DspyEvaluationRunOut:
        return DspyEvaluationRunOut(
            runId=run.run_id,
            programId=run.program.program_id,
            programName=run.program.name,
            datasetId=run.dataset.dataset_id if run.dataset else None,
            datasetName=run.dataset.name if run.dataset else None,
            metric=run.metric,
            status=run.status,
            score=run.score,
            totalExamples=run.total_examples,
            correctExamples=run.correct_examples,
            durationMs=run.duration_ms,
            details=[DspyEvaluationExampleResult(**d) for d in (run.details or [])],
            error=run.error,
            createdAt=run.created_at,
        )

    def optimization_out(self, run: DspyOptimizationRun) -> DspyOptimizationRunOut:
        return DspyOptimizationRunOut(
            runId=run.run_id,
            programId=run.program.program_id,
            programName=run.program.name,
            datasetId=run.dataset.dataset_id if run.dataset else None,
            datasetName=run.dataset.name if run.dataset else None,
            optimizer=run.optimizer,
            metric=run.metric,
            status=run.status,
            baselineScore=run.baseline_score,
            optimizedScore=run.optimized_score,
            demosCount=run.demos_count,
            startedAt=run.started_at,
            completedAt=run.completed_at,
            durationMs=run.duration_ms,
            log=run.log,
            error=run.error,
        )


dspy_engine = DspyEngine()
