'use client';

/**
 * Integration Hub API layer (Sprint 7).
 *
 * The class-with-singleton shape the sprint brief specifies, built on the
 * project's existing `services/api` helpers so it inherits the bearer-token
 * interceptor, the single-flight refresh on 401 and the shared `ApiError`
 * normalisation rather than re-implementing any of it — the same decision
 * `services/admin.ts` made in Sprint 6.
 *
 * Methods unwrap list envelopes (`{ servers: [...] }` → `MCPServer[]`) so
 * callers deal in domain objects. The three that carry extra data alongside the
 * list — marketplace (counts), webhooks (available events) and sync jobs
 * (statistics) — return the envelope whole.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  APIEndpoint,
  APIEndpointCallResult,
  APIEndpointFormData,
  APIEndpointResponse,
  AssetInstallResult,
  AssetRatingResult,
  Connector,
  ConnectorInstallData,
  ConnectorListResponse,
  ConnectorTestResult,
  InstalledAsset,
  InstalledAssetResponse,
  IntegrationDashboard,
  IntegrationHealth,
  IntegrationHealthResponse,
  IntegrationQuota,
  IntegrationQuotaResponse,
  MarketplaceResponse,
  MCPCapabilityResponse,
  MCPServer,
  MCPServerFormData,
  MCPServerListResponse,
  OAuthAuthorization,
  OAuthConnection,
  OAuthConnectionResponse,
  OAuthProvider,
  OAuthProviderResponse,
  SyncJob,
  SyncJobResponse,
  Webhook,
  WebhookDelivery,
  WebhookDeliveryResponse,
  WebhookFormData,
  WebhookResponse,
  WebhookTestResult,
} from '@/types/integration';

class IntegrationService {
  /* ====================================================== Dashboard */

  async dashboard(): Promise<IntegrationDashboard> {
    return get<IntegrationDashboard>('/integrations/dashboard');
  }

  /* ==================================================== MCP Servers */

  async mcpServers(): Promise<MCPServer[]> {
    return (await get<MCPServerListResponse>('/integrations/mcp/servers')).servers;
  }

  async registerMCPServer(server: Partial<MCPServerFormData>): Promise<MCPServer> {
    return post<MCPServer>('/integrations/mcp/servers', server);
  }

  async updateMCPServer(
    serverId: string,
    server: Partial<MCPServerFormData>,
  ): Promise<MCPServer> {
    return put<MCPServer>(`/integrations/mcp/servers/${serverId}`, server);
  }

  async deleteMCPServer(serverId: string): Promise<void> {
    await remove<void>(`/integrations/mcp/servers/${serverId}`);
  }

  /** Enables the registration, connects, and mirrors the server's tools. */
  async startMCPServer(serverId: string): Promise<MCPServer> {
    return post<MCPServer>(`/integrations/mcp/servers/${serverId}/start`, {});
  }

  /** Disables it and withdraws its mirrored tools, so no agent can route there. */
  async stopMCPServer(serverId: string): Promise<MCPServer> {
    return post<MCPServer>(`/integrations/mcp/servers/${serverId}/stop`, {});
  }

  async restartMCPServer(serverId: string): Promise<MCPServer> {
    return post<MCPServer>(`/integrations/mcp/servers/${serverId}/restart`, {});
  }

  /** Negotiates with the server and returns its tools, resources and prompts. */
  async mcpCapabilities(serverId: string): Promise<MCPCapabilityResponse> {
    return post<MCPCapabilityResponse>(
      `/integrations/mcp/servers/${serverId}/capabilities`,
      {},
    );
  }

  async mcpHealth(
    serverId: string,
  ): Promise<{ serverId: string; available: boolean; latencyMs?: number; error?: string }> {
    return get(`/integrations/mcp/servers/${serverId}/health`);
  }

  /* ===================================================== Connectors */

  /** Every connector, installed or not — the catalogue and the inventory in one. */
  async connectors(): Promise<Connector[]> {
    return (await get<ConnectorListResponse>('/integrations/connectors')).connectors;
  }

  /** `connectorId` is the catalogue slug here — nothing is installed yet. */
  async installConnector(
    connectorId: string,
    data: Partial<ConnectorInstallData> = {},
  ): Promise<Connector> {
    return post<Connector>(`/integrations/connectors/${connectorId}/install`, {
      config: data.config ?? {},
      credentials: data.credentials ?? {},
      oauthConnectionId: data.oauthConnectionId ?? null,
      syncIntervalMinutes: data.syncIntervalMinutes ?? 0,
    });
  }

  async configureConnector(
    connectorId: string,
    data: Partial<ConnectorInstallData>,
  ): Promise<Connector> {
    return put<Connector>(`/integrations/connectors/${connectorId}`, {
      config: data.config ?? {},
      credentials: data.credentials ?? {},
      oauthConnectionId: data.oauthConnectionId ?? null,
      syncIntervalMinutes: data.syncIntervalMinutes ?? 0,
    });
  }

  async uninstallConnector(connectorId: string): Promise<void> {
    await remove<void>(`/integrations/connectors/${connectorId}`);
  }

  /** Runs a synchronisation now and returns the resulting job. */
  async syncConnector(connectorId: string): Promise<SyncJob> {
    return post<SyncJob>(`/integrations/connectors/${connectorId}/sync`, {});
  }

  /** One live call to the vendor, without changing anything else. */
  async testConnector(connectorId: string): Promise<ConnectorTestResult> {
    return post<ConnectorTestResult>(`/integrations/connectors/${connectorId}/test`, {});
  }

  async setConnectorEnabled(connectorId: string, enabled: boolean): Promise<Connector> {
    return post<Connector>(`/integrations/connectors/${connectorId}/enable`, { enabled });
  }

  /* ==================================================== Marketplace */

  async marketplaceAssets(): Promise<MarketplaceResponse> {
    return get<MarketplaceResponse>('/integrations/marketplace');
  }

  async installedAssets(): Promise<InstalledAsset[]> {
    return (await get<InstalledAssetResponse>('/integrations/marketplace/installed'))
      .installations;
  }

  async installAsset(assetId: string): Promise<AssetInstallResult> {
    return post<AssetInstallResult>(`/integrations/marketplace/${assetId}/install`, {});
  }

  async uninstallAsset(assetId: string): Promise<AssetInstallResult> {
    return remove<AssetInstallResult>(`/integrations/marketplace/${assetId}`);
  }

  /** Reinstalls at the listing's current version. */
  async updateAsset(assetId: string): Promise<AssetInstallResult> {
    return post<AssetInstallResult>(`/integrations/marketplace/${assetId}/update`, {});
  }

  async rateAsset(assetId: string, rating: number, comment = ''): Promise<AssetRatingResult> {
    return post<AssetRatingResult>(`/integrations/marketplace/${assetId}/rate`, {
      rating,
      comment,
    });
  }

  /* ========================================================== OAuth */

  async oauthProviders(): Promise<OAuthProvider[]> {
    return (await get<OAuthProviderResponse>('/integrations/oauth/providers')).providers;
  }

  async oauthConnections(): Promise<OAuthConnection[]> {
    return (await get<OAuthConnectionResponse>('/integrations/oauth/connections')).connections;
  }

  /**
   * Starts an authorisation and returns the URL the browser must visit.
   *
   * Returning the URL rather than redirecting keeps the decision with the
   * caller: the hook opens it in a popup so the console stays where it was.
   */
  async connectOAuth(providerId: string, scopes: string[] = []): Promise<OAuthAuthorization> {
    return post<OAuthAuthorization>(`/integrations/oauth/${providerId}/connect`, { scopes });
  }

  async disconnectOAuth(connectionId: string): Promise<OAuthConnection> {
    return post<OAuthConnection>(`/integrations/oauth/${connectionId}/disconnect`, {});
  }

  async refreshOAuth(connectionId: string): Promise<OAuthConnection> {
    return post<OAuthConnection>(`/integrations/oauth/${connectionId}/refresh`, {});
  }

  /* ======================================================= Webhooks */

  async webhooks(): Promise<WebhookResponse> {
    return get<WebhookResponse>('/integrations/webhooks');
  }

  async createWebhook(webhook: Partial<WebhookFormData>): Promise<Webhook> {
    return post<Webhook>('/integrations/webhooks', webhook);
  }

  async updateWebhook(webhookId: string, webhook: Partial<WebhookFormData>): Promise<Webhook> {
    return put<Webhook>(`/integrations/webhooks/${webhookId}`, webhook);
  }

  async deleteWebhook(webhookId: string): Promise<void> {
    await remove<void>(`/integrations/webhooks/${webhookId}`);
  }

  /** A real delivery for an outgoing hook; the signing recipe for an incoming one. */
  async testWebhook(webhookId: string, event = 'integration.test'): Promise<WebhookTestResult> {
    return post<WebhookTestResult>(`/integrations/webhooks/${webhookId}/test`, { event });
  }

  /** Reveals the shared secret once. The request is audited server-side. */
  async webhookSecret(webhookId: string): Promise<{ webhookId: string; secret: string }> {
    return post<{ webhookId: string; secret: string }>(
      `/integrations/webhooks/${webhookId}/secret`,
      {},
    );
  }

  async webhookDeliveries(webhookId?: string, limit = 100): Promise<WebhookDelivery[]> {
    const path = webhookId
      ? `/integrations/webhooks/${webhookId}/deliveries`
      : '/integrations/webhooks/deliveries';
    return (await get<WebhookDeliveryResponse>(path, { limit })).deliveries;
  }

  /* ================================================ Synchronization */

  async syncJobs(): Promise<SyncJobResponse> {
    return get<SyncJobResponse>('/integrations/sync/jobs');
  }

  async syncJob(jobId: string): Promise<SyncJob> {
    return get<SyncJob>(`/integrations/sync/jobs/${jobId}`);
  }

  /** Synchronises every connector whose schedule has elapsed. */
  async runDueSyncs(): Promise<SyncJob[]> {
    return (await post<{ jobs: SyncJob[] }>('/integrations/sync/run-due', {})).jobs;
  }

  /* ====================================================== Monitoring */

  async health(): Promise<IntegrationHealth[]> {
    return (await get<IntegrationHealthResponse>('/integrations/health')).health;
  }

  /** Probes every integration now. Reads alone never go out to the network. */
  async evaluateHealth(): Promise<IntegrationHealth[]> {
    return (
      await post<{ evaluated: number; health: IntegrationHealth[] }>(
        '/integrations/health/evaluate',
        {},
      )
    ).health;
  }

  async quota(): Promise<IntegrationQuota[]> {
    return (await get<IntegrationQuotaResponse>('/integrations/quota')).quota;
  }

  /* =================================================== API Endpoints */

  async endpoints(): Promise<APIEndpoint[]> {
    return (await get<APIEndpointResponse>('/integrations/endpoints')).endpoints;
  }

  async createEndpoint(data: Partial<APIEndpointFormData>): Promise<APIEndpoint> {
    return post<APIEndpoint>('/integrations/endpoints', data);
  }

  async deleteEndpoint(endpointId: string): Promise<void> {
    await remove<void>(`/integrations/endpoints/${endpointId}`);
  }

  /** Invokes the endpoint server-side, so the stored credential never reaches the browser. */
  async callEndpoint(endpointId: string, body?: unknown): Promise<APIEndpointCallResult> {
    return post<APIEndpointCallResult>(`/integrations/endpoints/${endpointId}/call`, body ?? {});
  }
}

const integrationService = new IntegrationService();

export default integrationService;
export { integrationService };
