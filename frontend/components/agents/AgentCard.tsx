'use client';

import * as React from 'react';
import {
  Avatar,
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import MemoryIcon from '@mui/icons-material/Memory';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PowerIcon from '@mui/icons-material/PowerSettingsNew';
import SchemaIcon from '@mui/icons-material/Schema';
import { motion } from 'framer-motion';

import { AgentStatusChip } from '@/components/common/RuntimeChips';
import ToolIcon from '@/components/common/ToolIcon';
import type { Agent } from '@/types/agent';

interface AgentCardProps {
  agent: Agent;
  index: number;
  onRun: (agent: Agent) => void;
  onEdit: (agent: Agent) => void;
  onClone: (agent: Agent) => void;
  onToggle: (agent: Agent) => void;
  onDelete: (agent: Agent) => void;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography
        variant="subtitle2"
        sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
        noWrap
      >
        {value}
      </Typography>
      <Typography variant="caption" sx={{ color: 'text.disabled' }} noWrap>
        {label}
      </Typography>
    </Box>
  );
}

export default function AgentCard({
  agent,
  index,
  onRun,
  onEdit,
  onClone,
  onToggle,
  onDelete,
}: AgentCardProps) {
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const close = () => setAnchorEl(null);
  const act = (fn: (a: Agent) => void) => () => {
    close();
    fn(agent);
  };

  const disabled = agent.status === 'Disabled';

  return (
    <Card
      component={motion.div}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index * 0.06, 0.4), ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -4 }}
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        opacity: disabled ? 0.72 : 1,
        '&:hover': {
          borderColor: 'primary.main',
          boxShadow: (t) => `0 12px 28px ${t.vars.palette.agentic.primarySoft}`,
        },
      }}
    >
      <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.75 }}>
        <Stack direction="row" spacing={1.5} alignItems="flex-start">
          <Avatar
            variant="rounded"
            sx={{
              width: 42,
              height: 42,
              fontSize: '0.9375rem',
              fontWeight: 700,
              background: 'linear-gradient(135deg,#6366F1,#8B5CF6)',
            }}
          >
            {agent.name.slice(0, 2).toUpperCase()}
          </Avatar>

          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
              {agent.name}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
              {agent.role}
            </Typography>
          </Box>

          <IconButton size="small" onClick={(e) => setAnchorEl(e.currentTarget)}>
            <MoreVertIcon fontSize="small" />
          </IconButton>
        </Stack>

        <Typography
          variant="body2"
          sx={{
            color: 'text.secondary',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            minHeight: 40,
          }}
        >
          {agent.description || 'No description provided.'}
        </Typography>

        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          <AgentStatusChip status={agent.status} />
          <Chip size="small" variant="outlined" label={agent.llmModel} />
          <Chip size="small" variant="outlined" label={`temp ${agent.temperature}`} />
          {agent.memoryEnabled && (
            <Tooltip title="Memory enabled">
              <Chip size="small" icon={<MemoryIcon />} label="Memory" color="info" variant="outlined" />
            </Tooltip>
          )}
          {agent.graphragEnabled && (
            <Tooltip title="GraphRAG enabled">
              <Chip size="small" icon={<SchemaIcon />} label="GraphRAG" color="secondary" variant="outlined" />
            </Tooltip>
          )}
        </Stack>

        {/* Attached tools */}
        <Box>
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            {agent.toolCount} tool{agent.toolCount === 1 ? '' : 's'} attached
          </Typography>
          <Stack direction="row" spacing={0.5} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
            {agent.tools.slice(0, 5).map((tool) => (
              <Tooltip key={tool.toolId} title={tool.name}>
                <Box
                  sx={(t) => ({
                    width: 28,
                    height: 28,
                    borderRadius: 1.5,
                    display: 'grid',
                    placeItems: 'center',
                    color: t.vars.palette.text.secondary,
                    bgcolor: t.vars.palette.agentic.surfaceHover,
                    border: 1,
                    borderColor: t.vars.palette.divider,
                  })}
                >
                  <ToolIcon slug={tool.icon} fontSize={15} />
                </Box>
              </Tooltip>
            ))}
            {agent.toolCount === 0 && (
              <Typography variant="caption" sx={{ color: 'text.disabled', fontStyle: 'italic' }}>
                None
              </Typography>
            )}
          </Stack>
        </Box>

        <Box sx={{ flex: 1 }} />
        <Divider />

        <Stack direction="row" spacing={1} alignItems="center">
          <Metric label="runs" value={agent.executions.toLocaleString()} />
          <Metric label="avg" value={`${(agent.avgDurationMs / 1000).toFixed(1)}s`} />
          <Metric label="success" value={`${agent.successRate}%`} />

          <Tooltip title={disabled ? 'Enable the agent to run it' : 'Run agent'}>
            <span>
              <IconButton
                color="primary"
                disabled={disabled}
                onClick={() => onRun(agent)}
                sx={(t) => ({ bgcolor: t.vars.palette.agentic.primarySoft })}
              >
                <PlayArrowIcon />
              </IconButton>
            </span>
          </Tooltip>
        </Stack>
      </CardContent>

      <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={close}>
        <MenuItem onClick={act(onEdit)}>
          <ListItemIcon><EditIcon fontSize="small" /></ListItemIcon>
          Edit
        </MenuItem>
        <MenuItem onClick={act(onClone)}>
          <ListItemIcon><ContentCopyIcon fontSize="small" /></ListItemIcon>
          Clone
        </MenuItem>
        <MenuItem onClick={act(onToggle)}>
          <ListItemIcon><PowerIcon fontSize="small" /></ListItemIcon>
          {disabled ? 'Enable' : 'Disable'}
        </MenuItem>
        <Divider />
        <MenuItem onClick={act(onDelete)} sx={{ color: 'error.main' }}>
          <ListItemIcon><DeleteIcon fontSize="small" color="error" /></ListItemIcon>
          Delete
        </MenuItem>
      </Menu>
    </Card>
  );
}
