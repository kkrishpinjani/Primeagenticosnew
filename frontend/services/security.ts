'use client';

/**
 * AI Security Operations (AISecOps) API layer (Sprint 14).
 *
 * Same class-with-singleton shape as `services/governance.ts`, built on the
 * shared `services/api` helpers.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  GuardrailViolation,
  GuardrailViolationResponse,
  IntegrationSecurity,
  ModelApiSecurity,
  PiiFindingResponse,
  PromptFinding,
  PromptFindingResponse,
  PromptRisk,
  PromptScanResult,
  RuntimeThreatAlert,
  RuntimeThreatAlertResponse,
  SecurityDashboard,
  SecurityIncident,
  SecurityIncidentResponse,
  SecurityPolicy,
  SecurityPolicyResponse,
  SecurityReport,
  SecurityReportResponse,
} from '@/types/security';

class SecurityService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<SecurityDashboard> {
    return get<SecurityDashboard>('/security/dashboard');
  }

  /* ==================================================== Prompt Security */

  async promptFindings(): Promise<{ findings: PromptFinding[]; risk: PromptRisk }> {
    const response = await get<PromptFindingResponse>('/security/prompt/findings');
    return { findings: response.findings, risk: response.risk };
  }

  async piiFindings(): Promise<PromptFinding[]> {
    return (await get<PiiFindingResponse>('/security/prompt/pii')).findings;
  }

  async modelApiSecurity(): Promise<ModelApiSecurity> {
    return get<ModelApiSecurity>('/security/model-api');
  }

  async scanPrompt(prompt: string): Promise<PromptScanResult> {
    return post<PromptScanResult>('/security/prompt/scan', { prompt });
  }

  async violations(): Promise<GuardrailViolation[]> {
    return (await get<GuardrailViolationResponse>('/security/prompt/violations')).violations;
  }

  async resolveViolation(violationId: string): Promise<GuardrailViolation> {
    return post<GuardrailViolation>(`/security/prompt/violations/${violationId}/resolve`, {});
  }

  /* ===================================================== Runtime Threats */

  async runtimeAlerts(includeAcknowledged = true): Promise<RuntimeThreatAlert[]> {
    const response = await get<RuntimeThreatAlertResponse>('/security/runtime/alerts', {
      includeAcknowledged,
    });
    return response.alerts;
  }

  async acknowledgeAlert(alertId: string): Promise<RuntimeThreatAlert> {
    return post<RuntimeThreatAlert>(`/security/runtime/alerts/${alertId}/acknowledge`, {});
  }

  async integrations(): Promise<IntegrationSecurity> {
    return get<IntegrationSecurity>('/security/integrations');
  }

  /* =========================================================== Policies */

  async policies(): Promise<SecurityPolicy[]> {
    return (await get<SecurityPolicyResponse>('/security/policies')).policies;
  }

  async createPolicy(policy: Partial<SecurityPolicy>): Promise<SecurityPolicy> {
    return post<SecurityPolicy>('/security/policies', policy);
  }

  async updatePolicy(policyId: string, policy: Partial<SecurityPolicy>): Promise<SecurityPolicy> {
    return put<SecurityPolicy>(`/security/policies/${policyId}`, policy);
  }

  async deletePolicy(policyId: string): Promise<void> {
    await remove<void>(`/security/policies/${policyId}`);
  }

  /* ========================================================== Incidents */

  async incidents(): Promise<SecurityIncident[]> {
    return (await get<SecurityIncidentResponse>('/security/incidents')).incidents;
  }

  async createIncident(incident: Partial<SecurityIncident>): Promise<SecurityIncident> {
    return post<SecurityIncident>('/security/incidents', incident);
  }

  async updateIncident(incidentId: string, incident: Partial<SecurityIncident>): Promise<SecurityIncident> {
    return put<SecurityIncident>(`/security/incidents/${incidentId}`, incident);
  }

  async deleteIncident(incidentId: string): Promise<void> {
    await remove<void>(`/security/incidents/${incidentId}`);
  }

  /* ============================================================ Reports */

  async reports(): Promise<SecurityReport[]> {
    return (await get<SecurityReportResponse>('/security/reports')).reports;
  }

  async report(reportId: string): Promise<SecurityReport> {
    return get<SecurityReport>(`/security/reports/${reportId}`);
  }

  async generateReport(reportType: string): Promise<SecurityReport> {
    return post<SecurityReport>('/security/reports', { reportType });
  }

  async exportReport(reportId: string): Promise<SecurityReport> {
    return get<SecurityReport>(`/security/reports/${reportId}/export`);
  }
}

const securityService = new SecurityService();

export default securityService;
