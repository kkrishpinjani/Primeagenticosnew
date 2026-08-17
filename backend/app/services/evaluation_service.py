"""Model Evaluation & Benchmarking (Sprint 8).

`run` performs a real evaluation: it sends each of the dataset's real prompts
to the model's actual Ollama endpoint, times the real response, and grades it
against the record's expected answer. There is no fabricated score anywhere
in this file — a model that isn't reachable through the local Ollama server,
or a dataset with no records, is refused with a clear reason rather than
answered with an invented number.

Grading is intentionally simple: a case-insensitive substring match of the
expected answer inside the model's response. That is a real, defensible
signal for short-answer datasets and is honest about its own limits — it is
not semantic similarity and it is not an LLM-as-judge. Both would be
reasonable upgrades; neither was asked for yet.

The benchmark leaderboard is *not* a seeded table. `benchmarks()` aggregates
the best `EvaluationRun` per (model, benchmark) live, so it only ever shows
benchmarks someone has actually run.
"""

from __future__ import annotations

import logging
import time

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.llmops import EvaluationRun
from app.services.dataset_service import dataset_service
from app.services.event_bus import event_bus
from app.services.model_registry_service import model_registry_service

log = logging.getLogger(__name__)

# Bounds one evaluation run's wall-clock time on a large dataset — a request
# that fanned out to hundreds of live model calls would time out the HTTP
# request that triggered it long before finishing.
MAX_RECORDS_PER_RUN = 20
OLLAMA_TIMEOUT_SECONDS = 120.0


class EvaluationService:
    def list(self, db: Session) -> list[EvaluationRun]:
        return list(db.scalars(select(EvaluationRun).order_by(EvaluationRun.completed_at.desc())))

    def run(self, db: Session, payload, created_by: str = "system") -> EvaluationRun:
        model = model_registry_service.get(db, payload.modelId)
        if model.owner != "local-ollama":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"'{model.name}' has no reachable inference endpoint — only models "
                    "synced from this host's local Ollama server can be evaluated for real. "
                    "Registered models from other providers have no API key configured here."
                ),
            )

        dataset_id = payload.datasetId
        if not dataset_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="An evaluation needs a dataset to grade the model against.",
            )
        dataset = dataset_service.get(db, dataset_id)
        records = list(dataset.records or [])[:MAX_RECORDS_PER_RUN]
        if not records:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Dataset '{dataset.name}' has no prompt/expected-answer records. "
                    "Add some in the Dataset Manager before running an evaluation."
                ),
            )

        correct = 0
        latencies_ms: list[int] = []
        results: list[dict] = []
        for record in records:
            prompt = (record.get("prompt") or "").strip()
            if not prompt:
                continue
            expected = (record.get("expectedAnswer") or "").strip()

            started = time.perf_counter()
            try:
                with httpx.Client(timeout=OLLAMA_TIMEOUT_SECONDS) as client:
                    response = client.post(
                        f"{settings.OLLAMA_BASE_URL}/api/generate",
                        json={"model": model.name, "prompt": prompt, "stream": False},
                    )
                    response.raise_for_status()
            except httpx.HTTPError as exc:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Ollama call failed for '{model.name}': {exc}",
                ) from exc
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            latencies_ms.append(elapsed_ms)

            answer = (response.json().get("response") or "").strip()
            if expected:
                is_correct = expected.lower() in answer.lower()
            else:
                # No expected answer to grade against — "correct" degrades to
                # "the model produced a non-empty response".
                is_correct = bool(answer)
            if is_correct:
                correct += 1

            results.append(
                {
                    "prompt": prompt,
                    "expectedAnswer": expected,
                    "actualAnswer": answer,
                    "correct": is_correct,
                }
            )

        evaluated = len(latencies_ms)
        if evaluated == 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Dataset '{dataset.name}' has no non-empty prompts to evaluate.",
            )

        accuracy = round((correct / evaluated) * 100, 1)
        latency_ms = round(sum(latencies_ms) / evaluated)

        evaluation = EvaluationRun(
            evaluation_id=public_id("eval"),
            model_id=model.model_id,
            dataset_id=dataset_id,
            benchmark=payload.benchmark or "Enterprise",
            accuracy=accuracy,
            latency_ms=latency_ms,
            # Locally hosted via Ollama — genuinely free, not a fabricated rate.
            cost_per_1k_tokens=0.0,
            records_evaluated=evaluated,
            records_correct=correct,
            results=results,
            created_by=created_by,
        )
        db.add(evaluation)
        db.commit()
        db.refresh(evaluation)
        event_bus.publish(
            f"Evaluation '{evaluation.benchmark}' completed for '{model.name}' — "
            f"{accuracy}% ({correct}/{evaluated})",
            channel="platform", source="llmops",
            meta={"evaluationId": evaluation.evaluation_id},
        )
        return evaluation

    def benchmarks(self, db: Session) -> list[dict]:
        """Best accuracy per (benchmark, model), ranked within each benchmark."""
        runs = list(db.scalars(select(EvaluationRun)))
        best: dict[tuple[str, str], EvaluationRun] = {}
        for run in runs:
            key = (run.benchmark, run.model_id)
            current = best.get(key)
            if current is None or run.accuracy > current.accuracy:
                best[key] = run

        models = {m.model_id: m for m in model_registry_service.list(db)}
        rows = list(best.values())
        rows.sort(key=lambda r: (r.benchmark, -r.accuracy))

        out: list[dict] = []
        rank = 0
        last_benchmark = None
        for row in rows:
            if row.benchmark != last_benchmark:
                rank = 1
                last_benchmark = row.benchmark
            else:
                rank += 1
            model = models.get(row.model_id)
            out.append(
                {
                    "benchmarkId": f"{row.benchmark}:{row.model_id}",
                    "benchmark": row.benchmark,
                    "score": row.accuracy,
                    "ranking": rank,
                    "modelId": row.model_id,
                    "modelName": model.name if model else row.model_id,
                }
            )
        return out

    def to_out(self, evaluation: EvaluationRun, model_name: str = "") -> dict:
        return {
            "evaluationId": evaluation.evaluation_id,
            "modelId": evaluation.model_id,
            "datasetId": evaluation.dataset_id,
            "benchmark": evaluation.benchmark,
            "accuracy": evaluation.accuracy,
            "latencyMs": evaluation.latency_ms,
            "costPer1KTokens": evaluation.cost_per_1k_tokens,
            "completedAt": evaluation.completed_at,
            "modelName": model_name,
            "recordsEvaluated": evaluation.records_evaluated,
            "recordsCorrect": evaluation.records_correct,
            "results": evaluation.results or [],
        }


evaluation_service = EvaluationService()
