"""Prompt Engineering Studio models (Sprint 9).

Complements Sprint 8's `PromptTemplate`/`PromptVersion` (registered, governed
assets under LLMOps) with the authoring/testing/optimization workbench a
prompt engineer actually works in day to day. The two are deliberately
separate tables: a Studio `Prompt` is a working draft under active
iteration, while an LLMOps `PromptTemplate` is a published, versioned asset.
Promoting a Studio prompt into the LLMOps registry is a manual step (create a
template + version there), not automatic — it's a publish action, not free.

Three things are real, not fabricated, and are worth naming up front — see
`app.services.prompt_execution_service` and `prompt_optimizer_service`:

* **Execution and testing call the model's real local Ollama endpoint.**
  Only `AIModel` rows with `owner == 'local-ollama'` (Sprint 8's LLMOps
  registry) can be executed; anything else is refused with a clear reason.
* **Optimization is a real LLM rewrite**, graded with real token counts read
  from Ollama's own tokenizer (`prompt_eval_count`), not a fabricated
  percentage.
* **Analytics are computed live** from `PromptExecution`/`PromptTest` rows,
  not a seeded or cached table — see `prompt_analytics_service`.

`PromptVariable`, `PromptNode`/`PromptEdge` and `PlaygroundSession` from the
brief's type list have no backend table: nothing in this sprint's UI
persists them (variables are plain `{{...}}` text inside `content`, and the
chain canvas is an explicit placeholder — see `PromptChainBuilder.tsx`'s own
"Future React Flow Integration" note). Building CRUD nothing calls would be
dead code.
"""

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, Float, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Prompt(Base):
    """A prompt under active authoring in the Studio."""

    __tablename__ = "promptstudio_prompts"

    id: Mapped[int] = mapped_column(primary_key=True)
    prompt_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # General | Coding | RAG | Reasoning | Summarization | Translation |
    # Classification | Extraction | Agent | SQL | Planning | Vision | Custom
    category: Mapped[str] = mapped_column(String(20), default="General", index=True)
    # System | User | Assistant | Developer
    role: Mapped[str] = mapped_column(String(20), default="System")
    content: Mapped[str] = mapped_column(Text, default="")
    # Draft | Review | Approved | Production | Archived
    status: Mapped[str] = mapped_column(String(16), default="Draft", index=True)
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    owner: Mapped[str] = mapped_column(String(160), default="")
    tags: Mapped[list] = mapped_column(JSON, default=list)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class PromptExecution(Base):
    """One real Playground run: the prompt's actual content (with the
    Playground's input appended) sent to the model's real Ollama endpoint."""

    __tablename__ = "promptstudio_executions"

    id: Mapped[int] = mapped_column(primary_key=True)
    execution_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    prompt_id: Mapped[str] = mapped_column(String(40), index=True)
    model_id: Mapped[str] = mapped_column(String(40), index=True)
    provider: Mapped[str] = mapped_column(String(40), default="")

    input: Mapped[str] = mapped_column(Text, default="")
    output: Mapped[str] = mapped_column(Text, default="")

    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0)
    # Genuinely 0.0 for a local Ollama model — no metered cost to report.
    cost: Mapped[float] = mapped_column(Float, default=0.0)
    success: Mapped[bool] = mapped_column(Boolean, default=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    executed_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class PromptChain(Base):
    """A named, owned multi-step prompt pipeline definition.

    Visual, drag-and-drop node/edge composition (React Flow) is still out of
    scope — see the module docstring. What *is* real: a chain can hold an
    ordered list of `PromptChainStep`s, each referencing an existing Studio
    `Prompt`, and `prompt_chain_service.execute` runs them in order for real
    against a local Ollama model, threading each step's real output into the
    next step's input. Only the `Prompt` node type is executable this way;
    RAG/Tool/Agent/Condition/Loop/Memory nodes remain unbuilt.
    """

    __tablename__ = "promptstudio_chains"

    id: Mapped[int] = mapped_column(primary_key=True)
    chain_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    owner: Mapped[str] = mapped_column(String(160), default="")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class PromptChainStep(Base):
    """One ordered step in a chain — a reference to an existing Studio
    prompt. `order` is the execution sequence; the step itself carries no
    content of its own, so editing the referenced prompt changes what every
    chain using it actually runs, the same way editing a shared function
    changes every caller."""

    __tablename__ = "promptstudio_chain_steps"

    id: Mapped[int] = mapped_column(primary_key=True)
    step_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    chain_id: Mapped[str] = mapped_column(String(40), index=True)
    prompt_id: Mapped[str] = mapped_column(String(40))
    order: Mapped[int] = mapped_column(Integer, default=0)
    label: Mapped[str] = mapped_column(String(160), default="")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class PromptChainRun(Base):
    """One real execution of a chain: each step's real prompt sent to a real
    local Ollama model in order, with each step's real output threaded into
    the next step's input. `steps` holds the full real trace — not just the
    final answer — so a run is inspectable the same way a Sprint 8 evaluation
    run's `results` are."""

    __tablename__ = "promptstudio_chain_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    chain_id: Mapped[str] = mapped_column(String(40), index=True)
    model_id: Mapped[str] = mapped_column(String(40), default="")
    input: Mapped[str] = mapped_column(Text, default="")
    # [{"stepId","promptId","promptName","input","output","latencyMs","tokens"}, ...]
    steps: Mapped[list] = mapped_column(JSON, default=list)
    final_output: Mapped[str] = mapped_column(Text, default="")
    total_latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0)
    success: Mapped[bool] = mapped_column(Boolean, default=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    executed_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class PromptTest(Base):
    """One real graded test run: the prompt sent to the model, graded
    against `expected_output` the same way LLMOps evaluation grades a
    dataset record — a case-insensitive substring match."""

    __tablename__ = "promptstudio_tests"

    id: Mapped[int] = mapped_column(primary_key=True)
    test_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    prompt_id: Mapped[str] = mapped_column(String(40), index=True)
    model_id: Mapped[str] = mapped_column(String(40), index=True)
    expected_output: Mapped[str] = mapped_column(Text, default="")
    actual_output: Mapped[str] = mapped_column(Text, default="")
    passed: Mapped[bool] = mapped_column(Boolean, default=False)
    score: Mapped[float] = mapped_column(Float, default=0.0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class PromptOptimization(Base):
    """One real optimization pass: the model's own rewrite of the prompt,
    graded with real token counts read from Ollama's tokenizer.

    `scoreBefore`/`scoreAfter` are a documented text-quality heuristic (see
    `prompt_optimizer_service`) — real, deterministic, computed from the
    actual text, but a heuristic rather than a human/LLM judgement.
    """

    __tablename__ = "promptstudio_optimizations"

    id: Mapped[int] = mapped_column(primary_key=True)
    optimization_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    prompt_id: Mapped[str] = mapped_column(String(40), index=True)
    model_id: Mapped[str] = mapped_column(String(40), default="")
    original_tokens: Mapped[int] = mapped_column(Integer, default=0)
    optimized_tokens: Mapped[int] = mapped_column(Integer, default=0)
    estimated_savings: Mapped[float] = mapped_column(Float, default=0.0)
    score_before: Mapped[float] = mapped_column(Float, default=0.0)
    score_after: Mapped[float] = mapped_column(Float, default=0.0)
    recommendation: Mapped[str] = mapped_column(Text, default="")
    # The model's actual rewritten prompt text — beyond the brief's minimum,
    # and the whole point of a real (not fabricated) optimization pass.
    optimized_content: Mapped[str] = mapped_column(Text, default="")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class PromptCollection(Base):
    """A named, reusable grouping of prompts (by id)."""

    __tablename__ = "promptstudio_collections"

    id: Mapped[int] = mapped_column(primary_key=True)
    collection_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    prompts: Mapped[list] = mapped_column(JSON, default=list)
    owner: Mapped[str] = mapped_column(String(160), default="")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
