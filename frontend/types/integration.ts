/**
 * Integration Hub domain model (Sprint 7).
 *
 * The contract for MCP server management, enterprise connectors, marketplace
 * assets, OAuth, webhooks, the API gateway and integration monitoring. Mirrors
 * `backend/app/schemas/integration.py` field for field.
 *
 * Two conventions carried over from the earlier sprints:
 *
 * - **Secrets are never in this file.** A connector reports `authenticated`, a
 *   webhook reports `secretConfigured`, an MCP server reports `authenticated`.
 *   The value itself only ever travels on an explicit, audited reveal.
 * - **Timestamps are ISO-8601 strings**, formatted by the API, so nothing in
 *   the UI has to agree with the backend about a `Date` representation.
 */

/**
 * ==========================================================
 * MCP Server
 * ==========================================================
 */

export type MCPTransport = 'stdio' | 'http' | 'https' | 'websocket';

export type MCPServerStatus = 'Running' | 'Stopped' | 'Starting' | 'Stopping' | 'Error';

/** A tool, resource or prompt advertised by a server. */
export interface MCPCapabilityItem {
  name?: string;
  uri?: string;
  description?: string;
  mimeType?: string;
}

export interface MCPServer {
  serverId: string;
  name: string;
  description?: string;
  version: string;
  transport: MCPTransport;
  /** A URL for http/https/websocket; the command line for stdio. */
  endpoint: string;
  status: MCPServerStatus;
  authenticated: boolean;
  capabilities: string[];
  toolCount: number;
  resourceCount: number;
  promptCount: number;
  createdAt: string;
  updatedAt: string;

  /* Detail view */
  tools: MCPCapabilityItem[];
  resources: MCPCapabilityItem[];
  prompts: MCPCapabilityItem[];
  enabled: boolean;
  lastError: string | null;
  lastSeenAt: string | null;
}

/** Registration and update payload. `authToken` empty means "leave unchanged". */
export interface MCPServerFormData {
  name: string;
  description: string;
  version: string;
  transport: MCPTransport;
  endpoint: string;
  authToken: string;
  enabled: boolean;
}

/**
 * ==========================================================
 * Enterprise Connector
 * ==========================================================
 */

export type ConnectorCategory =
  | 'AI'
  | 'Cloud'
  | 'CRM'
  | 'ERP'
  | 'Database'
  | 'Storage'
  | 'Messaging'
  | 'Source Control'
  | 'ITSM'
  | 'Productivity'
  | 'Security'
  | 'Custom';

export type ConnectorStatus = 'Installed' | 'Disconnected' | 'Syncing' | 'Error' | 'Disabled';

/** One input the install dialog renders, described by the connector's driver. */
export interface ConnectorField {
  key: string;
  label: string;
  required: boolean;
  secret: boolean;
  placeholder: string;
  help: string;
}

export interface Connector {
  connectorId: string;
  name: string;
  category: ConnectorCategory;
  vendor: string;
  version: string;
  status: ConnectorStatus;
  authenticated: boolean;
  supportsWebhook: boolean;
  supportsOAuth: boolean;
  lastSyncAt?: string;
  createdAt: string;

  /* Catalogue metadata */
  slug: string;
  description: string;
  icon: string;
  docsUrl: string;
  installed: boolean;
  configFields: ConnectorField[];
  /** Required fields with no value — why `authenticated` is false. */
  missingConfig: string[];
  lastError: string | null;
  lastSyncRecords: number;
  syncIntervalMinutes: number;
  capabilities: string[];
}

export interface ConnectorInstallData {
  config: Record<string, string>;
  credentials: Record<string, string>;
  oauthConnectionId?: string | null;
  syncIntervalMinutes: number;
}

export interface ConnectorTestResult {
  connectorId: string;
  reachable: boolean;
  latencyMs?: number;
  detail: string;
}

/**
 * ==========================================================
 * Marketplace
 * ==========================================================
 */

export type MarketplaceAssetType =
  | 'Agent'
  | 'Workflow'
  | 'Tool'
  | 'Prompt'
  | 'Knowledge Pack'
  | 'Template'
  | 'Evaluation';

export interface MarketplaceAsset {
  assetId: string;
  name: string;
  type: MarketplaceAssetType;
  publisher: string;
  description: string;
  version: string;
  rating: number;
  downloads: number;
  installed: boolean;
  tags: string[];

  /* Catalogue extras */
  category: string;
  icon: string;
  verified: boolean;
  ratingsCount: number;
  installedVersion: string | null;
  updateAvailable: boolean;
}

export interface InstalledAsset {
  installationId: string;
  assetId: string;
  version: string;
  installedAt: string;
  updatedAt?: string;

  assetName: string;
  createdKind: string;
  installedBy: string;
}

export interface AssetInstallResult {
  installationId?: string;
  assetId: string;
  created?: string;
  name?: string;
  version?: string;
  previousVersion?: string;
  message: string;
}

export interface AssetRatingResult {
  assetId: string;
  rating: number;
  ratingsCount: number;
}

/**
 * ==========================================================
 * OAuth
 * ==========================================================
 */

export interface OAuthProvider {
  providerId: string;
  name: string;
  icon?: string | null;
  authorizationUrl: string;
  supportsPKCE: boolean;

  /** False when this deployment holds no client credentials for the provider. */
  configured: boolean;
  configHint: string;
  scopes: string[];
  category: string;
  connected: boolean;
}

export interface OAuthConnection {
  connectionId: string;
  providerId: string;
  accountName: string;
  scopes: string[];
  connected: boolean;
  expiresAt?: string;
  connectedAt: string;

  providerName: string;
  expired: boolean;
  expiresInSeconds: number | null;
  refreshable: boolean;
  lastRefreshedAt: string | null;
  lastError: string | null;
}

/** What `connect` returns: the URL the browser must visit to grant consent. */
export interface OAuthAuthorization {
  providerId: string;
  authorizationUrl: string;
  state: string;
  redirectUri: string;
  scopes: string[];
  supportsPKCE: boolean;
}

/**
 * ==========================================================
 * Webhooks
 * ==========================================================
 */

export type WebhookDirection = 'Incoming' | 'Outgoing';

export interface Webhook {
  webhookId: string;
  name: string;
  direction: WebhookDirection;
  endpoint: string;
  active: boolean;
  secretConfigured: boolean;
  retryCount: number;
  lastTriggeredAt?: string;

  description: string;
  events: string[];
  headers: Record<string, string>;
  retryBackoffSeconds: number;
  timeoutSeconds: number;
  successCount: number;
  failureCount: number;
  connectorId: string | null;
  createdAt: string | null;
}

export interface WebhookFormData {
  name: string;
  description: string;
  direction: WebhookDirection;
  endpoint: string;
  active: boolean;
  events: string[];
  headers: Record<string, string>;
  retryCount: number;
  retryBackoffSeconds: number;
  timeoutSeconds: number;
  connectorId?: string | null;
  secret?: string;
  rotateSecret?: boolean;
}

export type WebhookDeliveryStatus = 'Succeeded' | 'Failed' | 'Rejected';

export interface WebhookDelivery {
  deliveryId: string;
  webhookId: string;
  event: string;
  direction: WebhookDirection;
  status: WebhookDeliveryStatus;
  statusCode: number | null;
  attempts: number;
  durationMs: number;
  requestBody: string;
  responseBody: string;
  error: string | null;
  createdAt: string;
}

export interface WebhookTestResult {
  webhookId: string;
  direction: WebhookDirection;
  delivered: boolean;
  statusCode?: number | null;
  attempts?: number;
  durationMs?: number;
  error?: string | null;
  deliveryId?: string;
  /* Incoming hooks return the signing recipe instead of a delivery. */
  endpoint?: string;
  message?: string;
  signatureHeader?: string;
  sampleBody?: string;
  sampleSignature?: string;
}

/**
 * ==========================================================
 * API Endpoint
 * ==========================================================
 */

export interface APIEndpoint {
  endpointId: string;
  name: string;
  method: string;
  url: string;
  authenticated: boolean;
  timeoutSeconds: number;

  description: string;
  authType: string;
  headers: Record<string, string>;
  connectorId: string | null;
  lastCalledAt: string | null;
  callCount: number;
  createdAt: string | null;
}

export interface APIEndpointFormData {
  name: string;
  description: string;
  method: string;
  url: string;
  authType: 'none' | 'bearer' | 'basic' | 'header';
  credentials: Record<string, string>;
  headers: Record<string, string>;
  timeoutSeconds: number;
  connectorId?: string | null;
}

/** The result of invoking an endpoint through the gateway. A real round trip. */
export interface APIEndpointCallResult {
  endpointId: string;
  success: boolean;
  statusCode?: number;
  durationMs?: number;
  body?: string;
  error?: string;
}

/**
 * ==========================================================
 * Synchronization
 * ==========================================================
 */

export type SyncStatus = 'Idle' | 'Running' | 'Completed' | 'Failed';

/** One inventory endpoint a sync read, and what came back. */
export interface SyncJobDetail {
  resource: string;
  records: number;
  latencyMs: number;
}

export interface SyncJob {
  jobId: string;
  connectorId: string;
  status: SyncStatus;
  startedAt: string;
  completedAt?: string;
  recordsProcessed: number;
  errorMessage?: string;

  connectorName: string;
  durationMs: number;
  detail: SyncJobDetail[];
  triggeredBy: string;
}

export interface SyncStatistics {
  running: number;
  failed: number;
  completed: number;
  successRate: number;
  lastSyncAt: string | null;
}

/**
 * ==========================================================
 * Integration Health
 * ==========================================================
 */

export interface IntegrationHealth {
  integrationId: string;
  status: 'Healthy' | 'Warning' | 'Critical';
  latencyMs: number;
  availabilityPercent: number;
  lastCheckedAt: string;

  kind: string;
  label: string;
  detail: string;
  checksTotal: number;
  consecutiveFailures: number;
}

/** Measured API consumption per connector — the platform's own, not the vendor's. */
export interface IntegrationQuota {
  connectorId: string;
  connectorName: string;
  calls24h: number;
  records24h: number;
  averageDurationMs: number;
}

/**
 * ==========================================================
 * Dashboard
 * ==========================================================
 */

export interface IntegrationDashboard {
  totalMCPServers: number;
  activeMCPServers: number;
  installedConnectors: number;
  connectedProviders: number;
  marketplaceAssets: number;
  webhooks: number;
  runningSyncJobs: number;
  failedSyncJobs: number;

  /* Operational extras */
  availableConnectors: number;
  installedAssets: number;
  activeWebhooks: number;
  webhookFailures24h: number;
  webhookDeliveries24h: number;
  expiringTokens: number;
  healthyIntegrations: number;
  warningIntegrations: number;
  criticalIntegrations: number;
  averageLatencyMs: number;
  apiEndpoints: number;
  syncSuccessRate: number;
  lastSyncAt: string | null;
}

/**
 * ==========================================================
 * API Responses
 * ==========================================================
 */

export interface MCPServerListResponse {
  servers: MCPServer[];
}

export interface MCPCapabilityResponse {
  serverId: string;
  capabilities: string[];
  tools: MCPCapabilityItem[];
  resources: MCPCapabilityItem[];
  prompts: MCPCapabilityItem[];
}

export interface ConnectorListResponse {
  connectors: Connector[];
}

export interface MarketplaceResponse {
  assets: MarketplaceAsset[];
  counts: Record<string, number>;
}

export interface InstalledAssetResponse {
  installations: InstalledAsset[];
}

export interface OAuthConnectionResponse {
  connections: OAuthConnection[];
}

export interface OAuthProviderResponse {
  providers: OAuthProvider[];
}

export interface WebhookResponse {
  webhooks: Webhook[];
  availableEvents: string[];
}

export interface WebhookDeliveryResponse {
  deliveries: WebhookDelivery[];
}

export interface SyncJobResponse {
  jobs: SyncJob[];
  statistics: SyncStatistics;
}

export interface IntegrationHealthResponse {
  health: IntegrationHealth[];
}

export interface IntegrationQuotaResponse {
  quota: IntegrationQuota[];
}

export interface APIEndpointResponse {
  endpoints: APIEndpoint[];
}
