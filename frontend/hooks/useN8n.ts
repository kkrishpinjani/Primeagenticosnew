'use client';

/**
 * Embedded n8n Workflow Automation Studio state/orchestration hook (Sprint 21).
 *
 * Every n8n component reads and mutates through this hook rather than
 * calling `services/n8n.ts` directly — same boundary `useDify.ts` draws.
 * Domain state (connection/dashboard/workflows/executions/credentials/tags)
 * loads once and refreshes on mutation; governance config and the audit log
 * load on demand, since there is one instance-wide policy, not a per-app one.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import n8nService from '@/services/n8n';
import type {
  AgenticN8nInvocationPayload,
  AgenticN8nInvocationResult,
  N8nAuditEvent,
  N8nConnectionTestResult,
  N8nConnectionUpdatePayload,
  N8nCredential,
  N8nDashboard,
  N8nExecuteWorkflowPayload,
  N8nExecution,
  N8nExecutionResult,
  N8nGovernancePolicy,
  N8nInstance,
  N8nTag,
  N8nWorkflow,
} from '@/types/n8n';

export interface UseN8nResult {
  /* Connection */
  connection: N8nInstance | null;
  updateConnection: (payload: N8nConnectionUpdatePayload) => Promise<N8nInstance>;
  testConnection: () => Promise<N8nConnectionTestResult>;

  /* Dashboard */
  dashboard: N8nDashboard | null;

  /* Workflows */
  workflows: N8nWorkflow[];
  selectedWorkflow: N8nWorkflow | null;
  selectWorkflow: (workflow: N8nWorkflow | null) => void;
  createWorkflow: (payload: { name: string }) => Promise<N8nWorkflow>;
  deleteWorkflow: (workflowId: string) => Promise<void>;
  activateWorkflow: (workflowId: string) => Promise<N8nWorkflow>;
  deactivateWorkflow: (workflowId: string) => Promise<N8nWorkflow>;
  refreshWorkflow: (workflowId: string) => Promise<N8nWorkflow>;

  /* Execution */
  executing: boolean;
  lastResult: N8nExecutionResult | null;
  executeWorkflow: (payload: N8nExecuteWorkflowPayload) => Promise<N8nExecutionResult>;
  clearLastResult: () => void;

  /* Executions */
  executions: N8nExecution[];
  totalExecutions: number;
  loadingExecutions: boolean;
  refreshExecutions: (workflowId?: string) => Promise<void>;
  selectedExecution: N8nExecution | null;
  selectExecution: (execution: N8nExecution | null) => void;
  retryExecution: (executionId: string) => Promise<void>;
  cancelExecution: (executionId: string) => Promise<void>;
  fetchExecutionDetail: (executionId: string) => Promise<N8nExecution>;

  /* Credentials */
  credentials: N8nCredential[];
  testCredential: (credentialId: string) => Promise<{ valid: boolean; message: string }>;
  rotateCredential: (credentialId: string) => Promise<void>;

  /* Tags */
  tags: N8nTag[];

  /* Governance (instance-wide) */
  governancePolicy: N8nGovernancePolicy | null;
  loadingGovernance: boolean;
  loadGovernancePolicy: () => Promise<void>;
  saveGovernancePolicy: (policy: N8nGovernancePolicy) => Promise<N8nGovernancePolicy>;
  auditEvents: N8nAuditEvent[];
  loadingAudit: boolean;
  refreshAuditLog: () => Promise<void>;

  /* Cross-engine */
  invoke: (invocation: AgenticN8nInvocationPayload) => Promise<AgenticN8nInvocationResult>;

  /* Global */
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  clearError: () => void;
}

export function useN8n(): UseN8nResult {
  const [connection, setConnection] = useState<N8nInstance | null>(null);
  const [dashboard, setDashboard] = useState<N8nDashboard | null>(null);
  const [workflows, setWorkflows] = useState<N8nWorkflow[]>([]);
  const [selectedWorkflow, setSelectedWorkflow] = useState<N8nWorkflow | null>(null);
  const [executions, setExecutions] = useState<N8nExecution[]>([]);
  const [totalExecutions, setTotalExecutions] = useState(0);
  const [selectedExecution, setSelectedExecution] = useState<N8nExecution | null>(null);
  const [credentials, setCredentials] = useState<N8nCredential[]>([]);
  const [tags, setTags] = useState<N8nTag[]>([]);

  const [executing, setExecuting] = useState(false);
  const [lastResult, setLastResult] = useState<N8nExecutionResult | null>(null);

  const [governancePolicy, setGovernancePolicy] = useState<N8nGovernancePolicy | null>(null);
  const [loadingGovernance, setLoadingGovernance] = useState(false);
  const [auditEvents, setAuditEvents] = useState<N8nAuditEvent[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingExecutions, setLoadingExecutions] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadedOnce = useRef(false);

  const clearError = useCallback(() => setError(null), []);

  const refresh = useCallback(async () => {
    try {
      if (!loadedOnce.current) setLoading(true);
      setRefreshing(true);
      setError(null);

      const [connectionData, dashboardData, workflowsData, executionsData, credentialsData, tagsData] = await Promise.all([
        n8nService.connection(),
        n8nService.dashboard(),
        n8nService.workflows(),
        n8nService.executions({ limit: 50 }),
        n8nService.credentials(),
        n8nService.tags(),
      ]);

      setConnection(connectionData);
      setDashboard(dashboardData);
      setWorkflows(workflowsData);
      setExecutions(executionsData.executions);
      setTotalExecutions(executionsData.total);
      setCredentials(credentialsData);
      setTags(tagsData);
    } catch (err) {
      console.error(err);
      setError('Unable to load the n8n workspace.');
    } finally {
      loadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!selectedWorkflow && workflows.length > 0) {
      setSelectedWorkflow(workflows[0]);
    } else if (selectedWorkflow) {
      const fresh = workflows.find((w) => w.id === selectedWorkflow.id);
      if (fresh && fresh !== selectedWorkflow) setSelectedWorkflow(fresh);
      else if (!fresh && workflows.length > 0) setSelectedWorkflow(workflows[0]);
      else if (!fresh && workflows.length === 0) setSelectedWorkflow(null);
    }
  }, [workflows, selectedWorkflow]);

  /* ============================================================ Connection */

  const updateConnection = useCallback(
    async (payload: N8nConnectionUpdatePayload) => {
      const updated = await n8nService.updateConnection(payload);
      await refresh();
      return updated;
    },
    [refresh],
  );

  const testConnection = useCallback(() => n8nService.testConnection(), []);

  /* ============================================================ Workflows */

  const createWorkflow = useCallback(
    async (payload: { name: string }) => {
      const created = await n8nService.createWorkflow(payload);
      await refresh();
      return created;
    },
    [refresh],
  );

  const deleteWorkflow = useCallback(
    async (workflowId: string) => {
      await n8nService.deleteWorkflow(workflowId);
      setWorkflows((current) => current.filter((w) => w.id !== workflowId));
      setSelectedWorkflow((current) => (current?.id === workflowId ? null : current));
    },
    [],
  );

  const activateWorkflow = useCallback(async (workflowId: string) => {
    const updated = await n8nService.activateWorkflow(workflowId);
    setWorkflows((current) => current.map((w) => (w.id === workflowId ? updated : w)));
    return updated;
  }, []);

  const deactivateWorkflow = useCallback(async (workflowId: string) => {
    const updated = await n8nService.deactivateWorkflow(workflowId);
    setWorkflows((current) => current.map((w) => (w.id === workflowId ? updated : w)));
    return updated;
  }, []);

  const refreshWorkflow = useCallback(async (workflowId: string) => {
    const fresh = await n8nService.workflow(workflowId);
    setWorkflows((current) => current.map((w) => (w.id === workflowId ? fresh : w)));
    return fresh;
  }, []);

  /* ============================================================= Execution */

  const executeWorkflow = useCallback(async (payload: N8nExecuteWorkflowPayload) => {
    try {
      setExecuting(true);
      setLastResult(null);
      const result = await n8nService.executeWorkflow(payload);
      setLastResult(result);
      return result;
    } finally {
      setExecuting(false);
    }
  }, []);

  const clearLastResult = useCallback(() => setLastResult(null), []);

  /* ============================================================ Executions */

  const refreshExecutions = useCallback(async (workflowId?: string) => {
    try {
      setLoadingExecutions(true);
      const response = await n8nService.executions({ workflowId, limit: 100 });
      setExecutions(response.executions);
      setTotalExecutions(response.total);
    } finally {
      setLoadingExecutions(false);
    }
  }, []);

  const retryExecution = useCallback(
    async (executionId: string) => {
      await n8nService.retryExecution(executionId);
      await refreshExecutions();
    },
    [refreshExecutions],
  );

  const cancelExecution = useCallback(
    async (executionId: string) => {
      await n8nService.cancelExecution(executionId);
      await refreshExecutions();
    },
    [refreshExecutions],
  );

  const fetchExecutionDetail = useCallback((executionId: string) => n8nService.execution(executionId), []);

  /* =========================================================== Credentials */

  const testCredential = useCallback((credentialId: string) => n8nService.testCredential(credentialId), []);

  const rotateCredential = useCallback(async (credentialId: string) => {
    await n8nService.rotateCredential(credentialId);
  }, []);

  /* ============================================================= Governance */

  const loadGovernancePolicy = useCallback(async () => {
    try {
      setLoadingGovernance(true);
      setGovernancePolicy(await n8nService.governancePolicy());
    } finally {
      setLoadingGovernance(false);
    }
  }, []);

  const saveGovernancePolicy = useCallback(async (policy: N8nGovernancePolicy) => {
    const saved = await n8nService.saveGovernancePolicy(policy);
    setGovernancePolicy(saved);
    return saved;
  }, []);

  const refreshAuditLog = useCallback(async () => {
    try {
      setLoadingAudit(true);
      setAuditEvents(await n8nService.auditLog());
    } finally {
      setLoadingAudit(false);
    }
  }, []);

  /* =============================================================== Cross-engine */

  const invoke = useCallback((invocation: AgenticN8nInvocationPayload) => n8nService.invoke(invocation), []);

  return {
    connection,
    updateConnection,
    testConnection,
    dashboard,
    workflows,
    selectedWorkflow,
    selectWorkflow: setSelectedWorkflow,
    createWorkflow,
    deleteWorkflow,
    activateWorkflow,
    deactivateWorkflow,
    refreshWorkflow,
    executing,
    lastResult,
    executeWorkflow,
    clearLastResult,
    executions,
    totalExecutions,
    loadingExecutions,
    refreshExecutions,
    selectedExecution,
    selectExecution: setSelectedExecution,
    retryExecution,
    cancelExecution,
    fetchExecutionDetail,
    credentials,
    testCredential,
    rotateCredential,
    tags,
    governancePolicy,
    loadingGovernance,
    loadGovernancePolicy,
    saveGovernancePolicy,
    auditEvents,
    loadingAudit,
    refreshAuditLog,
    invoke,
    loading,
    refreshing,
    error,
    refresh,
    clearError,
  };
}

export default useN8n;
