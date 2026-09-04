"""Embedded Dify AI Application Studio schemas (Sprint 20) — the wire
contract. Mirrors `backend/app/models/dify.py` field for field; see that
module's docstring for why connections (not a mirrored app catalog) are the
unit this sprint governs.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

DifyAppMode = Literal["chat", "completion", "workflow", "agent", "advanced-chat"]
DifyAppStatus = Literal["draft", "published", "disabled", "archived"]
DifyVisibility = Literal["private", "team", "enterprise"]
DifyGovernanceStatus = Literal["not-reviewed", "in-review", "approved", "rejected", "restricted"]
DifyExecutionStatus = Literal["queued", "running", "succeeded", "failed", "cancelled"]
DifyKnowledgeStatus = Literal["pending", "indexing", "ready", "failed"]
DifyRetrievalMode = Literal["vector", "keyword", "hybrid"]
DifyExecutionPolicy = Literal["allow", "approval", "blocked"]
DifyEnvironment = Literal["development", "staging", "production"]
DifyAuditSeverity = Literal["info", "warning", "critical"]


# ================================================================ Dashboard
class DifyDashboardOut(BaseModel):
    totalApps: int
    publishedApps: int
    activeApps: int
    totalExecutions: int
    successfulExecutions: int
    failedExecutions: int
    successRate: float
    averageLatencyMs: float
    totalTokens: int
    estimatedCost: float
    totalKnowledgeBases: int
    governanceApproved: int
    governancePending: int


# ==================================================================== Apps
class DifyAppOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    appId: str
    name: str
    description: str = ""
    mode: DifyAppMode = "chat"
    status: DifyAppStatus = "draft"
    visibility: DifyVisibility = "private"
    owner: str = "system"
    workspace: str = "default"
    icon: str = ""
    iconBackground: str = ""
    baseUrl: str
    modelProvider: str = ""
    modelName: str = ""
    tags: list[str] = Field(default_factory=list)
    governanceStatus: DifyGovernanceStatus = "not-reviewed"
    lastPublishedAt: datetime | None = None
    lastInvokedAt: datetime | None = None
    totalExecutions: int = 0
    successfulExecutions: int = 0
    failedExecutions: int = 0
    averageLatencyMs: float = 0.0
    totalTokens: int = 0
    estimatedCost: float = 0.0
    createdAt: datetime
    updatedAt: datetime


class DifyAppConnectRequest(BaseModel):
    """'Create' in the catalog registers a connection to an application that
    already exists in Dify (Cloud or self-hosted) — the public Service API
    has no endpoint to author a brand-new app from scratch."""

    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    mode: DifyAppMode = "chat"
    visibility: DifyVisibility = "private"
    baseUrl: str = Field(min_length=1)
    apiKey: str = Field(min_length=1)
    datasetApiKey: str = ""
    icon: str = ""
    iconBackground: str = ""
    tags: list[str] = Field(default_factory=list)


class DifyAppUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    visibility: DifyVisibility | None = None
    baseUrl: str | None = None
    apiKey: str | None = None
    datasetApiKey: str | None = None
    modelProvider: str | None = None
    modelName: str | None = None
    tags: list[str] | None = None


class DifyInvokeRequest(BaseModel):
    input: dict = Field(default_factory=dict)
    query: str = ""
    user: str | None = None
    conversationId: str | None = None
    source: Literal["ui", "agent", "workflow", "n8n", "api", "scheduled"] = "ui"


class DifyInvocationOut(BaseModel):
    executionId: str
    status: DifyExecutionStatus
    output: str = ""
    error: str = ""
    conversationId: str = ""
    model: str = ""
    totalTokens: int = 0
    durationMs: int = 0
    startedAt: datetime
    completedAt: datetime | None = None
    traceId: str = ""


# ============================================================== Workflows
class DifyWorkflowOut(BaseModel):
    """Derived from the app itself — Dify's public API exposes one workflow
    graph per workflow-mode app, not a separate workflow catalog."""

    workflowId: str
    appId: str
    name: str
    description: str = ""
    version: str = "1.0.0"
    status: DifyAppStatus = "draft"
    published: bool = False
    nodeCount: int = 0
    triggerType: Literal["manual", "webhook", "schedule", "event", "api"] = "manual"
    createdAt: datetime
    updatedAt: datetime


# ============================================================== Executions
class DifyExecutionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    executionId: str
    appId: str
    appName: str = ""
    workflowId: str = ""
    status: DifyExecutionStatus
    startedAt: datetime
    completedAt: datetime | None = None
    durationMs: int = 0
    inputTokens: int = 0
    outputTokens: int = 0
    totalTokens: int = 0
    estimatedCost: float = 0.0
    errorMessage: str = ""
    triggeredBy: Literal["user", "api", "workflow", "n8n", "agent", "scheduled"] = "user"
    actor: str = "system"
    traceId: str = ""
    model: str = ""
    conversationId: str = ""
    inputs: dict = Field(default_factory=dict)
    query: str = ""
    output: str = ""
    steps: list[dict] = Field(default_factory=list)


# ================================================================ Knowledge
class DifyKnowledgeBaseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    knowledgeId: str
    name: str
    description: str = ""
    workspace: str = "default"
    documentCount: int = 0
    chunkCount: int = 0
    status: DifyKnowledgeStatus = "pending"
    embeddingModel: str = ""
    retrievalMode: DifyRetrievalMode = "hybrid"
    visibility: DifyVisibility = "private"
    governanceStatus: DifyGovernanceStatus = "not-reviewed"
    baseUrl: str
    createdAt: datetime
    updatedAt: datetime


class DifyKnowledgeCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    embeddingModel: str = "text-embedding-3-small"
    retrievalMode: DifyRetrievalMode = "hybrid"
    visibility: DifyVisibility = "private"
    baseUrl: str = Field(min_length=1)
    apiKey: str = Field(min_length=1)


class DifyKnowledgeDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    documentId: str
    knowledgeId: str
    name: str
    mimeType: str = ""
    sizeBytes: int = 0
    status: DifyKnowledgeStatus = "pending"
    chunkCount: int = 0
    indexedAt: datetime | None = None
    createdAt: datetime


class DifyRetrievalRequest(BaseModel):
    query: str = Field(min_length=1)
    topK: int = Field(default=5, ge=1, le=20)
    scoreThreshold: float = Field(default=0.5, ge=0.0, le=1.0)
    searchMode: Literal["semantic", "keyword", "hybrid"] = "hybrid"


class DifyRetrievalResultOut(BaseModel):
    documentName: str
    score: float
    content: str
    metadata: dict = Field(default_factory=dict)


# ================================================================== Models
class DifyModelOut(BaseModel):
    """Sourced from the platform's own Model Registry (Sprint 8) — Dify's
    public API has no per-workspace model listing, and the enterprise intent
    is 'Dify -> your model registry', not a second model catalog."""

    modelId: str
    provider: str = ""
    name: str
    type: str = "llm"
    contextWindow: int | None = None
    enabled: bool = True
    governed: bool = True


# =============================================================== Governance
class DifyGovernanceConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    appId: str
    enabled: bool = True
    environment: DifyEnvironment = "development"
    executionPolicy: DifyExecutionPolicy = "allow"
    requireApprovalForProduction: bool = True
    maxConcurrentExecutions: int = 10
    maxExecutionDuration: int = 300
    dailyExecutionLimit: int = 10000
    monthlyTokenLimit: int = 10_000_000
    allowedModels: list[str] = Field(default_factory=list)
    allowExternalKnowledge: bool = True
    allowTools: bool = True
    allowFileUpload: bool = True
    allowWebAccess: bool = False
    piiProtection: bool = True
    auditLogging: bool = True
    retentionDays: int = 90


class DifyGovernanceConfigRequest(BaseModel):
    enabled: bool = True
    environment: DifyEnvironment = "development"
    executionPolicy: DifyExecutionPolicy = "allow"
    requireApprovalForProduction: bool = True
    maxConcurrentExecutions: int = Field(default=10, ge=1)
    maxExecutionDuration: int = Field(default=300, ge=1)
    dailyExecutionLimit: int = Field(default=10000, ge=1)
    monthlyTokenLimit: int = Field(default=10_000_000, ge=1)
    allowedModels: list[str] = Field(default_factory=list)
    allowExternalKnowledge: bool = True
    allowTools: bool = True
    allowFileUpload: bool = True
    allowWebAccess: bool = False
    piiProtection: bool = True
    auditLogging: bool = True
    retentionDays: int = Field(default=90, ge=1)


class DifyGovernanceResultOut(BaseModel):
    appId: str
    status: DifyGovernanceStatus
    policyCount: int = 0
    passedPolicies: int = 0
    failedPolicies: int = 0
    warnings: int = 0
    lastReviewedAt: datetime | None = None
    reviewer: str = ""


class DifyAuditEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    eventId: str
    appId: str | None = None
    action: str
    actor: str = "system"
    severity: DifyAuditSeverity = "info"
    description: str = ""
    createdAt: datetime


class DifyConnectionTestOut(BaseModel):
    connected: bool
    detail: str


# =============================================================== Responses
class DifyAppResponse(BaseModel):
    apps: list[DifyAppOut]
    total: int
    page: int = 1
    pageSize: int = 25


class DifyWorkflowResponse(BaseModel):
    workflows: list[DifyWorkflowOut]
    total: int


class DifyExecutionResponse(BaseModel):
    executions: list[DifyExecutionOut]
    total: int
    page: int = 1
    pageSize: int = 50


class DifyKnowledgeResponse(BaseModel):
    knowledgeBases: list[DifyKnowledgeBaseOut]
    total: int


class DifyModelResponse(BaseModel):
    models: list[DifyModelOut]


class DifyGovernanceResponse(BaseModel):
    results: list[DifyGovernanceResultOut]
    total: int


class DifyAuditEventResponse(BaseModel):
    events: list[DifyAuditEventOut]
