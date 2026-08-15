'use client';

/**
 * Enterprise connector catalogue (Sprint 7, file 6/10).
 *
 * Browse, install, configure, test, synchronise and remove connectors. Two
 * design decisions worth stating:
 *
 * - **One list, not two.** Installed and available connectors share a table,
 *   installed first. A browse page that hid what was already installed would
 *   force the operator to look in two places to answer "do we have GitHub".
 * - **The install form is built from the driver's descriptor.** Each connector
 *   declares which fields it needs and which are secret, so there is no
 *   per-vendor form to keep in step with the backend — and a required field
 *   left blank is named in the row rather than surfacing later as a 401.
 */

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  InputAdornment,
  Link,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutline';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import DownloadIcon from '@mui/icons-material/Download';
import ExtensionIcon from '@mui/icons-material/Extension';
import LaunchIcon from '@mui/icons-material/Launch';
import NetworkCheckIcon from '@mui/icons-material/NetworkCheck';
import RemoveCircleIcon from '@mui/icons-material/RemoveCircleOutline';
import SearchIcon from '@mui/icons-material/Search';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import SyncIcon from '@mui/icons-material/Sync';

import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import {
  formatExact,
  formatWhen,
  IntegrationAvatar,
  StatusPill,
} from '@/components/integrations/shared';
import type {
  Connector,
  ConnectorCategory,
  ConnectorInstallData,
  ConnectorTestResult,
  OAuthConnection,
} from '@/types/integration';

/** Every category the sprint brief names, in the order it lists them. */
const CATEGORIES: ConnectorCategory[] = [
  'Productivity',
  'Source Control',
  'Cloud',
  'ERP',
  'CRM',
  'Database',
  'Messaging',
  'Storage',
  'ITSM',
  'AI',
  'Security',
  'Custom',
];

type Filter = 'all' | 'installed' | 'available';

interface ConnectorCatalogProps {
  connectors: Connector[];
  oauthConnections: OAuthConnection[];
  loading: boolean;
  saving: boolean;
  onInstall: (connectorId: string, data?: Partial<ConnectorInstallData>) => Promise<void>;
  onConfigure: (connectorId: string, data: Partial<ConnectorInstallData>) => Promise<void>;
  onUninstall: (connectorId: string) => Promise<void>;
  onSync: (connectorId: string) => Promise<void>;
  onTest: (connectorId: string) => Promise<ConnectorTestResult>;
  onSetEnabled: (connectorId: string, enabled: boolean) => Promise<void>;
}

export default function ConnectorCatalog({
  connectors,
  oauthConnections,
  loading,
  saving,
  onInstall,
  onConfigure,
  onUninstall,
  onSync,
  onTest,
  onSetEnabled,
}: ConnectorCatalogProps) {
  const [search, setSearch] = React.useState('');
  const [category, setCategory] = React.useState<'All' | ConnectorCategory>('All');
  const [filter, setFilter] = React.useState<Filter>('all');

  const [configuring, setConfiguring] = React.useState<Connector | null>(null);
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [interval, setIntervalMinutes] = React.useState(0);
  const [oauthConnectionId, setOAuthConnectionId] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);

  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [testResult, setTestResult] = React.useState<
    (ConnectorTestResult & { name: string }) | null
  >(null);
  const [confirmRemove, setConfirmRemove] = React.useState<Connector | null>(null);

  const filtered = React.useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return connectors.filter((connector) => {
      const matchesSearch =
        !keyword ||
        [connector.name, connector.vendor, connector.description, ...connector.capabilities]
          .join(' ')
          .toLowerCase()
          .includes(keyword);

      const matchesCategory = category === 'All' || connector.category === category;
      const matchesFilter =
        filter === 'all' ||
        (filter === 'installed' ? connector.installed : !connector.installed);

      return matchesSearch && matchesCategory && matchesFilter;
    });
  }, [connectors, search, category, filter]);

  const installedCount = connectors.filter((c) => c.installed).length;

  const openConfigure = (connector: Connector) => {
    setConfiguring(connector);
    // Secrets are never sent to the client, so their inputs start blank and a
    // blank value means "unchanged" on save.
    setValues(
      Object.fromEntries(
        connector.configFields
          .filter((field) => !field.secret)
          .map((field) => [field.key, '']),
      ),
    );
    setIntervalMinutes(connector.syncIntervalMinutes);
    setOAuthConnectionId('');
    setFormError(null);
  };

  const submitConfiguration = async () => {
    if (!configuring) return;
    const spec = configuring;

    const config: Record<string, string> = {};
    const credentials: Record<string, string> = {};
    for (const field of spec.configFields) {
      const value = (values[field.key] ?? '').trim();
      if (!value) continue;
      (field.secret ? credentials : config)[field.key] = value;
    }

    // Only block on a required field the connector does not already hold.
    const stillMissing = spec.configFields
      .filter(
        (field) =>
          field.required &&
          !config[field.key] &&
          !credentials[field.key] &&
          (!spec.installed || spec.missingConfig.includes(field.key)),
      )
      .map((field) => field.label);

    if (stillMissing.length > 0 && !oauthConnectionId) {
      setFormError(`Still needed: ${stillMissing.join(', ')}.`);
      return;
    }

    setFormError(null);
    const payload: Partial<ConnectorInstallData> = {
      config,
      credentials,
      syncIntervalMinutes: interval,
      ...(oauthConnectionId ? { oauthConnectionId } : {}),
    };

    try {
      if (spec.installed) {
        await onConfigure(spec.connectorId, payload);
      } else {
        await onInstall(spec.slug, payload);
      }
      setConfiguring(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'The connector could not be saved.');
    }
  };

  const runFor = async (id: string, action: () => Promise<void>) => {
    setBusyId(id);
    try {
      await action();
    } catch {
      // Recorded by the hook and shown in the page-level banner.
    } finally {
      setBusyId(null);
    }
  };

  const test = async (connector: Connector) => {
    setBusyId(connector.connectorId);
    try {
      setTestResult({ ...(await onTest(connector.connectorId)), name: connector.name });
    } catch (err) {
      setTestResult({
        connectorId: connector.connectorId,
        name: connector.name,
        reachable: false,
        detail: err instanceof Error ? err.message : 'The test could not run.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PanelCard
      title="Connector Catalog"
      subtitle={`${installedCount} installed · ${connectors.length} available across ${CATEGORIES.length} categories`}
      action={
        <Chip
          size="small"
          color="primary"
          variant="outlined"
          label={`${filtered.length} shown`}
        />
      }
      flush
    >
      <Stack spacing={2} sx={{ p: 1 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems="stretch">
          <TextField
            size="small"
            fullWidth
            placeholder="Search by name, vendor or capability…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />

          <TextField
            select
            size="small"
            label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value as 'All' | ConnectorCategory)}
            sx={{ minWidth: 190 }}
          >
            <MenuItem value="All">All categories</MenuItem>
            {CATEGORIES.map((item) => (
              <MenuItem key={item} value={item}>
                {item}
              </MenuItem>
            ))}
          </TextField>

          <ToggleButtonGroup
            size="small"
            exclusive
            value={filter}
            onChange={(_, value: Filter | null) => value && setFilter(value)}
          >
            <ToggleButton value="all">All</ToggleButton>
            <ToggleButton value="installed">Installed</ToggleButton>
            <ToggleButton value="available">Available</ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        <Divider />

        {loading ? (
          <Skeleton variant="rounded" height={280} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ExtensionIcon}
            title="No connectors match"
            description="Clear the search or choose a different category to see the full catalogue."
            action={
              search || category !== 'All' || filter !== 'all'
                ? {
                    label: 'Clear filters',
                    onClick: () => {
                      setSearch('');
                      setCategory('All');
                      setFilter('all');
                    },
                  }
                : undefined
            }
            dense
          />
        ) : (
          <AdminTable
            minWidth={1020}
            head={
              <>
                <HeadCell>Connector</HeadCell>
                <HeadCell>Category</HeadCell>
                <HeadCell>Status</HeadCell>
                <HeadCell align="center">OAuth</HeadCell>
                <HeadCell align="center">Webhook</HeadCell>
                <HeadCell>Last sync</HeadCell>
                <HeadCell align="right">Records</HeadCell>
                <HeadCell align="right">Actions</HeadCell>
              </>
            }
          >
            {filtered.map((connector) => {
              const busy = busyId === connector.connectorId;
              const blocked = connector.missingConfig.length > 0;

              return (
                <Row key={connector.connectorId}>
                  <Cell bold>
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <IntegrationAvatar
                        icon={connector.icon}
                        tone={connector.installed ? 'primary' : 'info'}
                      />
                      <Box sx={{ minWidth: 0 }}>
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <Typography variant="body2" sx={{ fontWeight: 650 }} noWrap>
                            {connector.name}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                            v{connector.version}
                          </Typography>
                          {connector.docsUrl && (
                            <Tooltip title="Vendor API documentation">
                              <Link
                                href={connector.docsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                sx={{ display: 'inline-flex', color: 'text.disabled' }}
                              >
                                <LaunchIcon sx={{ fontSize: 13 }} />
                              </Link>
                            </Tooltip>
                          )}
                        </Stack>
                        <Typography
                          variant="caption"
                          sx={{ color: 'text.disabled', display: 'block' }}
                          noWrap
                        >
                          {connector.vendor} · {connector.description}
                        </Typography>
                      </Box>
                    </Stack>
                  </Cell>

                  <Cell>
                    <Chip size="small" variant="outlined" label={connector.category} />
                  </Cell>

                  <Cell>
                    <Stack spacing={0.5} alignItems="flex-start">
                      <StatusPill
                        status={connector.installed ? connector.status : 'Available'}
                        title={connector.lastError ?? undefined}
                      />
                      {blocked && connector.installed && (
                        <Tooltip title={`Missing: ${connector.missingConfig.join(', ')}`}>
                          <Typography variant="caption" sx={{ color: 'warning.main' }}>
                            needs configuration
                          </Typography>
                        </Tooltip>
                      )}
                    </Stack>
                  </Cell>

                  <Cell align="center">
                    {connector.supportsOAuth ? (
                      <CheckCircleIcon sx={{ fontSize: 17, color: 'success.main' }} />
                    ) : (
                      <RemoveCircleIcon sx={{ fontSize: 17, color: 'text.disabled' }} />
                    )}
                  </Cell>

                  <Cell align="center">
                    {connector.supportsWebhook ? (
                      <CheckCircleIcon sx={{ fontSize: 17, color: 'success.main' }} />
                    ) : (
                      <RemoveCircleIcon sx={{ fontSize: 17, color: 'text.disabled' }} />
                    )}
                  </Cell>

                  <Cell nowrap>
                    <Tooltip title={formatExact(connector.lastSyncAt)}>
                      <span>{formatWhen(connector.lastSyncAt)}</span>
                    </Tooltip>
                  </Cell>

                  <Cell align="right">
                    {connector.installed ? connector.lastSyncRecords.toLocaleString() : '—'}
                  </Cell>

                  <Cell align="right">
                    <Stack direction="row" spacing={0.25} justifyContent="flex-end">
                      {busy || (saving && busyId === connector.connectorId) ? (
                        <CircularProgress size={18} sx={{ mx: 1.5, my: 0.75 }} />
                      ) : connector.installed ? (
                        <>
                          <Tooltip title="Test the connection now">
                            <IconButton size="small" onClick={() => void test(connector)}>
                              <NetworkCheckIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Synchronise now">
                            <span>
                              <IconButton
                                size="small"
                                color="primary"
                                disabled={connector.status === 'Disabled'}
                                onClick={() =>
                                  void runFor(connector.connectorId, () =>
                                    onSync(connector.connectorId),
                                  )
                                }
                              >
                                <SyncIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>
                          <Tooltip title="Configure">
                            <IconButton size="small" onClick={() => openConfigure(connector)}>
                              <SettingsIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip
                            title={
                              connector.status === 'Disabled'
                                ? 'Enable this connector'
                                : 'Disable without removing'
                            }
                          >
                            <IconButton
                              size="small"
                              onClick={() =>
                                void runFor(connector.connectorId, () =>
                                  onSetEnabled(
                                    connector.connectorId,
                                    connector.status === 'Disabled',
                                  ),
                                )
                              }
                            >
                              {connector.status === 'Disabled' ? (
                                <CheckCircleIcon fontSize="small" />
                              ) : (
                                <RemoveCircleIcon fontSize="small" />
                              )}
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Remove">
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => setConfirmRemove(connector)}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </>
                      ) : (
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<DownloadIcon />}
                          onClick={() => openConfigure(connector)}
                        >
                          Install
                        </Button>
                      )}
                    </Stack>
                  </Cell>
                </Row>
              );
            })}
          </AdminTable>
        )}
      </Stack>

      {/* ------------------------------------------------- install / configure */}
      <Dialog
        open={Boolean(configuring)}
        onClose={() => setConfiguring(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {configuring?.installed ? `Configure ${configuring.name}` : `Install ${configuring?.name}`}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2.25} sx={{ mt: 0.5 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            {configuring && (
              <Stack direction="row" spacing={1.5} alignItems="center">
                <IntegrationAvatar icon={configuring.icon} size={40} />
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 650 }}>
                    {configuring.vendor}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {configuring.description}
                  </Typography>
                </Box>
              </Stack>
            )}

            {configuring?.capabilities.length ? (
              <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                {configuring.capabilities.map((capability) => (
                  <Chip key={capability} size="small" variant="outlined" label={capability} />
                ))}
              </Stack>
            ) : null}

            <Divider />

            {configuring?.configFields.length === 0 && (
              <Alert severity="info">
                This connector needs no configuration and will be verified as soon as it is
                installed.
              </Alert>
            )}

            {configuring?.configFields.map((field) => (
              <TextField
                key={field.key}
                label={field.label}
                type={field.secret ? 'password' : 'text'}
                value={values[field.key] ?? ''}
                onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}
                fullWidth
                required={field.required && !configuring.installed}
                placeholder={
                  field.secret && configuring.installed && !configuring.missingConfig.includes(field.key)
                    ? '•••••••• (unchanged)'
                    : field.placeholder
                }
                helperText={
                  field.help ||
                  (field.secret ? 'Stored encrypted at rest and never returned by the API.' : '')
                }
              />
            ))}

            {configuring?.supportsOAuth && oauthConnections.length > 0 && (
              <TextField
                select
                label="Authenticate through an OAuth connection"
                value={oauthConnectionId}
                onChange={(e) => setOAuthConnectionId(e.target.value)}
                fullWidth
                helperText="Optional. The connector borrows the account's access token instead of a stored secret."
              >
                <MenuItem value="">Use the credentials above</MenuItem>
                {oauthConnections.map((connection) => (
                  <MenuItem key={connection.connectionId} value={connection.connectionId}>
                    {connection.providerName} · {connection.accountName}
                  </MenuItem>
                ))}
              </TextField>
            )}

            <TextField
              select
              label="Scheduled synchronisation"
              value={String(interval)}
              onChange={(e) => setIntervalMinutes(Number(e.target.value))}
              fullWidth
              helperText="How often the platform re-reads this connector's inventory."
            >
              <MenuItem value="0">Manual only</MenuItem>
              <MenuItem value="15">Every 15 minutes</MenuItem>
              <MenuItem value="60">Hourly</MenuItem>
              <MenuItem value="360">Every 6 hours</MenuItem>
              <MenuItem value="1440">Daily</MenuItem>
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setConfiguring(null)} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => void submitConfiguration()}
            disabled={saving}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
          >
            {configuring?.installed ? 'Save and verify' : 'Install and verify'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ------------------------------------------------------ test result */}
      <Dialog open={Boolean(testResult)} onClose={() => setTestResult(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{testResult?.name} — connection test</DialogTitle>
        <DialogContent>
          <Alert severity={testResult?.reachable ? 'success' : 'error'} sx={{ mt: 1 }}>
            {testResult?.reachable
              ? `Reachable in ${testResult.latencyMs ?? 0} ms — ${testResult.detail}`
              : testResult?.detail}
          </Alert>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setTestResult(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        title="Remove connector"
        message={`Remove '${confirmRemove?.name}'? Its stored credentials and sync history are deleted. Nothing at the vendor is changed.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmRemove(null)}
        onConfirm={async () => {
          if (confirmRemove) await onUninstall(confirmRemove.connectorId);
          setConfirmRemove(null);
        }}
      />
    </PanelCard>
  );
}
