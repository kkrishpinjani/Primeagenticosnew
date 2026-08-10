'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteOutline';

import { NODE_META } from '@/components/workflows/nodeMeta';
import type { Agent, Crew, ToolSummary } from '@/types/agent';
import type { GraphNode } from '@/types/workflow';

interface NodeInspectorProps {
  node: GraphNode | null;
  agents: Agent[];
  crews: Crew[];
  tools: ToolSummary[];
  onChange: (nodeId: string, patch: Partial<GraphNode['data']>) => void;
  onDelete: (nodeId: string) => void;
}

export default function NodeInspector({
  node,
  agents,
  crews,
  tools,
  onChange,
  onDelete,
}: NodeInspectorProps) {
  if (!node) {
    return (
      <Stack
        alignItems="center"
        justifyContent="center"
        spacing={1}
        sx={{ height: '100%', px: 3, textAlign: 'center' }}
      >
        <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600 }}>
          Nothing selected
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
          Click a node on the canvas to configure it, or drag a block from the palette to add one.
        </Typography>
      </Stack>
    );
  }

  const meta = NODE_META[node.data.kind] ?? NODE_META.notification;
  const Icon = meta.icon;

  const bindOptions =
    meta.binds === 'agent'
      ? agents.map((a) => ({ value: a.agentId, label: `${a.name} — ${a.role}` }))
      : meta.binds === 'crew'
        ? crews.map((c) => ({ value: c.crewId, label: `${c.name} (${c.members.length})` }))
        : meta.binds === 'tool'
          ? tools.map((t) => ({ value: t.toolId, label: `${t.name} — ${t.category}` }))
          : [];

  return (
    <Stack sx={{ height: '100%' }}>
      <Stack direction="row" spacing={1.25} alignItems="center" sx={{ p: 2 }}>
        <Box
          sx={(t) => ({
            width: 34,
            height: 34,
            borderRadius: 1.75,
            display: 'grid',
            placeItems: 'center',
            color: t.vars.palette[meta.tone].main,
            bgcolor: `rgba(${t.vars.palette[meta.tone].mainChannel} / 0.12)`,
          })}
        >
          <Icon sx={{ fontSize: 18 }} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            {meta.label} node
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            {meta.hint}
          </Typography>
        </Box>
      </Stack>

      <Divider />

      <Stack spacing={2} sx={{ p: 2, flex: 1, overflowY: 'auto' }}>
        <TextField
          label="Label"
          fullWidth
          value={node.data.label}
          onChange={(e) => onChange(node.id, { label: e.target.value })}
        />

        {meta.binds !== 'none' &&
          (bindOptions.length > 0 ? (
            <TextField
              select
              label={`Bound ${meta.binds}`}
              fullWidth
              value={node.data.ref ?? ''}
              onChange={(e) => onChange(node.id, { ref: e.target.value || null })}
              helperText={
                node.data.ref
                  ? 'This node will execute the selected item.'
                  : 'Unbound nodes fail at run time.'
              }
            >
              <MenuItem value="">
                <em>Not bound</em>
              </MenuItem>
              {bindOptions.map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </TextField>
          ) : (
            <TextField
              label="Target"
              fullWidth
              value={node.data.ref ?? ''}
              onChange={(e) => onChange(node.id, { ref: e.target.value || null })}
              placeholder={
                node.data.kind === 'trigger'
                  ? 'webhook:invoice-received'
                  : node.data.kind === 'notification'
                    ? 'ops@prime.ai'
                    : 'workflow-name'
              }
            />
          ))}

        <TextField
          label="Description"
          fullWidth
          multiline
          rows={3}
          value={node.data.description ?? ''}
          onChange={(e) => onChange(node.id, { description: e.target.value })}
        />

        <Box>
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            Node id
          </Typography>
          <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
            {node.id}
          </Typography>
        </Box>
      </Stack>

      <Divider />

      <Box sx={{ p: 2 }}>
        <Button
          fullWidth
          color="error"
          variant="outlined"
          startIcon={<DeleteIcon />}
          onClick={() => onDelete(node.id)}
        >
          Delete node
        </Button>
      </Box>
    </Stack>
  );
}
