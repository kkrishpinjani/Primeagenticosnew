"""AI Experimentation & Research Studio (Sprint 18).

Named `research`, not `experiment` — `app/models/llmops.py` already owns
`Experiment` (Sprint 8's training/eval tracking) and
`app/services/eval_experiment_service.py` already owns the `EvalExperiment`
concept (Sprint 11). `ResearchExperiment` here is a distinct, broader
research container (prompt/model/hyperparameter/benchmark/A-B experiments),
not a duplicate of either.

`ResearchExperiment`, `ExperimentRun`, `HyperparameterTrial`, `ABTest` and
`ResearchReport` are real, stored entities — a research question, a trial a
person actually ran, and an A/B test someone actually configured are all
genuinely user-authored content, same reasoning `app/models/finops.py`
documents for `Budget`.

`PromptVariant` and `DatasetVersion` get **no table** — they are derived
live from real `promptstudio.Prompt`/`PromptExecution` rows and real
`llmops.Dataset` rows respectively (see `prompt_experiment_service` and
`dataset_version_service`), the same "derive, don't duplicate" reasoning
used throughout this platform.

`ExperimentRun.accuracy`/`latencyMs`/`costUSD` are not fabricated metrics: a
"run" pulls the referenced model's most recent real `llmops.EvaluationRun`
and copies its real numbers, or honestly reports zeros if that model has
never been evaluated — see `research_run_service`'s own docstring.
"""

from datetime import UTC, datetime

from sqlalchemy import DateTime, Float, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class ResearchExperiment(Base):
    __tablename__ = "research_experiments"

    id: Mapped[int] = mapped_column(primary_key=True)
    experiment_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # Prompt | Model | Hyperparameter | Benchmark | ABTest
    type: Mapped[str] = mapped_column(String(20), default="Model", index=True)
    owner: Mapped[str] = mapped_column(String(160), default="")
    # Draft | Queued | Running | Completed | Failed | Archived
    status: Mapped[str] = mapped_column(String(20), default="Draft", index=True)
    dataset_version: Mapped[str] = mapped_column(String(60), default="")
    model_name: Mapped[str] = mapped_column(String(160), default="")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class ExperimentRun(Base):
    __tablename__ = "research_experiment_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    experiment_id: Mapped[str] = mapped_column(String(40), index=True)
    run_number: Mapped[int] = mapped_column(Integer, default=1)
    # Pending | Running | Completed | Failed
    status: Mapped[str] = mapped_column(String(16), default="Pending")

    # Real numbers copied from the referenced model's most recent real
    # llmops.EvaluationRun — honestly 0 if none exists yet.
    accuracy: Mapped[float] = mapped_column(Float, default=0.0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    cost_usd: Mapped[float] = mapped_column(Float, default=0.0)

    started_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class HyperparameterTrial(Base):
    """A real trial a person actually ran (locally, in a notebook, wherever)
    and is logging here — there is no optimizer wired up to generate trials
    automatically."""

    __tablename__ = "research_hyperparameter_trials"

    id: Mapped[int] = mapped_column(primary_key=True)
    trial_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    experiment_id: Mapped[str] = mapped_column(String(40), index=True)
    # GridSearch | RandomSearch | BayesianOptimization | Evolutionary | PopulationBasedTraining
    strategy: Mapped[str] = mapped_column(String(30), default="GridSearch")
    parameters: Mapped[dict] = mapped_column(JSON, default=dict)
    objective_value: Mapped[float] = mapped_column(Float, default=0.0)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class ABTest(Base):
    __tablename__ = "research_ab_tests"

    id: Mapped[int] = mapped_column(primary_key=True)
    test_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    model_a: Mapped[str] = mapped_column(String(160), default="")
    model_b: Mapped[str] = mapped_column(String(160), default="")
    traffic_allocation_a: Mapped[int] = mapped_column(Integer, default=50)
    traffic_allocation_b: Mapped[int] = mapped_column(Integer, default=50)
    winner: Mapped[str | None] = mapped_column(String(160), nullable=True)
    # A simple, transparent, documented function of real accuracy inputs —
    # not a true p-value. See `ab_testing_service`'s own docstring.
    statistical_confidence: Mapped[float] = mapped_column(Float, default=0.0)
    # Draft | Running | Completed
    status: Mapped[str] = mapped_column(String(16), default="Draft", index=True)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class ResearchReport(Base):
    __tablename__ = "research_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    report_type: Mapped[str] = mapped_column(String(20), default="Executive")
    summary: Mapped[str] = mapped_column(Text, default="")
    generated_by: Mapped[str] = mapped_column(String(160), default="system")
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
