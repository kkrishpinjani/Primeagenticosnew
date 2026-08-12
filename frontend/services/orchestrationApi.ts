'use client';

import { get, post, put, remove } from '@/services/api';
import type {
  Approval,
  ApprovalCounts,
  ApprovalStatus,
  MonitoringSnapshot,
  Workflow,
  WorkflowFormData,
  WorkflowRun,
  WorkflowRuntimeHealth,
  WorkflowStatistics,
} from '@/types/workflow';

export const workflowApi = {
  list: async () => (await get<{ workflows: Workflow[] }>('/workflows')).workflows,
  getById: (workflowId: string) => get<Workflow>(`/workflows/${workflowId}`),
  create: (data: Partial<WorkflowFormData>) => post<Workflow>('/workflows', data),
  update: (workflowId: string, data: WorkflowFormData) =>
    put<Workflow>(`/workflows/${workflowId}`, data),
  remove: (workflowId: string) => remove<void>(`/workflows/${workflowId}`),

  execute: (workflowId: string, input: string, trigger = 'manual') =>
    post<WorkflowRun>(`/workflows/${workflowId}/execute`, { input, trigger }),

  runs: async (workflowId?: string) =>
    (
      await get<{ runs: WorkflowRun[] }>(
        workflowId ? `/workflows/${workflowId}/runs` : '/workflows/runs',
      )
    ).runs,
  getRun: (runId: string) => get<WorkflowRun>(`/workflows/runs/${runId}`),

  /* Runtime controls. A run is controllable until it reaches a terminal state. */
  pause: (runId: string, note = '') =>
    post<WorkflowRun>(`/workflows/runs/${runId}/pause`, { note }),
  resume: (runId: string) => post<WorkflowRun>(`/workflows/runs/${runId}/resume`),
  cancel: (runId: string, note = '') =>
    post<WorkflowRun>(`/workflows/runs/${runId}/cancel`, { note }),

  statistics: () => get<WorkflowStatistics>('/workflows/statistics'),
  health: () => get<WorkflowRuntimeHealth>('/workflows/health'),
};

type ApprovalListPayload = { approvals: Approval[]; counts: ApprovalCounts };

export const approvalApi = {
  list: (status?: ApprovalStatus | 'All') =>
    get<ApprovalListPayload>('/approvals', status && status !== 'All' ? { status } : undefined),
  queue: () => get<ApprovalListPayload>('/approvals/queue'),
  getById: (approvalId: string) => get<Approval>(`/approvals/${approvalId}`),

  approve: (approvalId: string, note = '') =>
    post<Approval>(`/approvals/${approvalId}/approve`, { note }),
  reject: (approvalId: string, note = '') =>
    post<Approval>(`/approvals/${approvalId}/reject`, { note }),
  escalate: (approvalId: string, note = '') =>
    post<Approval>(`/approvals/${approvalId}/escalate`, { note }),
};

export const monitoringApi = {
  snapshot: () => get<MonitoringSnapshot>('/monitoring/snapshot'),
};
