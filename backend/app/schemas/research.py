"""AI Experimentation & Research Studio schemas — the Sprint 18 wire
contract. Named `research`, not `experiment` — `app/schemas/llmops.py`
already owns `ExperimentRequest`/`ExperimentOut` for Sprint 8's concept.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ExperimentStatus = Literal["Draft", "Queued", "Running", "Completed", "Failed", "Archived"]
ExperimentType = Literal["Prompt", "Model", "Hyperparameter", "Benchmark", "ABTest"]
RunStatus = Literal["Pending", "Running", "Completed", "Failed"]
SearchStrategy = Literal[
    "GridSearch", "RandomSearch", "BayesianOptimization", "Evolutionary", "PopulationBasedTraining"
]
DatasetVersionStatus = Literal["Active", "Archived"]
ABTestStatus = Literal["Draft", "Running", "Completed"]
ExperimentReportType = Literal["Executive", "Experiment", "Prompt", "Hyperparameter", "Benchmark", "ABTest"]


# ------------------------------------------------------------------ Dashboard
class ResearchDashboardOut(BaseModel):
    activeExperiments: int
    completedExperiments: int
    runningExperiments: int
    activeABTests: int
    bestAccuracy: float
    averageSuccessRate: float


# ----------------------------------------------------------------- Experiment
class ExperimentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    experimentId: str
    name: str
    description: str = ""
    type: ExperimentType = "Model"
    owner: str = ""
    status: ExperimentStatus = "Draft"
    datasetVersion: str = ""
    modelName: str = ""
    createdAt: datetime


class ExperimentRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    description: str = ""
    type: ExperimentType = "Model"
    owner: str = ""
    datasetVersion: str = ""
    modelName: str = ""


# ------------------------------------------------------------- Experiment Run
class ExperimentRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    runId: str
    experimentId: str
    runNumber: int
    status: RunStatus
    accuracy: float
    latencyMs: int
    costUSD: float
    startedAt: datetime
    finishedAt: datetime | None = None


# ------------------------------------------------------------- Hyperparameter
class HyperparameterTrialOut(BaseModel):
    trialId: str
    experimentId: str
    strategy: SearchStrategy
    parameters: dict[str, float | str]
    objectiveValue: float
    bestTrial: bool


class HyperparameterTrialRequest(BaseModel):
    experimentId: str = ""
    strategy: SearchStrategy = "GridSearch"
    parameters: dict[str, float | str] = Field(default_factory=dict)
    objectiveValue: float = 0.0


# ------------------------------------------------------------- Prompt Variant
class PromptVariantOut(BaseModel):
    promptId: str
    experimentId: str = ""
    version: str
    promptText: str
    score: float
    tokenUsage: int
    averageLatencyMs: int


# --------------------------------------------------------------- Dataset Version
class DatasetVersionOut(BaseModel):
    datasetVersionId: str
    datasetName: str
    version: str
    recordCount: int
    status: DatasetVersionStatus


# ----------------------------------------------------------------------- ABTest
class ABTestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    testId: str
    name: str
    modelA: str
    modelB: str
    trafficAllocationA: int
    trafficAllocationB: int
    winner: str | None = None
    statisticalConfidence: float
    status: ABTestStatus


class ABTestRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    modelA: str = ""
    modelB: str = ""
    trafficAllocationA: int = Field(default=50, ge=0, le=100)
    trafficAllocationB: int = Field(default=50, ge=0, le=100)


# ------------------------------------------------------------------------ Report
class ExperimentReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    reportId: str
    title: str
    reportType: str
    generatedBy: str
    generatedAt: datetime
    summary: str


class ExperimentReportRequest(BaseModel):
    reportType: ExperimentReportType = "Executive"


# -------------------------------------------------------------------- Responses
class ExperimentResponse(BaseModel):
    experiments: list[ExperimentOut]


class ExperimentRunResponse(BaseModel):
    runs: list[ExperimentRunOut]


class HyperparameterTrialResponse(BaseModel):
    trials: list[HyperparameterTrialOut]


class PromptVariantResponse(BaseModel):
    prompts: list[PromptVariantOut]


class DatasetVersionResponse(BaseModel):
    datasets: list[DatasetVersionOut]


class ABTestResponse(BaseModel):
    tests: list[ABTestOut]


class ExperimentReportResponse(BaseModel):
    reports: list[ExperimentReportOut]
