"""AI Observability & Reliability Center schemas (camelCase, matching the
frontend contract). Views return plain dicts shaped like these — the same
convention `runtime.py` uses — so these exist for documentation and type
parity with the rest of `app/schemas/`, not runtime validation."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

TraceStatus = Literal["Running", "Completed", "Failed", "Cancelled"]
SpanType = Literal[
    "Prompt", "LLM", "Tool", "Agent", "RAG", "Memory",
    "Embedding", "VectorSearch", "MCP", "Workflow", "System",
]
SafetySeverity = Literal["Low", "Medium", "High", "Critical"]
AlertSeverity = Literal["Info", "Warning", "Error", "Critical"]


class TraceOut(BaseModel):
    traceId: str
    sessionId: str
    requestId: str
    application: str
    userId: str | None = None
    status: TraceStatus
    startTime: datetime | None = None
    endTime: datetime | None = None
    durationMs: int = 0
    totalTokens: int = 0
    totalCost: float = 0.0


class SpanOut(BaseModel):
    spanId: str
    traceId: str
    parentSpanId: str | None = None
    name: str
    type: SpanType
    status: TraceStatus
    startTime: datetime | None = None
    endTime: datetime | None = None
    durationMs: int = 0
    model: str | None = None
    provider: str | None = None


class ExecutionStepOut(BaseModel):
    stepId: str
    traceId: str
    sequence: int
    title: str
    description: str = ""
    startedAt: datetime | None = None
    completedAt: datetime | None = None
    durationMs: int = 0


class ReplaySessionOut(BaseModel):
    sessionId: str
    title: str
    startedAt: datetime | None = None
    endedAt: datetime | None = None
    userId: str | None = None
    totalRequests: int = 0


class CostMetricOut(BaseModel):
    provider: str
    model: str
    inputTokens: int = 0
    outputTokens: int = 0
    cachedTokens: int = 0
    totalCost: float = 0.0
    currency: str = "USD"


class TokenMetricOut(BaseModel):
    model: str
    promptTokens: int = 0
    completionTokens: int = 0
    totalTokens: int = 0


class SafetyEventOut(BaseModel):
    eventId: str
    traceId: str | None = None
    category: str
    severity: SafetySeverity
    message: str
    detectedAt: datetime


class GuardrailViolationOut(BaseModel):
    violationId: str
    traceId: str | None = None
    rule: str
    severity: SafetySeverity
    actionTaken: str
    resolved: bool


class ObservabilityAlertOut(BaseModel):
    alertId: str
    title: str
    severity: AlertSeverity
    source: str
    triggeredAt: datetime
    acknowledged: bool


class AuditRecordOut(BaseModel):
    auditId: str
    traceId: str | None = None
    actor: str
    action: str
    timestamp: datetime
    metadata: dict[str, Any] = Field(default_factory=dict)


class ObservabilityDashboardOut(BaseModel):
    activeTraces: int
    averageLatencyMs: int
    successRate: float
    totalTokensToday: int
    totalCostToday: float
    safetyEventsToday: int
    activeAlerts: int
