'use client';

/**
 * Integration Hub (Sprint 7).
 *
 * Thin by design: `useIntegration` owns every fetch and mutation, and each of
 * the six panels is a self-contained component. The page composes them into
 * tabs rather than one long scroll — six datasets stacked vertically made the
 * console unusable on anything narrower than a desktop, which is the same
 * conclusion the Sprint 6 Administration Center reached.
 *
 * The Overview tab leads with the monitor because the first question an
 * operator arrives with is "is anything broken", not "what could I install".
 */

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  Chip,
  Divider,
  Grid,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import ApiIcon from '@mui/icons-material/Api';
import ExtensionIcon from '@mui/icons-material/Extension';
import HubIcon from '@mui/icons-material/Hub';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import RefreshIcon from '@mui/icons-material/Refresh';
import StorefrontIcon from '@mui/icons-material/Storefront';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import WebhookIcon from '@mui/icons-material/Webhook';
import { motion } from 'framer-motion';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import APIGateway from '@/components/integrations/APIGateway';
import ConnectorCatalog from '@/components/integrations/ConnectorCatalog';
import IntegrationMonitor from '@/components/integrations/IntegrationMonitor';
import Marketplace from '@/components/integrations/Marketplace';
import MCPServerManager from '@/components/integrations/MCPServerManager';
import OAuthConnections from '@/components/integrations/OAuthConnections';
import WebhookManager from '@/components/integrations/WebhookManager';
import AppShell from '@/components/layout/AppShell';
import { useIntegration } from '@/hooks/useIntegration';

type TabKey =
  | 'overview'
  | 'mcp'
  | 'connectors'
  | 'marketplace'
  | 'oauth'
  | 'webhooks'
  | 'gateway';

function SummaryCard({
  label,
  value,
  sub,
  icon: Icon,
  tone,
  index,
  loading,
  onClick,
}: {
  label: string;
  value: number;
  sub: string;
  icon: typeof HubIcon;
  tone: 'primary' | 'success' | 'warning' | 'error' | 'info' | 'secondary';
  index: number;
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <Card
      component={motion.div}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
      onClick={onClick}
      sx={(t) => ({
        p: 2,
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        cursor: 'pointer',
        transition: 'border-color 160ms ease',
        border: 1,
        borderColor: t.vars.palette.divider,
        '&:hover': { borderColor: t.vars.palette[tone].main },
      })}
    >
      <Box
        sx={(t) => ({
          position: 'absolute',
          inset: '0 0 auto 0',
          height: 3,
          background: `linear-gradient(90deg, rgba(${t.vars.palette[tone].mainChannel} / 1), rgba(${t.vars.palette[tone].mainChannel} / 0))`,
        })}
      />
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
          {label}
        </Typography>
        <Box
          sx={(t) => ({
            width: 32,
            height: 32,
            borderRadius: 1.5,
            display: 'grid',
            placeItems: 'center',
            color: t.vars.palette[tone].main,
            bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.1)`,
          })}
        >
          <Icon sx={{ fontSize: 18 }} />
        </Box>
      </Stack>
      {loading ? (
        <Skeleton variant="text" width={60} height={40} sx={{ mt: 0.5 }} />
      ) : (
        <Typography variant="h4" sx={{ fontWeight: 750, mt: 0.5, letterSpacing: '-0.02em' }}>
          {value}
        </Typography>
      )}
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        {sub}
      </Typography>
    </Card>
  );
}

function IntegrationContent() {
  const integration = useIntegration();
  const [tab, setTab] = React.useState<TabKey>('overview');

  const {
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
  } = integration;

  // Only a total failure blanks the page; a single failed panel is reported
  // inline so the rest of the hub stays usable.
  if (error && !loading && degraded.length > 0 && dashboard === null && connectors.length === 0) {
    return (
      <Card>
        <Box sx={{ p: 2 }}>
          <ErrorState description={error} onRetry={() => void refresh()} />
        </Box>
      </Card>
    );
  }

  const criticalCount = health.filter((h) => h.status === 'Critical').length;

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Integration Hub"
        subtitle="MCP servers, enterprise connectors, marketplace assets, OAuth accounts and webhooks"
        actions={
          <Stack direction="row" spacing={1.5} alignItems="center">
            {criticalCount > 0 && (
              <Tooltip title="Integrations whose last probes failed">
                <Chip
                  size="small"
                  color="error"
                  variant="outlined"
                  label={`${criticalCount} critical`}
                />
              </Tooltip>
            )}
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              disabled={loading || saving}
              onClick={() => void refresh()}
            >
              Refresh
            </Button>
          </Stack>
        }
      />

      {error && degraded.length === 0 && <Alert severity="error">{error}</Alert>}

      {degraded.length > 0 && (
        <Alert severity="warning">
          <AlertTitle>Some panels could not load</AlertTitle>
          {degraded.join(', ')} did not respond. Everything else on this page is current — use
          Refresh to try again.
        </Alert>
      )}

      {/* Summary — each card is also the shortcut to its tab. */}
      <Grid container spacing={2}>
        {[
          {
            label: 'MCP servers',
            value: dashboard?.activeMCPServers ?? 0,
            sub: `${dashboard?.totalMCPServers ?? 0} registered`,
            icon: HubIcon,
            tone: 'primary' as const,
            to: 'mcp' as TabKey,
          },
          {
            label: 'Connectors',
            value: dashboard?.installedConnectors ?? 0,
            sub: `${dashboard?.availableConnectors ?? 0} available`,
            icon: ExtensionIcon,
            tone: 'success' as const,
            to: 'connectors' as TabKey,
          },
          {
            label: 'Marketplace assets',
            value: dashboard?.marketplaceAssets ?? 0,
            sub: `${dashboard?.installedAssets ?? 0} installed`,
            icon: StorefrontIcon,
            tone: 'warning' as const,
            to: 'marketplace' as TabKey,
          },
          {
            label: 'OAuth accounts',
            value: dashboard?.connectedProviders ?? 0,
            sub: `${dashboard?.expiringTokens ?? 0} token(s) expiring`,
            icon: VerifiedUserIcon,
            tone: 'info' as const,
            to: 'oauth' as TabKey,
          },
          {
            label: 'Webhooks',
            value: dashboard?.webhooks ?? 0,
            sub: `${dashboard?.activeWebhooks ?? 0} active · ${dashboard?.webhookFailures24h ?? 0} failed (24h)`,
            icon: WebhookIcon,
            tone: 'secondary' as const,
            to: 'webhooks' as TabKey,
          },
          {
            label: 'Sync jobs',
            value: dashboard?.runningSyncJobs ?? 0,
            sub: `${dashboard?.failedSyncJobs ?? 0} failed`,
            icon: MonitorHeartIcon,
            tone: 'error' as const,
            to: 'overview' as TabKey,
          },
        ].map((card, index) => (
          <Grid key={card.label} size={{ xs: 6, sm: 4, lg: 2 }}>
            <SummaryCard
              label={card.label}
              value={card.value}
              sub={card.sub}
              icon={card.icon}
              tone={card.tone}
              index={index}
              loading={loading}
              onClick={() => setTab(card.to)}
            />
          </Grid>
        ))}
      </Grid>

      <Card>
        <Tabs
          value={tab}
          onChange={(_, value) => setTab(value)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ px: 1 }}
        >
          <Tab
            value="overview"
            icon={<MonitorHeartIcon />}
            iconPosition="start"
            label="Overview"
          />
          <Tab value="mcp" icon={<HubIcon />} iconPosition="start" label="MCP servers" />
          <Tab
            value="connectors"
            icon={<ExtensionIcon />}
            iconPosition="start"
            label="Connectors"
          />
          <Tab
            value="marketplace"
            icon={<StorefrontIcon />}
            iconPosition="start"
            label="Marketplace"
          />
          <Tab value="oauth" icon={<VerifiedUserIcon />} iconPosition="start" label="OAuth" />
          <Tab value="webhooks" icon={<WebhookIcon />} iconPosition="start" label="Webhooks" />
          <Tab value="gateway" icon={<ApiIcon />} iconPosition="start" label="API gateway" />
        </Tabs>
        <Divider />

        <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
          {tab === 'overview' && (
            <IntegrationMonitor
              dashboard={dashboard}
              health={health}
              syncJobs={syncJobs}
              syncStatistics={syncStatistics}
              quota={quota}
              loading={loading}
              probing={probing}
              onProbe={integration.refreshHealth}
              onRunDueSyncs={integration.runDueSyncs}
            />
          )}

          {tab === 'mcp' && (
            <MCPServerManager
              servers={mcpServers}
              loading={loading}
              saving={saving}
              onRegister={integration.registerMCPServer}
              onUpdate={integration.updateMCPServer}
              onDelete={integration.deleteMCPServer}
              onStart={integration.startMCPServer}
              onStop={integration.stopMCPServer}
              onRestart={integration.restartMCPServer}
              onInspect={integration.inspectMCPServer}
            />
          )}

          {tab === 'connectors' && (
            <ConnectorCatalog
              connectors={connectors}
              oauthConnections={oauthConnections}
              loading={loading}
              saving={saving}
              onInstall={integration.installConnector}
              onConfigure={integration.configureConnector}
              onUninstall={integration.uninstallConnector}
              onSync={integration.syncConnector}
              onTest={integration.testConnector}
              onSetEnabled={integration.setConnectorEnabled}
            />
          )}

          {tab === 'marketplace' && (
            <Marketplace
              assets={marketplaceAssets}
              counts={marketplaceCounts}
              installedAssets={installedAssets}
              loading={loading}
              saving={saving}
              onInstall={integration.installAsset}
              onUninstall={integration.uninstallAsset}
              onUpdate={integration.updateAsset}
              onRate={integration.rateAsset}
            />
          )}

          {tab === 'oauth' && (
            <OAuthConnections
              providers={oauthProviders}
              connections={oauthConnections}
              loading={loading}
              onConnect={integration.connectOAuth}
              onDisconnect={integration.disconnectOAuth}
              onRefresh={integration.refreshOAuthToken}
            />
          )}

          {tab === 'webhooks' && (
            <WebhookManager
              webhooks={webhooks}
              deliveries={deliveries}
              availableEvents={availableEvents}
              loading={loading}
              saving={saving}
              onCreate={integration.createWebhook}
              onUpdate={integration.updateWebhook}
              onDelete={integration.deleteWebhook}
              onTest={integration.testWebhook}
              onRevealSecret={integration.revealWebhookSecret}
            />
          )}

          {tab === 'gateway' && (
            <APIGateway
              endpoints={endpoints}
              connectors={connectors}
              loading={loading}
              saving={saving}
              onCreate={integration.createEndpoint}
              onDelete={integration.deleteEndpoint}
              onCall={integration.callEndpoint}
            />
          )}
        </Box>
      </Card>
    </Stack>
  );
}

export default function IntegrationsPage() {
  return (
    <AppShell>
      <IntegrationContent />
    </AppShell>
  );
}
