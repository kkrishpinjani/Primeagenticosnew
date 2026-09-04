"""DSPy programmatic LM pipelines — the platform's fourth engine pillar.

Like CrewAI (see `app/models/agent.py`'s `Crew.engine` docstring), DSPy is a
Python framework with no self-hostable web product to link to, so it runs the
same way CrewAI does: a real import of the `dspy` library, isolated in its own
virtualenv (`.venv-dspy`) and driven as a subprocess — see
`dspy_engine.py`/`dspy_runner/runner.py` for the contract. Unlike CrewAI,
nothing pre-existing in this codebase models "a program with a typed
signature, compiled by an optimizer" — Agent/Crew are conversational, not
programmatic — so this is a genuinely new domain, not a projection over an
existing table.

`DspyProgram` + `DspySignature` are 1:1 (a program has exactly one current
signature, mirroring `Agent.system_prompt` being a single field rather than a
history) — a compile (optimization run) mutates the *program's* compiled
state and bumps its version, it does not fork the signature.
"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


def public_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(4)}"


class DspyProgram(Base):
    """A DSPy program: one module (Predict/ChainOfThought/ReAct/
    ProgramOfThought) wrapping one signature, bound to one LM configuration.

    `compiled_state` is the real `dump_state()` dict DSPy's own
    `Module.dump_state()` produces after a successful optimization run (few-
    shot demos, signature instructions actually discovered by the optimizer,
    LM config) — loaded back with `load_state()` by the runner on every
    subsequent execute/evaluate call so a compiled program actually behaves
    differently from an uncompiled one. Null until the first successful
    optimization; never fabricated.
    """

    __tablename__ = "dspy_programs"

    id: Mapped[int] = mapped_column(primary_key=True)
    program_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # Predict | ChainOfThought | ReAct | ProgramOfThought
    module_type: Mapped[str] = mapped_column(String(30), default="Predict")

    llm_provider: Mapped[str] = mapped_column(String(40), default="ollama")
    llm_model: Mapped[str] = mapped_column(String(80), default="qwen2.5:7b")
    temperature: Mapped[float] = mapped_column(Float, default=0.0)
    max_tokens: Mapped[int] = mapped_column(Integer, default=1024)

    # Draft | Ready | Running | Failed
    status: Mapped[str] = mapped_column(String(20), default="Draft")
    version: Mapped[int] = mapped_column(Integer, default=1)
    compiled_state: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    compiled_optimizer: Mapped[str | None] = mapped_column(String(40), nullable=True)
    best_score: Mapped[float | None] = mapped_column(Float, nullable=True)

    executions: Mapped[int] = mapped_column(Integer, default=0)
    avg_duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    success_rate: Mapped[float] = mapped_column(Float, default=100.0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)

    signature: Mapped["DspySignature"] = relationship(
        back_populates="program", uselist=False, cascade="all, delete-orphan", lazy="joined"
    )
    executions_log: Mapped[list["DspyExecution"]] = relationship(
        back_populates="program", cascade="all, delete-orphan", order_by="DspyExecution.created_at.desc()"
    )
    optimization_runs: Mapped[list["DspyOptimizationRun"]] = relationship(
        back_populates="program", cascade="all, delete-orphan", order_by="DspyOptimizationRun.started_at.desc()"
    )
    evaluation_runs: Mapped[list["DspyEvaluationRun"]] = relationship(
        back_populates="program", cascade="all, delete-orphan", order_by="DspyEvaluationRun.created_at.desc()"
    )


class DspySignature(Base):
    """A typed DSPy signature: instructions (the docstring) plus input/output
    field specs, translated 1:1 into a real `dspy.Signature` subclass by the
    runner (see `dspy_runner/runner.py::build_signature`) — never a cosmetic
    label, the actual contract the module is compiled against."""

    __tablename__ = "dspy_signatures"

    id: Mapped[int] = mapped_column(primary_key=True)
    signature_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    program_pk: Mapped[int] = mapped_column(
        ForeignKey("dspy_programs.id", ondelete="CASCADE"), unique=True
    )

    name: Mapped[str] = mapped_column(String(140), default="")
    instructions: Mapped[str] = mapped_column(Text, default="")
    # [{"name": "question", "description": "...", "type": "str"}, ...]
    input_fields: Mapped[list] = mapped_column(JSON, default=list)
    output_fields: Mapped[list] = mapped_column(JSON, default=list)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)

    program: Mapped[DspyProgram] = relationship(back_populates="signature")


class DspyDataset(Base):
    """A real set of labelled examples, used as train/dev/test data for
    evaluation and optimization — `examples` are handed to the runner
    verbatim and become real `dspy.Example` rows, not summarised or sampled."""

    __tablename__ = "dspy_datasets"

    id: Mapped[int] = mapped_column(primary_key=True)
    dataset_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # train | dev | test
    kind: Mapped[str] = mapped_column(String(10), default="train")
    # [{"inputs": {"question": "..."}, "outputs": {"answer": "..."}}, ...]
    examples: Mapped[list] = mapped_column(JSON, default=list)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)

    @property
    def example_count(self) -> int:
        return len(self.examples or [])


class DspyExecution(Base):
    """One real run of a program — powers the Traces/Execution tab.

    Mirrors `AgentRun`'s shape (see its docstring in `app/models/agent.py`)
    deliberately, but a DSPy run additionally carries `trace`: the real
    per-module LM call sequence the runner reads off `dspy`'s own call
    history / `ReAct` trajectory, not a synthesised timeline.
    """

    __tablename__ = "dspy_executions"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    program_pk: Mapped[int] = mapped_column(ForeignKey("dspy_programs.id", ondelete="CASCADE"), index=True)

    input: Mapped[dict] = mapped_column(JSON, default=dict)
    output: Mapped[dict] = mapped_column(JSON, default=dict)
    success: Mapped[bool] = mapped_column(Boolean, default=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    tokens_used: Mapped[int] = mapped_column(Integer, default=0)
    prompt_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    completion_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Real per-step module/LM call trace (ReAct trajectory, or a single-step
    # Predict/ChainOfThought call) — [] when the runner reported none.
    trace: Mapped[list] = mapped_column(JSON, default=list)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Null for a direct "Test" run. "optimize:<run_id>" / "eval:<run_id>" when
    # this execution was one example inside a larger optimization/evaluation
    # run, so the Traces tab can fold it into that run's parent instead of
    # double-counting it as a standalone execution — same convention as
    # `AgentRun.triggered_by` for crew-spawned runs.
    triggered_by: Mapped[str | None] = mapped_column(String(80), nullable=True, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)

    program: Mapped[DspyProgram] = relationship(back_populates="executions_log")


class DspyOptimizationRun(Base):
    """One real DSPy `teleprompt` compile — BootstrapFewShot,
    BootstrapFewShotWithRandomSearch, MIPROv2 or COPRO — run against a real
    dataset and metric. `baseline_score`/`optimized_score` are both measured
    by the same real `Evaluate` call the runner performs before and after
    compiling, never estimated."""

    __tablename__ = "dspy_optimization_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    program_pk: Mapped[int] = mapped_column(ForeignKey("dspy_programs.id", ondelete="CASCADE"), index=True)
    dataset_pk: Mapped[int] = mapped_column(ForeignKey("dspy_datasets.id", ondelete="SET NULL"), nullable=True)

    optimizer: Mapped[str] = mapped_column(String(40), default="BootstrapFewShot")
    metric: Mapped[str] = mapped_column(String(30), default="exact_match")

    # Running | Completed | Failed
    status: Mapped[str] = mapped_column(String(20), default="Running", index=True)
    baseline_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    optimized_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    demos_count: Mapped[int | None] = mapped_column(Integer, nullable=True)

    started_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    log: Mapped[str] = mapped_column(Text, default="")
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    program: Mapped[DspyProgram] = relationship(back_populates="optimization_runs")
    dataset: Mapped[DspyDataset | None] = relationship(lazy="joined")


class DspyEvaluationRun(Base):
    """One real DSPy `Evaluate` sweep over a dataset — `details` is the
    genuine per-example {inputs, expected, predicted, correct} the runner
    produced, capped defensively, not a synthetic summary."""

    __tablename__ = "dspy_evaluation_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    program_pk: Mapped[int] = mapped_column(ForeignKey("dspy_programs.id", ondelete="CASCADE"), index=True)
    dataset_pk: Mapped[int] = mapped_column(ForeignKey("dspy_datasets.id", ondelete="SET NULL"), nullable=True)

    metric: Mapped[str] = mapped_column(String(30), default="exact_match")
    # Running | Completed | Failed
    status: Mapped[str] = mapped_column(String(20), default="Running", index=True)
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    total_examples: Mapped[int] = mapped_column(Integer, default=0)
    correct_examples: Mapped[int] = mapped_column(Integer, default=0)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    details: Mapped[list] = mapped_column(JSON, default=list)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)

    program: Mapped[DspyProgram] = relationship(back_populates="evaluation_runs")
    dataset: Mapped[DspyDataset | None] = relationship(lazy="joined")
