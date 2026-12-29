'use client';

/**
 * Embedded n8n Workflow Automation Studio API layer (Sprint 21).
 *
 * The frontend never calls n8n directly — every request goes through the
 * AgenticOS API, which holds the real management API key and proxies the
 * call. Same class-with-singleton shape as `services/dify.ts`.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  N8nDemo,
  N8nDemoRun,
  AgenticN8nInvocationPayload,
  AgenticN8nInvocationResult,
  N8nAuditEvent,
  N8nAuditEventResponse,
  N8nConnectionTestResult,
  N8nConnectionUpdatePayload,
  N8nCreateWorkflowPayload,
  N8nCredential,
  N8nCredentialResponse,
  N8nDashboard,
  N8nExecuteWorkflowPayload,
  N8nExecution,
  N8nExecutionResponse,
  N8nExecutionResult,
  N8nGovernancePolicy,
  N8nHealth,
  N8nInstance,
  N8nProject,
  N8nProjectResponse,
  N8nSearchResult,
  N8nTag,
  N8nTemplateDetail,
  N8nTemplateFacets,
  N8nTemplateImportResult,
  N8nTemplateList,
  N8nTemplateQuery,
  N8nTagResponse,
  N8nUpdateWorkflowPayload,
  N8nUser,
  N8nUserResponse,
  N8nWebhook,
  N8nWebhookResponse,
  N8nWorkflow,
  N8nWorkflowResponse,
} from '@/types/n8n';

class N8nService {
  /* ============================================================ Connection */

  async connection(): Promise<N8nInstance> {
    return get<N8nInstance>('/n8n/connection');
  }

  async updateConnection(payload: N8nConnectionUpdatePayload): Promise<N8nInstance> {
    return put<N8nInstance>('/n8n/connection', payload);
  }

  async testConnection(): Promise<N8nConnectionTestResult> {
    return post<N8nConnectionTestResult>('/n8n/connection/test', {});
  }

  async health(): Promise<N8nHealth> {
    return get<N8nHealth>('/n8n/health');
  }

  /* ============================================================ Dashboard */

  async dashboard(): Promise<N8nDashboard> {
    return get<N8nDashboard>('/n8n/dashboard');
  }

  /* ============================================================ Workflows */

  async workflows(params?: { search?: string; status?: string; active?: boolean }): Promise<N8nWorkflow[]> {
    return (await get<N8nWorkflowResponse>('/n8n/workflows', params)).workflows;
  }

  async workflow(workflowId: string): Promise<N8nWorkflow> {
    return get<N8nWorkflow>(`/n8n/workflows/${workflowId}`);
  }

  async createWorkflow(payload: N8nCreateWorkflowPayload): Promise<N8nWorkflow> {
    return post<N8nWorkflow>('/n8n/workflows', payload);
  }

  async updateWorkflow(workflowId: string, payload: N8nUpdateWorkflowPayload): Promise<N8nWorkflow> {
    return put<N8nWorkflow>(`/n8n/workflows/${workflowId}`, payload);
  }

  async deleteWorkflow(workflowId: string): Promise<void> {
    await remove(`/n8n/workflows/${workflowId}`);
  }

  async activateWorkflow(workflowId: string): Promise<N8nWorkflow> {
    return post<N8nWorkflow>(`/n8n/workflows/${workflowId}/activate`, {});
  }

  async deactivateWorkflow(workflowId: string): Promise<N8nWorkflow> {
    return post<N8nWorkflow>(`/n8n/workflows/${workflowId}/deactivate`, {});
  }

  /* ============================================================ Executions */

  async executions(params?: { workflowId?: string; status?: string; limit?: number }): Promise<N8nExecutionResponse> {
    return get<N8nExecutionResponse>('/n8n/executions', params);
  }

  async execution(executionId: string): Promise<N8nExecution> {
    return get<N8nExecution>(`/n8n/executions/${executionId}`);
  }

  async executeWorkflow(payload: N8nExecuteWorkflowPayload): Promise<N8nExecutionResult> {
    return post<N8nExecutionResult>('/n8n/executions', payload);
  }

  async retryExecution(executionId: string): Promise<N8nExecutionResult> {
    return post<N8nExecutionResult>(`/n8n/executions/${executionId}/retry`, {});
  }

  async cancelExecution(executionId: string): Promise<N8nExecutionResult> {
    return post<N8nExecutionResult>(`/n8n/executions/${executionId}/cancel`, {});
  }

  /* ============================================================ Credentials */

  async credentials(): Promise<N8nCredential[]> {
    return (await get<N8nCredentialResponse>('/n8n/credentials')).credentials;
  }

  async credential(credentialId: string): Promise<N8nCredential> {
    return get<N8nCredential>(`/n8n/credentials/${credentialId}`);
  }

  async testCredential(credentialId: string): Promise<{ valid: boolean; message: string }> {
    return post<{ valid: boolean; message: string }>(`/n8n/credentials/${credentialId}/test`, {});
  }

  async rotateCredential(credentialId: string): Promise<N8nCredential> {
    return post<N8nCredential>(`/n8n/credentials/${credentialId}/rotate`, {});
  }

  /* ================================================================ Catalog */

  async projects(): Promise<N8nProject[]> {
    return (await get<N8nProjectResponse>('/n8n/projects')).projects;
  }

  async users(): Promise<N8nUser[]> {
    return (await get<N8nUserResponse>('/n8n/users')).users;
  }

  async tags(): Promise<N8nTag[]> {
    return (await get<N8nTagResponse>('/n8n/tags')).tags;
  }

  async webhooks(workflowId?: string): Promise<N8nWebhook[]> {
    return (await get<N8nWebhookResponse>('/n8n/webhooks', workflowId ? { workflowId } : undefined)).webhooks;
  }

  /* ============================================================= Governance */

  async governancePolicy(): Promise<N8nGovernancePolicy> {
    return get<N8nGovernancePolicy>('/n8n/governance');
  }

  async saveGovernancePolicy(policy: N8nGovernancePolicy): Promise<N8nGovernancePolicy> {
    return put<N8nGovernancePolicy>('/n8n/governance', policy);
  }

  async auditLog(limit = 100): Promise<N8nAuditEvent[]> {
    return (await get<N8nAuditEventResponse>('/n8n/governance/audit', { limit })).events;
  }

  /* ================================================== Cross-engine invoke */

  async invoke(invocation: AgenticN8nInvocationPayload): Promise<AgenticN8nInvocationResult> {
    return post<AgenticN8nInvocationResult>('/n8n/agentic/invoke', invocation);
  }

  /* ====================================================== Template library */

  async templates(query: N8nTemplateQuery = {}): Promise<N8nTemplateList> {
    return get<N8nTemplateList>('/n8n/templates', query);
  }

  async templateFacets(): Promise<N8nTemplateFacets> {
    return get<N8nTemplateFacets>('/n8n/templates/facets');
  }

  async template(id: string): Promise<N8nTemplateDetail> {
    return get<N8nTemplateDetail>(`/n8n/templates/${id}`);
  }

  async importTemplate(id: string, name?: string): Promise<N8nTemplateImportResult> {
    return post<N8nTemplateImportResult>(`/n8n/templates/${id}/import`, name ? { name } : {});
  }

  /* ============================================================ One-click demos */

  async demos(): Promise<N8nDemo[]> {
    return get<N8nDemo[]>('/n8n/demo');
  }

  async runDemo(slug: string, inputs: Record<string, string>, sessionId?: string): Promise<N8nDemoRun> {
    return post<N8nDemoRun>(`/n8n/demo/${slug}/run`, { inputs, sessionId });
  }

  /* ================================================================= Search */

  async search(query: string): Promise<N8nSearchResult> {
    return get<N8nSearchResult>('/n8n/search', { q: query });
  }
}

const n8nService = new N8nService();

export default n8nService;
