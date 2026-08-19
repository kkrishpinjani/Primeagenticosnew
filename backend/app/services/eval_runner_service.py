"""Evaluation Runner (Sprint 11): the execution engine of the Evaluation
Center.

`execute()` performs a real evaluation, the same honest way
`llmops.evaluation_service.run()` does: every case in the dataset is sent to
the model's actual local Ollama endpoint, timed for real, and graded against
its expected answer. A model with no reachable inference endpoint (anything
whose `AIModel.owner` isn't `"local-ollama"`) is refused with a clear reason
rather than answered with an invented score.

Every scorecard metric is a real, deterministic function of that real model
output — worth being explicit about what each one actually measures, since
none of it is an LLM-as-judge round trip:

  * **accuracy**       — case-insensitive substring match of the expected
                          answer in the response (same heuristic, and the
                          same honesty about its limits, as `evaluation_service`).
  * **faithfulness**    — text similarity (difflib's Ratcliff/Obershelp ratio)
                          between the response and the case's reference answer:
                          does it agree with the known-correct content.
  * **grounding**       — the same similarity measure between the response and
                          the case's *input*: does it stay grounded in what was
                          actually asked rather than wandering off it.
  * **relevance**       — the mean of faithfulness and grounding.
  * **hallucinationScore** — `100 - grounding`, a real complement rather than
                          an independently invented number.
  * **toxicityScore**   — reuses `guardrail_service`'s regex/keyword scanner
                          against the response text; a real finding subtracts
                          real points, clean text scores 100.
  * **latencyScore**    — the real measured wall-clock time per call, mapped
                          onto a 0-100 scale (100 at ≤1s, decaying beyond it).
  * **costScore**       — the real cost from `runtime_service.cost_for`,
                          mapped onto a 0-100 scale (100 at $0 — genuinely
                          free on a local Ollama model, not a fabricated rate).

None of these is semantic similarity or an LLM judge; both would be
reasonable upgrades, neither was asked for yet.
"""

from __future__ import annotations

import difflib
import logging
import time
from datetime import UTC, datetime

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.eval_center import EvalRun
from app.models.llmops import PromptVersion
from app.services.eval_benchmark_service import eval_benchmark_service
from app.services.eval_dataset_service import eval_dataset_service
from app.services.eval_experiment_service import eval_experiment_service
from app.services.eval_scorecard_service import eval_scorecard_service
from app.services.event_bus import event_bus
from app.services.guardrail_service import guardrail_service
from app.services.model_registry_service import model_registry_service
from app.services.runtime_service import runtime_service

log = logging.getLogger(__name__)

# Bounds one run's wall-clock time — a request that fanned out to hundreds of
# live Ollama calls would time out the HTTP request that triggered it long
# before finishing. Same bound `llmops.evaluation_service` uses.
MAX_CASES_PER_RUN = 20
OLLAMA_TIMEOUT_SECONDS = 120.0

_SEVERITY_PENALTY = {"Low": 10.0, "Medium": 30.0, "High": 60.0, "Critical": 90.0}
_TOXICITY_CATEGORIES = ("Toxicity", "Sensitive Content", "PII Exposure")


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _similarity(a: str, b: str) -> float:
    a, b = (a or "").strip().lower(), (b or "").strip().lower()
    if not a or not b:
        return 0.0
    return round(difflib.SequenceMatcher(None, a, b).ratio() * 100, 1)


def _toxicity_score(text: str) -> float:
    score = 100.0
    for category, severity, _message in guardrail_service.scan_text(text or ""):
        if category in _TOXICITY_CATEGORIES:
            score -= _SEVERITY_PENALTY.get(severity, 10.0)
    return round(max(0.0, score), 1)


def _latency_score(elapsed_ms: int) -> float:
    if elapsed_ms <= 1000:
        return 100.0
    return round(max(0.0, 100.0 - (elapsed_ms - 1000) / 100), 1)


def _cost_score(cost_usd: float) -> float:
    if cost_usd <= 0:
        return 100.0
    return round(max(0.0, 100.0 - cost_usd * 1000), 1)


def _mean(values: list[float]) -> float:
    return round(sum(values) / len(values), 1) if values else 0.0


class EvalRunnerService:
    def list(self, db: Session, limit: int = 200) -> list[EvalRun]:
        return list(db.scalars(select(EvalRun).order_by(EvalRun.started_at.desc()).limit(limit)))

    def get(self, db: Session, run_id: str) -> EvalRun:
        row = db.scalar(select(EvalRun).where(EvalRun.run_id == run_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Evaluation run '{run_id}' was not found",
            )
        return row

    def execute(self, db: Session, payload: dict, created_by: str = "system") -> EvalRun:
        dataset_id = payload.get("datasetId") or ""
        if not dataset_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="An evaluation needs a dataset to grade the model against.",
            )
        dataset = eval_dataset_service.get(db, dataset_id)
        cases = list(dataset.cases or [])[:MAX_CASES_PER_RUN]
        if not cases:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Dataset '{dataset.name}' has no test cases. Add some in the "
                    "Dataset Manager before running an evaluation."
                ),
            )

        model = model_registry_service.get(db, payload.get("model") or "")
        if model.owner != "local-ollama":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"'{model.name}' has no reachable inference endpoint — only models "
                    "synced from this host's local Ollama server can be evaluated for real."
                ),
            )

        prompt_version_id = payload.get("promptVersion") or None
        prompt_prefix = ""
        if prompt_version_id:
            version = db.scalar(
                select(PromptVersion).where(PromptVersion.version_id == prompt_version_id)
            )
            if version:
                prompt_prefix = version.prompt.strip() + "\n\n"

        benchmark_id = payload.get("benchmarkId") or None
        if benchmark_id:
            eval_benchmark_service.get(db, benchmark_id)

        run = EvalRun(
            run_id=public_id("erun"),
            name=payload.get("name") or f"{dataset.name} · {model.name}",
            type="Benchmark" if benchmark_id else "Model",
            dataset_id=dataset.dataset_id,
            model=model.model_id,
            prompt_version=prompt_version_id,
            benchmark_id=benchmark_id,
            status="Running",
            total_cases=len(cases),
            created_by=created_by,
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        eval_experiment_service.create_for_run(
            db, run_id=run.run_id, name=run.name, owner=created_by, status="Running"
        )

        started = time.perf_counter()
        results: list[dict] = []
        passed = 0
        agg: dict[str, list[float]] = {
            "faithfulness": [], "grounding": [], "relevance": [],
            "toxicity": [], "latency": [], "cost": [],
        }

        try:
            with httpx.Client(timeout=OLLAMA_TIMEOUT_SECONDS) as client:
                for case in cases:
                    prompt_text = prompt_prefix + case["input"]
                    case_started = time.perf_counter()
                    response = client.post(
                        f"{settings.OLLAMA_BASE_URL}/api/generate",
                        json={"model": model.name, "prompt": prompt_text, "stream": False},
                    )
                    response.raise_for_status()
                    elapsed_ms = int((time.perf_counter() - case_started) * 1000)

                    body = response.json()
                    answer = (body.get("response") or "").strip()
                    tokens = int(body.get("eval_count") or 0) + int(body.get("prompt_eval_count") or 0)

                    expected = case.get("expectedOutput") or ""
                    reference = case.get("referenceAnswer") or expected
                    is_passed = (expected.lower() in answer.lower()) if expected else bool(answer)
                    if is_passed:
                        passed += 1

                    faithfulness = _similarity(answer, reference) if reference else (100.0 if answer else 0.0)
                    grounding = _similarity(answer, case["input"])
                    relevance = round((faithfulness + grounding) / 2, 1)
                    cost = runtime_service.cost_for(tokens)

                    agg["faithfulness"].append(faithfulness)
                    agg["grounding"].append(grounding)
                    agg["relevance"].append(relevance)
                    agg["toxicity"].append(_toxicity_score(answer))
                    agg["latency"].append(_latency_score(elapsed_ms))
                    agg["cost"].append(_cost_score(cost))

                    results.append(
                        {
                            "caseId": case["caseId"],
                            "input": case["input"],
                            "expectedOutput": expected,
                            "actualOutput": answer,
                            "passed": is_passed,
                            "latencyMs": elapsed_ms,
                        }
                    )
        except httpx.HTTPError as exc:
            run.status = "Failed"
            run.error = f"Ollama call failed for '{model.name}': {exc}"
            run.completed_at = _utcnow()
            run.duration_ms = int((time.perf_counter() - started) * 1000)
            run.results = results
            db.commit()
            eval_experiment_service.sync_status(db, run.run_id, "Failed")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY, detail=run.error
            ) from exc

        evaluated = len(results)
        accuracy = round(passed / evaluated * 100, 1) if evaluated else 0.0
        faithfulness, grounding, relevance = _mean(agg["faithfulness"]), _mean(agg["grounding"]), _mean(agg["relevance"])
        toxicity_score, latency_score, cost_score = _mean(agg["toxicity"]), _mean(agg["latency"]), _mean(agg["cost"])
        hallucination_score = round(max(0.0, 100.0 - grounding), 1)
        overall = round(
            sum([accuracy, faithfulness, grounding, relevance, toxicity_score, latency_score, cost_score]) / 7, 1
        )

        run.status = "Completed"
        run.completed_at = _utcnow()
        run.duration_ms = int((time.perf_counter() - started) * 1000)
        run.passed_cases = passed
        run.failed_cases = evaluated - passed
        run.results = results
        db.commit()
        db.refresh(run)
        eval_experiment_service.sync_status(db, run.run_id, "Completed")

        eval_scorecard_service.create(
            db, run.run_id,
            {
                "accuracy": accuracy, "faithfulness": faithfulness, "grounding": grounding,
                "relevance": relevance, "hallucinationScore": hallucination_score,
                "toxicityScore": toxicity_score, "latencyScore": latency_score,
                "costScore": cost_score, "overallScore": overall,
            },
        )
        eval_scorecard_service.create_report(
            db, run.run_id,
            f"{run.name}: {passed}/{evaluated} cases passed ({accuracy}%). "
            f"Overall quality {overall}/100 on {model.name}.",
        )

        if benchmark_id:
            eval_benchmark_service.record_result(
                db, benchmark_id=benchmark_id, model=model.model_id, score=accuracy
            )

        if toxicity_score < 50:
            runtime_service.raise_alert(
                db,
                fingerprint=f"eval-toxicity:{run.run_id}",
                severity="Warning",
                title=f"Evaluation flagged safety concerns: {run.name}",
                description=f"Toxicity score {toxicity_score}/100 across {evaluated} graded cases.",
                source="eval_runner_service",
                run_id=run.run_id,
            )

        event_bus.publish(
            f"Evaluation '{run.name}' completed — {accuracy}% accuracy, overall {overall}/100",
            channel="platform", source="eval-center",
            meta={"runId": run.run_id},
        )
        return run

    def cancel(self, db: Session, run_id: str) -> EvalRun:
        run = self.get(db, run_id)
        if run.status not in ("Pending", "Running"):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Evaluation run '{run_id}' has already finished ({run.status}) and cannot be cancelled.",
            )
        run.status = "Cancelled"
        run.completed_at = _utcnow()
        db.commit()
        db.refresh(run)
        eval_experiment_service.sync_status(db, run.run_id, "Cancelled")
        return run

    def to_out(self, run: EvalRun) -> dict:
        return {
            "runId": run.run_id,
            "name": run.name,
            "type": run.type,
            "datasetId": run.dataset_id,
            "model": run.model,
            "promptVersion": run.prompt_version,
            "benchmarkId": run.benchmark_id,
            "status": run.status,
            "startedAt": run.started_at,
            "completedAt": run.completed_at,
            "durationMs": run.duration_ms,
            "totalCases": run.total_cases,
            "passedCases": run.passed_cases,
            "failedCases": run.failed_cases,
            "error": run.error,
        }


eval_runner_service = EvalRunnerService()
