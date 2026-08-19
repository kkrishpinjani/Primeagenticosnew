"""AI Evaluation & Benchmarking Center schemas (camelCase, matching the
frontend contract). Views return plain dicts shaped like these — the same
convention `observability.py`/`runtime.py` use — so these exist for
documentation and type parity with `app/schemas/`, not runtime validation."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

EvaluationStatus = str  # Pending | Running | Completed | Failed | Cancelled
EvaluationType = str  # Model | Prompt | Agent | Workflow | RAG | Tool | Safety | Benchmark


class EvaluationDatasetOut(BaseModel):
    datasetId: str
    name: str
    description: str = ""
    version: str = "1.0.0"
    domain: str = "General"
    format: str = "JSONL"
    totalCases: int = 0
    tags: list[str] = Field(default_factory=list)
    createdAt: datetime


class EvaluationCaseIn(BaseModel):
    caseId: str | None = None
    input: str
    expectedOutput: str | None = None
    referenceAnswer: str | None = None
    metadata: dict[str, Any] | None = None


class EvaluationRunOut(BaseModel):
    runId: str
    name: str
    type: EvaluationType
    datasetId: str
    model: str
    promptVersion: str | None = None
    benchmarkId: str | None = None
    status: EvaluationStatus
    startedAt: datetime
    completedAt: datetime | None = None
    durationMs: int = 0
    totalCases: int = 0
    passedCases: int = 0
    failedCases: int = 0
    error: str | None = None


class BenchmarkOut(BaseModel):
    benchmarkId: str
    name: str
    description: str = ""
    category: str = "Custom"
    version: str = "1.0.0"


class BenchmarkResultOut(BaseModel):
    benchmarkId: str
    model: str
    score: float = 0.0
    rank: int = 0
    evaluatedAt: datetime


class ExperimentOut(BaseModel):
    experimentId: str
    name: str
    description: str = ""
    owner: str = "system"
    createdAt: datetime
    status: EvaluationStatus


class QualityScorecardOut(BaseModel):
    scorecardId: str
    evaluationRunId: str
    accuracy: float = 0.0
    faithfulness: float = 0.0
    grounding: float = 0.0
    relevance: float = 0.0
    hallucinationScore: float = 0.0
    toxicityScore: float = 100.0
    latencyScore: float = 0.0
    costScore: float = 100.0
    overallScore: float = 0.0


class LeaderboardEntryOut(BaseModel):
    rank: int
    name: str
    category: str
    score: float
    trend: str  # Up | Down | Stable


class EvaluationReportOut(BaseModel):
    reportId: str
    evaluationRunId: str
    summary: str
    generatedAt: datetime


class EvaluationDashboardOut(BaseModel):
    activeRuns: int = 0
    datasets: int = 0
    experiments: int = 0
    averageScore: float = 0.0
    regressionAlerts: int = 0
    benchmarkCoverage: float = 0.0
