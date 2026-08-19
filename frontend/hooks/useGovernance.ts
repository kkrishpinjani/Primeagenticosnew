'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import governanceService from '@/services/governance';

import type {
  AIAsset,
  AuditEvidence,
  ComplianceControl,
  ComplianceFramework,
  GovernanceDashboard,
  GovernancePolicy,
  GovernanceReport,
  ModelApproval,
  ModelCard,
  Risk,
} from '@/types/governance';

export interface UseGovernanceResult {
  dashboard: GovernanceDashboard | null;
  policies: GovernancePolicy[];
  risks: Risk[];
  frameworks: ComplianceFramework[];
  controls: ComplianceControl[];
  approvals: ModelApproval[];
  evidence: AuditEvidence[];
  assets: AIAsset[];
  modelCards: ModelCard[];
  reports: GovernanceReport[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;

  refresh(): Promise<void>;
  createPolicy(policy: Partial<GovernancePolicy>): Promise<void>;
  updatePolicy(policyId: string, policy: Partial<GovernancePolicy>): Promise<void>;
  deletePolicy(policyId: string): Promise<void>;
  createRisk(risk: Partial<Risk>): Promise<void>;
  updateRisk(riskId: string, risk: Partial<Risk>): Promise<void>;
  deleteRisk(riskId: string): Promise<void>;
  approveModel(approvalId: string): Promise<void>;
  rejectModel(approvalId: string, comments: string): Promise<void>;
  generateReport(reportType: string): Promise<void>;
}

export function useGovernance(): UseGovernanceResult {
  const [dashboard, setDashboard] = useState<GovernanceDashboard | null>(null);
  const [policies, setPolicies] = useState<GovernancePolicy[]>([]);
  const [risks, setRisks] = useState<Risk[]>([]);
  const [frameworks, setFrameworks] = useState<ComplianceFramework[]>([]);
  const [controls, setControls] = useState<ComplianceControl[]>([]);
  const [approvals, setApprovals] = useState<ModelApproval[]>([]);
  const [evidence, setEvidence] = useState<AuditEvidence[]>([]);
  const [assets, setAssets] = useState<AIAsset[]>([]);
  const [modelCards, setModelCards] = useState<ModelCard[]>([]);
  const [reports, setReports] = useState<GovernanceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the first load should blank the whole page — a mutation's own
  // post-write `refresh()` must not unmount every tab's local state. See
  // the identical fix in `usePromptStudio.ts` / `useLLMOps.ts`.
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [dashboard, policies, risks, compliance, approvals, evidence, assets, modelCards, reports] =
        await Promise.all([
          governanceService.dashboard(),
          governanceService.policies(),
          governanceService.risks(),
          governanceService.compliance(),
          governanceService.approvals(),
          governanceService.auditEvidence(),
          governanceService.assets(),
          governanceService.modelCards(),
          governanceService.reports(),
        ]);

      setDashboard(dashboard);
      setPolicies(policies);
      setRisks(risks);
      setFrameworks(compliance.frameworks);
      setControls(compliance.controls);
      setApprovals(approvals);
      setEvidence(evidence);
      setAssets(assets);
      setModelCards(modelCards);
      setReports(reports);
    } catch (err) {
      console.error(err);
      setError('Unable to load governance data.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createPolicy = useCallback(
    async (policy: Partial<GovernancePolicy>) => {
      await governanceService.createPolicy(policy);
      await refresh();
    },
    [refresh],
  );

  const updatePolicy = useCallback(
    async (policyId: string, policy: Partial<GovernancePolicy>) => {
      await governanceService.updatePolicy(policyId, policy);
      await refresh();
    },
    [refresh],
  );

  const deletePolicy = useCallback(
    async (policyId: string) => {
      await governanceService.deletePolicy(policyId);
      await refresh();
    },
    [refresh],
  );

  const createRisk = useCallback(
    async (risk: Partial<Risk>) => {
      await governanceService.createRisk(risk);
      await refresh();
    },
    [refresh],
  );

  const updateRisk = useCallback(
    async (riskId: string, risk: Partial<Risk>) => {
      await governanceService.updateRisk(riskId, risk);
      await refresh();
    },
    [refresh],
  );

  const deleteRisk = useCallback(
    async (riskId: string) => {
      await governanceService.deleteRisk(riskId);
      await refresh();
    },
    [refresh],
  );

  const approveModel = useCallback(
    async (approvalId: string) => {
      await governanceService.approveModel(approvalId);
      await refresh();
    },
    [refresh],
  );

  const rejectModel = useCallback(
    async (approvalId: string, comments: string) => {
      await governanceService.rejectModel(approvalId, comments);
      await refresh();
    },
    [refresh],
  );

  const generateReport = useCallback(
    async (reportType: string) => {
      await governanceService.generateReport(reportType);
      await refresh();
    },
    [refresh],
  );

  return {
    dashboard,
    policies,
    risks,
    frameworks,
    controls,
    approvals,
    evidence,
    assets,
    modelCards,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createPolicy,
    updatePolicy,
    deletePolicy,
    createRisk,
    updateRisk,
    deleteRisk,
    approveModel,
    rejectModel,
    generateReport,
  };
}
