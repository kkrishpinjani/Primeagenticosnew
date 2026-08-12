'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import { motion } from 'framer-motion';

import { MONO_STACK } from '@/theme/theme';
import type {
  GraphHealth,
  GraphStats,
  MemoryHealth,
  MemoryKind,
  MemoryStats,
} from '@/types/knowledge';

const KIND_COLOR: Record<MemoryKind, 'primary' | 'secondary' | 'info'> = {
  vector: 'primary',
  semantic: 'secondary',
  episodic: 'info',
};

const KIND_BLURB: Record<MemoryKind, string> = {
  vector: 'Raw recalled chunks — the classic RAG payload',
  semantic: 'Distilled facts the platform believes to be true',
  episodic: 'What happened, and when',
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
}

function HealthRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={1}>
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        {label}
      </Typography>
      <Typography variant="caption" sx={{ fontWeight: 650, maxWidth: '62%', textAlign: 'right' }}>
        {value}
      </Typography>
    </Stack>
  );
}

export interface MemoryInspectorProps {
  stats: MemoryStats | null;
  memoryHealth: MemoryHealth | null;
  graphStats: GraphStats | null;
  graphHealth: GraphHealth | null;
  reembedding?: boolean;
  onReembed?: () => void;
}

/**
 * Retrieval diagnostics: what is stored, what is actually indexed, and whether
 * the backing services are reachable.
 *
 * The embedded-vs-total gap is the number that matters — unembedded records are
 * invisible to semantic search, which is the usual cause of "why didn't it find
 * that?" reports.
 */
export default function MemoryInspector({
  stats,
  memoryHealth,
  graphStats,
  graphHealth,
  reembedding = false,
  onReembed,
}: MemoryInspectorProps) {
  const store = memoryHealth?.vectorStore;
  const total = stats?.total ?? 0;
  const embedded = stats?.embedded ?? 0;
  const unembedded = stats?.unembedded ?? 0;
  const coverage = total > 0 ? Math.round((embedded / total) * 100) : 0;

  return (
    <Stack spacing={2.5}>
      {store && !store.available && (
        <Alert severity="error">
          Vector store unreachable at {store.url}. Semantic search is unavailable.
          {store.error ? ` ${store.error}` : ''}
        </Alert>
      )}

      {graphHealth && !graphHealth.available && (
        <Alert severity="warning">
          Neo4j unreachable at {graphHealth.uri}. Graph-backed retrieval is unavailable.
          {graphHealth.error ? ` ${graphHealth.error}` : ''}
        </Alert>
      )}

      {unembedded > 0 && (
        <Alert
          severity="warning"
          action={
            onReembed && (
              <Button
                size="small"
                color="inherit"
                startIcon={<AutorenewIcon />}
                onClick={onReembed}
                disabled={reembedding}
              >
                {reembedding ? 'Embedding…' : 'Re-embed'}
              </Button>
            )
          }
        >
          {unembedded} record{unembedded === 1 ? ' is' : 's are'} not embedded and cannot be found
          by semantic search.
        </Alert>
      )}

      {/* Memory composition */}
      <Grid container spacing={2.5}>
        {(['vector', 'semantic', 'episodic'] as MemoryKind[]).map((kind, i) => (
          <Grid key={kind} size={{ xs: 12, sm: 4 }}>
            <Card
              component={motion.div}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: i * 0.06 }}
              sx={{ height: '100%' }}
            >
              <CardContent sx={{ p: 2 }}>
                <Chip size="small" color={KIND_COLOR[kind]} label={kind} sx={{ mb: 1 }} />
                <Typography variant="h5" sx={{ fontWeight: 750 }}>
                  {stats?.counts[kind] ?? 0}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                  {KIND_BLURB[kind]}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Index coverage */}
      <Card>
        <CardContent>
          <Stack spacing={1.5}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="h6">Index coverage</Typography>
              <Tooltip title="Share of memories with a vector in the index">
                <Chip
                  size="small"
                  color={coverage === 100 ? 'success' : coverage >= 80 ? 'warning' : 'error'}
                  label={`${coverage}%`}
                />
              </Tooltip>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={coverage}
              color={coverage === 100 ? 'success' : coverage >= 80 ? 'warning' : 'error'}
            />
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {embedded} of {total} memories embedded · approx{' '}
              {formatBytes(stats?.approxVectorBytes ?? 0)} of vectors
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      {/* Backing services */}
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                <Typography variant="h6">Vector store</Typography>
                <Chip
                  size="small"
                  color={store?.available ? 'success' : 'error'}
                  label={store?.available ? 'online' : 'offline'}
                />
              </Stack>
              <Divider sx={{ mb: 1.5 }} />
              <Stack spacing={0.75}>
                <HealthRow label="Provider" value={store?.provider ?? '—'} />
                <HealthRow
                  label="Endpoint"
                  value={
                    <Box component="span" sx={{ fontFamily: MONO_STACK, fontSize: '0.7rem' }}>
                      {store?.url ?? '—'}
                    </Box>
                  }
                />
                <HealthRow label="Collection" value={store?.collection ?? '—'} />
                <HealthRow label="Points" value={store?.points ?? '—'} />
                <HealthRow label="Dimensions" value={store?.dimensions ?? '—'} />
                <HealthRow
                  label="Embedding model"
                  value={memoryHealth?.embeddingModel?.model ?? '—'}
                />
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                <Typography variant="h6">Knowledge graph</Typography>
                <Chip
                  size="small"
                  color={graphHealth?.available ? 'success' : 'error'}
                  label={graphHealth?.available ? 'online' : 'offline'}
                />
              </Stack>
              <Divider sx={{ mb: 1.5 }} />
              <Stack spacing={0.75}>
                <HealthRow label="Provider" value={graphHealth?.provider ?? '—'} />
                <HealthRow
                  label="Endpoint"
                  value={
                    <Box component="span" sx={{ fontFamily: MONO_STACK, fontSize: '0.7rem' }}>
                      {graphHealth?.uri ?? '—'}
                    </Box>
                  }
                />
                <HealthRow label="Nodes" value={graphStats?.nodes ?? '—'} />
                <HealthRow label="Relationships" value={graphStats?.relationships ?? '—'} />
                <HealthRow label="Created here" value={graphStats?.ownedNodes ?? '—'} />
                <HealthRow label="Labels" value={graphStats?.labels.length ?? '—'} />
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Stack>
  );
}
