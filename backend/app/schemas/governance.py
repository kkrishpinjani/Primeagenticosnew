"""AI Governance, Risk & Compliance schemas — the Sprint 12 wire contract.

Mirrors `frontend/types/governance.ts` field for field, same convention as
`app/schemas/llmops.py`: camelCase attributes directly on the Pydantic model,
an `*Out` per resource for responses and a `*Request` per resource for writes.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

PolicyStatus = Literal["Draft", "Review", "Approved", "Published", "Retired"]
ApprovalStatus = Literal["Pending", "Approved", "Rejected", "Conditional"]
RiskSeverity = Literal["Low", "Medium", "High", "Critical"]
RiskLikelihood = Literal["Rare", "Unlikely", "Possible", "Likely", "Almost Certain"]
RiskStatus = Literal["Open", "Mitigated", "Accepted", "Closed"]
ComplianceStatus = Literal["Compliant", "Partially Compliant", "Non-Compliant", "Not Assessed"]


# --------------------------------------------------------------------- Policy
class GovernancePolicyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    policyId: str
    name: str
    description: str | None = ""
    category: str = "General"
    version: str = "1.0.0"
    owner: str = ""
    status: PolicyStatus = "Draft"
    effectiveDate: str | None = None
    reviewDate: str | None = None
    createdAt: datetime


class GovernancePolicyRequest(BaseModel):
    name: str = Field(default="", max_length=200)
    description: str = ""
    category: str = "General"
    version: str = "1.0.0"
    owner: str = ""
    status: PolicyStatus = "Draft"
    effectiveDate: str | None = None
    reviewDate: str | None = None


# ----------------------------------------------------------------------- Risk
class RiskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    riskId: str
    title: str
    description: str = ""
    category: str = "Operational"
    severity: RiskSeverity = "Medium"
    likelihood: RiskLikelihood = "Possible"
    owner: str = ""
    mitigationPlan: str | None = ""
    status: RiskStatus = "Open"
    reviewDate: str | None = None


class RiskRequest(BaseModel):
    title: str = Field(default="", max_length=200)
    description: str = ""
    category: str = "Operational"
    severity: RiskSeverity = "Medium"
    likelihood: RiskLikelihood = "Possible"
    owner: str = ""
    mitigationPlan: str = ""
    status: RiskStatus = "Open"
    reviewDate: str | None = None


# ----------------------------------------------------------------- Compliance
class ComplianceFrameworkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    frameworkId: str
    name: str
    version: str = ""
    description: str | None = ""


class ComplianceControlOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    controlId: str
    frameworkId: str
    code: str
    title: str
    status: ComplianceStatus = "Not Assessed"
    owner: str | None = ""
    evidenceCount: int = 0


# ----------------------------------------------------------------- Approvals
class ModelApprovalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    approvalId: str
    modelId: str
    requestedBy: str
    reviewer: str | None = None
    status: ApprovalStatus = "Pending"
    requestedAt: datetime
    completedAt: datetime | None = None
    comments: str | None = None

    modelName: str = ""
    modelProvider: str = ""


class ModelApprovalRejectRequest(BaseModel):
    comments: str = ""


# ------------------------------------------------------------------ Evidence
class AuditEvidenceOut(BaseModel):
    evidenceId: str
    title: str
    category: str
    source: str
    linkedAssetId: str | None = None
    createdAt: datetime


# --------------------------------------------------------------------- Cards
class ModelCardOut(BaseModel):
    modelCardId: str
    model: str
    provider: str
    version: str
    intendedUse: str
    limitations: str | None = ""
    trainingData: str | None = ""
    evaluationSummary: str | None = ""


# ------------------------------------------------------------------- Assets
AssetType = Literal["Model", "Prompt", "Agent", "Workflow", "Dataset", "Tool", "KnowledgeBase"]
AssetEnvironment = Literal["Development", "Test", "Staging", "Production"]


class AIAssetOut(BaseModel):
    assetId: str
    name: str
    assetType: AssetType
    owner: str
    environment: AssetEnvironment
    status: str


# ------------------------------------------------------------------- Reports
class GovernanceReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    reportId: str
    title: str
    reportType: str
    generatedAt: datetime
    generatedBy: str
    summary: str


class GovernanceReportRequest(BaseModel):
    reportType: str = "Executive Governance Summary"


# ----------------------------------------------------------------- Dashboard
class GovernanceDashboardOut(BaseModel):
    activePolicies: int
    openRisks: int
    pendingApprovals: int
    complianceScore: int
    auditEvidence: int
    governedAssets: int


# ------------------------------------------------------------- API responses
class PolicyResponse(BaseModel):
    policies: list[GovernancePolicyOut]


class RiskResponse(BaseModel):
    risks: list[RiskOut]


class ComplianceResponse(BaseModel):
    frameworks: list[ComplianceFrameworkOut]
    controls: list[ComplianceControlOut]


class AuditEvidenceResponse(BaseModel):
    evidence: list[AuditEvidenceOut]


class ApprovalResponse(BaseModel):
    approvals: list[ModelApprovalOut]


class ModelCardResponse(BaseModel):
    modelCards: list[ModelCardOut]


class AssetResponse(BaseModel):
    assets: list[AIAssetOut]


class GovernanceReportResponse(BaseModel):
    reports: list[GovernanceReportOut]
