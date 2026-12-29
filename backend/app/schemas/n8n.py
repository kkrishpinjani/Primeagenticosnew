"""Embedded n8n Workflow Automation Studio schemas (Sprint 21) — the wire
contract. Mirrors `backend/app/models/n8n.py` for the state AgenticOS owns,
and `frontend/types/n8n.ts` for the shape of data translated live from n8n's
real REST API (workflows, nodes, connections, executions, credentials).
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

N8nStatus = Literal["active", "inactive", "running", "success", "failed", "waiting", "cancelled", "unknown"]
N8nEnvironment = Literal["development", "staging", "production"]
N8nExecutionPolicy = Literal["allow", "approval", "blocked"]
N8nTriggerType = Literal["manual", "webhook", "schedule", "event", "polling", "chat", "form", "unknown"]
N8nAuditSeverity = Literal["info", "warning", "critical"]
N8nCredentialStatus = Literal["connected", "expired", "invalid", "revoked", "unknown"]
N8nConnectionStatus = Literal["connected", "disconnected", "degraded"]
N8nExecutionSource = Literal["agent", "dify", "n8n", "user", "system"]


# =============================================================== Connection
class N8nInstanceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    displayName: str
    baseUrl: str
    version: str = ""
    status: N8nConnectionStatus = "disconnected"
    environment: N8nEnvironment = "development"
    enabled: bool = True
    whiteLabelled: bool = True
    lastHealthCheckAt: datetime | None = None
    createdAt: datetime
    updatedAt: datetime


class N8nConnectionUpdateRequest(BaseModel):
    baseUrl: str | None = None
    apiKey: str | None = None
    environment: N8nEnvironment | None = None
    enabled: bool | None = None


class N8nHealthOut(BaseModel):
    connected: bool
    status: Literal["healthy", "degraded", "offline"]
    version: str = ""
    latencyMs: float | None = None
    message: str = ""
    checkedAt: datetime


class N8nConnectionTestOut(BaseModel):
    connected: bool
    detail: str


# ================================================================ Dashboard
class N8nDashboardOut(BaseModel):
    activeWorkflows: int = 0
    inactiveWorkflows: int = 0
    executionsToday: int = 0
    successfulExecutionsToday: int = 0
    failedExecutionsToday: int = 0
    runningExecutions: int = 0
    averageExecutionTimeMs: float = 0.0
    successRate: float = 0.0
    executionsThisMonth: int = 0
    failedExecutionsThisMonth: int = 0
    totalCredentials: int = 0
    connected: bool = False


# ============================================================== Workflows
class N8nTagOut(BaseModel):
    id: str
    name: str
    color: str = ""


class N8nNodeOut(BaseModel):
    id: str
    name: str
    type: str
    typeVersion: float | None = None
    position: list[float] = Field(default_factory=lambda: [0, 0])
    parameters: dict = Field(default_factory=dict)
    credentials: list[dict] = Field(default_factory=list)
    disabled: bool = False


class N8nWorkflowConnectionOut(BaseModel):
    sourceNode: str
    sourceOutput: str = "main"
    targetNode: str
    targetInput: str = "main"
    index: int = 0


class N8nScheduleOut(BaseModel):
    type: Literal["interval", "cron", "daily", "weekly", "monthly"] = "cron"
    expression: str = ""


class N8nTriggerOut(BaseModel):
    type: N8nTriggerType = "unknown"
    nodeId: str = ""
    name: str = ""
    webhookPath: str = ""
    schedule: N8nScheduleOut | None = None
    enabled: bool = True


class N8nWorkflowSettingsOut(BaseModel):
    saveExecutionProgress: bool | None = None
    saveManualExecutions: bool | None = None
    executionTimeout: int | None = None
    timezone: str = ""


class N8nWorkflowOut(BaseModel):
    id: str
    name: str
    description: str = ""
    active: bool = False
    status: N8nStatus = "inactive"
    environment: N8nEnvironment = "development"
    ownerId: str = ""
    ownerName: str = ""
    tags: list[N8nTagOut] = Field(default_factory=list)
    nodes: list[N8nNodeOut] = Field(default_factory=list)
    connections: list[N8nWorkflowConnectionOut] = Field(default_factory=list)
    trigger: N8nTriggerOut | None = None
    settings: N8nWorkflowSettingsOut | None = None
    executionCount: int = 0
    successfulExecutions: int = 0
    failedExecutions: int = 0
    successRate: float = 0.0
    averageExecutionTimeMs: float = 0.0
    lastExecutionAt: datetime | None = None
    createdAt: datetime
    updatedAt: datetime


class N8nCreateWorkflowRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    nodes: list[dict] = Field(default_factory=list)
    connections: dict = Field(default_factory=dict)
    settings: dict = Field(default_factory=dict)
    tags: list[str] = Field(default_factory=list)


class N8nTemplateImportRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)


class N8nUpdateWorkflowRequest(BaseModel):
    name: str | None = None
    nodes: list[dict] | None = None
    connections: dict | None = None
    settings: dict | None = None


# ============================================================== Executions
class N8nExecutionErrorOut(BaseModel):
    message: str
    name: str = ""
    nodeName: str = ""
    nodeType: str = ""


class N8nNodeExecutionResultOut(BaseModel):
    nodeId: str
    nodeName: str
    status: N8nStatus
    startedAt: datetime | None = None
    stoppedAt: datetime | None = None
    durationMs: int | None = None
    itemCount: int | None = None
    error: N8nExecutionErrorOut | None = None


class N8nExecutionOut(BaseModel):
    id: str
    workflowId: str
    workflowName: str = ""
    status: N8nStatus
    mode: Literal["manual", "webhook", "trigger", "errorTrigger", "integrated", "retry", "unknown"] = "unknown"
    triggerType: N8nTriggerType = "unknown"
    startedAt: datetime | None = None
    stoppedAt: datetime | None = None
    durationMs: int | None = None
    retryOfExecutionId: str = ""
    userId: str = ""
    userName: str = ""
    environment: N8nEnvironment = "development"
    source: N8nExecutionSource = "n8n"
    error: N8nExecutionErrorOut | None = None
    nodeResults: list[N8nNodeExecutionResultOut] = Field(default_factory=list)
    dataAvailable: bool = False


class N8nExecuteWorkflowRequest(BaseModel):
    workflowId: str = Field(min_length=1)
    input: dict = Field(default_factory=dict)
    environment: N8nEnvironment | None = None
    initiatedBy: str | None = None


class N8nExecutionResultOut(BaseModel):
    accepted: bool
    executionId: str = ""
    status: N8nStatus
    output: dict = Field(default_factory=dict)
    error: str = ""


# ============================================================== Credentials
class N8nCredentialOut(BaseModel):
    id: str
    name: str
    type: str
    displayName: str = ""
    status: N8nCredentialStatus = "unknown"
    provider: str = ""
    usageCount: int = 0
    lastUsedAt: datetime | None = None
    hasSecret: bool = True


# ================================================================ Projects
class N8nProjectOut(BaseModel):
    id: str
    name: str
    type: Literal["personal", "team", "enterprise"] = "team"
    workflowCount: int = 0


class N8nUserOut(BaseModel):
    id: str
    name: str
    email: str
    role: Literal["viewer", "editor", "operator", "admin"] = "viewer"
    active: bool = True


class N8nWebhookOut(BaseModel):
    id: str
    workflowId: str
    workflowName: str = ""
    path: str
    method: Literal["GET", "POST", "PUT", "PATCH", "DELETE"] = "POST"
    active: bool = False


# =============================================================== Governance
class N8nGovernancePolicyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    enabled: bool = True
    executionPolicy: N8nExecutionPolicy = "allow"
    requireApprovalForProduction: bool = True
    allowWebhooks: bool = True
    allowExternalHttp: bool = True
    allowCodeNodes: bool = False
    allowCommunityNodes: bool = False
    allowFileOperations: bool = True
    allowCredentialCreation: bool = False
    allowWorkflowActivation: bool = True
    allowProductionExecution: bool = True
    maxConcurrentExecutions: int = 10
    maxExecutionDurationSeconds: int = 300
    dailyExecutionLimit: int = 5000
    monthlyExecutionLimit: int = 100_000
    auditLogging: bool = True
    piiProtection: bool = True
    retentionDays: int = 90


class N8nGovernancePolicyRequest(BaseModel):
    enabled: bool = True
    executionPolicy: N8nExecutionPolicy = "allow"
    requireApprovalForProduction: bool = True
    allowWebhooks: bool = True
    allowExternalHttp: bool = True
    allowCodeNodes: bool = False
    allowCommunityNodes: bool = False
    allowFileOperations: bool = True
    allowCredentialCreation: bool = False
    allowWorkflowActivation: bool = True
    allowProductionExecution: bool = True
    maxConcurrentExecutions: int = Field(default=10, ge=1)
    maxExecutionDurationSeconds: int = Field(default=300, ge=1)
    dailyExecutionLimit: int = Field(default=5000, ge=1)
    monthlyExecutionLimit: int = Field(default=100_000, ge=1)
    auditLogging: bool = True
    piiProtection: bool = True
    retentionDays: int = Field(default=90, ge=1)


class N8nAuditEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    action: str
    actorName: str = "system"
    resourceType: str = "system"
    resourceId: str = ""
    resourceName: str = ""
    severity: N8nAuditSeverity = "info"
    description: str = ""
    timestamp: datetime


# ================================================================== Search
class N8nSearchResultOut(BaseModel):
    workflows: list[N8nWorkflowOut] = Field(default_factory=list)
    executions: list[N8nExecutionOut] = Field(default_factory=list)
    credentials: list[N8nCredentialOut] = Field(default_factory=list)
    total: int = 0


# ================================================== Cross-engine invocation
class AgenticN8nInvocationRequest(BaseModel):
    workflowId: str = Field(min_length=1)
    source: N8nExecutionSource = "system"
    sourceId: str = ""
    input: dict = Field(default_factory=dict)
    environment: N8nEnvironment = "development"
    requiresApproval: bool = False


class AgenticN8nInvocationResultOut(BaseModel):
    invocationId: str
    executionId: str = ""
    status: N8nStatus
    output: dict = Field(default_factory=dict)
    error: str = ""
    startedAt: datetime | None = None
    completedAt: datetime | None = None


# =============================================================== Responses
class N8nWorkflowResponse(BaseModel):
    workflows: list[N8nWorkflowOut]
    total: int


class N8nExecutionResponse(BaseModel):
    executions: list[N8nExecutionOut]
    total: int


class N8nCredentialResponse(BaseModel):
    credentials: list[N8nCredentialOut]
    total: int


class N8nProjectResponse(BaseModel):
    projects: list[N8nProjectOut]


class N8nUserResponse(BaseModel):
    users: list[N8nUserOut]


class N8nTagResponse(BaseModel):
    tags: list[N8nTagOut]


class N8nWebhookResponse(BaseModel):
    webhooks: list[N8nWebhookOut]


class N8nAuditEventResponse(BaseModel):
    events: list[N8nAuditEventOut]
