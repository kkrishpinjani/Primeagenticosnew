'use client';

/**
 * Embedded Dify AI Application Studio state/orchestration hook (Sprint 20).
 *
 * Every Dify component reads and mutates through this hook rather than
 * calling `services/dify.ts` directly — same boundary `useMarketplace.ts`
 * draws. Domain state (dashboard/apps/workflows/executions/knowledge/models)
 * loads once and refreshes on mutation; per-application state (governance
 * config, audit log) loads on demand for whichever app is selected, since
 * there is one config per application, not a global one.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import difyService from '@/services/dify';
import type {
  DifyApp,
  DifyAppConnectPayload,
  DifyAppUpdatePayload,
  DifyAuditEvent,
  DifyConnectionTestResult,
  DifyDashboard,
  DifyExecution,
  DifyGovernanceConfig,
  DifyGovernanceResult,
  DifyInvocation,
  DifyInvokeRequest,
  DifyKnowledgeBase,
  DifyKnowledgeCreatePayload,
  DifyKnowledgeDocument,
  DifyModel,
  DifyRetrievalOptions,
  DifyRetrievalResult,
  DifyWorkflow,
} from '@/types/dify';

export interface UseDifyResult {
  /* Dashboard */
  dashboard: DifyDashboard | null;

  /* Applications */
  apps: DifyApp[];
  selectedApp: DifyApp | null;
  selectApp: (app: DifyApp | null) => void;
  connectApp: (payload: DifyAppConnectPayload) => Promise<DifyApp>;
  updateApp: (appId: string, payload: DifyAppUpdatePayload) => Promise<DifyApp>;
  deleteApp: (appId: string) => Promise<void>;
  publishApp: (appId: string) => Promise<DifyApp>;
  disableApp: (appId: string) => Promise<DifyApp>;

  /* Invocation */
  invoking: boolean;
  invocation: DifyInvocation | null;
  invoke: (appId: string, request: DifyInvokeRequest) => Promise<DifyInvocation>;
  clearInvocation: () => void;

  /* Workflows */
  workflows: DifyWorkflow[];

  /* Executions */
  executions: DifyExecution[];
  totalExecutions: number;
  loadingExecutions: boolean;
  refreshExecutions: (appId?: string) => Promise<void>;
  selectedExecution: DifyExecution | null;
  selectExecution: (execution: DifyExecution | null) => void;
  stopExecution: (executionId: string) => Promise<void>;

  /* Knowledge */
  knowledgeBases: DifyKnowledgeBase[];
  createKnowledgeBase: (payload: DifyKnowledgeCreatePayload) => Promise<DifyKnowledgeBase>;
  deleteKnowledgeBase: (knowledgeId: string) => Promise<void>;
  fetchDocuments: (knowledgeId: string) => Promise<DifyKnowledgeDocument[]>;
  uploadDocument: (knowledgeId: string, file: File, onProgress?: (percent: number) => void) => Promise<DifyKnowledgeDocument>;
  deleteDocument: (knowledgeId: string, documentId: string) => Promise<void>;
  testRetrieval: (knowledgeId: string, query: string, options: DifyRetrievalOptions) => Promise<DifyRetrievalResult[]>;

  /* Models */
  models: DifyModel[];

  /* Governance (per application) */
  governanceConfig: DifyGovernanceConfig | null;
  loadingGovernance: boolean;
  loadGovernanceConfig: (appId: string) => Promise<void>;
  saveGovernanceConfig: (appId: string, config: Omit<DifyGovernanceConfig, 'appId'>) => Promise<DifyGovernanceConfig>;
  testConnection: (appId: string) => Promise<DifyConnectionTestResult>;
  rotateKey: (appId: string, apiKey: string) => Promise<void>;
  appGovernanceResult: (appId: string) => Promise<DifyGovernanceResult>;
  submitForGovernance: (appId: string) => Promise<DifyGovernanceResult>;
  auditEvents: DifyAuditEvent[];
  loadingAudit: boolean;
  refreshAuditLog: (appId?: string) => Promise<void>;

  /* Search */
  search: (query: string) => Promise<DifyApp[]>;

  /* Global */
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  clearError: () => void;
}

export function useDify(): UseDifyResult {
  const [dashboard, setDashboard] = useState<DifyDashboard | null>(null);
  const [apps, setApps] = useState<DifyApp[]>([]);
  const [selectedApp, setSelectedApp] = useState<DifyApp | null>(null);
  const [workflows, setWorkflows] = useState<DifyWorkflow[]>([]);
  const [executions, setExecutions] = useState<DifyExecution[]>([]);
  const [totalExecutions, setTotalExecutions] = useState(0);
  const [selectedExecution, setSelectedExecution] = useState<DifyExecution | null>(null);
  const [knowledgeBases, setKnowledgeBases] = useState<DifyKnowledgeBase[]>([]);
  const [models, setModels] = useState<DifyModel[]>([]);

  const [invoking, setInvoking] = useState(false);
  const [invocation, setInvocation] = useState<DifyInvocation | null>(null);

  const [governanceConfig, setGovernanceConfig] = useState<DifyGovernanceConfig | null>(null);
  const [loadingGovernance, setLoadingGovernance] = useState(false);
  const [auditEvents, setAuditEvents] = useState<DifyAuditEvent[]>([]);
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

      const [dashboardData, appsData, workflowsData, executionsData, knowledgeData, modelsData] = await Promise.all([
        difyService.dashboard(),
        difyService.apps(),
        difyService.workflows(),
        difyService.executions(1, 50),
        difyService.knowledgeBases(),
        difyService.models(),
      ]);

      setDashboard(dashboardData);
      setApps(appsData);
      setWorkflows(workflowsData);
      setExecutions(executionsData.executions);
      setTotalExecutions(executionsData.total);
      setKnowledgeBases(knowledgeData);
      setModels(modelsData);
    } catch (err) {
      console.error(err);
      setError('Unable to load the Dify workspace.');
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
    if (!selectedApp && apps.length > 0) {
      setSelectedApp(apps[0]);
    } else if (selectedApp) {
      const fresh = apps.find((a) => a.appId === selectedApp.appId);
      if (fresh && fresh !== selectedApp) setSelectedApp(fresh);
      else if (!fresh && apps.length > 0) setSelectedApp(apps[0]);
      else if (!fresh && apps.length === 0) setSelectedApp(null);
    }
  }, [apps, selectedApp]);

  /* ============================================================== Apps */

  const connectApp = useCallback(
    async (payload: DifyAppConnectPayload) => {
      const created = await difyService.connectApp(payload);
      await refresh();
      return created;
    },
    [refresh],
  );

  const updateApp = useCallback(
    async (appId: string, payload: DifyAppUpdatePayload) => {
      const updated = await difyService.updateApp(appId, payload);
      await refresh();
      return updated;
    },
    [refresh],
  );

  const deleteApp = useCallback(
    async (appId: string) => {
      await difyService.deleteApp(appId);
      await refresh();
    },
    [refresh],
  );

  const publishApp = useCallback(
    async (appId: string) => {
      const updated = await difyService.publishApp(appId);
      setApps((current) => current.map((a) => (a.appId === appId ? updated : a)));
      return updated;
    },
    [],
  );

  const disableApp = useCallback(async (appId: string) => {
    const updated = await difyService.disableApp(appId);
    setApps((current) => current.map((a) => (a.appId === appId ? updated : a)));
    return updated;
  }, []);

  /* ======================================================== Invocation */

  const invoke = useCallback(async (appId: string, request: DifyInvokeRequest) => {
    try {
      setInvoking(true);
      setInvocation(null);
      const result = await difyService.invoke(appId, request);
      setInvocation(result);
      return result;
    } finally {
      setInvoking(false);
    }
  }, []);

  const clearInvocation = useCallback(() => setInvocation(null), []);

  /* ========================================================= Executions */

  const refreshExecutions = useCallback(async (appId?: string) => {
    try {
      setLoadingExecutions(true);
      const response = await difyService.executions(1, 50, appId);
      setExecutions(response.executions);
      setTotalExecutions(response.total);
    } finally {
      setLoadingExecutions(false);
    }
  }, []);

  const stopExecution = useCallback(
    async (executionId: string) => {
      await difyService.stopExecution(executionId);
      await refreshExecutions();
    },
    [refreshExecutions],
  );

  /* =========================================================== Knowledge */

  const createKnowledgeBase = useCallback(async (payload: DifyKnowledgeCreatePayload) => {
    const created = await difyService.createKnowledgeBase(payload);
    setKnowledgeBases((current) => [created, ...current]);
    return created;
  }, []);

  const deleteKnowledgeBase = useCallback(async (knowledgeId: string) => {
    await difyService.deleteKnowledgeBase(knowledgeId);
    setKnowledgeBases((current) => current.filter((k) => k.knowledgeId !== knowledgeId));
  }, []);

  const fetchDocuments = useCallback((knowledgeId: string) => difyService.documents(knowledgeId), []);

  const uploadDocument = useCallback(
    async (knowledgeId: string, file: File, onProgress?: (percent: number) => void) => {
      const doc = await difyService.uploadDocument(knowledgeId, file, onProgress);
      setKnowledgeBases((current) =>
        current.map((k) => (k.knowledgeId === knowledgeId ? { ...k, documentCount: k.documentCount + 1 } : k)),
      );
      return doc;
    },
    [],
  );

  const deleteDocument = useCallback(async (knowledgeId: string, documentId: string) => {
    await difyService.deleteDocument(knowledgeId, documentId);
    setKnowledgeBases((current) =>
      current.map((k) => (k.knowledgeId === knowledgeId ? { ...k, documentCount: Math.max(0, k.documentCount - 1) } : k)),
    );
  }, []);

  const testRetrieval = useCallback(
    (knowledgeId: string, query: string, options: DifyRetrievalOptions) => difyService.testRetrieval(knowledgeId, query, options),
    [],
  );

  /* ============================================================= Governance */

  const loadGovernanceConfig = useCallback(async (appId: string) => {
    try {
      setLoadingGovernance(true);
      const config = await difyService.governanceConfig(appId);
      setGovernanceConfig(config);
    } finally {
      setLoadingGovernance(false);
    }
  }, []);

  const saveGovernanceConfig = useCallback(async (appId: string, config: Omit<DifyGovernanceConfig, 'appId'>) => {
    const saved = await difyService.saveGovernanceConfig(appId, config);
    setGovernanceConfig(saved);
    return saved;
  }, []);

  const testConnection = useCallback((appId: string) => difyService.testConnection(appId), []);

  const rotateKey = useCallback(
    async (appId: string, apiKey: string) => {
      const updated = await difyService.rotateKey(appId, apiKey);
      setApps((current) => current.map((a) => (a.appId === appId ? updated : a)));
    },
    [],
  );

  const appGovernanceResult = useCallback((appId: string) => difyService.appGovernance(appId), []);

  const submitForGovernance = useCallback(
    async (appId: string) => {
      const result = await difyService.submitForGovernance(appId);
      await refresh();
      return result;
    },
    [refresh],
  );

  const refreshAuditLog = useCallback(async (appId?: string) => {
    try {
      setLoadingAudit(true);
      setAuditEvents(await difyService.auditLog(appId));
    } finally {
      setLoadingAudit(false);
    }
  }, []);

  /* ================================================================= Search */

  const search = useCallback((query: string) => difyService.search(query), []);

  return {
    dashboard,
    apps,
    selectedApp,
    selectApp: setSelectedApp,
    connectApp,
    updateApp,
    deleteApp,
    publishApp,
    disableApp,
    invoking,
    invocation,
    invoke,
    clearInvocation,
    workflows,
    executions,
    totalExecutions,
    loadingExecutions,
    refreshExecutions,
    selectedExecution,
    selectExecution: setSelectedExecution,
    stopExecution,
    knowledgeBases,
    createKnowledgeBase,
    deleteKnowledgeBase,
    fetchDocuments,
    uploadDocument,
    deleteDocument,
    testRetrieval,
    models,
    governanceConfig,
    loadingGovernance,
    loadGovernanceConfig,
    saveGovernanceConfig,
    testConnection,
    rotateKey,
    appGovernanceResult,
    submitForGovernance,
    auditEvents,
    loadingAudit,
    refreshAuditLog,
    search,
    loading,
    refreshing,
    error,
    refresh,
    clearError,
  };
}

export default useDify;
