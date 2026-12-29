/**
 * Embedded n8n Workflow Automation Studio domain models (Sprint 21).
 *
 * Mirrors `backend/app/schemas/n8n.py` field for field. Unlike Dify's
 * per-application connection registry, n8n's real REST API genuinely lists
 * workflows and executions — so a `N8nWorkflow`/`N8nExecution` here is data
 * read live from the connected instance and translated into AgenticOS's own
 * shape, not a locally-authored record. AgenticOS owns this domain model;
 * n8n's raw API response shapes should never leak past the service layer.
 */

export type N8nStatus =
  | 'active'
  | 'inactive'
  | 'running'
  | 'success'
  | 'failed'
  | 'waiting'
  | 'cancelled'
  | 'unknown';

export type N8nEnvironment = 'development' | 'staging' | 'production';

export type N8nExecutionPolicy = 'allow' | 'approval' | 'blocked';

export type N8nTriggerType = 'manual' | 'webhook' | 'schedule' | 'event' | 'polling' | 'chat' | 'form' | 'unknown';

export type N8nAuditSeverity = 'info' | 'warning' | 'critical';

export type N8nCredentialStatus = 'connected' | 'expired' | 'invalid' | 'revoked' | 'unknown';

export type N8nConnectionStatus = 'connected' | 'disconnected' | 'degraded';

export type N8nExecutionSource = 'agent' | 'dify' | 'n8n' | 'user' | 'system';

/* =============================================================== Connection */

export interface N8nInstance {
  id: string;
  name: string;
  displayName: string;
  baseUrl: string;
  version: string;
  status: N8nConnectionStatus;
  environment: N8nEnvironment;
  enabled: boolean;
  whiteLabelled: boolean;
  lastHealthCheckAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface N8nConnectionUpdatePayload {
  baseUrl?: string;
  apiKey?: string;
  environment?: N8nEnvironment;
  enabled?: boolean;
}

export interface N8nHealth {
  connected: boolean;
  status: 'healthy' | 'degraded' | 'offline';
  version: string;
  latencyMs: number | null;
  message: string;
  checkedAt: string;
}

export interface N8nConnectionTestResult {
  connected: boolean;
  detail: string;
}

/* ================================================================ Dashboard */

export interface N8nDashboard {
  activeWorkflows: number;
  inactiveWorkflows: number;
  executionsToday: number;
  successfulExecutionsToday: number;
  failedExecutionsToday: number;
  runningExecutions: number;
  averageExecutionTimeMs: number;
  successRate: number;
  executionsThisMonth: number;
  failedExecutionsThisMonth: number;
  totalCredentials: number;
  connected: boolean;
}

/* ============================================================== Workflows */

export interface N8nTag {
  id: string;
  name: string;
  color: string;
}

export interface N8nNodeCredentialReference {
  name: string;
  type: string;
  credentialId: string;
}

export interface N8nNode {
  id: string;
  name: string;
  type: string;
  typeVersion: number | null;
  position: [number, number];
  parameters: Record<string, unknown>;
  credentials: N8nNodeCredentialReference[];
  disabled: boolean;
}

export interface N8nWorkflowConnection {
  sourceNode: string;
  sourceOutput: string;
  targetNode: string;
  targetInput: string;
  index: number;
}

export interface N8nSchedule {
  type: 'interval' | 'cron' | 'daily' | 'weekly' | 'monthly';
  expression: string;
}

export interface N8nTrigger {
  type: N8nTriggerType;
  nodeId: string;
  name: string;
  webhookPath: string;
  schedule: N8nSchedule | null;
  enabled: boolean;
}

export interface N8nWorkflowSettings {
  saveExecutionProgress: boolean | null;
  saveManualExecutions: boolean | null;
  executionTimeout: number | null;
  timezone: string;
}

export interface N8nWorkflow {
  id: string;
  name: string;
  description: string;
  active: boolean;
  status: N8nStatus;
  environment: N8nEnvironment;
  ownerId: string;
  ownerName: string;
  tags: N8nTag[];
  nodes: N8nNode[];
  connections: N8nWorkflowConnection[];
  trigger: N8nTrigger | null;
  settings: N8nWorkflowSettings | null;
  executionCount: number;
  successfulExecutions: number;
  failedExecutions: number;
  successRate: number;
  averageExecutionTimeMs: number;
  lastExecutionAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface N8nCreateWorkflowPayload {
  name: string;
  nodes?: Record<string, unknown>[];
  connections?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  tags?: string[];
}

export interface N8nUpdateWorkflowPayload {
  name?: string;
  nodes?: Record<string, unknown>[];
  connections?: Record<string, unknown>;
  settings?: Record<string, unknown>;
}

/* ============================================================== Executions */

export interface N8nExecutionError {
  message: string;
  name: string;
  nodeName: string;
  nodeType: string;
}

export interface N8nNodeExecutionResult {
  nodeId: string;
  nodeName: string;
  status: N8nStatus;
  startedAt: string | null;
  stoppedAt: string | null;
  durationMs: number | null;
  itemCount: number | null;
  error: N8nExecutionError | null;
}

export interface N8nExecution {
  id: string;
  workflowId: string;
  workflowName: string;
  status: N8nStatus;
  mode: 'manual' | 'webhook' | 'trigger' | 'errorTrigger' | 'integrated' | 'retry' | 'unknown';
  triggerType: N8nTriggerType;
  startedAt: string | null;
  stoppedAt: string | null;
  durationMs: number | null;
  retryOfExecutionId: string;
  userId: string;
  userName: string;
  environment: N8nEnvironment;
  source: N8nExecutionSource;
  error: N8nExecutionError | null;
  nodeResults: N8nNodeExecutionResult[];
  dataAvailable: boolean;
}

export interface N8nExecuteWorkflowPayload {
  workflowId: string;
  input?: Record<string, unknown>;
  environment?: N8nEnvironment;
  initiatedBy?: string;
}

export interface N8nExecutionResult {
  accepted: boolean;
  executionId: string;
  status: N8nStatus;
  output: Record<string, unknown>;
  error: string;
}

/* ============================================================== Credentials */

export interface N8nCredential {
  id: string;
  name: string;
  type: string;
  displayName: string;
  status: N8nCredentialStatus;
  provider: string;
  usageCount: number;
  lastUsedAt: string | null;
  hasSecret: boolean;
}

/* ================================================================ Projects */

export interface N8nProject {
  id: string;
  name: string;
  type: 'personal' | 'team' | 'enterprise';
  workflowCount: number;
}

export interface N8nUser {
  id: string;
  name: string;
  email: string;
  role: 'viewer' | 'editor' | 'operator' | 'admin';
  active: boolean;
}

export interface N8nWebhook {
  id: string;
  workflowId: string;
  workflowName: string;
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  active: boolean;
}

/* =============================================================== Governance */

export interface N8nGovernancePolicy {
  enabled: boolean;
  executionPolicy: N8nExecutionPolicy;
  requireApprovalForProduction: boolean;
  allowWebhooks: boolean;
  allowExternalHttp: boolean;
  allowCodeNodes: boolean;
  allowCommunityNodes: boolean;
  allowFileOperations: boolean;
  allowCredentialCreation: boolean;
  allowWorkflowActivation: boolean;
  allowProductionExecution: boolean;
  maxConcurrentExecutions: number;
  maxExecutionDurationSeconds: number;
  dailyExecutionLimit: number;
  monthlyExecutionLimit: number;
  auditLogging: boolean;
  piiProtection: boolean;
  retentionDays: number;
}

export interface N8nAuditEvent {
  id: string;
  action: string;
  actorName: string;
  resourceType: 'workflow' | 'execution' | 'credential' | 'instance' | 'policy' | 'webhook' | 'project' | 'system';
  resourceId: string;
  resourceName: string;
  severity: N8nAuditSeverity;
  description: string;
  timestamp: string;
}

/* ================================================================== Search */

export interface N8nSearchResult {
  workflows: N8nWorkflow[];
  executions: N8nExecution[];
  credentials: N8nCredential[];
  total: number;
}

/* ================================================== Cross-engine invocation */

export interface AgenticN8nInvocationPayload {
  workflowId: string;
  source: N8nExecutionSource;
  sourceId?: string;
  input?: Record<string, unknown>;
  environment: N8nEnvironment;
  requiresApproval: boolean;
}

export interface AgenticN8nInvocationResult {
  invocationId: string;
  executionId: string;
  status: N8nStatus;
  output: Record<string, unknown>;
  error: string;
  startedAt: string | null;
  completedAt: string | null;
}

/* =============================================================== Responses */

export interface N8nWorkflowResponse {
  workflows: N8nWorkflow[];
  total: number;
}

export interface N8nExecutionResponse {
  executions: N8nExecution[];
  total: number;
}

export interface N8nCredentialResponse {
  credentials: N8nCredential[];
  total: number;
}

export interface N8nProjectResponse {
  projects: N8nProject[];
}

export interface N8nUserResponse {
  users: N8nUser[];
}

export interface N8nTagResponse {
  tags: N8nTag[];
}

export interface N8nWebhookResponse {
  webhooks: N8nWebhook[];
}

export interface N8nAuditEventResponse {
  events: N8nAuditEvent[];
}

/* ===================================================== Template library */

export type N8nTemplateCategory = 'sales' | 'marketing' | 'both';

export interface N8nTemplate {
  id: string;
  name: string;
  description: string;
  category: N8nTemplateCategory;
  tags: string[];
  integrations: string[];
  credentials: string[];
  trigger: string;
  nodeCount: number;
  ai: boolean;
}

export interface N8nTemplateDetail extends N8nTemplate {
  nodes: Array<{ name: string; type: string }>;
  connectionCount: number;
}

export interface N8nTemplateList {
  templates: N8nTemplate[];
  total: number;
  limit: number;
  offset: number;
}

export interface N8nTemplateFacets {
  total: number;
  categories: Record<string, number>;
  tags: Array<[string, number]>;
  integrations: Array<[string, number]>;
  aiPowered: number;
}

export interface N8nTemplateQuery {
  q?: string;
  category?: 'sales' | 'marketing';
  tag?: string;
  integration?: string;
  ai?: boolean;
  limit?: number;
  offset?: number;
}

export interface N8nTemplateImportResult {
  workflow: N8nWorkflow;
  template: N8nTemplate;
  credentialsNeeded: string[];
  active: boolean;
}

/* ------------------------------------------------------------ One-click demos */

export interface N8nDemoField {
  key: string;
  label: string;
  value: string;
  multiline?: boolean;
}

export interface N8nDemo {
  slug: string;
  title: string;
  description: string;
  kind: 'outreach' | 'qualifier' | 'chat' | 'campaign';
  fields: N8nDemoField[];
}

export interface N8nDemoRun {
  slug: string;
  result: Record<string, any>;
  durationMs: number;
}
