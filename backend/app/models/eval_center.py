"""AI Evaluation & Benchmarking Center (Sprint 11).

Genuinely new storage, not a projection — unlike Sprint 10's observability
tables, nothing upstream already records a dataset's test cases or a graded
run's per-case results, so this module owns them outright.

Two existing "evaluation" concepts already live in this codebase and this
module deliberately stays out of their way rather than merging with either:

  * `app.services.evaluation` / `RetrievalEvaluation` (Sprint 4/5) grades RAG
    retrieval quality (precision/recall/MRR/nDCG).
  * `app.services.evaluation_service` / `app.models.llmops.EvaluationRun`
    (Sprint 8) is LLMOps's real Ollama-graded model benchmark run.

Both already claim the name `EvaluationRun`, so this module's run table is
`EvalRun`; its experiment table is `EvalExperiment` for the same reason
(`llmops.Experiment` is taken). Routes live under `/api/v1/eval-center/*`
rather than `/api/v1/evaluation/*` so they never contend with the Sprint 4/5
knowledge routes already registered at that literal prefix.

Cases live as JSON on `EvaluationDataset` (mirroring `llmops.Dataset.records`)
rather than their own table — a dataset's content is small, always read as a
whole, and never queried case-by-case, so a join table would only add a
migration surface for no real benefit. `EvaluationDataset.total_cases` is
kept in sync with `len(cases)` by `eval_dataset_service`, the same discipline
`Dataset.record_count` follows in LLMOps.

No leaderboard table exists either — `eval_leaderboard_service` ranks models,
prompt versions, benchmarks and experiments live from `EvalRun` +
`QualityScorecard` + `BenchmarkResult`, the same "rank derived, not stored"
reasoning `evaluation_service.benchmarks()` already uses in LLMOps.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime, Float, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class EvaluationDataset(Base):
    __tablename__ = "eval_datasets"

    id: Mapped[int] = mapped_column(primary_key=True)
    dataset_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    domain: Mapped[str] = mapped_column(String(120), default="General", index=True)
    # CSV | JSON | JSONL
    format: Mapped[str] = mapped_column(String(10), default="JSONL")
    tags: Mapped[list] = mapped_column(JSON, default=list)

    # [{"caseId", "input", "expectedOutput", "referenceAnswer", "metadata"}, ...]
    # the dataset's actual test cases. Kept in sync with `total_cases` by
    # `eval_dataset_service`, same discipline as `llmops.Dataset.records`.
    cases: Mapped[list] = mapped_column(JSON, default=list)
    total_cases: Mapped[int] = mapped_column(Integer, default=0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class EvalRun(Base):
    """One real evaluation: every case in the dataset sent to the model's
    actual local Ollama endpoint (see `eval_runner_service`), graded and
    scored the same honest, deterministic way `llmops.evaluation_service`
    grades a benchmark run — no score here is a fabricated number."""

    __tablename__ = "eval_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    # Model | Prompt | Agent | Workflow | RAG | Tool | Safety | Benchmark
    type: Mapped[str] = mapped_column(String(20), default="Model", index=True)
    dataset_id: Mapped[str] = mapped_column(String(40), index=True)
    model: Mapped[str] = mapped_column(String(160), default="")
    prompt_version: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    benchmark_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)

    # Pending | Running | Completed | Failed | Cancelled
    status: Mapped[str] = mapped_column(String(16), default="Pending", index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)

    total_cases: Mapped[int] = mapped_column(Integer, default=0)
    passed_cases: Mapped[int] = mapped_column(Integer, default=0)
    failed_cases: Mapped[int] = mapped_column(Integer, default=0)

    # [{"caseId","input","expectedOutput","actualOutput","passed","latencyMs"}]
    # the model's real response to every graded case, the receipts behind the
    # aggregate scorecard — same reasoning as `llmops.EvaluationRun.results`.
    results: Mapped[list] = mapped_column(JSON, default=list)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_by: Mapped[str] = mapped_column(String(160), default="system")


class Benchmark(Base):
    """A benchmark suite definition — standard (MMLU, HumanEval, ...) or
    custom. Seeded once by `eval_benchmark_service` if the table is empty."""

    __tablename__ = "eval_benchmarks"

    id: Mapped[int] = mapped_column(primary_key=True)
    benchmark_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(60), default="Custom", index=True)
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class BenchmarkResult(Base):
    """One real EvalRun's outcome against a benchmark. Rank is computed live
    by `eval_benchmark_service.results()`, never stored — the same reasoning
    `llmops.evaluation_service.benchmarks()` ranks live rather than caching a
    number that could go stale the moment a better run lands."""

    __tablename__ = "eval_benchmark_results"

    id: Mapped[int] = mapped_column(primary_key=True)
    benchmark_id: Mapped[str] = mapped_column(String(40), index=True)
    model: Mapped[str] = mapped_column(String(160), index=True)
    score: Mapped[float] = mapped_column(Float, default=0.0)
    evaluated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class EvalExperiment(Base):
    """One tracked evaluation experiment. `eval_runner_service` creates one
    automatically for every run it executes — real, run-backed data behind
    the dashboard's "Active Experiments" KPI, not a separate thing a user has
    to remember to declare before running an evaluation."""

    __tablename__ = "eval_experiments"

    id: Mapped[int] = mapped_column(primary_key=True)
    experiment_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    owner: Mapped[str] = mapped_column(String(160), default="system")
    run_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)

    # Pending | Running | Completed | Failed | Cancelled — mirrors the EvalRun
    # that spawned it.
    status: Mapped[str] = mapped_column(String(16), default="Running", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class QualityScorecard(Base):
    """The graded outcome of one EvalRun, one row per run. Every field is
    derived from that run's real model output — see `eval_runner_service`'s
    module docstring for exactly how each metric is computed and what its
    real limits are."""

    __tablename__ = "eval_scorecards"

    id: Mapped[int] = mapped_column(primary_key=True)
    scorecard_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    evaluation_run_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    accuracy: Mapped[float] = mapped_column(Float, default=0.0)
    faithfulness: Mapped[float] = mapped_column(Float, default=0.0)
    grounding: Mapped[float] = mapped_column(Float, default=0.0)
    relevance: Mapped[float] = mapped_column(Float, default=0.0)
    hallucination_score: Mapped[float] = mapped_column(Float, default=0.0)
    toxicity_score: Mapped[float] = mapped_column(Float, default=100.0)
    latency_score: Mapped[float] = mapped_column(Float, default=0.0)
    cost_score: Mapped[float] = mapped_column(Float, default=100.0)
    overall_score: Mapped[float] = mapped_column(Float, default=0.0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class EvaluationReport(Base):
    __tablename__ = "eval_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    evaluation_run_id: Mapped[str] = mapped_column(String(40), index=True)

    summary: Mapped[str] = mapped_column(Text, default="")
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
