/**
 * AI Governance, Risk & Compliance (GRC) Center domain models (Sprint 12).
 *
 * Mirrors `backend/app/schemas/governance.py` field for field. `AuditEvidence`,
 * `ModelCard` and `AIAsset` are read-only — the backend derives them live from
 * real records elsewhere in the platform rather than storing a second copy,
 * so there is no create/update/delete for any of the three here.
 */

export type PolicyStatus = 'Draft' | 'Review' | 'Approved' | 'Published' | 'Retired';

export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected' | 'Conditional';

export type RiskSeverity = 'Low' | 'Medium' | 'High' | 'Critical';

export type RiskLikelihood = 'Rare' | 'Unlikely' | 'Possible' | 'Likely' | 'Almost Certain';

export type RiskStatus = 'Open' | 'Mitigated' | 'Accepted' | 'Closed';

export type ComplianceStatus = 'Compliant' | 'Partially Compliant' | 'Non-Compliant' | 'Not Assessed';

export type AssetType = 'Model' | 'Prompt' | 'Agent' | 'Workflow' | 'Dataset' | 'Tool' | 'KnowledgeBase';

export type AssetEnvironment = 'Development' | 'Test' | 'Staging' | 'Production';

/* ================================================================= Policy */

export interface GovernancePolicy {
  policyId: string;
  name: string;
  description?: string;
  category: string;
  version: string;
  owner: string;
  status: PolicyStatus;
  effectiveDate?: string | null;
  reviewDate?: string | null;
  createdAt: string;
}

/* =================================================================== Risk */

export interface Risk {
  riskId: string;
  title: string;
  description: string;
  category: string;
  severity: RiskSeverity;
  likelihood: RiskLikelihood;
  owner: string;
  mitigationPlan?: string;
  status: RiskStatus;
  reviewDate?: string | null;
}

/* ============================================================= Compliance */

export interface ComplianceFramework {
  frameworkId: string;
  name: string;
  version: string;
  description?: string;
}

export interface ComplianceControl {
  controlId: string;
  frameworkId: string;
  code: string;
  title: string;
  status: ComplianceStatus;
  owner?: string;
  evidenceCount: number;
}

/* =========================================================== Audit Evidence */

export interface AuditEvidence {
  evidenceId: string;
  title: string;
  category: string;
  source: string;
  linkedAssetId?: string | null;
  createdAt: string;
}

/* =============================================================== Approvals */

export interface ModelApproval {
  approvalId: string;
  modelId: string;
  requestedBy: string;
  reviewer?: string | null;
  status: ApprovalStatus;
  requestedAt: string;
  completedAt?: string | null;
  comments?: string | null;

  modelName: string;
  modelProvider: string;
}

/* ================================================================ Model Card */

export interface ModelCard {
  modelCardId: string;
  model: string;
  provider: string;
  version: string;
  intendedUse: string;
  limitations?: string;
  trainingData?: string;
  evaluationSummary?: string;
}

/* ========================================================= AI Asset Inventory */

export interface AIAsset {
  assetId: string;
  name: string;
  assetType: AssetType;
  owner: string;
  environment: AssetEnvironment;
  status: string;
}

/* ==================================================================== Report */

export interface GovernanceReport {
  reportId: string;
  title: string;
  reportType: string;
  generatedAt: string;
  generatedBy: string;
  summary: string;
}

/* ================================================================== Dashboard */

export interface GovernanceDashboard {
  activePolicies: number;
  openRisks: number;
  pendingApprovals: number;
  complianceScore: number;
  auditEvidence: number;
  governedAssets: number;
}

/* ============================================================== API responses */

export interface PolicyResponse {
  policies: GovernancePolicy[];
}

export interface RiskResponse {
  risks: Risk[];
}

export interface ComplianceResponse {
  frameworks: ComplianceFramework[];
  controls: ComplianceControl[];
}

export interface AuditEvidenceResponse {
  evidence: AuditEvidence[];
}

export interface ApprovalResponse {
  approvals: ModelApproval[];
}

export interface ModelCardResponse {
  modelCards: ModelCard[];
}

export interface AssetResponse {
  assets: AIAsset[];
}

export interface GovernanceReportResponse {
  reports: GovernanceReport[];
}
