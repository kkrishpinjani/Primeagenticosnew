'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import securityService from '@/services/security';

import type {
  GuardrailViolation,
  IntegrationSecurity,
  ModelApiSecurity,
  PromptFinding,
  PromptRisk,
  PromptScanResult,
  RuntimeThreatAlert,
  SecurityDashboard,
  SecurityIncident,
  SecurityPolicy,
  SecurityReport,
} from '@/types/security';

export interface UseSecurityResult {
  dashboard: SecurityDashboard | null;
  promptFindings: PromptFinding[];
  promptRisk: PromptRisk | null;
  piiFindings: PromptFinding[];
  modelApiSecurity: ModelApiSecurity | null;
  violations: GuardrailViolation[];
  runtimeAlerts: RuntimeThreatAlert[];
  integrations: IntegrationSecurity | null;
  policies: SecurityPolicy[];
  incidents: SecurityIncident[];
  reports: SecurityReport[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;

  refresh(): Promise<void>;
  scanPrompt(prompt: string): Promise<PromptScanResult>;
  resolveViolation(violationId: string): Promise<void>;
  acknowledgeAlert(alertId: string): Promise<void>;
  createPolicy(policy: Partial<SecurityPolicy>): Promise<void>;
  updatePolicy(policyId: string, policy: Partial<SecurityPolicy>): Promise<void>;
  deletePolicy(policyId: string): Promise<void>;
  createIncident(incident: Partial<SecurityIncident>): Promise<void>;
  updateIncident(incidentId: string, incident: Partial<SecurityIncident>): Promise<void>;
  deleteIncident(incidentId: string): Promise<void>;
  generateReport(reportType: string): Promise<void>;
}

export function useSecurity(): UseSecurityResult {
  const [dashboard, setDashboard] = useState<SecurityDashboard | null>(null);
  const [promptFindings, setPromptFindings] = useState<PromptFinding[]>([]);
  const [promptRisk, setPromptRisk] = useState<PromptRisk | null>(null);
  const [piiFindings, setPiiFindings] = useState<PromptFinding[]>([]);
  const [modelApiSecurity, setModelApiSecurity] = useState<ModelApiSecurity | null>(null);
  const [violations, setViolations] = useState<GuardrailViolation[]>([]);
  const [runtimeAlerts, setRuntimeAlerts] = useState<RuntimeThreatAlert[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationSecurity | null>(null);
  const [policies, setPolicies] = useState<SecurityPolicy[]>([]);
  const [incidents, setIncidents] = useState<SecurityIncident[]>([]);
  const [reports, setReports] = useState<SecurityReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the first load should blank the whole page — a mutation's own
  // post-write `refresh()` must not unmount every tab's local state. See the
  // identical fix in `useFinOps.ts` / `useGovernance.ts`.
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [dashboard, promptData, piiFindings, modelApiSecurity, violations, runtimeAlerts, integrations, policies, incidents, reports] =
        await Promise.all([
          securityService.dashboard(),
          securityService.promptFindings(),
          securityService.piiFindings(),
          securityService.modelApiSecurity(),
          securityService.violations(),
          securityService.runtimeAlerts(),
          securityService.integrations(),
          securityService.policies(),
          securityService.incidents(),
          securityService.reports(),
        ]);

      setDashboard(dashboard);
      setPromptFindings(promptData.findings);
      setPromptRisk(promptData.risk);
      setPiiFindings(piiFindings);
      setModelApiSecurity(modelApiSecurity);
      setViolations(violations);
      setRuntimeAlerts(runtimeAlerts);
      setIntegrations(integrations);
      setPolicies(policies);
      setIncidents(incidents);
      setReports(reports);
    } catch (err) {
      console.error(err);
      setError('Unable to load AI security information.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const scanPrompt = useCallback(async (prompt: string) => securityService.scanPrompt(prompt), []);

  const resolveViolation = useCallback(
    async (violationId: string) => {
      await securityService.resolveViolation(violationId);
      await refresh();
    },
    [refresh],
  );

  const acknowledgeAlert = useCallback(
    async (alertId: string) => {
      await securityService.acknowledgeAlert(alertId);
      await refresh();
    },
    [refresh],
  );

  const createPolicy = useCallback(
    async (policy: Partial<SecurityPolicy>) => {
      await securityService.createPolicy(policy);
      await refresh();
    },
    [refresh],
  );

  const updatePolicy = useCallback(
    async (policyId: string, policy: Partial<SecurityPolicy>) => {
      await securityService.updatePolicy(policyId, policy);
      await refresh();
    },
    [refresh],
  );

  const deletePolicy = useCallback(
    async (policyId: string) => {
      await securityService.deletePolicy(policyId);
      await refresh();
    },
    [refresh],
  );

  const createIncident = useCallback(
    async (incident: Partial<SecurityIncident>) => {
      await securityService.createIncident(incident);
      await refresh();
    },
    [refresh],
  );

  const updateIncident = useCallback(
    async (incidentId: string, incident: Partial<SecurityIncident>) => {
      await securityService.updateIncident(incidentId, incident);
      await refresh();
    },
    [refresh],
  );

  const deleteIncident = useCallback(
    async (incidentId: string) => {
      await securityService.deleteIncident(incidentId);
      await refresh();
    },
    [refresh],
  );

  const generateReport = useCallback(
    async (reportType: string) => {
      await securityService.generateReport(reportType);
      await refresh();
    },
    [refresh],
  );

  return {
    dashboard,
    promptFindings,
    promptRisk,
    piiFindings,
    modelApiSecurity,
    violations,
    runtimeAlerts,
    integrations,
    policies,
    incidents,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    scanPrompt,
    resolveViolation,
    acknowledgeAlert,
    createPolicy,
    updatePolicy,
    deletePolicy,
    createIncident,
    updateIncident,
    deleteIncident,
    generateReport,
  };
}
