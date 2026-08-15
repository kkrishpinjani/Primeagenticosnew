'use client';

/**
 * Administration Center (Sprint 6).
 *
 * Thin by design: `useAdmin` owns every fetch and mutation, and each panel is
 * a self-contained component. The page composes them into tabs rather than one
 * long scroll — twelve datasets stacked vertically made the console unusable
 * on anything smaller than a desktop.
 *
 * The MCP servers panel from the previous console is kept as its own tab; it is
 * still the only place MCP servers are managed.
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
import ApartmentIcon from '@mui/icons-material/Apartment';
import HistoryIcon from '@mui/icons-material/History';
import HubIcon from '@mui/icons-material/Hub';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import SecurityIcon from '@mui/icons-material/Security';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import ShieldIcon from '@mui/icons-material/ShieldOutlined';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import { motion } from 'framer-motion';

import APIKeys from '@/components/admin/APIKeys';
import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import AuditLogs from '@/components/admin/AuditLogs';
import MCPServersPanel from '@/components/admin/MCPServersPanel';
import RoleManagement from '@/components/admin/RoleManagement';
import SecurityDashboard from '@/components/admin/SecurityDashboard';
import SystemSettings from '@/components/admin/SystemSettings';
import UserManagement from '@/components/admin/UserManagement';
import PageHeader from '@/components/common/PageHeader';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import { useAdmin } from '@/hooks/useAdmin';
import { MONO_STACK } from '@/theme/theme';

type TabKey = 'overview' | 'users' | 'roles' | 'keys' | 'security' | 'settings' | 'audit' | 'mcp';

function SummaryCard({
  label,
  value,
  sub,
  icon: Icon,
  tone,
  index,
  loading,
}: {
  label: string;
  value: number;
  sub: string;
  icon: typeof PeopleIcon;
  tone: 'primary' | 'success' | 'warning' | 'error' | 'info';
  index: number;
  loading: boolean;
}) {
  return (
    <Card
      component={motion.div}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
      sx={{ p: 2, height: '100%', position: 'relative', overflow: 'hidden' }}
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

function AdminContent() {
  const admin = useAdmin();
  const [tab, setTab] = React.useState<TabKey>('overview');

  const {
    dashboard,
    securityDashboard,
    filteredUsers,
    organizations,
    tenants,
    roles,
    permissions,
    apiKeys,
    sessions,
    loginHistory,
    auditLogs,
    auditResources,
    securityEvents,
    settings,
    license,
    health,
    loading,
    saving,
    error,
    degraded,
    search,
    setSearch,
    refresh,
  } = admin;

  // Only a total failure blanks the page; a single failed panel is reported
  // inline so the rest of the console stays usable.
  if (error && !loading) {
    return (
      <Card>
        <Box sx={{ p: 2 }}>
          <ErrorState description={error} onRetry={() => void refresh()} />
        </Box>
      </Card>
    );
  }

  const openEvents = securityEvents.filter((e) => !e.acknowledged).length;

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Administration Center"
        subtitle="Identity, access control, credentials, configuration and security governance"
        actions={
          <Stack direction="row" spacing={1.5} alignItems="center">
            {license && (
              <Tooltip
                title={`${license.usedUsers}/${license.maxUsers} users · ${license.usedAgents}/${license.maxAgents} agents · ${license.usedWorkflows}/${license.maxWorkflows} workflows`}
              >
                <Chip
                  size="small"
                  color={license.active ? 'primary' : 'error'}
                  variant="outlined"
                  label={`${license.edition} licence`}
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

      {degraded.length > 0 && (
        <Alert severity="warning">
          <AlertTitle>Some panels could not load</AlertTitle>
          {degraded.join(', ')} did not respond. Everything else on this page is current — use
          Refresh to try again.
        </Alert>
      )}

      {/* Quick actions — the jobs an administrator arrives here to do. */}
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {[
          { label: 'Manage users', icon: <PeopleIcon fontSize="small" />, to: 'users' as TabKey },
          { label: 'Roles & permissions', icon: <ShieldIcon fontSize="small" />, to: 'roles' as TabKey },
          { label: 'Issue an API key', icon: <VpnKeyIcon fontSize="small" />, to: 'keys' as TabKey },
          { label: 'Review security', icon: <SecurityIcon fontSize="small" />, to: 'security' as TabKey },
          { label: 'Platform settings', icon: <SettingsIcon fontSize="small" />, to: 'settings' as TabKey },
          { label: 'Audit trail', icon: <HistoryIcon fontSize="small" />, to: 'audit' as TabKey },
        ].map((action) => (
          <Button
            key={action.label}
            size="small"
            variant="outlined"
            startIcon={action.icon}
            onClick={() => setTab(action.to)}
          >
            {action.label}
          </Button>
        ))}
      </Stack>

      {/* Summary */}
      <Grid container spacing={2}>
        {[
          {
            label: 'Users',
            value: dashboard?.users ?? 0,
            sub: `${dashboard?.activeUsers ?? 0} active`,
            icon: PeopleIcon,
            tone: 'primary' as const,
          },
          {
            label: 'Organisations',
            value: dashboard?.organizations ?? 0,
            sub: `${dashboard?.tenants ?? 0} tenant${dashboard?.tenants === 1 ? '' : 's'}`,
            icon: ApartmentIcon,
            tone: 'info' as const,
          },
          {
            label: 'API keys',
            value: dashboard?.apiKeys ?? 0,
            sub: `${securityDashboard?.expiringKeys ?? 0} expiring soon`,
            icon: VpnKeyIcon,
            tone: 'warning' as const,
          },
          {
            label: 'Active sessions',
            value: dashboard?.activeSessions ?? 0,
            sub: `${securityDashboard?.failedLogins24h ?? 0} failed logins (24h)`,
            icon: SecurityIcon,
            tone: 'success' as const,
          },
          {
            label: 'Open alerts',
            value: openEvents,
            sub: `${dashboard?.auditEvents ?? 0} audit events`,
            icon: ShieldIcon,
            tone: 'error' as const,
          },
        ].map((card, index) => (
          <Grid key={card.label} size={{ xs: 6, sm: 4, lg: 2.4 }}>
            <SummaryCard {...card} index={index} loading={loading} />
          </Grid>
        ))}
      </Grid>

      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ px: 1 }}>
          <Tab value="overview" icon={<ApartmentIcon />} iconPosition="start" label="Overview" />
          <Tab value="users" icon={<PeopleIcon />} iconPosition="start" label="Users" />
          <Tab value="roles" icon={<ShieldIcon />} iconPosition="start" label="Roles & permissions" />
          <Tab value="keys" icon={<VpnKeyIcon />} iconPosition="start" label="API keys" />
          <Tab value="security" icon={<SecurityIcon />} iconPosition="start" label="Security" />
          <Tab value="settings" icon={<SettingsIcon />} iconPosition="start" label="Settings" />
          <Tab value="audit" icon={<HistoryIcon />} iconPosition="start" label="Audit log" />
          <Tab value="mcp" icon={<HubIcon />} iconPosition="start" label="MCP servers" />
        </Tabs>
        <Divider />
        <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
          {tab === 'overview' && (
            <Grid container spacing={2.5}>
              <Grid size={{ xs: 12, lg: 6 }}>
                <PanelCard
                  title="Organisations"
                  subtitle={`${organizations.length} organisation${organizations.length === 1 ? '' : 's'}`}
                  flush
                >
                  {loading ? (
                    <Skeleton variant="rounded" height={200} />
                  ) : organizations.length === 0 ? (
                    <EmptyState title="No organisations" description="None have been created yet." dense />
                  ) : (
                    <AdminTable
                      minWidth={480}
                      head={
                        <>
                          <HeadCell>Organisation</HeadCell>
                          <HeadCell>Slug</HeadCell>
                          <HeadCell>Plan</HeadCell>
                          <HeadCell align="right">Users</HeadCell>
                        </>
                      }
                    >
                      {organizations.map((org) => (
                        <Row key={org.organizationId}>
                          <Cell bold>{org.name}</Cell>
                          <Cell>
                            <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
                              {org.organizationId}
                            </Typography>
                          </Cell>
                          <Cell>
                            <Chip size="small" variant="outlined" color="primary" label={org.plan} />
                          </Cell>
                          <Cell align="right">{org.userCount}</Cell>
                        </Row>
                      ))}
                    </AdminTable>
                  )}
                </PanelCard>
              </Grid>

              <Grid size={{ xs: 12, lg: 6 }}>
                <PanelCard
                  title="Tenants"
                  subtitle="Isolation boundaries and their consumption"
                  flush
                >
                  {loading ? (
                    <Skeleton variant="rounded" height={200} />
                  ) : tenants.length === 0 ? (
                    <EmptyState
                      title="No tenants"
                      description="Organisations are not grouped into a tenant yet."
                      dense
                    />
                  ) : (
                    <AdminTable
                      minWidth={520}
                      head={
                        <>
                          <HeadCell>Tenant</HeadCell>
                          <HeadCell>Plan</HeadCell>
                          <HeadCell align="right">Users</HeadCell>
                          <HeadCell align="right">Workflows</HeadCell>
                          <HeadCell align="right">Storage</HeadCell>
                        </>
                      }
                    >
                      {tenants.map((tenant) => (
                        <Row key={tenant.tenantId}>
                          <Cell bold>
                            <Stack>
                              {tenant.name}
                              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                                {tenant.active ? 'active' : 'inactive'}
                              </Typography>
                            </Stack>
                          </Cell>
                          <Cell>
                            <Chip size="small" color="primary" variant="outlined" label={tenant.plan} />
                          </Cell>
                          <Cell align="right">{tenant.userCount}</Cell>
                          <Cell align="right">{tenant.workflowCount}</Cell>
                          <Cell align="right" nowrap>
                            {tenant.storageUsedGB.toFixed(2)} GB
                          </Cell>
                        </Row>
                      ))}
                    </AdminTable>
                  )}
                </PanelCard>
              </Grid>

              <Grid size={{ xs: 12 }}>
                <PanelCard
                  title="Platform Health"
                  subtitle="Administration subsystems, checked on each read"
                  action={
                    health && (
                      <Chip
                        size="small"
                        color={
                          health.status === 'ok'
                            ? 'success'
                            : health.status === 'degraded'
                              ? 'warning'
                              : 'error'
                        }
                        label={health.status}
                      />
                    )
                  }
                >
                  {loading ? (
                    <Skeleton variant="rounded" height={90} />
                  ) : !health ? (
                    <EmptyState
                      title="Health unavailable"
                      description="The health endpoint did not respond."
                      dense
                    />
                  ) : (
                    <Grid container spacing={1.5}>
                      {health.checks.map((check) => (
                        <Grid key={check.component} size={{ xs: 12, sm: 6, lg: 4 }}>
                          <Stack
                            direction="row"
                            spacing={1.25}
                            alignItems="center"
                            sx={(t) => ({
                              px: 1.5,
                              py: 1.25,
                              borderRadius: 2,
                              border: 1,
                              borderColor: t.vars.palette.divider,
                            })}
                          >
                            <Box
                              sx={(t) => ({
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                flexShrink: 0,
                                bgcolor:
                                  check.status === 'ok'
                                    ? t.vars.palette.success.main
                                    : check.status === 'degraded'
                                      ? t.vars.palette.warning.main
                                      : check.status === 'error'
                                        ? t.vars.palette.error.main
                                        : t.vars.palette.text.disabled,
                              })}
                            />
                            <Box sx={{ minWidth: 0 }}>
                              <Typography
                                variant="body2"
                                sx={{ fontWeight: 650, textTransform: 'capitalize' }}
                              >
                                {check.component}
                              </Typography>
                              <Typography
                                variant="caption"
                                sx={{ color: 'text.disabled', wordBreak: 'break-word' }}
                              >
                                {check.detail}
                              </Typography>
                            </Box>
                          </Stack>
                        </Grid>
                      ))}
                    </Grid>
                  )}
                </PanelCard>
              </Grid>

              <Grid size={{ xs: 12 }}>
                <SecurityDashboard
                  dashboard={securityDashboard}
                  events={securityEvents.slice(0, 5)}
                  sessions={sessions.filter((s) => s.active)}
                  loading={loading}
                  saving={saving}
                  onAcknowledge={admin.acknowledgeSecurityEvent}
                  onTerminateSession={admin.terminateSession}
                />
              </Grid>
            </Grid>
          )}

          {tab === 'users' && (
            <UserManagement
              users={filteredUsers}
              roles={roles}
              organizations={organizations}
              loading={loading}
              saving={saving}
              search={search}
              onSearch={setSearch}
              onCreate={admin.createUser}
              onUpdate={admin.updateUser}
              onDelete={admin.deleteUser}
              onSetStatus={admin.setUserStatus}
              onResetPassword={admin.resetPassword}
              onBulk={admin.bulkUsers}
            />
          )}

          {tab === 'roles' && (
            <RoleManagement
              roles={roles}
              permissions={permissions}
              loading={loading}
              saving={saving}
              onCreate={admin.createRole}
              onUpdate={admin.updateRole}
              onDelete={admin.deleteRole}
              onSetPermissions={admin.setRolePermissions}
            />
          )}

          {tab === 'keys' && (
            <APIKeys
              apiKeys={apiKeys}
              loading={loading}
              saving={saving}
              onCreate={admin.createApiKey}
              onRotate={admin.rotateApiKey}
              onRevoke={admin.revokeApiKey}
              onSetExpiry={admin.setApiKeyExpiry}
            />
          )}

          {tab === 'security' && (
            <SecurityDashboard
              dashboard={securityDashboard}
              events={securityEvents}
              sessions={sessions}
              loading={loading}
              saving={saving}
              onAcknowledge={admin.acknowledgeSecurityEvent}
              onTerminateSession={admin.terminateSession}
            />
          )}

          {tab === 'settings' && (
            <SystemSettings
              settings={settings}
              loading={loading}
              saving={saving}
              onUpdate={admin.updateSetting}
            />
          )}

          {tab === 'audit' && (
            <AuditLogs
              logs={auditLogs}
              resources={auditResources}
              loginHistory={loginHistory}
              loading={loading}
              onQuery={admin.queryAudit}
              onExport={admin.exportAudit}
            />
          )}

          {tab === 'mcp' && <MCPServersPanel />}
        </Box>
      </Card>
    </Stack>
  );
}

export default function AdminPage() {
  return (
    <AppShell>
      <AdminContent />
    </AppShell>
  );
}
