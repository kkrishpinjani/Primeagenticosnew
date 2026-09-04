'use client';

/**
 * CrewAI pillar — Tools tab (Sprint 22).
 *
 * Reads the platform's real tool registry (`toolApi`, shared with the
 * Tools page and every agent engine — see `crewai_runner/runner.py`'s
 * comment on why the sidecar imports the same registry rather than
 * duplicating tool implementations). Full tool management stays at `/tools`.
 */

import * as React from 'react';
import { Box, Button, Card, CardContent, Chip, Grid, Stack, Typography } from '@mui/material';
import BuildIcon from '@mui/icons-material/Build';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import Link from 'next/link';

import { ToolHealthChip, ToolStatusChip } from '@/components/common/RuntimeChips';
import { EmptyState } from '@/components/common/StateViews';
import type { UseCrewAiResult } from '@/hooks/useCrewAi';

export default function CrewAiTools({ crewAi }: { crewAi: UseCrewAiResult }) {
  const { tools, agents } = crewAi;

  const usersOf = React.useMemo(() => {
    const map = new Map<string, string[]>();
    for (const agent of agents) {
      for (const tool of agent.tools) {
        map.set(tool.toolId, [...(map.get(tool.toolId) ?? []), agent.name]);
      }
    }
    return map;
  }, [agents]);

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Tools any crew agent can be equipped with — the same registry the native and CrewAI sidecar engines both call.
        </Typography>
        <Button component={Link} href="/tools" startIcon={<OpenInNewIcon />} variant="outlined" size="small">
          Manage tools
        </Button>
      </Stack>

      {tools.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState icon={BuildIcon} title="No tools registered" dense />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2}>
          {tools.map((tool) => {
            const users = usersOf.get(tool.toolId) ?? [];
            return (
              <Grid key={tool.toolId} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Card variant="outlined" sx={{ height: '100%' }}>
                  <CardContent>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" noWrap>
                          {tool.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {tool.category}
                        </Typography>
                      </Box>
                      <Stack spacing={0.5} alignItems="flex-end">
                        <ToolStatusChip status={tool.status} />
                        <ToolHealthChip health={tool.health} />
                      </Stack>
                    </Stack>
                    <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 1, mb: 1 }}>
                      {tool.description}
                    </Typography>
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                      {users.length === 0 ? (
                        <Chip size="small" variant="outlined" label="Unused by crew agents" sx={{ color: 'text.disabled' }} />
                      ) : (
                        users.map((name) => <Chip key={name} size="small" label={name} />)
                      )}
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}
    </Stack>
  );
}
