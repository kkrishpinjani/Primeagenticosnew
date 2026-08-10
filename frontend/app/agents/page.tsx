'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Grid,
  InputAdornment,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import { useSnackbar } from 'notistack';

import AgentCard from '@/components/agents/AgentCard';
import AgentFormDialog from '@/components/agents/AgentFormDialog';
import AgentRunDrawer from '@/components/agents/AgentRunDrawer';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import PageHeader from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import { agentApi, toolApi } from '@/services/runtimeApi';
import type { Agent, AgentFormData, AgentStatus, ToolSummary } from '@/types/agent';

const STATUS_FILTERS: (AgentStatus | 'All')[] = ['All', 'Ready', 'Running', 'Disabled', 'Failed'];

function AgentsContent() {
  const { enqueueSnackbar } = useSnackbar();

  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [tools, setTools] = React.useState<ToolSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [query, setQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<AgentStatus | 'All'>('All');

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Agent | null>(null);
  const [running, setRunning] = React.useState<Agent | null>(null);
  const [deleting, setDeleting] = React.useState<Agent | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [a, t] = await Promise.all([agentApi.list(), toolApi.list()]);
      setAgents(a);
      setTools(t);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load agents');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return agents.filter((a) => {
      const matchesStatus = statusFilter === 'All' || a.status === statusFilter;
      const matchesQuery =
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.llmModel.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [agents, query, statusFilter]);

  const submitForm = async (data: AgentFormData) => {
    try {
      if (editing) {
        await agentApi.update(editing.agentId, data);
        enqueueSnackbar(`${data.name} updated`, { variant: 'success' });
      } else {
        await agentApi.create(data);
        enqueueSnackbar(`${data.name} created`, { variant: 'success' });
      }
      setFormOpen(false);
      setEditing(null);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Save failed', { variant: 'error' });
    }
  };

  const clone = async (agent: Agent) => {
    try {
      const created = await agentApi.clone(agent.agentId);
      enqueueSnackbar(`Cloned as "${created.name}"`, { variant: 'success' });
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Clone failed', { variant: 'error' });
    }
  };

  const toggle = async (agent: Agent) => {
    const disable = agent.status !== 'Disabled';
    try {
      await (disable ? agentApi.disable(agent.agentId) : agentApi.enable(agent.agentId));
      enqueueSnackbar(`${agent.name} ${disable ? 'disabled' : 'enabled'}`, { variant: 'info' });
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Update failed', { variant: 'error' });
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await agentApi.remove(deleting.agentId);
      enqueueSnackbar(`${deleting.name} deleted`, { variant: 'success' });
      setDeleting(null);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', { variant: 'error' });
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Agents"
        subtitle={`${agents.length} agent${agents.length === 1 ? '' : 's'} registered across your organisation`}
        actions={
          <Button
            startIcon={<AddIcon />}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            New agent
          </Button>
        }
      />

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <TextField
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, role, model…"
          sx={{ flex: 1, maxWidth: { sm: 420 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                </InputAdornment>
              ),
            },
          }}
        />
        <TextField
          select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as AgentStatus | 'All')}
          sx={{ width: { xs: '100%', sm: 180 } }}
          label="Status"
        >
          {STATUS_FILTERS.map((s) => (
            <MenuItem key={s} value={s}>
              {s}
            </MenuItem>
          ))}
        </TextField>
      </Stack>

      {error ? (
        <Card>
          <CardContent>
            <ErrorState description={error} onRetry={load} />
          </CardContent>
        </Card>
      ) : loading ? (
        <Grid container spacing={2.5}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, md: 6, xl: 4 }}>
              <Skeleton variant="rounded" height={310} />
            </Grid>
          ))}
        </Grid>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={SmartToyIcon}
              title={agents.length === 0 ? 'No agents yet' : 'No agents match your filters'}
              description={
                agents.length === 0
                  ? 'Create your first agent to start automating work.'
                  : 'Try a different search term or clear the status filter.'
              }
              action={
                agents.length === 0
                  ? { label: 'Create agent', onClick: () => setFormOpen(true) }
                  : {
                      label: 'Clear filters',
                      onClick: () => {
                        setQuery('');
                        setStatusFilter('All');
                      },
                    }
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          {/* No AnimatePresence here: AgentCard animates its own entrance, and a
              plain Grid cannot exit-animate, so wrapping these added nothing but
              a duplicate-key warning from framer-motion's child tracking. */}
          {visible.map((agent, i) => (
            <Grid key={agent.agentId} size={{ xs: 12, md: 6, xl: 4 }}>
              <AgentCard
                agent={agent}
                index={i}
                onRun={setRunning}
                onEdit={(a) => {
                  setEditing(a);
                  setFormOpen(true);
                }}
                onClone={clone}
                onToggle={toggle}
                onDelete={setDeleting}
              />
            </Grid>
          ))}
        </Grid>
      )}

      <AgentFormDialog
        open={formOpen}
        agent={editing}
        tools={tools}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSubmit={submitForm}
      />

      <AgentRunDrawer
        agent={running}
        open={Boolean(running)}
        onClose={() => setRunning(null)}
        onRunComplete={load}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete agent"
        message={`Delete "${deleting?.name}"? Its run history will be removed too. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </Stack>
  );
}

export default function AgentsPage() {
  return (
    <AppShell>
      <AgentsContent />
    </AppShell>
  );
}
