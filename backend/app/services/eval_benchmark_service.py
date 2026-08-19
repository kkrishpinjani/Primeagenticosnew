"""Benchmark Library (Sprint 11).

`Benchmark` rows are the catalogue of suites an evaluation run can target —
seeded once, lazily, from the standard-suite list Sprint 11 names (ARC-AGI,
MMLU, HumanEval, ...) plus one "Enterprise Custom" entry, the same idea as
`llmops.evaluation_service` defaulting an ungraded run to `benchmark="Enterprise"`.
Seeding is idempotent (checked by name) so re-running it is a no-op.

`BenchmarkResult` rows are real: one is written by `eval_runner_service` only
when a run actually targeted a benchmark and completed. `results()` ranks
them live per benchmark rather than storing a rank column that could go
stale — the same reasoning `llmops.evaluation_service.benchmarks()` uses.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import HTTPException, status
from app.models.agent import public_id
from app.models.eval_center import Benchmark, BenchmarkResult

STANDARD_SUITES: list[tuple[str, str, str]] = [
    ("ARC-AGI", "Abstract reasoning and generalisation", "Reasoning"),
    ("MMLU", "Massive multitask language understanding", "Knowledge"),
    ("MMLU-Pro", "Harder, more discriminative MMLU variant", "Knowledge"),
    ("GPQA", "Graduate-level Google-proof Q&A", "Knowledge"),
    ("HumanEval", "Functional correctness of generated code", "Code"),
    ("SWE-bench", "Real-world GitHub issue resolution", "Code"),
    ("LiveCodeBench", "Contamination-resistant coding benchmark", "Code"),
    ("GAIA", "General AI assistant task completion", "Agentic"),
    ("HELM", "Holistic evaluation of language models", "Holistic"),
    ("BBH", "BIG-Bench Hard", "Reasoning"),
    ("Ragas", "RAG answer quality and groundedness", "RAG"),
    ("DeepEval", "LLM-application quality metrics", "Quality"),
    ("Enterprise Custom", "Organisation-defined evaluation suite", "Custom"),
]


class EvalBenchmarkService:
    def _ensure_seeded(self, db: Session) -> None:
        existing = {b.name for b in db.scalars(select(Benchmark))}
        added = False
        for name, description, category in STANDARD_SUITES:
            if name in existing:
                continue
            db.add(
                Benchmark(
                    benchmark_id=public_id("ebmk"),
                    name=name,
                    description=description,
                    category=category,
                    version="1.0.0",
                )
            )
            added = True
        if added:
            db.commit()

    def list(self, db: Session) -> list[Benchmark]:
        self._ensure_seeded(db)
        return list(db.scalars(select(Benchmark).order_by(Benchmark.category, Benchmark.name)))

    def get(self, db: Session, benchmark_id: str) -> Benchmark:
        self._ensure_seeded(db)
        row = db.scalar(select(Benchmark).where(Benchmark.benchmark_id == benchmark_id))
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Benchmark '{benchmark_id}' was not found",
            )
        return row

    def record_result(self, db: Session, *, benchmark_id: str, model: str, score: float) -> None:
        db.add(BenchmarkResult(benchmark_id=benchmark_id, model=model, score=score))
        db.commit()

    def results(self, db: Session, benchmark_id: str | None = None) -> list[dict]:
        """Best score per (benchmark, model), ranked within each benchmark —
        never a stale re-run of a worse score for that model."""
        query = select(BenchmarkResult)
        if benchmark_id:
            query = query.where(BenchmarkResult.benchmark_id == benchmark_id)
        rows = list(db.scalars(query))

        best: dict[tuple[str, str], BenchmarkResult] = {}
        for row in rows:
            key = (row.benchmark_id, row.model)
            current = best.get(key)
            if current is None or row.score > current.score:
                best[key] = row

        ranked = sorted(best.values(), key=lambda r: (r.benchmark_id, -r.score))
        out: list[dict] = []
        rank = 0
        last_benchmark = None
        for row in ranked:
            if row.benchmark_id != last_benchmark:
                rank = 1
                last_benchmark = row.benchmark_id
            else:
                rank += 1
            out.append(
                {
                    "benchmarkId": row.benchmark_id,
                    "model": row.model,
                    "score": row.score,
                    "rank": rank,
                    "evaluatedAt": row.evaluated_at,
                }
            )
        return out

    def coverage_percent(self, db: Session) -> float:
        """Share of the seeded catalogue that has at least one real result."""
        self._ensure_seeded(db)
        total = len(list(db.scalars(select(Benchmark))))
        if not total:
            return 0.0
        covered = len({r.benchmark_id for r in db.scalars(select(BenchmarkResult))})
        return round(covered / total * 100, 1)

    def to_out(self, benchmark: Benchmark) -> dict:
        return {
            "benchmarkId": benchmark.benchmark_id,
            "name": benchmark.name,
            "description": benchmark.description,
            "category": benchmark.category,
            "version": benchmark.version,
        }


eval_benchmark_service = EvalBenchmarkService()
