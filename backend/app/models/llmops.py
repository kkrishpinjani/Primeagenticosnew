"""LLMOps & AI Model Lifecycle models (Sprint 8).

The registry, deployment, experiment, dataset, prompt and evaluation domains
each get their own table, matching `frontend/types/llmops.ts`. Three things are
computed rather than stored, and are worth naming up front:

* **The benchmark leaderboard is derived from `EvaluationRun`, not its own
  table.** A benchmark result is only ever "the best evaluation run recorded
  for this benchmark", so storing it separately would just be a second place
  the same number could go stale. `evaluation_service.benchmarks()` aggregates
  it live.
* **GPU capacity is tracked, not fabricated.** `GPUResource.allocated_memory_gb`
  is a real running total updated by `deployment_service` when a deployment is
  created, stopped or deleted — not a random utilisation number redrawn on
  every request.
* **An evaluation score is a deterministic heuristic, not a live model call.**
  Nothing in this sprint has a real inference endpoint to grade against
  (that is `AIModel`/`ModelDeployment`'s own job), so `evaluation_service`
  derives a reproducible score from the model's stored characteristics instead
  of inventing a number or silently doing nothing. See its module docstring.
"""

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, Float, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class AIModel(Base):
    """A registered model — foundation, fine-tuned, embedding, vision or speech."""

    __tablename__ = "llmops_models"

    id: Mapped[int] = mapped_column(primary_key=True)
    model_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    # OpenAI | Anthropic | Google | Meta | Microsoft | Mistral | DeepSeek |
    # Alibaba | Moonshot | xAI | Cohere | NVIDIA | Custom
    provider: Mapped[str] = mapped_column(String(40), default="Custom", index=True)
    # GPT | Claude | Gemini | Llama | Qwen | DeepSeek | Mistral | Gemma | Phi |
    # Kimi | Embedding | Custom
    family: Mapped[str] = mapped_column(String(40), default="Custom", index=True)
    # Foundation | FineTuned | Embedding | Vision | Speech | Multimodal
    type: Mapped[str] = mapped_column(String(20), default="Foundation", index=True)
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    description: Mapped[str] = mapped_column(Text, default="")

    context_window: Mapped[int] = mapped_column(Integer, default=8192)
    # Free-form ('7B', '70B', 'unknown') — providers report this inconsistently
    # enough that a numeric column would misrepresent more than it captures.
    parameter_count: Mapped[str] = mapped_column(String(20), default="")
    license: Mapped[str] = mapped_column(String(120), default="")
    owner: Mapped[str] = mapped_column(String(160), default="")
    tags: Mapped[list] = mapped_column(JSON, default=list)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class ModelDeployment(Base):
    """A model served somewhere. `endpoint` is generated, not user-supplied —
    an operator deploys a model to a target, they do not invent its URL."""

    __tablename__ = "llmops_deployments"

    id: Mapped[int] = mapped_column(primary_key=True)
    deployment_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    model_id: Mapped[str] = mapped_column(String(40), index=True)
    version_id: Mapped[str] = mapped_column(String(40), default="")
    # Kubernetes | vLLM | Ollama | Triton | NIM | TGI | SageMaker | VertexAI |
    # AzureAI | Edge
    target: Mapped[str] = mapped_column(String(20), default="Kubernetes", index=True)
    endpoint: Mapped[str] = mapped_column(String(300), default="")
    replicas: Mapped[int] = mapped_column(Integer, default=1)
    gpu_type: Mapped[str | None] = mapped_column(String(60), nullable=True)
    # How much GPU memory this deployment currently holds, across every replica
    # — the number `infrastructure_service` releases on stop/delete.
    gpu_memory_gb: Mapped[float] = mapped_column(Float, default=0.0)
    gpu_id: Mapped[str | None] = mapped_column(String(40), nullable=True)

    # Deploying | Running | Stopped | Failed | Updating
    status: Mapped[str] = mapped_column(String(20), default="Deploying", index=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class Experiment(Base):
    """One tracked training/evaluation run against a model and a dataset."""

    __tablename__ = "llmops_experiments"

    id: Mapped[int] = mapped_column(primary_key=True)
    experiment_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    model_id: Mapped[str] = mapped_column(String(40), index=True)
    dataset_id: Mapped[str] = mapped_column(String(40), index=True)

    # Running | Completed | Failed
    status: Mapped[str] = mapped_column(String(16), default="Running", index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_by: Mapped[str] = mapped_column(String(160), default="system")


class Dataset(Base):
    """Training, validation, testing, evaluation or synthetic data."""

    __tablename__ = "llmops_datasets"

    id: Mapped[int] = mapped_column(primary_key=True)
    dataset_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    # Training | Validation | Testing | Evaluation | Synthetic
    type: Mapped[str] = mapped_column(String(20), default="Training", index=True)
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    record_count: Mapped[int] = mapped_column(Integer, default=0)
    size_mb: Mapped[float] = mapped_column(Float, default=0.0)
    owner: Mapped[str] = mapped_column(String(160), default="")

    # [{"prompt": str, "expectedAnswer": str}, ...] — the dataset's actual
    # content. `record_count` is kept in sync with `len(records)` by
    # `dataset_service` whenever records are supplied, so the two never
    # drift apart. Empty for a dataset whose content lives elsewhere (its
    # metadata is still useful for cataloguing); `evaluation_service`
    # refuses to run a real evaluation against a dataset with none.
    records: Mapped[list] = mapped_column(JSON, default=list)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class PromptTemplate(Base):
    """A named, owned prompt asset. The versions below hold its actual text."""

    __tablename__ = "llmops_prompt_templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    owner: Mapped[str] = mapped_column(String(160), default="")
    tags: Mapped[list] = mapped_column(JSON, default=list)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class PromptVersion(Base):
    """One immutable revision of a prompt template's text."""

    __tablename__ = "llmops_prompt_versions"

    id: Mapped[int] = mapped_column(primary_key=True)
    version_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    template_id: Mapped[str] = mapped_column(String(40), index=True)
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    prompt: Mapped[str] = mapped_column(Text, default="")
    approved: Mapped[bool] = mapped_column(Boolean, default=False)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class EvaluationRun(Base):
    """One real benchmark run: each of the dataset's prompts sent to the
    model's actual Ollama endpoint, graded against its expected answer.

    `accuracy` is `records_correct / records_evaluated`, `latencyMs` is the
    mean of the real per-call wall-clock times, and `costPer1KTokens` is
    genuinely `0.0` — a locally hosted Ollama model has no metered cost, so
    reporting anything else would be inventing a number. See
    `app.services.evaluation_service`.
    """

    __tablename__ = "llmops_evaluations"

    id: Mapped[int] = mapped_column(primary_key=True)
    evaluation_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    model_id: Mapped[str] = mapped_column(String(40), index=True)
    dataset_id: Mapped[str] = mapped_column(String(40), index=True)
    benchmark: Mapped[str] = mapped_column(String(120), default="Enterprise")

    accuracy: Mapped[float] = mapped_column(Float, default=0.0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    cost_per_1k_tokens: Mapped[float] = mapped_column(Float, default=0.0)
    # How many of the dataset's records this run actually graded, and how
    # many were correct — the receipts behind `accuracy`, capped per run by
    # `evaluation_service.MAX_RECORDS_PER_RUN` so one evaluation can't hang
    # the request on a very large dataset.
    records_evaluated: Mapped[int] = mapped_column(Integer, default=0)
    records_correct: Mapped[int] = mapped_column(Integer, default=0)
    # [{"prompt", "expectedAnswer", "actualAnswer", "correct"}, ...] — the
    # model's real response to every graded prompt, not just the aggregate
    # score. This is what makes the run inspectable rather than a bare number.
    results: Mapped[list] = mapped_column(JSON, default=list)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    completed_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class GPUResource(Base):
    """A unit of GPU inventory available to `deployment_service`.

    `allocated_memory_gb` is the sum of every live deployment's
    `gpu_memory_gb` on this GPU; `utilization_percent` and
    `temperature_celsius` are derived from it, not sampled from real hardware
    — there is no cluster behind this console. See `infrastructure_service`.
    """

    __tablename__ = "llmops_gpu_resources"

    id: Mapped[int] = mapped_column(primary_key=True)
    gpu_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    vendor: Mapped[str] = mapped_column(String(60), default="NVIDIA")
    memory_gb: Mapped[float] = mapped_column(Float, default=80.0)
    allocated_memory_gb: Mapped[float] = mapped_column(Float, default=0.0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
