'use client';

import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { motion } from 'framer-motion';

import { NODE_META } from '@/components/workflows/nodeMeta';
import type { NodeKind, Workflow, WorkflowStatus } from '@/types/workflow';

const STATUS_COLOR: Record<WorkflowStatus, 'success' | 'default' | 'warning'> = {
  Published: 'success',
  Draft: 'default',
  Archived: 'warning',
};

function formatDuration(ms: number): string {
  if (!ms) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

export interface WorkflowCardProps {
  workflow: Workflow;
  index?: number;
  busy?: boolean;
  onExecute?: (workflowId: string) => void;
  onEdit?: (workflowId: string) => void;
  onClone?: (workflowId: string) => void;
  onDelete?: (workflowId: string) => void;
}

/**
 * Compact summary of a workflow for grid layouts — the counterpart to the
 * Studio's canvas view. Surfaces the runtime facts the backend already tracks
 * (executions, success rate, average duration) rather than metadata alone.
 */
export default function WorkflowCard({
  workflow,
  index = 0,
  busy = false,
  onExecute,
  onEdit,
  onClone,
  onDelete,
}: WorkflowCardProps) {
  // Distinct node kinds present, so the card hints at what the graph actually does.
  const kinds = Array.from(new Set(workflow.nodes.map((n) => n.data.kind))) as NodeKind[];
  const successPct = Math.round(workflow.successRate * (workflow.successRate <= 1 ? 100 : 1));

  return (
    <Card
      component={motion.div}
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.3) }}
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        '&:hover': { borderColor: 'primary.main' },
      }}
    >
      <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Stack direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.35 }} noWrap>
              {workflow.name}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {workflow.trigger} · v{workflow.nodes.length} nodes
            </Typography>
          </Box>
          <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
            {!workflow.isEnabled && <Chip size="small" variant="outlined" label="Disabled" />}
            <Chip
              size="small"
              variant="outlined"
              color={STATUS_COLOR[workflow.status]}
              label={workflow.status}
            />
          </Stack>
        </Stack>

        <Typography
          variant="body2"
          sx={{
            color: 'text.secondary',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {workflow.description}
        </Typography>

        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          <Chip
            size="small"
            variant="outlined"
            color={workflow.engine === 'langgraph' ? 'secondary' : 'default'}
            label={workflow.engine === 'langgraph' ? 'LangGraph' : 'Native'}
          />
          <Chip size="small" variant="outlined" label={`${workflow.edges.length} links`} />
          {kinds.slice(0, 3).map((kind) => (
            <Tooltip key={kind} title={NODE_META[kind]?.hint ?? kind}>
              <Chip
                size="small"
                variant="outlined"
                label={NODE_META[kind]?.label ?? kind}
                sx={{ opacity: 0.8 }}
              />
            </Tooltip>
          ))}
          {kinds.length > 3 && (
            <Chip size="small" variant="outlined" label={`+${kinds.length - 3}`} sx={{ opacity: 0.8 }} />
          )}
        </Stack>

        {/* Runtime record */}
        <Box>
          <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              {workflow.executions} run{workflow.executions === 1 ? '' : 's'} ·{' '}
              {formatDuration(workflow.avgDurationMs)} avg
            </Typography>
            <Typography variant="caption" sx={{ fontWeight: 650, color: 'text.disabled' }}>
              {workflow.executions ? `${successPct}% success` : 'never run'}
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={workflow.executions ? successPct : 0}
            color={successPct >= 90 ? 'success' : successPct >= 60 ? 'warning' : 'error'}
          />
        </Box>

        <Box sx={{ flex: 1 }} />

        <Divider />

        <Stack direction="row" spacing={1}>
          <Button
            fullWidth
            size="small"
            startIcon={<PlayArrowIcon />}
            disabled={busy || !onExecute}
            onClick={() => onExecute?.(workflow.workflowId)}
          >
            {busy ? 'Running…' : 'Run'}
          </Button>
          <Button
            fullWidth
            size="small"
            variant="outlined"
            startIcon={<EditIcon />}
            disabled={busy}
            onClick={() => onEdit?.(workflow.workflowId)}
          >
            Edit
          </Button>
          {onClone && (
            <Tooltip title="Duplicate workflow">
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={busy}
                  onClick={() => onClone(workflow.workflowId)}
                  sx={{ minWidth: 40, px: 1 }}
                >
                  <ContentCopyIcon fontSize="small" />
                </Button>
              </span>
            </Tooltip>
          )}
          {onDelete && (
            <Tooltip title="Delete workflow">
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  disabled={busy}
                  onClick={() => onDelete(workflow.workflowId)}
                  sx={{ minWidth: 40, px: 1 }}
                >
                  <DeleteOutlineIcon fontSize="small" />
                </Button>
              </span>
            </Tooltip>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
