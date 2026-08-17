"""Prompt Engineering Studio schemas — the Sprint 9 wire contract.

Mirrors `frontend/types/promptStudio.ts` field for field, same camelCase
convention as `app/schemas/llmops.py`.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# --------------------------------------------------------------------- Prompt
PromptRole = Literal["System", "User", "Assistant", "Developer"]
PromptCategory = Literal[
    "General",
    "Coding",
    "RAG",
    "Reasoning",
    "Summarization",
    "Translation",
    "Classification",
    "Extraction",
    "Agent",
    "SQL",
    "Planning",
    "Vision",
    "Custom",
]
PromptStatus = Literal["Draft", "Review", "Approved", "Production", "Archived"]


class PromptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    promptId: str
    name: str
    description: str | None = ""
    category: PromptCategory = "General"
    role: PromptRole = "System"
    content: str = ""
    status: PromptStatus = "Draft"
    version: str = "1.0.0"
    owner: str = ""
    tags: list[str] = Field(default_factory=list)
    createdAt: datetime
    updatedAt: datetime


class PromptRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    description: str = ""
    category: PromptCategory = "General"
    role: PromptRole = "System"
    content: str = ""
    status: PromptStatus = "Draft"
    version: str = "1.0.0"
    owner: str = ""
    tags: list[str] = Field(default_factory=list)


# ----------------------------------------------------------------- Execution
class PromptExecutionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    executionId: str
    promptId: str
    modelId: str
    provider: str = ""
    input: str = ""
    output: str = ""
    latencyMs: int = 0
    inputTokens: int = 0
    outputTokens: int = 0
    totalTokens: int = 0
    cost: float = 0.0
    success: bool = True
    executedAt: datetime

    error: str | None = None


class PromptExecutionRequest(BaseModel):
    promptId: str = ""
    modelId: str = ""
    # Appended after the prompt's own content — what the Playground's
    # "Input" box sends, e.g. the user turn following a System prompt.
    input: str = ""


# --------------------------------------------------------------------- Chain
class PromptChainOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    chainId: str
    name: str
    description: str | None = ""
    version: str = "1.0.0"
    owner: str = ""
    createdAt: datetime


class PromptChainRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    description: str = ""
    version: str = "1.0.0"
    owner: str = ""


class PromptChainStepOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    stepId: str
    chainId: str
    promptId: str
    order: int = 0
    label: str = ""

    promptName: str = ""


class PromptChainStepRequest(BaseModel):
    promptId: str = ""
    label: str = ""


class PromptChainStepReorderRequest(BaseModel):
    stepIds: list[str] = Field(default_factory=list)


class ChainStepResult(BaseModel):
    stepId: str
    promptId: str
    promptName: str = ""
    input: str = ""
    output: str = ""
    latencyMs: int = 0
    tokens: int = 0


class PromptChainRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    runId: str
    chainId: str
    modelId: str = ""
    input: str = ""
    steps: list[ChainStepResult] = Field(default_factory=list)
    finalOutput: str = ""
    totalLatencyMs: int = 0
    totalTokens: int = 0
    success: bool = True
    error: str | None = None
    executedAt: datetime


class PromptChainExecuteRequest(BaseModel):
    modelId: str = ""
    input: str = ""


# ---------------------------------------------------------------------- Test
class PromptTestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    testId: str
    promptId: str
    modelId: str
    expectedOutput: str | None = ""
    actualOutput: str | None = ""
    passed: bool = False
    score: float = 0.0
    createdAt: datetime


class PromptTestRequest(BaseModel):
    promptId: str = ""
    modelId: str = ""
    expectedOutput: str = ""


# ------------------------------------------------------------- Optimization
class PromptOptimizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    optimizationId: str
    promptId: str
    originalTokens: int = 0
    optimizedTokens: int = 0
    estimatedSavings: float = 0.0
    scoreBefore: float = 0.0
    scoreAfter: float = 0.0
    recommendation: str = ""

    optimizedContent: str = ""


# ---------------------------------------------------------------- Analytics
class PromptAnalyticsOut(BaseModel):
    promptId: str
    executions: int = 0
    averageLatencyMs: int = 0
    averageCost: float = 0.0
    successRate: float = 0.0
    averageTokens: int = 0
    userRating: float = 0.0

    promptName: str = ""


# --------------------------------------------------------------- Collection
class PromptCollectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    collectionId: str
    name: str
    description: str | None = ""
    prompts: list[str] = Field(default_factory=list)


class PromptCollectionRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    description: str = ""
    prompts: list[str] = Field(default_factory=list)


# ----------------------------------------------------------------- Dashboard
class PromptStudioDashboardOut(BaseModel):
    totalPrompts: int = 0
    approvedPrompts: int = 0
    executionsToday: int = 0
    averageLatencyMs: int = 0
    averageTokens: int = 0
    averageCost: float = 0.0
