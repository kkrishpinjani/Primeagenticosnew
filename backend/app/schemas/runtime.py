"""Runtime Operations schemas (camelCase, matching the frontend contract)."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

# Mirrors the executor's RunStatus, plus 'Waiting' for a step parked on a gate.
RuntimeStatus = Literal[
    "Queued",
    "Running",
    "Paused",
    "Waiting",
    "AwaitingApproval",
    "Completed",
    "Failed",
    "Cancelled",
]

Severity = Literal["Info", "Warning", "Error", "Critical"]
LogLevel = Literal["DEBUG", "INFO", "WARN", "ERROR"]


# ----------------------------------------------------------------- Execution
class RuntimeExecutionOut(BaseModel):
    executionId: str
    workflowId: str
    workflowName: str
    version: str
    status: RuntimeStatus
    startedAt: datetime
    completedAt: datetime | None = None
    durationMs: int = 0
    triggeredBy: str
    triggerType: str
    currentNodeId: str | None = None
    # 0–1 fraction of the graph walked.
    progress: float = 0.0
    stepCount: int = 0
    failedSteps: int = 0
    skippedSteps: int = 0
    # Summed from the run's steps. 0 for a run that invoked no LLM.
    tokenUsage: int = 0
    # USD at the configured rate; 0.0 on a local provider by design.
    estimatedCost: float = 0.0
    # Tool calls made across the run's steps.
    toolInvocations: int = 0
    engine: str = "native"
    error: str | None = None
    input: str = ""


class ExecutionListResponse(BaseModel):
    executions: list[RuntimeExecutionOut]


# ------------------------------------------------------------------ Timeline
class TimelineStepOut(BaseModel):
    stepId: str
    executionId: str
    nodeId: str
    nodeName: str
    nodeType: str
    startedAt: datetime
    completedAt: datetime | None = None
    durationMs: int = 0
    status: RuntimeStatus
    detail: str = ""
    retryCount: int = 0


class TimelineResponse(BaseModel):
    timeline: list[TimelineStepOut]


# -------------------------------------------------------------------- Events
class RuntimeEventOut(BaseModel):
    eventId: str
    executionId: str | None = None
    timestamp: str
    type: str
    source: str
    severity: Severity
    message: str
    payload: dict[str, Any] = Field(default_factory=dict)


class EventResponse(BaseModel):
    events: list[RuntimeEventOut]


# ---------------------------------------------------------------------- Logs
class RuntimeLogOut(BaseModel):
    logId: str
    executionId: str
    timestamp: datetime
    level: LogLevel
    component: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class LogResponse(BaseModel):
    logs: list[RuntimeLogOut]


# --------------------------------------------------------------------- Trace
class TraceSpanOut(BaseModel):
    spanId: str
    parentSpanId: str | None = None
    executionId: str
    operation: str
    component: str
    nodeId: str | None = None
    startedAt: datetime
    completedAt: datetime | None = None
    durationMs: int = 0
    status: RuntimeStatus
    metadata: dict[str, Any] = Field(default_factory=dict)


class TraceResponse(BaseModel):
    spans: list[TraceSpanOut]


# -------------------------------------------------------------------- Alerts
class RuntimeAlertOut(BaseModel):
    alertId: str
    severity: Severity
    title: str
    description: str
    source: str
    executionId: str | None = None
    workflowId: str | None = None
    acknowledged: bool
    acknowledgedBy: str | None = None
    createdAt: datetime


class AlertResponse(BaseModel):
    alerts: list[RuntimeAlertOut]


# ----------------------------------------------------------------- Inspector
class ExecutionInspectionOut(BaseModel):
    execution: RuntimeExecutionOut
    timeline: list[TimelineStepOut]
    logs: list[RuntimeLogOut]
    trace: list[TraceSpanOut]
    events: list[RuntimeEventOut]


# ----------------------------------------------------------------- Dashboard
class RuntimeDashboardOut(BaseModel):
    metrics: dict
    activeExecutions: list[RuntimeExecutionOut]
    activeAlerts: list[RuntimeAlertOut]
    recentEvents: list[RuntimeEventOut]


class MetricsResponse(BaseModel):
    metrics: dict
