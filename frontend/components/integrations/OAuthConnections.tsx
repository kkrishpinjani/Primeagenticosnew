'use client';

/**
 * OAuth provider management (Sprint 7, file 9/10).
 *
 * Connect, disconnect, refresh a token, inspect the granted scopes and track
 * expiry across the ten providers the brief names.
 *
 * Two states this component refuses to blur:
 *
 * - **Unconfigured is not disconnected.** A provider with no client credentials
 *   in this deployment cannot start a flow at all, so its card says exactly
 *   which environment variables to set rather than offering a Connect button
 *   that would fail at the provider.
 * - **Expired is not connected.** A connection whose access token has elapsed
 *   is shown as expired, with Refresh offered when a refresh token is held and
 *   a reconnect prompt when it is not.
 */

import * as React from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  LinearProgress,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import LinkIcon from '@mui/icons-material/Link';
import LinkOffIcon from '@mui/icons-material/LinkOff';
import LockIcon from '@mui/icons-material/LockOutlined';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { formatExact, formatWhen } from '@/components/integrations/shared';
import type { OAuthConnection, OAuthProvider } from '@/types/integration';

/** Providers are shown grouped, in the order the brief lists them. */
const PROVIDER_ORDER = [
  'google',
  'microsoft',
  'github',
  'gitlab',
  'slack',
  'atlassian',
  'salesforce',
  'dropbox',
  'box',
  'notion',
];

interface OAuthConnectionsProps {
  providers: OAuthProvider[];
  connections: OAuthConnection[];
  loading: boolean;
  onConnect: (providerId: string) => Promise<void>;
  onDisconnect: (connectionId: string) => Promise<void>;
  onRefresh: (connectionId: string) => Promise<void>;
}

/** How much of the token's life remains, as a bar. */
function TokenLife({ connection }: { connection: OAuthConnection }) {
  if (connection.expiresInSeconds === null) {
    return (
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        Token does not expire
      </Typography>
    );
  }

  const remaining = connection.expiresInSeconds;
  // Against a nominal one-hour token: enough to make "nearly out" obvious
  // without claiming to know the provider's actual issuance window.
  const percent = Math.max(0, Math.min(100, (remaining / 3600) * 100));
  const tone = remaining <= 0 ? 'error' : remaining < 600 ? 'warning' : 'success';

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Access token
        </Typography>
        <Tooltip title={formatExact(connection.expiresAt)}>
          <Typography variant="caption" sx={{ color: `${tone}.main`, fontWeight: 600 }}>
            {remaining <= 0
              ? 'expired'
              : remaining < 3600
                ? `${Math.max(1, Math.floor(remaining / 60))} min left`
                : `${Math.floor(remaining / 3600)} h left`}
          </Typography>
        </Tooltip>
      </Stack>
      <LinearProgress
        variant="determinate"
        value={percent}
        color={tone}
        sx={{ height: 5, borderRadius: 3 }}
      />
    </Box>
  );
}

function ProviderCard({
  provider,
  connection,
  busy,
  onConnect,
  onDisconnect,
  onRefresh,
}: {
  provider: OAuthProvider;
  connection?: OAuthConnection;
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onRefresh: () => void;
}) {
  const connected = Boolean(connection?.connected);

  return (
    <Box
      sx={(t) => ({
        p: 2,
        height: '100%',
        borderRadius: 2,
        border: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        borderColor: connected
          ? `rgba(${t.vars.palette.success.mainChannel} / 0.35)`
          : t.vars.palette.divider,
        bgcolor: connected
          ? `rgba(${t.vars.palette.success.mainChannel} / 0.04)`
          : 'transparent',
        opacity: provider.configured ? 1 : 0.78,
      })}
    >
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Avatar
          sx={(t) => ({
            width: 38,
            height: 38,
            fontSize: '0.95rem',
            fontWeight: 700,
            color: t.vars.palette.primary.main,
            bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.12)`,
          })}
        >
          {provider.name.slice(0, 2).toUpperCase()}
        </Avatar>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>
            {provider.name}
          </Typography>
          <Stack direction="row" spacing={0.5} alignItems="center">
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              {provider.category}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              ·
            </Typography>
            <Tooltip
              title={
                provider.supportsPKCE
                  ? 'Proof Key for Code Exchange is used on this flow'
                  : 'Standard OAuth 2.0 authorization code flow'
              }
            >
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                {provider.supportsPKCE ? 'PKCE' : 'OAuth 2.0'}
              </Typography>
            </Tooltip>
          </Stack>
        </Box>
        {connected && <VerifiedUserIcon sx={{ fontSize: 18, color: 'success.main' }} />}
      </Stack>

      <Divider />

      {!provider.configured ? (
        <Stack spacing={1} sx={{ flex: 1 }}>
          <Stack direction="row" spacing={0.75} alignItems="center">
            <LockIcon sx={{ fontSize: 15, color: 'text.disabled' }} />
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
              Not configured
            </Typography>
          </Stack>
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            {provider.configHint}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <Button size="small" variant="outlined" disabled fullWidth>
            Connect
          </Button>
        </Stack>
      ) : connection ? (
        <Stack spacing={1.25} sx={{ flex: 1 }}>
          <Box>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Account
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 650 }} noWrap>
              {connection.accountName || '—'}
            </Typography>
          </Box>

          <Box>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 0.5 }}>
              Granted scopes
            </Typography>
            {connection.scopes.length === 0 ? (
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                The provider returned no scope list.
              </Typography>
            ) : (
              <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                {connection.scopes.slice(0, 5).map((scope) => (
                  <Chip
                    key={scope}
                    size="small"
                    variant="outlined"
                    label={scope}
                    sx={{ height: 19, fontSize: '0.6875rem' }}
                  />
                ))}
                {connection.scopes.length > 5 && (
                  <Tooltip title={connection.scopes.slice(5).join(', ')}>
                    <Chip
                      size="small"
                      label={`+${connection.scopes.length - 5}`}
                      sx={{ height: 19, fontSize: '0.6875rem' }}
                    />
                  </Tooltip>
                )}
              </Stack>
            )}
          </Box>

          <TokenLife connection={connection} />

          <Tooltip title={formatExact(connection.connectedAt)}>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              Connected {formatWhen(connection.connectedAt)}
              {connection.lastRefreshedAt &&
                ` · refreshed ${formatWhen(connection.lastRefreshedAt)}`}
            </Typography>
          </Tooltip>

          {connection.expired && !connection.refreshable && (
            <Alert severity="warning" sx={{ py: 0, px: 1 }}>
              <Typography variant="caption">
                Expired with no refresh token — reconnect the account.
              </Typography>
            </Alert>
          )}
          {connection.lastError && (
            <Alert severity="error" sx={{ py: 0, px: 1 }}>
              <Typography variant="caption">{connection.lastError}</Typography>
            </Alert>
          )}

          <Box sx={{ flex: 1 }} />

          <Stack direction="row" spacing={0.75}>
            {busy ? (
              <CircularProgress size={18} sx={{ mx: 'auto', my: 0.75 }} />
            ) : (
              <>
                {connection.refreshable && (
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<AutorenewIcon />}
                    onClick={onRefresh}
                    sx={{ flex: 1 }}
                  >
                    Refresh
                  </Button>
                )}
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  startIcon={<LinkOffIcon />}
                  onClick={onDisconnect}
                  sx={{ flex: 1 }}
                >
                  Disconnect
                </Button>
              </>
            )}
          </Stack>
        </Stack>
      ) : (
        <Stack spacing={1} sx={{ flex: 1 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            No account connected.
          </Typography>
          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
            {provider.scopes.slice(0, 3).map((scope) => (
              <Chip
                key={scope}
                size="small"
                variant="outlined"
                label={scope}
                sx={{ height: 19, fontSize: '0.6875rem' }}
              />
            ))}
          </Stack>
          <Box sx={{ flex: 1 }} />
          {busy ? (
            <Stack alignItems="center" sx={{ py: 0.75 }}>
              <CircularProgress size={18} />
            </Stack>
          ) : (
            <Button
              size="small"
              variant="contained"
              startIcon={<LinkIcon />}
              onClick={onConnect}
              fullWidth
            >
              Connect
            </Button>
          )}
        </Stack>
      )}
    </Box>
  );
}

export default function OAuthConnections({
  providers,
  connections,
  loading,
  onConnect,
  onDisconnect,
  onRefresh,
}: OAuthConnectionsProps) {
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = React.useState<OAuthConnection | null>(null);

  const ordered = React.useMemo(() => {
    const rank = (id: string) => {
      const index = PROVIDER_ORDER.indexOf(id);
      return index === -1 ? PROVIDER_ORDER.length : index;
    };
    return [...providers].sort((a, b) => rank(a.providerId) - rank(b.providerId));
  }, [providers]);

  const byProvider = React.useMemo(() => {
    const map = new Map<string, OAuthConnection>();
    for (const connection of connections) {
      // Keep the most recent connection per provider — the card shows one.
      const existing = map.get(connection.providerId);
      if (!existing || connection.connectedAt > existing.connectedAt) {
        map.set(connection.providerId, connection);
      }
    }
    return map;
  }, [connections]);

  const configuredCount = providers.filter((p) => p.configured).length;
  const expiringCount = connections.filter(
    (c) => c.expiresInSeconds !== null && c.expiresInSeconds < 3600,
  ).length;

  const run = async (id: string, action: () => Promise<void>) => {
    setBusyId(id);
    try {
      await action();
    } catch {
      // Recorded by the hook and shown in the page-level banner.
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PanelCard
      title="OAuth Connections"
      subtitle={`${connections.length} connected · ${configuredCount} of ${providers.length} providers configured for this deployment`}
      action={
        <Stack direction="row" spacing={1}>
          {expiringCount > 0 && (
            <Chip size="small" color="warning" variant="outlined" label={`${expiringCount} expiring`} />
          )}
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            icon={<VerifiedUserIcon />}
            label={`${connections.length} connected`}
          />
        </Stack>
      }
      flush
    >
      <Stack spacing={2} sx={{ p: 1 }}>
        {configuredCount === 0 && !loading && (
          <Alert severity="info">
            No OAuth provider is configured for this deployment yet. Set{' '}
            <code>OAUTH_&lt;PROVIDER&gt;_CLIENT_ID</code> and{' '}
            <code>OAUTH_&lt;PROVIDER&gt;_CLIENT_SECRET</code> in the backend environment — plus{' '}
            <code>INTEGRATION_OAUTH_REDIRECT_URI</code> — and the provider becomes connectable
            without a restart of this page.
          </Alert>
        )}

        {loading ? (
          <Grid container spacing={1.5}>
            {Array.from({ length: 6 }).map((_, index) => (
              <Grid key={index} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Skeleton variant="rounded" height={210} />
              </Grid>
            ))}
          </Grid>
        ) : (
          <Grid container spacing={1.5}>
            {ordered.map((provider) => {
              const connection = byProvider.get(provider.providerId);
              return (
                <Grid key={provider.providerId} size={{ xs: 12, sm: 6, lg: 4 }}>
                  <ProviderCard
                    provider={provider}
                    connection={connection}
                    // Busy is per card: one connection refreshing must not
                    // freeze the buttons on the other nine.
                    busy={
                      busyId === provider.providerId ||
                      (connection ? busyId === connection.connectionId : false)
                    }
                    onConnect={() =>
                      void run(provider.providerId, () => onConnect(provider.providerId))
                    }
                    onDisconnect={() => connection && setConfirmDisconnect(connection)}
                    onRefresh={() =>
                      connection &&
                      void run(connection.connectionId, () => onRefresh(connection.connectionId))
                    }
                  />
                </Grid>
              );
            })}
          </Grid>
        )}
      </Stack>

      <ConfirmDialog
        open={Boolean(confirmDisconnect)}
        title="Disconnect account"
        message={`Disconnect ${confirmDisconnect?.providerName} account '${confirmDisconnect?.accountName}'? The stored tokens are erased, and any connector borrowing them loses access immediately.`}
        confirmLabel="Disconnect"
        destructive
        onCancel={() => setConfirmDisconnect(null)}
        onConfirm={async () => {
          if (confirmDisconnect) {
            await run(confirmDisconnect.connectionId, () =>
              onDisconnect(confirmDisconnect.connectionId),
            );
          }
          setConfirmDisconnect(null);
        }}
      />
    </PanelCard>
  );
}
