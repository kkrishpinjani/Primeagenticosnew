/**
 * AI Security Operations (AISecOps) domain models (Sprint 14).
 *
 * Mirrors `backend/app/schemas/security.py` field for field. `PromptFinding`,
 * `PromptRisk`, `ModelApiSecurity`, `RuntimeThreatAlert` and
 * `IntegrationSecurity` are read-only — the backend derives every one of them
 * live from real detector output elsewhere in the platform (the Sprint 9/10
 * guardrail scanner, Sprint 6 security monitor, Sprint 5 runtime alerts,
 * Sprint 7 MCP/connector state, Sprint 8 model/API state) rather than storing
 * a second copy, so there is no create/update/delete for any of them here.
 */

export type SecuritySeverity = 'Info' | 'Low' | 'Medium' | 'High' | 'Critical';

export type PolicyCategory =
  | 'Prompt Security'
  | 'Model Security'
  | 'MCP Security'
  | 'Data Security'
  | 'Access Control'
  | 'Runtime Security';

export type EnforcementMode = 'Monitor' | 'Enforce' | 'Block';

export type PolicyStatus = 'Draft' | 'Review' | 'Approved' | 'Published' | 'Retired';

export type IncidentCategory =
  | 'Prompt Injection'
  | 'Jailbreak'
  | 'Data Leakage'
  | 'Model Abuse'
  | 'MCP Compromise'
  | 'Access Violation'
  | 'Vulnerability'
  | 'Other';

export type IncidentStatus = 'Detected' | 'Investigating' | 'Contained' | 'Remediated' | 'Closed';

export type TrustLevel = 'High' | 'Medium' | 'Low';

/* ================================================================ Dashboard */

export interface PosturePoint {
  date: string;
  score: number;
}

export interface SecurityDashboard {
  securityScore: number;
  activeThreats: number;
  criticalAlerts: number;
  blockedAttacks: number;
  openIncidents: number;
  publishedPolicies: number;
  mcpServersMonitored: number;
  modelProviderHealthScore: number;
  postureTrend: PosturePoint[];
}

/* ========================================================= Prompt Security */

export interface PromptFinding {
  eventId: string;
  category: string;
  severity: SecuritySeverity;
  message: string;
  runId?: string | null;
  detectedAt: string;
}

export interface PromptRisk {
  riskScore: number;
  injectionAttempts: number;
  jailbreakAttempts: number;
  toxicFindings: number;
  unresolvedViolations: number;
}

export interface ApiKeySecurity {
  keyId: string;
  name: string;
  hasExpiry: boolean;
  stale: boolean;
  revoked: boolean;
  lastUsedAt?: string | null;
  expiresAt?: string | null;
}

export interface ModelDeploymentSecurity {
  deploymentId: string;
  modelId: string;
  modelName: string;
  target: string;
  status: string;
  pendingApproval: boolean;
  evaluated: boolean;
}

export interface ModelApiSecurity {
  totalApiKeys: number;
  keysWithoutExpiry: number;
  staleKeys: number;
  revokedKeys: number;
  totalDeployments: number;
  failedDeployments: number;
  pendingApprovals: number;
  unevaluatedModels: number;
  apiKeys: ApiKeySecurity[];
  deployments: ModelDeploymentSecurity[];
}

/* ========================================================== Runtime Threat */

export interface RuntimeThreatAlert {
  alertId: string;
  severity: string;
  title: string;
  description: string;
  source: string;
  executionId?: string | null;
  workflowId?: string | null;
  acknowledged: boolean;
  acknowledgedBy?: string | null;
  createdAt: string;
}

export interface McpSecurity {
  serverId: string;
  name: string;
  transport: string;
  lifecycle: string;
  trustLevel: TrustLevel;
  authenticated: boolean;
  toolCount: number;
  availabilityPercent?: number | null;
  lastError?: string | null;
  lastSeenAt?: string | null;
}

export interface ConnectorSecurity {
  connectorId: string;
  name: string;
  category: string;
  status: string;
  trustLevel: TrustLevel;
  hasCredentials: boolean;
  lastSyncAt?: string | null;
  lastError?: string | null;
}

export interface IntegrationSecurity {
  mcpServers: McpSecurity[];
  connectors: ConnectorSecurity[];
}

/* ================================================================== Policy */

export interface SecurityPolicy {
  policyId: string;
  name: string;
  description: string;
  category: PolicyCategory;
  enforcementMode: EnforcementMode;
  version: string;
  owner: string;
  status: PolicyStatus;
  exceptions: string[];
  complianceMapping: string[];
  effectiveDate?: string | null;
  reviewDate?: string | null;
  createdAt: string;
}

/* ================================================================ Incident */

export interface SecurityIncident {
  incidentId: string;
  title: string;
  description: string;
  severity: SecuritySeverity;
  category: IncidentCategory;
  owner: string;
  source: string;
  sourceRef?: string | null;
  status: IncidentStatus;
  investigationNotes: string;
  remediationPlan: string;
  lessonsLearned: string;
  detectedAt: string;
  resolvedAt?: string | null;
}

/* ------------------------------------------------------ Guardrail Violations */

export interface GuardrailViolation {
  violationId: string;
  traceId?: string | null;
  rule: string;
  severity: SecuritySeverity;
  actionTaken: string;
  resolved: boolean;
}

export interface GuardrailViolationResponse {
  violations: GuardrailViolation[];
}

/* ------------------------------------------------------------- Prompt Scan */

export interface PromptScanFinding {
  category: string;
  severity: SecuritySeverity;
  message: string;
}

export interface PromptScanResult {
  safe: boolean;
  findings: PromptScanFinding[];
}

/* ================================================================== Report */

export interface SecurityReport {
  reportId: string;
  title: string;
  reportType: string;
  generatedBy: string;
  generatedAt: string;
  summary: string;
}

/* ============================================================== API responses */

export interface PromptFindingResponse {
  findings: PromptFinding[];
  risk: PromptRisk;
}

export interface PiiFindingResponse {
  findings: PromptFinding[];
}

export interface RuntimeThreatAlertResponse {
  alerts: RuntimeThreatAlert[];
}

export interface SecurityPolicyResponse {
  policies: SecurityPolicy[];
}

export interface SecurityIncidentResponse {
  incidents: SecurityIncident[];
}

export interface SecurityReportResponse {
  reports: SecurityReport[];
}
