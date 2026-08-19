'use client';

/**
 * AI Governance, Risk & Compliance (GRC) Center API layer (Sprint 12).
 *
 * Same class-with-singleton shape as `services/llmops.ts`, built on the
 * shared `services/api` helpers.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  AIAsset,
  ApprovalResponse,
  AssetResponse,
  AuditEvidence,
  AuditEvidenceResponse,
  ComplianceControl,
  ComplianceFramework,
  ComplianceResponse,
  GovernanceDashboard,
  GovernancePolicy,
  GovernanceReport,
  GovernanceReportResponse,
  ModelApproval,
  ModelCard,
  ModelCardResponse,
  PolicyResponse,
  Risk,
  RiskResponse,
} from '@/types/governance';

class GovernanceService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<GovernanceDashboard> {
    return get<GovernanceDashboard>('/governance/dashboard');
  }

  /* ============================================================ Policies */

  async policies(): Promise<GovernancePolicy[]> {
    return (await get<PolicyResponse>('/governance/policies')).policies;
  }

  async createPolicy(policy: Partial<GovernancePolicy>): Promise<GovernancePolicy> {
    return post<GovernancePolicy>('/governance/policies', policy);
  }

  async updatePolicy(policyId: string, policy: Partial<GovernancePolicy>): Promise<GovernancePolicy> {
    return put<GovernancePolicy>(`/governance/policies/${policyId}`, policy);
  }

  async deletePolicy(policyId: string): Promise<void> {
    await remove<void>(`/governance/policies/${policyId}`);
  }

  /* =============================================================== Risks */

  async risks(): Promise<Risk[]> {
    return (await get<RiskResponse>('/governance/risks')).risks;
  }

  async createRisk(risk: Partial<Risk>): Promise<Risk> {
    return post<Risk>('/governance/risks', risk);
  }

  async updateRisk(riskId: string, risk: Partial<Risk>): Promise<Risk> {
    return put<Risk>(`/governance/risks/${riskId}`, risk);
  }

  async deleteRisk(riskId: string): Promise<void> {
    await remove<void>(`/governance/risks/${riskId}`);
  }

  /* ========================================================== Compliance */

  async compliance(): Promise<{ frameworks: ComplianceFramework[]; controls: ComplianceControl[] }> {
    const response = await get<ComplianceResponse>('/governance/compliance');
    return { frameworks: response.frameworks, controls: response.controls };
  }

  /* ======================================================= Model Approvals */

  async approvals(): Promise<ModelApproval[]> {
    return (await get<ApprovalResponse>('/governance/approvals')).approvals;
  }

  async approveModel(approvalId: string): Promise<ModelApproval> {
    return post<ModelApproval>(`/governance/approvals/${approvalId}/approve`, {});
  }

  async rejectModel(approvalId: string, comments: string): Promise<ModelApproval> {
    return post<ModelApproval>(`/governance/approvals/${approvalId}/reject`, { comments });
  }

  /* =========================================================== Audit Evidence */

  async auditEvidence(): Promise<AuditEvidence[]> {
    return (await get<AuditEvidenceResponse>('/governance/evidence')).evidence;
  }

  /* ========================================================== AI Inventory */

  async assets(): Promise<AIAsset[]> {
    return (await get<AssetResponse>('/governance/assets')).assets;
  }

  /* ============================================================ Model Cards */

  async modelCards(): Promise<ModelCard[]> {
    return (await get<ModelCardResponse>('/governance/model-cards')).modelCards;
  }

  /* =============================================================== Reports */

  async reports(): Promise<GovernanceReport[]> {
    return (await get<GovernanceReportResponse>('/governance/reports')).reports;
  }

  async generateReport(reportType: string): Promise<GovernanceReport> {
    return post<GovernanceReport>('/governance/reports', { reportType });
  }
}

const governanceService = new GovernanceService();

export default governanceService;
