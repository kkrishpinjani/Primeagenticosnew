'use client';

/**
 * Central Integration Hub state (Sprint 7).
 *
 * The page and its six panels stay presentational; every fetch and mutation
 * lives here. It follows the shape `useAdmin` settled on in Sprint 6, for the
 * same three reasons:
 *
 * - **A failed sub-request degrades one panel, not the hub.** The initial load
 *   uses `allSettled`, so an unreachable MCP server or a connector endpoint
 *   returning 500 leaves the other panels working instead of blanking the page.
 * - **Mutations refresh only what they touched.** Re-running eight requests
 *   after installing one connector made the whole page flicker.
 * - **Errors are surfaced, never swallowed.** Each mutation rethrows after
 *   recording the message, so a dialog can stay open and show what went wrong.
 *
 * Two behaviours are specific to this sprint:
 *
 * - **`connectOAuth` opens a popup rather than navigating.** The provider
 *   redirects back to the platform's callback, which posts a message the hook
 *   listens for; the console never loses its place.
 * - **Health is read, not probed, on load.** `refreshHealth` is the explicit
 *   action that goes out to the network, because a page load that fired thirty
 *   outbound requests would be its own outage.
 */

import * as React from 'react';

import integrationService from '@/services/integration';
import type {
  APIEndpoint,
  APIEndpointCallResult,
  APIEndpointFormData,
  AssetInstallResult,
  Connector,
  ConnectorInstallData,
  ConnectorTestResult,
  InstalledAsset,
  IntegrationDashboard,
  IntegrationHealth,
  IntegrationQuota,
  MarketplaceAsset,
  MCPCapabilityResponse,
  MCPServer,
  MCPServerFormData,
  OAuthConnection,
  OAuthProvider,
  SyncJob,
  SyncStatistics,
  Webhook,
  WebhookDelivery,
  WebhookFormData,
  WebhookTestResult,
} from '@/types/integration';

function message(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/** Slices a mutation can invalidate. Keeps the refresh proportional to the change. */
type Slice =
  | 'dashboard'
  | 'mcp'
  | 'connectors'
  | 'marketplace'
  | 'oauth'
  | 'webhooks'
  | 'sync'
  | 'health'
  | 'endpoints';

export interface UseIntegrationResult {
  /* data */
  dashboard: IntegrationDashboard | null;
  mcpServers: MCPServer[];
  connectors: Connector[];
  marketplaceAssets: MarketplaceAsset[];
  marketplaceCounts: Record<string, number>;
  installedAssets: InstalledAsset[];
  oauthProviders: OAuthProvider[];
  oauthConnections: OAuthConnection[];
  webhooks: Webhook[];
  availableEvents: string[];
  deliveries: WebhookDelivery[];
  syncJobs: SyncJob[];
  syncStatistics: SyncStatistics | null;
  health: IntegrationHealth[];
  quota: IntegrationQuota[];
  endpoints: APIEndpoint[];

  /* status */
  loading: boolean;
  saving: boolean;
  probing: boolean;
  error: string | null;
  /** Panels whose own request failed while the rest of the hub loaded. */
  degraded: string[];

  /* actions */
  refresh: () => Promise<void>;
  /** Goes out to the network and re-probes every integration. */
  refreshHealth: () => Promise<void>;

  registerMCPServer: (server: Partial<MCPServerFormData>) => Promise<void>;
  updateMCPServer: (serverId: string, server: Partial<MCPServerFormData>) => Promise<void>;
  deleteMCPServer: (serverId: string) => Promise<void>;
  startMCPServer: (serverId: string) => Promise<void>;
  stopMCPServer: (serverId: string) => Promise<void>;
  restartMCPServer: (serverId: string) => Promise<void>;
  inspectMCPServer: (serverId: string) => Promise<MCPCapabilityResponse>;

  installConnector: (
    connectorId: string,
    data?: Partial<ConnectorInstallData>,
  ) => Promise<void>;
  configureConnector: (
    connectorId: string,
    data: Partial<ConnectorInstallData>,
  ) => Promise<void>;
  uninstallConnector: (connectorId: string) => Promise<void>;
  syncConnector: (connectorId: string) => Promise<void>;
  testConnector: (connectorId: string) => Promise<ConnectorTestResult>;
  setConnectorEnabled: (connectorId: string, enabled: boolean) => Promise<void>;

  installAsset: (assetId: string) => Promise<AssetInstallResult>;
  uninstallAsset: (assetId: string) => Promise<AssetInstallResult>;
  updateAsset: (assetId: string) => Promise<AssetInstallResult>;
  rateAsset: (assetId: string, rating: number, comment?: string) => Promise<void>;

  connectOAuth: (providerId: string) => Promise<void>;
  disconnectOAuth: (connectionId: string) => Promise<void>;
  refreshOAuthToken: (connectionId: string) => Promise<void>;

  createWebhook: (webhook: Partial<WebhookFormData>) => Promise<void>;
  updateWebhook: (webhookId: string, webhook: Partial<WebhookFormData>) => Promise<void>;
  deleteWebhook: (webhookId: string) => Promise<void>;
  testWebhook: (webhookId: string) => Promise<WebhookTestResult>;
  revealWebhookSecret: (webhookId: string) => Promise<string>;

  createEndpoint: (endpoint: Partial<APIEndpointFormData>) => Promise<void>;
  deleteEndpoint: (endpointId: string) => Promise<void>;
  callEndpoint: (endpointId: string, body?: unknown) => Promise<APIEndpointCallResult>;

  runDueSyncs: () => Promise<void>;
}

export function useIntegration(): UseIntegrationResult {
  const [dashboard, setDashboard] = React.useState<IntegrationDashboard | null>(null);
  const [mcpServers, setMCPServers] = React.useState<MCPServer[]>([]);
  const [connectors, setConnectors] = React.useState<Connector[]>([]);
  const [marketplaceAssets, setMarketplaceAssets] = React.useState<MarketplaceAsset[]>([]);
  const [marketplaceCounts, setMarketplaceCounts] = React.useState<Record<string, number>>({});
  const [installedAssets, setInstalledAssets] = React.useState<InstalledAsset[]>([]);
  const [oauthProviders, setOAuthProviders] = React.useState<OAuthProvider[]>([]);
  const [oauthConnections, setOAuthConnections] = React.useState<OAuthConnection[]>([]);
  const [webhooks, setWebhooks] = React.useState<Webhook[]>([]);
  const [availableEvents, setAvailableEvents] = React.useState<string[]>([]);
  const [deliveries, setDeliveries] = React.useState<WebhookDelivery[]>([]);
  const [syncJobs, setSyncJobs] = React.useState<SyncJob[]>([]);
  const [syncStatistics, setSyncStatistics] = React.useState<SyncStatistics | null>(null);
  const [health, setHealth] = React.useState<IntegrationHealth[]>([]);
  const [quota, setQuota] = React.useState<IntegrationQuota[]>([]);
  const [endpoints, setEndpoints] = React.useState<APIEndpoint[]>([]);

  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [probing, setProbing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [degraded, setDegraded] = React.useState<string[]>([]);

  /* ------------------------------------------------------------- loading */

  const refresh = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    const results = await Promise.allSettled([
      integrationService.dashboard(),
      integrationService.mcpServers(),
      integrationService.connectors(),
      integrationService.marketplaceAssets(),
      integrationService.installedAssets(),
      integrationService.oauthProviders(),
      integrationService.oauthConnections(),
      integrationService.webhooks(),
      integrationService.webhookDeliveries(),
      integrationService.syncJobs(),
      integrationService.health(),
      integrationService.quota(),
      integrationService.endpoints(),
    ]);

    const labels = [
      'Dashboard', 'MCP servers', 'Connectors', 'Marketplace', 'Installed assets',
      'OAuth providers', 'OAuth connections', 'Webhooks', 'Deliveries', 'Sync jobs',
      'Health', 'Quota', 'API endpoints',
    ];
    const setters: Array<(value: never) => void> = [
      setDashboard as never,
      setMCPServers as never,
      setConnectors as never,
      // Marketplace and webhooks answer with an envelope carrying the filter
      // options alongside the rows.
      ((value: { assets: MarketplaceAsset[]; counts: Record<string, number> }) => {
        setMarketplaceAssets(value.assets);
        setMarketplaceCounts(value.counts ?? {});
      }) as never,
      setInstalledAssets as never,
      setOAuthProviders as never,
      setOAuthConnections as never,
      ((value: { webhooks: Webhook[]; availableEvents: string[] }) => {
        setWebhooks(value.webhooks);
        setAvailableEvents(value.availableEvents ?? []);
      }) as never,
      setDeliveries as never,
      ((value: { jobs: SyncJob[]; statistics: SyncStatistics }) => {
        setSyncJobs(value.jobs);
        setSyncStatistics(value.statistics ?? null);
      }) as never,
      setHealth as never,
      setQuota as never,
      setEndpoints as never,
    ];

    const failures: string[] = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        setters[index](result.value as never);
      } else {
        failures.push(labels[index]);
      }
    });

    setDegraded(failures);
    // Only a wholesale failure is a page-level error: if nothing loaded the
    // backend is unreachable, and a per-panel notice would be misleading.
    if (failures.length === results.length) {
      setError(
        message(
          (results[0] as PromiseRejectedResult).reason,
          'Unable to load integration data.',
        ),
      );
    }
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Re-reads only the slices a mutation can have changed. */
  const refreshSlice = React.useCallback(async (slices: Slice[]) => {
    const jobs: Promise<unknown>[] = [];

    if (slices.includes('mcp')) {
      jobs.push(integrationService.mcpServers().then(setMCPServers));
    }
    if (slices.includes('connectors')) {
      jobs.push(integrationService.connectors().then(setConnectors));
    }
    if (slices.includes('marketplace')) {
      jobs.push(
        integrationService.marketplaceAssets().then((res) => {
          setMarketplaceAssets(res.assets);
          setMarketplaceCounts(res.counts ?? {});
        }),
      );
      jobs.push(integrationService.installedAssets().then(setInstalledAssets));
    }
    if (slices.includes('oauth')) {
      jobs.push(integrationService.oauthProviders().then(setOAuthProviders));
      jobs.push(integrationService.oauthConnections().then(setOAuthConnections));
    }
    if (slices.includes('webhooks')) {
      jobs.push(
        integrationService.webhooks().then((res) => {
          setWebhooks(res.webhooks);
          setAvailableEvents(res.availableEvents ?? []);
        }),
      );
      jobs.push(integrationService.webhookDeliveries().then(setDeliveries));
    }
    if (slices.includes('sync')) {
      jobs.push(
        integrationService.syncJobs().then((res) => {
          setSyncJobs(res.jobs);
          setSyncStatistics(res.statistics ?? null);
        }),
      );
      jobs.push(integrationService.quota().then(setQuota));
    }
    if (slices.includes('health')) {
      jobs.push(integrationService.health().then(setHealth));
    }
    if (slices.includes('endpoints')) {
      jobs.push(integrationService.endpoints().then(setEndpoints));
    }
    // The headline counters move with almost any change.
    jobs.push(integrationService.dashboard().then(setDashboard));

    await Promise.allSettled(jobs);
  }, []);

  /**
   * Runs a mutation with the saving flag set, refreshes what it touched, and
   * rethrows so the caller can keep its dialog open on failure.
   */
  const mutate = React.useCallback(
    async <T,>(run: () => Promise<T>, slices: Slice[], fallback: string): Promise<T> => {
      setSaving(true);
      setError(null);
      try {
        const result = await run();
        await refreshSlice(slices);
        return result;
      } catch (err) {
        setError(message(err, fallback));
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [refreshSlice],
  );

  const refreshHealth = React.useCallback(async () => {
    setProbing(true);
    setError(null);
    try {
      setHealth(await integrationService.evaluateHealth());
      setDashboard(await integrationService.dashboard());
      setConnectors(await integrationService.connectors());
      setMCPServers(await integrationService.mcpServers());
    } catch (err) {
      setError(message(err, 'Could not probe the integrations.'));
    } finally {
      setProbing(false);
    }
  }, []);

  /* --------------------------------------------------------- MCP servers */

  const registerMCPServer = React.useCallback(
    async (server: Partial<MCPServerFormData>) => {
      await mutate(
        () => integrationService.registerMCPServer(server),
        ['mcp'],
        'Could not register the MCP server.',
      );
    },
    [mutate],
  );

  const updateMCPServer = React.useCallback(
    async (serverId: string, server: Partial<MCPServerFormData>) => {
      await mutate(
        () => integrationService.updateMCPServer(serverId, server),
        ['mcp'],
        'Could not update the MCP server.',
      );
    },
    [mutate],
  );

  const deleteMCPServer = React.useCallback(
    async (serverId: string) => {
      await mutate(
        () => integrationService.deleteMCPServer(serverId),
        ['mcp', 'health'],
        'Could not remove the MCP server.',
      );
    },
    [mutate],
  );

  const startMCPServer = React.useCallback(
    async (serverId: string) => {
      await mutate(
        () => integrationService.startMCPServer(serverId),
        ['mcp', 'health'],
        'The server could not be started.',
      );
    },
    [mutate],
  );

  const stopMCPServer = React.useCallback(
    async (serverId: string) => {
      await mutate(
        () => integrationService.stopMCPServer(serverId),
        ['mcp', 'health'],
        'The server could not be stopped.',
      );
    },
    [mutate],
  );

  const restartMCPServer = React.useCallback(
    async (serverId: string) => {
      await mutate(
        () => integrationService.restartMCPServer(serverId),
        ['mcp', 'health'],
        'The server could not be restarted.',
      );
    },
    [mutate],
  );

  const inspectMCPServer = React.useCallback(
    (serverId: string) => integrationService.mcpCapabilities(serverId),
    [],
  );

  /* ---------------------------------------------------------- connectors */

  const installConnector = React.useCallback(
    async (connectorId: string, data: Partial<ConnectorInstallData> = {}) => {
      await mutate(
        () => integrationService.installConnector(connectorId, data),
        ['connectors', 'health'],
        'Could not install the connector.',
      );
    },
    [mutate],
  );

  const configureConnector = React.useCallback(
    async (connectorId: string, data: Partial<ConnectorInstallData>) => {
      await mutate(
        () => integrationService.configureConnector(connectorId, data),
        ['connectors', 'health'],
        'Could not save the connector settings.',
      );
    },
    [mutate],
  );

  const uninstallConnector = React.useCallback(
    async (connectorId: string) => {
      await mutate(
        () => integrationService.uninstallConnector(connectorId),
        ['connectors', 'health', 'sync'],
        'Could not remove the connector.',
      );
    },
    [mutate],
  );

  const syncConnector = React.useCallback(
    async (connectorId: string) => {
      await mutate(
        () => integrationService.syncConnector(connectorId),
        ['connectors', 'sync', 'health'],
        'The synchronisation did not complete.',
      );
    },
    [mutate],
  );

  const testConnector = React.useCallback(
    (connectorId: string) =>
      mutate(
        () => integrationService.testConnector(connectorId),
        ['connectors'],
        'The connection test could not run.',
      ),
    [mutate],
  );

  const setConnectorEnabled = React.useCallback(
    async (connectorId: string, enabled: boolean) => {
      await mutate(
        () => integrationService.setConnectorEnabled(connectorId, enabled),
        ['connectors', 'health'],
        'Could not change the connector state.',
      );
    },
    [mutate],
  );

  /* --------------------------------------------------------- marketplace */

  const installAsset = React.useCallback(
    (assetId: string) =>
      mutate(
        () => integrationService.installAsset(assetId),
        ['marketplace'],
        'Could not install the asset.',
      ),
    [mutate],
  );

  const uninstallAsset = React.useCallback(
    (assetId: string) =>
      mutate(
        () => integrationService.uninstallAsset(assetId),
        ['marketplace'],
        'Could not remove the asset.',
      ),
    [mutate],
  );

  const updateAsset = React.useCallback(
    (assetId: string) =>
      mutate(
        () => integrationService.updateAsset(assetId),
        ['marketplace'],
        'Could not update the asset.',
      ),
    [mutate],
  );

  const rateAsset = React.useCallback(
    async (assetId: string, rating: number, comment = '') => {
      await mutate(
        () => integrationService.rateAsset(assetId, rating, comment),
        ['marketplace'],
        'Could not save your rating.',
      );
    },
    [mutate],
  );

  /* ---------------------------------------------------------------- OAuth */

  /**
   * Opens the provider's consent screen in a popup and waits for the callback.
   *
   * The callback page posts back to `window.opener`; a `storage`- or
   * timer-based handshake would be less precise, and navigating the whole tab
   * away would lose whatever the operator was in the middle of.
   */
  const connectOAuth = React.useCallback(
    async (providerId: string) => {
      setSaving(true);
      setError(null);
      try {
        const authorization = await integrationService.connectOAuth(providerId);

        const popup = window.open(
          authorization.authorizationUrl,
          'primeagenticos-oauth',
          'width=620,height=760,menubar=no,toolbar=no',
        );
        if (!popup) {
          throw new Error(
            'The sign-in window was blocked. Allow pop-ups for this site and try again.',
          );
        }

        await new Promise<void>((resolve) => {
          const onMessage = (event: MessageEvent) => {
            if (event.data?.source !== 'primeagenticos-oauth') return;
            window.removeEventListener('message', onMessage);
            window.clearInterval(poll);
            resolve();
          };
          window.addEventListener('message', onMessage);

          // A user who closes the window without granting consent still has to
          // release the await, or the button stays busy for ever.
          const poll = window.setInterval(() => {
            if (popup.closed) {
              window.removeEventListener('message', onMessage);
              window.clearInterval(poll);
              resolve();
            }
          }, 700);
        });

        await refreshSlice(['oauth']);
      } catch (err) {
        setError(message(err, 'Could not start the authorisation.'));
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [refreshSlice],
  );

  const disconnectOAuth = React.useCallback(
    async (connectionId: string) => {
      await mutate(
        () => integrationService.disconnectOAuth(connectionId),
        ['oauth', 'connectors', 'health'],
        'Could not disconnect that account.',
      );
    },
    [mutate],
  );

  const refreshOAuthToken = React.useCallback(
    async (connectionId: string) => {
      await mutate(
        () => integrationService.refreshOAuth(connectionId),
        ['oauth', 'health'],
        'Could not refresh the token.',
      );
    },
    [mutate],
  );

  /* ------------------------------------------------------------- webhooks */

  const createWebhook = React.useCallback(
    async (webhook: Partial<WebhookFormData>) => {
      await mutate(
        () => integrationService.createWebhook(webhook),
        ['webhooks'],
        'Could not create the webhook.',
      );
    },
    [mutate],
  );

  const updateWebhook = React.useCallback(
    async (webhookId: string, webhook: Partial<WebhookFormData>) => {
      await mutate(
        () => integrationService.updateWebhook(webhookId, webhook),
        ['webhooks'],
        'Could not update the webhook.',
      );
    },
    [mutate],
  );

  const deleteWebhook = React.useCallback(
    async (webhookId: string) => {
      await mutate(
        () => integrationService.deleteWebhook(webhookId),
        ['webhooks', 'health'],
        'Could not delete the webhook.',
      );
    },
    [mutate],
  );

  const testWebhook = React.useCallback(
    (webhookId: string) =>
      mutate(
        () => integrationService.testWebhook(webhookId),
        ['webhooks', 'health'],
        'The test delivery could not be sent.',
      ),
    [mutate],
  );

  const revealWebhookSecret = React.useCallback(async (webhookId: string) => {
    const result = await integrationService.webhookSecret(webhookId);
    return result.secret;
  }, []);

  /* --------------------------------------------------------- API gateway */

  const createEndpoint = React.useCallback(
    async (endpoint: Partial<APIEndpointFormData>) => {
      await mutate(
        () => integrationService.createEndpoint(endpoint),
        ['endpoints'],
        'Could not register the endpoint.',
      );
    },
    [mutate],
  );

  const deleteEndpoint = React.useCallback(
    async (endpointId: string) => {
      await mutate(
        () => integrationService.deleteEndpoint(endpointId),
        ['endpoints'],
        'Could not remove the endpoint.',
      );
    },
    [mutate],
  );

  /**
   * Invokes the endpoint and refreshes the list so the call counter moves.
   *
   * A non-2xx answer is a *result*, not a failure of the gateway, so it is
   * returned rather than thrown — the panel renders the status code either way.
   */
  const callEndpoint = React.useCallback(
    (endpointId: string, body?: unknown) =>
      mutate(
        () => integrationService.callEndpoint(endpointId, body),
        ['endpoints'],
        'The endpoint could not be called.',
      ),
    [mutate],
  );

  const runDueSyncs = React.useCallback(async () => {
    await mutate(
      () => integrationService.runDueSyncs(),
      ['sync', 'connectors', 'health'],
      'The scheduled synchronisation did not run.',
    );
  }, [mutate]);

  return {
    dashboard,
    mcpServers,
    connectors,
    marketplaceAssets,
    marketplaceCounts,
    installedAssets,
    oauthProviders,
    oauthConnections,
    webhooks,
    availableEvents,
    deliveries,
    syncJobs,
    syncStatistics,
    health,
    quota,
    endpoints,
    loading,
    saving,
    probing,
    error,
    degraded,
    refresh,
    refreshHealth,
    registerMCPServer,
    updateMCPServer,
    deleteMCPServer,
    startMCPServer,
    stopMCPServer,
    restartMCPServer,
    inspectMCPServer,
    installConnector,
    configureConnector,
    uninstallConnector,
    syncConnector,
    testConnector,
    setConnectorEnabled,
    installAsset,
    uninstallAsset,
    updateAsset,
    rateAsset,
    connectOAuth,
    disconnectOAuth,
    refreshOAuthToken,
    createWebhook,
    updateWebhook,
    deleteWebhook,
    testWebhook,
    revealWebhookSecret,
    createEndpoint,
    deleteEndpoint,
    callEndpoint,
    runDueSyncs,
  };
}

export default useIntegration;
