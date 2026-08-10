'use client';

import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Link as MuiLink,
  Stack,
  Switch,
  Tooltip,
  Typography,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { motion } from 'framer-motion';

import { ToolHealthChip } from '@/components/common/RuntimeChips';
import ToolIcon from '@/components/common/ToolIcon';
import type { ToolSummary } from '@/types/agent';

export default function ToolCard({
  tool,
  index,
  busy,
  onExecute,
  onToggle,
}: {
  tool: ToolSummary;
  index: number;
  busy: boolean;
  onExecute: (tool: ToolSummary) => void;
  onToggle: (tool: ToolSummary) => void;
}) {
  const enabled = tool.status === 'Loaded';

  return (
    <Card
      component={motion.div}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, delay: Math.min(index * 0.05, 0.4) }}
      whileHover={{ y: -3 }}
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        opacity: enabled ? 1 : 0.68,
        '&:hover': { borderColor: 'primary.main' },
      }}
    >
      <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Stack direction="row" spacing={1.5} alignItems="flex-start">
          <Box
            sx={(t) => ({
              width: 40,
              height: 40,
              flexShrink: 0,
              borderRadius: 2,
              display: 'grid',
              placeItems: 'center',
              color: t.vars.palette.primary.main,
              bgcolor: t.vars.palette.agentic.primarySoft,
            })}
          >
            <ToolIcon slug={tool.icon} fontSize={21} />
          </Box>

          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
              {tool.name}
            </Typography>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {tool.category}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                · v{tool.version}
              </Typography>
            </Stack>
          </Box>

          <Tooltip title={enabled ? 'Disable tool' : 'Enable tool'}>
            <Switch
              size="small"
              checked={enabled}
              onChange={() => onToggle(tool)}
              disabled={busy}
            />
          </Tooltip>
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
          {tool.description}
        </Typography>

        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          <ToolHealthChip health={tool.health} />
          <Chip size="small" variant="outlined" label={`${tool.invocations.toLocaleString()} calls`} />
          {tool.avgLatencyMs > 0 && (
            <Chip size="small" variant="outlined" label={`~${tool.avgLatencyMs} ms`} />
          )}
        </Stack>

        <Box sx={{ flex: 1 }} />
        <Divider />

        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            size="small"
            variant="outlined"
            startIcon={<PlayArrowIcon />}
            onClick={() => onExecute(tool)}
            disabled={!enabled || busy}
          >
            Execute
          </Button>
          {tool.docsUrl && (
            <MuiLink
              href={tool.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              variant="caption"
              underline="hover"
              sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
            >
              Docs <OpenInNewIcon sx={{ fontSize: 13 }} />
            </MuiLink>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
