'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import MemoryIcon from '@mui/icons-material/Memory';
import SearchIcon from '@mui/icons-material/Search';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import PageHeader from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import { MONO_STACK } from '@/theme/theme';
import { memoryApi } from '@/services/knowledgeApi';
import type {
  MemoryEntry,
  MemoryHealth,
  MemoryKind,
  MemorySearchHit,
  MemoryStats,
} from '@/types/knowledge';

const KIND_TABS: { value: MemoryKind | 'all'; label: string; blurb: string }[] = [
  { value: 'all', label: 'All', blurb: 'Everything the platform remembers' },
  { value: 'vector', label: 'Vector', blurb: 'Raw recalled chunks — the classic RAG payload' },
  { value: 'semantic', label: 'Semantic', blurb: 'Distilled facts the platform believes to be true' },
  { value: 'episodic', label: 'Episodic', blurb: 'What happened, and when' },
];

const KIND_COLOR: Record<MemoryKind, 'primary' | 'secondary' | 'info'> = {
  vector: 'primary',
  semantic: 'secondary',
  episodic: 'info',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
}

function MemoryRow({
  entry,
  score,
  index,
  onDelete,
}: {
  entry: MemoryEntry;
  score?: number;
  index: number;
  onDelete: (e: MemoryEntry) => void;
}) {
  return (
    <Card
      component={motion.div}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index * 0.04, 0.3) }}
      sx={{ '&:hover': { borderColor: 'primary.main' } }}
    >
      <CardContent sx={{ p: 2 }}>
        <Stack direction="row" spacing={1.5} alignItems="flex-start">
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 0.75 }} flexWrap="wrap" useFlexGap>
              <Chip size="small" color={KIND_COLOR[entry.kind]} label={entry.kind} />
              <Chip size="small" variant="outlined" label={entry.source} />
              {entry.tags.map((t) => (
                <Chip key={t} size="small" variant="outlined" label={t} sx={{ opacity: 0.75 }} />
              ))}
              {score !== undefined && (
                <Tooltip title="Cosine similarity to your query">
                  <Chip
                    size="small"
                    color="success"
                    label={`${(score * 100).toFixed(1)}% match`}
                  />
                </Tooltip>
              )}
              {!entry.embedded && (
                <Chip size="small" color="warning" label="not embedded" />
              )}
            </Stack>

            <Typography variant="body2" sx={{ lineHeight: 1.65 }}>
              {entry.content}
            </Typography>

            <Stack direction="row" spacing={2} sx={{ mt: 1 }}>
              <Typography variant="caption" sx={{ color: 'text.disabled', fontFamily: MONO_STACK }}>
                {entry.memoryId}
              </Typography>
              {entry.embedded && (
                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                  {entry.dimensions}-dim
                </Typography>
              )}
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                recalled {entry.accessCount}×
              </Typography>
            </Stack>
          </Box>

          <Tooltip title="Delete memory and its vector">
            <IconButton size="small" color="error" onClick={() => onDelete(entry)}>
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </CardContent>
    </Card>
  );
}

function MemoryContent() {
  const { enqueueSnackbar } = useSnackbar();

  const [tab, setTab] = React.useState<MemoryKind | 'all'>('all');
  const [entries, setEntries] = React.useState<MemoryEntry[]>([]);
  const [stats, setStats] = React.useState<MemoryStats | null>(null);
  const [health, setHealth] = React.useState<MemoryHealth | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [query, setQuery] = React.useState('');
  const [searching, setSearching] = React.useState(false);
  const [hits, setHits] = React.useState<MemorySearchHit[] | null>(null);
  const [took, setTook] = React.useState('');

  const [addOpen, setAddOpen] = React.useState(false);
  const [draft, setDraft] = React.useState({ content: '', kind: 'semantic' as MemoryKind });
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<MemoryEntry | null>(null);

  const load = React.useCallback(async (kind: MemoryKind | 'all') => {
    setLoading(true);
    setError(null);
    try {
      const [body, h] = await Promise.all([memoryApi.list(kind), memoryApi.health()]);
      setEntries(body.memories);
      setStats(body.stats);
      setHealth(h);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load memory');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load(tab);
  }, [tab, load]);

  const runSearch = async () => {
    if (!query.trim()) {
      setHits(null);
      return;
    }
    setSearching(true);
    try {
      const res = await memoryApi.search(query.trim(), tab, 10);
      setHits(res.hits);
      setTook(res.took);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Search failed', { variant: 'error' });
    } finally {
      setSearching(false);
    }
  };

  const save = async () => {
    if (draft.content.trim().length < 3) return;
    setSaving(true);
    try {
      await memoryApi.create({ content: draft.content.trim(), kind: draft.kind, source: 'console' });
      enqueueSnackbar('Memory stored and embedded', { variant: 'success' });
      setAddOpen(false);
      setDraft({ content: '', kind: 'semantic' });
      await load(tab);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not store memory', {
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await memoryApi.remove(deleting.memoryId);
      enqueueSnackbar('Memory deleted', { variant: 'success' });
      setDeleting(null);
      setHits(null);
      await load(tab);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', { variant: 'error' });
    }
  };

  const store = health?.vectorStore;
  const showing = hits ?? null;

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Memory Explorer"
        subtitle="Vector, semantic and episodic memory — searched by meaning, not keywords"
        actions={
          <Button startIcon={<AddIcon />} onClick={() => setAddOpen(true)}>
            Add memory
          </Button>
        }
      />

      {store && !store.available && (
        <Alert severity="error">
          Vector store unreachable at {store.url}. {store.error}
        </Alert>
      )}

      {/* Stats */}
      <Grid container spacing={2.5}>
        {[
          { label: 'Total memories', value: stats?.total ?? 0, sub: `${stats?.embedded ?? 0} embedded` },
          { label: 'Vector', value: stats?.counts.vector ?? 0, sub: 'recalled chunks' },
          { label: 'Semantic', value: stats?.counts.semantic ?? 0, sub: 'distilled facts' },
          { label: 'Episodic', value: stats?.counts.episodic ?? 0, sub: 'events' },
          {
            label: 'Index size',
            value: formatBytes(stats?.approxVectorBytes ?? 0),
            sub: `${store?.dimensions ?? 0}-dim vectors`,
          },
        ].map((s, i) => (
          <Grid key={s.label} size={{ xs: 6, sm: 4, lg: 2.4 }}>
            <Card
              component={motion.div}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: i * 0.06 }}
            >
              <CardContent sx={{ p: 2 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {s.label}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 750, mt: 0.5 }}>
                  {s.value}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                  {s.sub}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Search */}
      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <TextField
              fullWidth
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runSearch()}
              placeholder="Ask in plain language — e.g. “how much can we be sued for?”"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ fontSize: 19, color: 'text.disabled' }} />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Button
              onClick={runSearch}
              disabled={searching || !query.trim()}
              startIcon={<AutoAwesomeIcon />}
              sx={{ flexShrink: 0 }}
            >
              {searching ? 'Searching…' : 'Semantic search'}
            </Button>
            {hits && (
              <Button
                variant="text"
                onClick={() => {
                  setHits(null);
                  setQuery('');
                }}
              >
                Clear
              </Button>
            )}
          </Stack>
          {searching && <LinearProgress sx={{ mt: 1.5 }} />}
          {hits && !searching && (
            <Typography variant="caption" sx={{ color: 'text.secondary', mt: 1.5, display: 'block' }}>
              {hits.length} result{hits.length === 1 ? '' : 's'} ranked by cosine similarity · {took}
            </Typography>
          )}
        </CardContent>
      </Card>

      <Card>
        <Tabs value={tab} onChange={(_, v) => { setTab(v); setHits(null); }} sx={{ px: 1 }}>
          {KIND_TABS.map((t) => (
            <Tab key={t.value} value={t.value} label={t.label} />
          ))}
        </Tabs>
        <Divider />
        <Box sx={{ px: 2.5, py: 1.5 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {KIND_TABS.find((t) => t.value === tab)?.blurb}
          </Typography>
        </Box>
      </Card>

      {error ? (
        <Card>
          <CardContent>
            <ErrorState description={error} onRetry={() => load(tab)} />
          </CardContent>
        </Card>
      ) : loading ? (
        <Stack spacing={1.5}>
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} variant="rounded" height={112} />
          ))}
        </Stack>
      ) : (showing ?? entries).length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={MemoryIcon}
              title={showing ? 'No semantic matches' : 'No memories yet'}
              description={
                showing
                  ? 'Nothing in this store is close enough to your query. Try different wording.'
                  : 'Memories are written automatically as agents run, or you can add one here.'
              }
              action={{ label: 'Add memory', onClick: () => setAddOpen(true) }}
            />
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={1.5}>
          {showing
            ? showing.map((h, i) => (
                <MemoryRow
                  key={h.memory.memoryId}
                  entry={h.memory}
                  score={h.score}
                  index={i}
                  onDelete={setDeleting}
                />
              ))
            : entries.map((e, i) => (
                <MemoryRow key={e.memoryId} entry={e} index={i} onDelete={setDeleting} />
              ))}
        </Stack>
      )}

      <Dialog open={addOpen} onClose={saving ? undefined : () => setAddOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle component="div">
          <Typography variant="h6">Add a memory</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            It is embedded on save and becomes searchable immediately.
          </Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              select
              label="Kind"
              value={draft.kind}
              onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as MemoryKind }))}
            >
              {KIND_TABS.filter((t) => t.value !== 'all').map((t) => (
                <MenuItem key={t.value} value={t.value}>
                  {t.label} — {t.blurb}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Content"
              multiline
              rows={5}
              value={draft.content}
              onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
              placeholder="A fact, an event, or a chunk of source material…"
              autoFocus
            />
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setAddOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || draft.content.trim().length < 3}>
            {saving ? 'Embedding…' : 'Store memory'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete memory"
        message="This removes the record and its vector from the index. It cannot be undone."
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </Stack>
  );
}

export default function MemoryPage() {
  return (
    <AppShell>
      <MemoryContent />
    </AppShell>
  );
}
