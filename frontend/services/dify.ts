'use client';

/**
 * Embedded Dify AI Application Studio API layer (Sprint 20).
 *
 * The frontend never calls Dify directly — every request goes through the
 * AgenticOS API, which holds the real per-application base URL / API key and
 * proxies the call. Same class-with-singleton shape as `services/marketplace.ts`.
 */

import { get, post, put, remove, upload } from '@/services/api';
import type {
  DifyApp,
  DifyAppConnectPayload,
  DifyAppResponse,
  DifyAppUpdatePayload,
  DifyAuditEvent,
  DifyAuditEventResponse,
  DifyConnectionTestResult,
  DifyDashboard,
  DifyExecution,
  DifyExecutionResponse,
  DifyGovernanceConfig,
  DifyGovernanceResult,
  DifyInvocation,
  DifyInvokeRequest,
  DifyKnowledgeBase,
  DifyKnowledgeCreatePayload,
  DifyKnowledgeDocument,
  DifyKnowledgeResponse,
  DifyModel,
  DifyModelResponse,
  DifyRetrievalOptions,
  DifyRetrievalResult,
  DifyWorkflow,
  DifyWorkflowResponse,
} from '@/types/dify';

class DifyService {
  /* ========================================================== Dashboard */

  async dashboard(): Promise<DifyDashboard> {
    return get<DifyDashboard>('/dify/dashboard');
  }

  /* ============================================================== Apps */

  async apps(q?: string): Promise<DifyApp[]> {
    return (await get<DifyAppResponse>('/dify/apps', q ? { q } : undefined)).apps;
  }

  async app(appId: string): Promise<DifyApp> {
    return get<DifyApp>(`/dify/apps/${appId}`);
  }

  async connectApp(payload: DifyAppConnectPayload): Promise<DifyApp> {
    return post<DifyApp>('/dify/apps', payload);
  }

  async updateApp(appId: string, payload: DifyAppUpdatePayload): Promise<DifyApp> {
    return put<DifyApp>(`/dify/apps/${appId}`, payload);
  }

  async deleteApp(appId: string): Promise<void> {
    await remove(`/dify/apps/${appId}`);
  }

  async publishApp(appId: string): Promise<DifyApp> {
    return post<DifyApp>(`/dify/apps/${appId}/publish`, {});
  }

  async disableApp(appId: string): Promise<DifyApp> {
    return post<DifyApp>(`/dify/apps/${appId}/disable`, {});
  }

  /* ========================================================= Invocation */

  async invoke(appId: string, request: DifyInvokeRequest): Promise<DifyInvocation> {
    return post<DifyInvocation>(`/dify/apps/${appId}/invoke`, request);
  }

  /* ============================================================ Workflows */

  async workflows(appId?: string): Promise<DifyWorkflow[]> {
    return (await get<DifyWorkflowResponse>('/dify/workflows', appId ? { appId } : undefined)).workflows;
  }

  /* ============================================================ Executions */

  async executions(page = 1, pageSize = 50, appId?: string): Promise<DifyExecutionResponse> {
    return get<DifyExecutionResponse>('/dify/executions', { page, pageSize, ...(appId ? { appId } : {}) });
  }

  async execution(executionId: string): Promise<DifyExecution> {
    return get<DifyExecution>(`/dify/executions/${executionId}`);
  }

  async stopExecution(executionId: string): Promise<DifyExecution> {
    return post<DifyExecution>(`/dify/executions/${executionId}/stop`, {});
  }

  /* ============================================================== Knowledge */

  async knowledgeBases(): Promise<DifyKnowledgeBase[]> {
    return (await get<DifyKnowledgeResponse>('/dify/knowledge')).knowledgeBases;
  }

  async knowledgeBase(knowledgeId: string): Promise<DifyKnowledgeBase> {
    return get<DifyKnowledgeBase>(`/dify/knowledge/${knowledgeId}`);
  }

  async createKnowledgeBase(payload: DifyKnowledgeCreatePayload): Promise<DifyKnowledgeBase> {
    return post<DifyKnowledgeBase>('/dify/knowledge', payload);
  }

  async deleteKnowledgeBase(knowledgeId: string): Promise<void> {
    await remove(`/dify/knowledge/${knowledgeId}`);
  }

  async documents(knowledgeId: string): Promise<DifyKnowledgeDocument[]> {
    return (await get<{ documents: DifyKnowledgeDocument[] }>(`/dify/knowledge/${knowledgeId}/documents`)).documents;
  }

  async uploadDocument(knowledgeId: string, file: File, onProgress?: (percent: number) => void): Promise<DifyKnowledgeDocument> {
    const formData = new FormData();
    formData.append('file', file);
    return upload<DifyKnowledgeDocument>(`/dify/knowledge/${knowledgeId}/documents`, formData, onProgress);
  }

  async deleteDocument(knowledgeId: string, documentId: string): Promise<void> {
    await remove(`/dify/knowledge/${knowledgeId}/documents/${documentId}`);
  }

  async testRetrieval(knowledgeId: string, query: string, options: DifyRetrievalOptions): Promise<DifyRetrievalResult[]> {
    return (
      await post<{ results: DifyRetrievalResult[] }>(`/dify/knowledge/${knowledgeId}/retrieval`, {
        query,
        topK: options.topK,
        scoreThreshold: options.scoreThreshold,
        searchMode: options.searchMode,
      })
    ).results;
  }

  /* ================================================================== Models */

  async models(): Promise<DifyModel[]> {
    return (await get<DifyModelResponse>('/dify/models')).models;
  }

  /* =============================================================== Governance */

  async governanceConfig(appId: string): Promise<DifyGovernanceConfig> {
    return get<DifyGovernanceConfig>(`/dify/governance/${appId}`);
  }

  async saveGovernanceConfig(appId: string, config: Omit<DifyGovernanceConfig, 'appId'>): Promise<DifyGovernanceConfig> {
    return put<DifyGovernanceConfig>(`/dify/governance/${appId}`, config);
  }

  async testConnection(appId: string): Promise<DifyConnectionTestResult> {
    return post<DifyConnectionTestResult>(`/dify/governance/${appId}/test`, {});
  }

  async rotateKey(appId: string, apiKey: string): Promise<DifyApp> {
    return post<DifyApp>(`/dify/governance/${appId}/rotate-key`, { apiKey });
  }

  async auditLog(appId?: string): Promise<DifyAuditEvent[]> {
    return (await get<DifyAuditEventResponse>('/dify/governance/audit', appId ? { appId } : undefined)).events;
  }

  async appGovernance(appId: string): Promise<DifyGovernanceResult> {
    return get<DifyGovernanceResult>(`/dify/apps/${appId}/governance`);
  }

  async submitForGovernance(appId: string): Promise<DifyGovernanceResult> {
    return post<DifyGovernanceResult>(`/dify/apps/${appId}/governance/submit`, {});
  }

  /* ================================================================= Search */

  async search(query: string): Promise<DifyApp[]> {
    return get<DifyApp[]>('/dify/search', { q: query });
  }
}

const difyService = new DifyService();

export default difyService;
