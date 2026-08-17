"""LLMOps & AI Model Lifecycle schemas — the Sprint 8 wire contract.

Mirrors `frontend/types/llmops.ts` field for field, same convention as
`app/schemas/integration.py`: camelCase attributes directly on the Pydantic
model, an `*Out` per resource for responses and a `*Request` per resource for
writes, with defaults chosen so a `Request` merges cleanly onto an existing row
instead of demanding every field on every update.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# ------------------------------------------------------------ Foundation model
ModelProvider = Literal[
    "OpenAI",
    "Anthropic",
    "Google",
    "Meta",
    "Microsoft",
    "Mistral",
    "DeepSeek",
    "Alibaba",
    "Moonshot",
    "xAI",
    "Cohere",
    "NVIDIA",
    "Custom",
]
ModelFamily = Literal[
    "GPT",
    "Claude",
    "Gemini",
    "Llama",
    "Qwen",
    "DeepSeek",
    "Mistral",
    "Gemma",
    "Phi",
    "Kimi",
    "Embedding",
    "Custom",
]
ModelType = Literal["Foundation", "FineTuned", "Embedding", "Vision", "Speech", "Multimodal"]


class AIModelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    modelId: str
    name: str
    provider: ModelProvider = "Custom"
    family: ModelFamily = "Custom"
    type: ModelType = "Foundation"
    version: str = "1.0.0"
    description: str | None = ""
    contextWindow: int = 8192
    parameterCount: str | None = ""
    license: str = ""
    owner: str = ""
    tags: list[str] = Field(default_factory=list)
    createdAt: datetime
    updatedAt: datetime


class AIModelRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    provider: ModelProvider = "Custom"
    family: ModelFamily = "Custom"
    type: ModelType = "Foundation"
    version: str = "1.0.0"
    description: str = ""
    contextWindow: int = Field(default=8192, ge=1)
    parameterCount: str = ""
    license: str = ""
    owner: str = ""
    tags: list[str] = Field(default_factory=list)


# ------------------------------------------------------------------ Deployment
DeploymentTarget = Literal[
    "Kubernetes", "vLLM", "Ollama", "Triton", "NIM", "TGI", "SageMaker", "VertexAI", "AzureAI", "Edge"
]
DeploymentStatus = Literal["Deploying", "Running", "Stopped", "Failed", "Updating"]


class ModelDeploymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    deploymentId: str
    modelId: str
    versionId: str = ""
    target: DeploymentTarget = "Kubernetes"
    endpoint: str = ""
    replicas: int = 1
    gpuType: str | None = None
    status: DeploymentStatus = "Deploying"
    createdAt: datetime

    lastError: str | None = None
    gpuMemoryGb: float = 0.0
    modelName: str = ""
    updatedAt: datetime | None = None


class ModelDeploymentRequest(BaseModel):
    modelId: str = ""
    versionId: str = ""
    target: DeploymentTarget = "Kubernetes"
    replicas: int = Field(default=1, ge=1, le=64)
    gpuType: str | None = None


# ------------------------------------------------------------------ Experiment
ExperimentStatus = Literal["Running", "Completed", "Failed"]


class ExperimentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    experimentId: str
    name: str
    modelId: str
    datasetId: str
    status: ExperimentStatus = "Running"
    startedAt: datetime
    completedAt: datetime | None = None


class ExperimentRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    modelId: str = ""
    datasetId: str = ""


# ---------------------------------------------------------------------- Dataset
DatasetType = Literal["Training", "Validation", "Testing", "Evaluation", "Synthetic"]


class DatasetRecord(BaseModel):
    """One real prompt/expected-answer pair — what `evaluation_service`
    actually sends to a model and grades the response against."""

    prompt: str = Field(default="", max_length=4000)
    expectedAnswer: str = Field(default="", max_length=2000)


class DatasetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    datasetId: str
    name: str
    type: DatasetType = "Training"
    version: str = "1.0.0"
    recordCount: int = 0
    sizeMB: float = 0.0
    owner: str = ""
    createdAt: datetime

    records: list[DatasetRecord] = Field(default_factory=list)


class DatasetRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    type: DatasetType = "Training"
    version: str = "1.0.0"
    # Only used when `records` is empty — otherwise the service derives the
    # count from the real records so the two can't drift apart.
    recordCount: int = Field(default=0, ge=0)
    sizeMB: float = Field(default=0.0, ge=0)
    owner: str = ""
    records: list[DatasetRecord] = Field(default_factory=list)


# ------------------------------------------------------------------- Prompts
class PromptTemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    templateId: str
    name: str
    description: str | None = ""
    owner: str = ""
    tags: list[str] = Field(default_factory=list)


class PromptTemplateRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    description: str = ""
    owner: str = ""
    tags: list[str] = Field(default_factory=list)


class PromptVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    versionId: str
    templateId: str
    version: str = "1.0.0"
    prompt: str = ""
    approved: bool = False
    createdAt: datetime


class PromptVersionRequest(BaseModel):
    version: str = "1.0.0"
    prompt: str = ""
    approved: bool = False


# ---------------------------------------------------------------- Evaluation
class EvaluationRecordResult(BaseModel):
    """The model's real response to one graded prompt — the receipt behind
    the aggregate accuracy number."""

    prompt: str = ""
    expectedAnswer: str = ""
    actualAnswer: str = ""
    correct: bool = False


class EvaluationRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    evaluationId: str
    modelId: str
    datasetId: str
    benchmark: str = "Enterprise"
    accuracy: float = 0.0
    latencyMs: int = 0
    costPer1KTokens: float = 0.0
    completedAt: datetime

    modelName: str = ""
    recordsEvaluated: int = 0
    recordsCorrect: int = 0
    results: list[EvaluationRecordResult] = Field(default_factory=list)


class EvaluationRunRequest(BaseModel):
    modelId: str = ""
    datasetId: str = ""
    benchmark: str = "Enterprise"


class BenchmarkResultOut(BaseModel):
    benchmarkId: str
    benchmark: str
    score: float
    ranking: int
    modelId: str = ""
    modelName: str = ""


# -------------------------------------------------------------- GPU resources
class GPUResourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    gpuId: str
    name: str
    vendor: str = "NVIDIA"
    memoryGB: float = 80.0
    utilizationPercent: float = 0.0
    temperatureCelsius: float = 0.0


# ------------------------------------------------------------------ Dashboard
class LLMOpsDashboardOut(BaseModel):
    registeredModels: int = 0
    activeDeployments: int = 0
    runningExperiments: int = 0
    datasets: int = 0
    promptTemplates: int = 0
    evaluations: int = 0
