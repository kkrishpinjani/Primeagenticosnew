"""DSPy pillar schemas. Field names are camelCase to match the frontend
`types/dspy.ts` contract, same convention as `app/schemas/crewai.py`.
"""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

DspyModuleType = Literal["Predict", "ChainOfThought", "ReAct", "ProgramOfThought"]
DspyProgramStatus = Literal["Draft", "Ready", "Running", "Failed"]
DspyOptimizerName = Literal[
    "BootstrapFewShot", "BootstrapFewShotWithRandomSearch", "MIPROv2", "COPRO"
]
DspyMetricName = Literal["exact_match", "contains", "f1"]
DspyRunStatus = Literal["Running", "Completed", "Failed"]
DspyDatasetKind = Literal["train", "dev", "test"]
DspyFieldType = Literal["str", "int", "float", "bool", "list", "dict"]


# --------------------------------------------------------------------------
# Signatures
# --------------------------------------------------------------------------
class DspyFieldSpec(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    description: str = ""
    type: DspyFieldType = "str"


class DspySignatureIn(BaseModel):
    name: str = ""
    instructions: str = Field(default="", max_length=4000)
    inputFields: list[DspyFieldSpec] = Field(default_factory=list, min_length=1)
    outputFields: list[DspyFieldSpec] = Field(default_factory=list, min_length=1)


class DspySignatureOut(DspySignatureIn):
    signatureId: str
    programId: str
    createdAt: datetime
    updatedAt: datetime


# --------------------------------------------------------------------------
# Programs
# --------------------------------------------------------------------------
class DspyProgramBase(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = ""
    moduleType: DspyModuleType = "Predict"
    llmProvider: str = "ollama"
    llmModel: str = "qwen2.5:7b"
    temperature: float = Field(default=0.0, ge=0.0, le=2.0)
    maxTokens: int = Field(default=1024, ge=16, le=32000)


class DspyProgramIn(DspyProgramBase):
    signature: DspySignatureIn


class DspyProgramOut(DspyProgramBase):
    programId: str
    status: DspyProgramStatus
    version: int
    compiledOptimizer: str | None = None
    bestScore: float | None = None
    executions: int
    avgDurationMs: int
    successRate: float
    createdAt: datetime
    updatedAt: datetime
    signature: DspySignatureOut


class DspyProgramListResponse(BaseModel):
    programs: list[DspyProgramOut]


# --------------------------------------------------------------------------
# Datasets
# --------------------------------------------------------------------------
class DspyExample(BaseModel):
    inputs: dict[str, Any] = Field(default_factory=dict)
    outputs: dict[str, Any] = Field(default_factory=dict)


class DspyDatasetIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = ""
    kind: DspyDatasetKind = "train"
    examples: list[DspyExample] = Field(default_factory=list)


class DspyDatasetOut(DspyDatasetIn):
    datasetId: str
    exampleCount: int
    createdAt: datetime
    updatedAt: datetime


class DspyDatasetListResponse(BaseModel):
    datasets: list[DspyDatasetOut]


# --------------------------------------------------------------------------
# Execution / Traces
# --------------------------------------------------------------------------
class DspyExecuteRequest(BaseModel):
    inputs: dict[str, Any] = Field(default_factory=dict)


class DspyExecutionOut(BaseModel):
    runId: str
    programId: str
    programName: str
    input: dict[str, Any]
    output: dict[str, Any]
    success: bool
    durationMs: int
    tokensUsed: int
    promptTokens: int | None = None
    completionTokens: int | None = None
    trace: list[dict[str, Any]] = Field(default_factory=list)
    error: str | None = None
    triggeredBy: str | None = None
    createdAt: datetime


class DspyExecutionListResponse(BaseModel):
    executions: list[DspyExecutionOut]
    total: int


# --------------------------------------------------------------------------
# Evaluation
# --------------------------------------------------------------------------
class DspyEvaluateRequest(BaseModel):
    datasetId: str
    metric: DspyMetricName = "exact_match"


class DspyEvaluationExampleResult(BaseModel):
    inputs: dict[str, Any]
    expected: dict[str, Any]
    predicted: dict[str, Any]
    correct: bool


class DspyEvaluationRunOut(BaseModel):
    runId: str
    programId: str
    programName: str
    datasetId: str | None = None
    datasetName: str | None = None
    metric: str
    status: DspyRunStatus
    score: float | None = None
    totalExamples: int
    correctExamples: int
    durationMs: int | None = None
    details: list[DspyEvaluationExampleResult] = Field(default_factory=list)
    error: str | None = None
    createdAt: datetime


class DspyEvaluationListResponse(BaseModel):
    runs: list[DspyEvaluationRunOut]


# --------------------------------------------------------------------------
# Optimization
# --------------------------------------------------------------------------
class DspyOptimizeRequest(BaseModel):
    datasetId: str
    optimizer: DspyOptimizerName = "BootstrapFewShot"
    metric: DspyMetricName = "exact_match"
    maxDemos: int = Field(default=4, ge=1, le=16)


class DspyOptimizationRunOut(BaseModel):
    runId: str
    programId: str
    programName: str
    datasetId: str | None = None
    datasetName: str | None = None
    optimizer: str
    metric: str
    status: DspyRunStatus
    baselineScore: float | None = None
    optimizedScore: float | None = None
    demosCount: int | None = None
    startedAt: datetime
    completedAt: datetime | None = None
    durationMs: int | None = None
    log: str = ""
    error: str | None = None


class DspyOptimizationListResponse(BaseModel):
    runs: list[DspyOptimizationRunOut]


# --------------------------------------------------------------------------
# Dashboard / engine / insights / logs
# --------------------------------------------------------------------------
class DspyEngineStatus(BaseModel):
    engine: str = "dspy"
    available: bool
    version: str | None = None
    interpreter: str | None = None
    detail: str = ""


class DspyRecentExecution(BaseModel):
    runId: str
    programId: str
    programName: str
    success: bool
    durationMs: int
    createdAt: datetime


class DspyDashboard(BaseModel):
    totalPrograms: int
    totalSignatures: int
    totalDatasets: int
    totalExecutions: int
    executionsToday: int
    successRate: float
    totalOptimizationRuns: int
    totalEvaluationRuns: int
    avgEvaluationScore: float | None = None
    engine: DspyEngineStatus
    recentExecutions: list[DspyRecentExecution] = Field(default_factory=list)


class DspyProgramInsight(BaseModel):
    programId: str
    programName: str
    moduleType: str
    runs: int
    successRate: float
    avgDurationMs: int
    bestScore: float | None = None
    version: int


class DspyInsights(BaseModel):
    perProgram: list[DspyProgramInsight] = Field(default_factory=list)


class DspyLogEvent(BaseModel):
    id: str
    channel: str
    level: str
    source: str
    message: str
    meta: dict[str, Any] = Field(default_factory=dict)
    createdAt: datetime


class DspyLogResponse(BaseModel):
    events: list[DspyLogEvent]
