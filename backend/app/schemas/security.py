"""AI Security Operations schemas — the Sprint 14 wire contract.

Mirrors `frontend/types/security.ts` field for field, same convention as
`app/schemas/governance.py` / `app/schemas/finops.py`.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

SecuritySeverity = Literal["Info", "Low", "Medium", "High", "Critical"]
PolicyCategory = Literal[
    "Prompt Security", "Model Security", "MCP Security", "Data Security",
    "Access Control", "Runtime Security",
]
EnforcementMode = Literal["Monitor", "Enforce", "Block"]
PolicyStatus = Literal["Draft", "Review", "Approved", "Published", "Retired"]
IncidentCategory = Literal[
    "Prompt Injection", "Jailbreak", "Data Leakage", "Model Abuse",
    "MCP Compromise", "Access Violation", "Vulnerability", "Other",
]
IncidentStatus = Literal["Detected", "Investigating", "Contained", "Remediated", "Closed"]
TrustLevel = Literal["High", "Medium", "Low"]


# ---------------------------------------------------------------- Dashboard
class PosturePoint(BaseModel):
    date: str
    score: float


class SecurityDashboardOut(BaseModel):
    securityScore: float
    activeThreats: int
    criticalAlerts: int
    blockedAttacks: int
    openIncidents: int
    publishedPolicies: int
    mcpServersMonitored: int
    modelProviderHealthScore: float
    postureTrend: list[PosturePoint]


# ------------------------------------------------------------ Prompt Security
class PromptFindingOut(BaseModel):
    eventId: str
    category: str
    severity: SecuritySeverity
    message: str
    runId: str | None = None
    detectedAt: datetime


class PromptRiskOut(BaseModel):
    riskScore: float
    injectionAttempts: int
    jailbreakAttempts: int
    toxicFindings: int
    unresolvedViolations: int


class ApiKeySecurityOut(BaseModel):
    keyId: str
    name: str
    hasExpiry: bool
    stale: bool
    revoked: bool
    lastUsedAt: datetime | None = None
    expiresAt: datetime | None = None


class ModelDeploymentSecurityOut(BaseModel):
    deploymentId: str
    modelId: str
    modelName: str
    target: str
    status: str
    pendingApproval: bool
    evaluated: bool


class ModelApiSecurityOut(BaseModel):
    totalApiKeys: int
    keysWithoutExpiry: int
    staleKeys: int
    revokedKeys: int
    totalDeployments: int
    failedDeployments: int
    pendingApprovals: int
    unevaluatedModels: int
    apiKeys: list[ApiKeySecurityOut]
    deployments: list[ModelDeploymentSecurityOut]


# ------------------------------------------------------------- Runtime Threat
class RuntimeThreatAlertOut(BaseModel):
    alertId: str
    severity: str
    title: str
    description: str
    source: str
    executionId: str | None = None
    workflowId: str | None = None
    acknowledged: bool
    acknowledgedBy: str | None = None
    createdAt: datetime


class McpSecurityOut(BaseModel):
    serverId: str
    name: str
    transport: str
    lifecycle: str
    trustLevel: TrustLevel
    authenticated: bool
    toolCount: int
    availabilityPercent: float | None = None
    lastError: str | None = None
    lastSeenAt: datetime | None = None


class ConnectorSecurityOut(BaseModel):
    connectorId: str
    name: str
    category: str
    status: str
    trustLevel: TrustLevel
    hasCredentials: bool
    lastSyncAt: datetime | None = None
    lastError: str | None = None


class IntegrationSecurityOut(BaseModel):
    mcpServers: list[McpSecurityOut]
    connectors: list[ConnectorSecurityOut]


# --------------------------------------------------------------------- Policy
class SecurityPolicyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    policyId: str
    name: str
    description: str = ""
    category: PolicyCategory = "Prompt Security"
    enforcementMode: EnforcementMode = "Monitor"
    version: str = "1.0.0"
    owner: str = ""
    status: PolicyStatus = "Draft"
    exceptions: list[str] = Field(default_factory=list)
    complianceMapping: list[str] = Field(default_factory=list)
    effectiveDate: str | None = None
    reviewDate: str | None = None
    createdAt: datetime


class SecurityPolicyRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    description: str = ""
    category: PolicyCategory = "Prompt Security"
    enforcementMode: EnforcementMode = "Monitor"
    version: str = "1.0.0"
    owner: str = ""
    status: PolicyStatus = "Draft"
    exceptions: list[str] = Field(default_factory=list)
    complianceMapping: list[str] = Field(default_factory=list)
    effectiveDate: str | None = None
    reviewDate: str | None = None


# ------------------------------------------------------------------- Incident
class SecurityIncidentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    incidentId: str
    title: str
    description: str = ""
    severity: SecuritySeverity = "Medium"
    category: IncidentCategory = "Other"
    owner: str = ""
    source: str = "Manual"
    sourceRef: str | None = None
    status: IncidentStatus = "Detected"
    investigationNotes: str = ""
    remediationPlan: str = ""
    lessonsLearned: str = ""
    detectedAt: datetime
    resolvedAt: datetime | None = None


class SecurityIncidentRequest(BaseModel):
    title: str = Field(default="", max_length=200)
    description: str = ""
    severity: SecuritySeverity = "Medium"
    category: IncidentCategory = "Other"
    owner: str = ""
    source: str = "Manual"
    sourceRef: str | None = None
    status: IncidentStatus = "Detected"
    investigationNotes: str = ""
    remediationPlan: str = ""
    lessonsLearned: str = ""


# ------------------------------------------------------------- Guardrail Violations
class GuardrailViolationOut(BaseModel):
    violationId: str
    traceId: str | None = None
    rule: str
    severity: SecuritySeverity
    actionTaken: str
    resolved: bool


class GuardrailViolationResponse(BaseModel):
    violations: list[GuardrailViolationOut]


# ------------------------------------------------------------------- Prompt Scan
class PromptScanRequest(BaseModel):
    prompt: str = Field(default="", max_length=8000)


class PromptScanFindingOut(BaseModel):
    category: str
    severity: SecuritySeverity
    message: str


class PromptScanResultOut(BaseModel):
    safe: bool
    findings: list[PromptScanFindingOut]


# --------------------------------------------------------------------- Report
class SecurityReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    reportId: str
    title: str
    reportType: str
    generatedBy: str
    generatedAt: datetime
    summary: str


class SecurityReportRequest(BaseModel):
    reportType: str = "Executive Security Summary"


# ------------------------------------------------------------- API responses
class PromptFindingResponse(BaseModel):
    findings: list[PromptFindingOut]


class SecurityPolicyResponse(BaseModel):
    policies: list[SecurityPolicyOut]


class SecurityIncidentResponse(BaseModel):
    incidents: list[SecurityIncidentOut]


class SecurityReportResponse(BaseModel):
    reports: list[SecurityReportOut]


class RuntimeThreatAlertResponse(BaseModel):
    alerts: list[RuntimeThreatAlertOut]
