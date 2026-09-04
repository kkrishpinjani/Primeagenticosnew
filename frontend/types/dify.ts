/**
 * Embedded Dify AI Application Studio domain models (Sprint 20).
 *
 * Mirrors `backend/app/schemas/dify.py` field for field. A `DifyApp` here is
 * a *connection* the platform holds to a real, already-existing Dify
 * application (Cloud or self-hosted) — Dify's public Service API has no
 * "create a brand-new app" or "list every app in my workspace" call, only
 * per-application invocation, so "Connect Application" registers a base URL
 * + API key rather than authoring a new app from a blank canvas.
 */

export type DifyAppMode = 'chat' | 'completion' | 'workflow' | 'agent' | 'advanced-chat';

export type DifyAppStatus = 'draft' | 'published' | 'disabled' | 'archived';

export type DifyExecutionStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export type DifyKnowledgeStatus = 'pending' | 'indexing' | 'ready' | 'failed';

export type DifyVisibility = 'private' | 'team' | 'enterprise';

export type DifyGovernanceStatus = 'not-reviewed' | 'in-review' | 'approved' | 'rejected' | 'restricted';

export type DifyRetrievalMode = 'vector' | 'keyword' | 'hybrid';

export type DifyExecutionPolicy = 'allow' | 'approval' | 'blocked';

export type DifyEnvironment = 'development' | 'staging' | 'production';

export type DifyAuditSeverity = 'info' | 'warning' | 'critical';

/* ================================================================ Dashboard */

export interface DifyDashboard {
  totalApps: number;
  publishedApps: number;
  activeApps: number;
  totalExecutions: number;
  successfulExecutions: number;
  failedExecutions: number;
  successRate: number;
  averageLatencyMs: number;
  totalTokens: number;
  estimatedCost: number;
  totalKnowledgeBases: number;
  governanceApproved: number;
  governancePending: number;
}

/* ==================================================================== Apps */

export interface DifyApp {
  appId: string;
  name: string;
  description: string;
  mode: DifyAppMode;
  status: DifyAppStatus;
  visibility: DifyVisibility;
  owner: string;
  workspace: string;
  icon: string;
  iconBackground: string;
  baseUrl: string;
  modelProvider: string;
  modelName: string;
  tags: string[];
  governanceStatus: DifyGovernanceStatus;
  lastPublishedAt: string | null;
  lastInvokedAt: string | null;
  totalExecutions: number;
  successfulExecutions: number;
  failedExecutions: number;
  averageLatencyMs: number;
  totalTokens: number;
  estimatedCost: number;
  createdAt: string;
  updatedAt: string;
}

export interface DifyAppConnectPayload {
  name: string;
  description?: string;
  mode: DifyAppMode;
  visibility?: DifyVisibility;
  baseUrl: string;
  apiKey: string;
  datasetApiKey?: string;
  icon?: string;
  iconBackground?: string;
  tags?: string[];
}

export interface DifyAppUpdatePayload {
  name?: string;
  description?: string;
  visibility?: DifyVisibility;
  baseUrl?: string;
  apiKey?: string;
  datasetApiKey?: string;
  modelProvider?: string;
  modelName?: string;
  tags?: string[];
}

/* =============================================================== Invocation */

export interface DifyInvokeRequest {
  input: Record<string, unknown>;
  query?: string;
  user?: string;
  conversationId?: string;
  source?: 'ui' | 'agent' | 'workflow' | 'n8n' | 'api' | 'scheduled';
}

export interface DifyInvocation {
  executionId: string;
  status: DifyExecutionStatus;
  output: string;
  error: string;
  conversationId: string;
  model: string;
  totalTokens: number;
  durationMs: number;
  startedAt: string;
  completedAt: string | null;
  traceId: string;
}

/* ============================================================== Workflows */

export interface DifyWorkflow {
  workflowId: string;
  appId: string;
  name: string;
  description: string;
  version: string;
  status: DifyAppStatus;
  published: boolean;
  nodeCount: number;
  triggerType: 'manual' | 'webhook' | 'schedule' | 'event' | 'api';
  createdAt: string;
  updatedAt: string;
}

/* ============================================================== Executions */

export interface DifyExecutionStep {
  id?: string;
  name: string;
  latency?: number;
  error?: string;
  input?: unknown;
  output?: unknown;
}

export interface DifyExecution {
  executionId: string;
  appId: string;
  appName: string;
  workflowId: string;
  status: DifyExecutionStatus;
  startedAt: string;
  completedAt: string | null;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCost: number;
  errorMessage: string;
  triggeredBy: 'user' | 'api' | 'workflow' | 'n8n' | 'agent' | 'scheduled';
  actor: string;
  traceId: string;
  model: string;
  conversationId: string;
  inputs: Record<string, unknown>;
  query: string;
  output: string;
  steps: DifyExecutionStep[];
}

/* ================================================================ Knowledge */

export interface DifyKnowledgeBase {
  knowledgeId: string;
  name: string;
  description: string;
  workspace: string;
  documentCount: number;
  chunkCount: number;
  status: DifyKnowledgeStatus;
  embeddingModel: string;
  retrievalMode: DifyRetrievalMode;
  visibility: DifyVisibility;
  governanceStatus: DifyGovernanceStatus;
  baseUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface DifyKnowledgeCreatePayload {
  name: string;
  description?: string;
  embeddingModel?: string;
  retrievalMode?: DifyRetrievalMode;
  visibility?: DifyVisibility;
  baseUrl: string;
  apiKey: string;
}

export interface DifyKnowledgeDocument {
  documentId: string;
  knowledgeId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  status: DifyKnowledgeStatus;
  chunkCount: number;
  indexedAt: string | null;
  createdAt: string;
}

export interface DifyRetrievalOptions {
  topK: number;
  scoreThreshold: number;
  searchMode: 'semantic' | 'keyword' | 'hybrid';
}

export interface DifyRetrievalResult {
  documentName: string;
  score: number;
  content: string;
  metadata: Record<string, unknown>;
}

/* ==================================================================== Models */

export interface DifyModel {
  modelId: string;
  provider: string;
  name: string;
  type: 'llm' | 'embedding' | 'reranker' | 'vision' | 'speech' | string;
  contextWindow: number | null;
  enabled: boolean;
  governed: boolean;
}

/* =============================================================== Governance */

export interface DifyGovernanceConfig {
  appId: string;
  enabled: boolean;
  environment: DifyEnvironment;
  executionPolicy: DifyExecutionPolicy;
  requireApprovalForProduction: boolean;
  maxConcurrentExecutions: number;
  maxExecutionDuration: number;
  dailyExecutionLimit: number;
  monthlyTokenLimit: number;
  allowedModels: string[];
  allowExternalKnowledge: boolean;
  allowTools: boolean;
  allowFileUpload: boolean;
  allowWebAccess: boolean;
  piiProtection: boolean;
  auditLogging: boolean;
  retentionDays: number;
}

export interface DifyGovernanceResult {
  appId: string;
  status: DifyGovernanceStatus;
  policyCount: number;
  passedPolicies: number;
  failedPolicies: number;
  warnings: number;
  lastReviewedAt: string | null;
  reviewer: string;
}

export interface DifyAuditEvent {
  eventId: string;
  appId: string | null;
  action: string;
  actor: string;
  severity: DifyAuditSeverity;
  description: string;
  createdAt: string;
}

export interface DifyConnectionTestResult {
  connected: boolean;
  detail: string;
}

/* =============================================================== Responses */

export interface DifyAppResponse {
  apps: DifyApp[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DifyWorkflowResponse {
  workflows: DifyWorkflow[];
  total: number;
}

export interface DifyExecutionResponse {
  executions: DifyExecution[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DifyKnowledgeResponse {
  knowledgeBases: DifyKnowledgeBase[];
  total: number;
}

export interface DifyModelResponse {
  models: DifyModel[];
}

export interface DifyAuditEventResponse {
  events: DifyAuditEvent[];
}
