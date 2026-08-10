'use client';

import * as React from 'react';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Grid,
  InputAdornment,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import BuildIcon from '@mui/icons-material/Build';
import SearchIcon from '@mui/icons-material/Search';
import { useSnackbar } from 'notistack';

import PageHeader from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import ToolCard from '@/components/tools/ToolCard';
import { toolApi } from '@/services/runtimeApi';
import type { ToolSummary } from '@/types/agent';

function ToolsContent() {
  const { enqueueSnackbar } = useSnackbar();

  const [tools, setTools] = React.useState<ToolSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState('All');
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTools(await toolApi.list());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the tool catalog');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const categories = React.useMemo(
    () => ['All', ...Array.from(new Set(tools.map((t) => t.category))).sort()],
    [tools],
  );

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return tools.filter(
      (t) =>
        (category === 'All' || t.category === category) &&
        (!q || t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)),
    );
  }, [tools, query, category]);

  const execute = async (tool: ToolSummary) => {
    setBusyId(tool.toolId);
    try {
      // Send no arguments: real tools have real signatures, and the backend
      // supplies a representative payload per tool. A generic {query: …} blob
      // fails every one of them.
      const res = await toolApi.execute(tool.toolId, {});
      enqueueSnackbar(
        res.success
          ? `${tool.name} returned in ${res.durationMs} ms`
          : `${tool.name} failed: ${res.error}`,
        { variant: res.success ? 'success' : 'error', autoHideDuration: res.success ? 3500 : 8000 },
      );
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Execution failed', {
        variant: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const toggle = async (tool: ToolSummary) => {
    setBusyId(tool.toolId);
    try {
      const updated = await toolApi.toggle(tool.toolId);
      setTools((prev) => prev.map((t) => (t.toolId === updated.toolId ? updated : t)));
      enqueueSnackbar(`${tool.name} ${updated.status.toLowerCase()}`, { variant: 'info' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Update failed', { variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const loaded = tools.filter((t) => t.status === 'Loaded').length;
  const unhealthy = tools.filter((t) => t.health !== 'Healthy').length;

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Tool Catalog"
        subtitle="Capabilities your agents can invoke at runtime"
        actions={
          <Stack direction="row" spacing={1}>
            <Chip color="success" variant="outlined" label={`${loaded} loaded`} />
            {unhealthy > 0 && (
              <Chip color="warning" variant="outlined" label={`${unhealthy} degraded`} />
            )}
          </Stack>
        }
      />

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center">
        <TextField
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tools…"
          sx={{ flex: 1, maxWidth: { sm: 380 }, width: '100%' }}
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
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          {categories.map((c) => (
            <Chip
              key={c}
              label={c}
              onClick={() => setCategory(c)}
              color={category === c ? 'primary' : 'default'}
              variant={category === c ? 'filled' : 'outlined'}
              sx={{ cursor: 'pointer' }}
            />
          ))}
        </Stack>
      </Stack>

      {error ? (
        <Card>
          <CardContent>
            <ErrorState description={error} onRetry={load} />
          </CardContent>
        </Card>
      ) : loading ? (
        <Grid container spacing={2.5}>
          {Array.from({ length: 8 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, lg: 4, xl: 3 }}>
              <Skeleton variant="rounded" height={250} />
            </Grid>
          ))}
        </Grid>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={BuildIcon}
              title="No tools match your filters"
              description="Try a different search term or pick another category."
              action={{
                label: 'Clear filters',
                onClick: () => {
                  setQuery('');
                  setCategory('All');
                },
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          {visible.map((tool, i) => (
            <Grid key={tool.toolId} size={{ xs: 12, sm: 6, lg: 4, xl: 3 }}>
              <ToolCard
                tool={tool}
                index={i}
                busy={busyId === tool.toolId}
                onExecute={execute}
                onToggle={toggle}
              />
            </Grid>
          ))}
        </Grid>
      )}
    </Stack>
  );
}

export default function ToolsPage() {
  return (
    <AppShell>
      <ToolsContent />
    </AppShell>
  );
}
