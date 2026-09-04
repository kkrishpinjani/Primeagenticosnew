'use client';

/**
 * CrewAI pillar — Agents tab (Sprint 22).
 *
 * A CrewAI-lensed read view over the platform's real Agent registry (full
 * CRUD stays owned by Agent Studio at `/agents` — not duplicated here), plus
 * which crews each agent belongs to. A quick-create dialog is offered for
 * convenience, calling the same real `agentApi.create` Agent Studio uses.
 */

import * as React from 'react';
import { Avatar, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Grid, Stack, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import Link from 'next/link';
import { useSnackbar } from 'notistack';

import { AgentStatusChip } from '@/components/common/RuntimeChips';
import { EmptyState } from '@/components/common/StateViews';
import type { UseCrewAiResult } from '@/hooks/useCrewAi';
import type { AgentFormData } from '@/types/agent';

const EMPTY_AGENT: AgentFormData = {
  name: '',
  description: '',
  role: 'Specialist',
  llmProvider: 'local',
  llmModel: 'qwen2.5:1.5b',
  temperature: 0.3,
  maxTokens: 4096,
  systemPrompt: '',
  engine: 'native',
  memoryEnabled: true,
  graphragEnabled: false,
  toolIds: [],
};

export default function CrewAiRoster({ crewAi }: { crewAi: UseCrewAiResult }) {
  const { enqueueSnackbar } = useSnackbar();
  const { agents, crews } = crewAi;
  const [creatorOpen, setCreatorOpen] = React.useState(false);
  const [form, setForm] = React.useState<AgentFormData>(EMPTY_AGENT);
  const [saving, setSaving] = React.useState(false);

  const crewsByAgent = React.useMemo(() => {
    const map = new Map<string, string[]>();
    for (const crew of crews) {
      for (const member of crew.members) {
        map.set(member.agentId, [...(map.get(member.agentId) ?? []), crew.name]);
      }
    }
    return map;
  }, [crews]);

  const create = async () => {
    if (form.name.trim().length < 2) {
      enqueueSnackbar('Agent name must be at least 2 characters', { variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      await crewAi.createAgent(form);
      enqueueSnackbar(`${form.name} created`, { variant: 'success' });
      setCreatorOpen(false);
      setForm(EMPTY_AGENT);
      await crewAi.refresh();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Create failed', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Every agent available to join a crew. Full profile editing (prompt, model, tools) lives in Agent Studio.
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button component={Link} href="/agents" startIcon={<OpenInNewIcon />} variant="outlined" size="small">
            Open Agent Studio
          </Button>
          <Button startIcon={<AddIcon />} size="small" onClick={() => setCreatorOpen(true)}>
            Quick create
          </Button>
        </Stack>
      </Stack>

      {agents.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState icon={SmartToyIcon} title="No agents yet" description="Create an agent to add it to a crew." action={{ label: 'Quick create', onClick: () => setCreatorOpen(true) }} />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2}>
          {agents.map((agent) => {
            const memberOf = crewsByAgent.get(agent.agentId) ?? [];
            return (
              <Grid key={agent.agentId} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Card variant="outlined" sx={{ height: '100%' }}>
                  <CardContent>
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Avatar variant="rounded" sx={{ background: 'linear-gradient(135deg,#6366F1,#8B5CF6)', fontWeight: 700 }}>
                        {agent.name.slice(0, 2).toUpperCase()}
                      </Avatar>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="subtitle2" noWrap>
                          {agent.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
                          {agent.role}
                        </Typography>
                      </Box>
                      <AgentStatusChip status={agent.status} />
                    </Stack>

                    <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 1 }}>
                      {agent.llmProvider}/{agent.llmModel} • {agent.toolCount} tool{agent.toolCount === 1 ? '' : 's'}
                    </Typography>

                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 1.25 }}>
                      {memberOf.length === 0 ? (
                        <Chip size="small" variant="outlined" label="Not in a crew" sx={{ color: 'text.disabled' }} />
                      ) : (
                        memberOf.map((name) => <Chip key={name} size="small" label={name} />)
                      )}
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      <Dialog open={creatorOpen} onClose={saving ? undefined : () => setCreatorOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Quick-create agent</DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Name" fullWidth value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <TextField label="Role" fullWidth value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
            <TextField label="Description" fullWidth multiline rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setCreatorOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={create} disabled={saving}>
            Create
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
