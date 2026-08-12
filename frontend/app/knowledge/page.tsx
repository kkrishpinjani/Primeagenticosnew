'use client';

import * as React from 'react';
import {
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
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Skeleton,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks';
import MemoryIcon from '@mui/icons-material/Memory';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import PageHeader from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import MemoryInspector, { formatBytes } from '@/components/graphrag/MemoryInspector';
import ChatflowPanel from '@/components/knowledge/ChatflowPanel';
import DocumentUploader from '@/components/knowledge/DocumentUploader';
import EvaluationPanel from '@/components/knowledge/EvaluationPanel';
import KnowledgeBaseCard from '@/components/knowledge/KnowledgeBaseCard';
import SearchPanel from '@/components/knowledge/SearchPanel';
import AppShell from '@/components/layout/AppShell';
import { useKnowledge } from '@/hooks/useKnowledge';
import { MONO_STACK } from '@/theme/theme';
import type {
  Chatflow,
  ChatflowFormData,
  KnowledgeBase,
  KnowledgeBaseFormData,
  KnowledgeProvider,
  MemoryEntry,
  MemoryKind,
} from '@/types/knowledge';

type StudioTab =
  | 'overview'
  | 'bases'
  | 'search'
  | 'chat'
  | 'library'
  | 'evaluation'
  | 'diagnostics';

const EMPTY_CHATFLOW: ChatflowFormData = {
  name: '',
  description: '',
  knowledgeBaseId: null,
  llm: '',
  temperature: 0.2,
  systemPrompt: '',
  topK: 5,
  hybridSearch: true,
};

const EMPTY_BASE: KnowledgeBaseFormData = {
  name: '',
  description: '',
  provider: 'Local',
  chunkSize: 1200,
  chunkOverlap: 150,
};

const KIND_COLOR: Record<MemoryKind, 'primary' | 'secondary' | 'info'> = {
  vector: 'primary',
  semantic: 'secondary',
  episodic: 'info',
};

const KIND_OPTIONS: { value: MemoryKind; label: string; blurb: string }[] = [
  { value: 'vector', label: 'Vector', blurb: 'Raw recalled chunks' },
  { value: 'semantic', label: 'Semantic', blurb: 'Distilled facts' },
  { value: 'episodic', label: 'Episodic', blurb: 'What happened, and when' },
];

function KnowledgeContent() {
  const { enqueueSnackbar } = useSnackbar();
  const k = useKnowledge();

  const [tab, setTab] = React.useState<StudioTab>('overview');
  const [addOpen, setAddOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<{ content: string; kind: MemoryKind }>({
    content: '',
    kind: 'semantic',
  });
  const [saving, setSaving] = React.useState(false);
  const [reembedding, setReembedding] = React.useState(false);
  const [deleting, setDeleting] = React.useState<MemoryEntry | null>(null);

  const [baseFormOpen, setBaseFormOpen] = React.useState(false);
  const [editingBase, setEditingBase] = React.useState<KnowledgeBase | null>(null);
  const [baseDraft, setBaseDraft] = React.useState<KnowledgeBaseFormData>(EMPTY_BASE);
  const [savingBase, setSavingBase] = React.useState(false);
  const [deletingBase, setDeletingBase] = React.useState<KnowledgeBase | null>(null);
  const [uploaderFor, setUploaderFor] = React.useState<KnowledgeBase | null>(null);

  const openBaseForm = (base: KnowledgeBase | null) => {
    setEditingBase(base);
    setBaseDraft(
      base
        ? {
            name: base.name,
            description: base.description,
            provider: base.provider,
            chunkSize: base.chunkSize,
            chunkOverlap: base.chunkOverlap,
          }
        : EMPTY_BASE,
    );
    setBaseFormOpen(true);
  };

  const saveBase = async () => {
    if (baseDraft.name.trim().length < 2) return;
    setSavingBase(true);
    try {
      if (editingBase) {
        await k.updateBase(editingBase.knowledgeBaseId, baseDraft);
        enqueueSnackbar('Knowledge base updated', { variant: 'success' });
      } else {
        await k.createBase(baseDraft);
        enqueueSnackbar('Knowledge base created', { variant: 'success' });
      }
      setBaseFormOpen(false);
      setEditingBase(null);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not save', {
        variant: 'error',
      });
    } finally {
      setSavingBase(false);
    }
  };

  const confirmDeleteBase = async () => {
    if (!deletingBase) return;
    try {
      await k.deleteBase(deletingBase.knowledgeBaseId);
      enqueueSnackbar(`${deletingBase.name} deleted`, { variant: 'success' });
      setDeletingBase(null);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', {
        variant: 'error',
      });
    }
  };

  const [flowFormOpen, setFlowFormOpen] = React.useState(false);
  const [editingFlow, setEditingFlow] = React.useState<Chatflow | null>(null);
  const [flowDraft, setFlowDraft] = React.useState<ChatflowFormData>(EMPTY_CHATFLOW);
  const [savingFlow, setSavingFlow] = React.useState(false);
  const [deletingFlow, setDeletingFlow] = React.useState<Chatflow | null>(null);

  const openFlowForm = (flow: Chatflow | null) => {
    setEditingFlow(flow);
    setFlowDraft(
      flow
        ? {
            name: flow.name,
            description: flow.description,
            knowledgeBaseId: flow.knowledgeBaseId,
            llm: flow.llm,
            temperature: flow.temperature,
            systemPrompt: flow.systemPrompt,
            topK: flow.topK,
            hybridSearch: flow.hybridSearch,
          }
        : EMPTY_CHATFLOW,
    );
    setFlowFormOpen(true);
  };

  const saveFlow = async () => {
    if (flowDraft.name.trim().length < 2) return;
    setSavingFlow(true);
    try {
      if (editingFlow) {
        await k.updateChatflow(editingFlow.chatflowId, flowDraft);
        enqueueSnackbar('Chatflow updated', { variant: 'success' });
      } else {
        await k.createChatflow(flowDraft);
        enqueueSnackbar('Chatflow created', { variant: 'success' });
      }
      setFlowFormOpen(false);
      setEditingFlow(null);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not save', {
        variant: 'error',
      });
    } finally {
      setSavingFlow(false);
    }
  };

  const confirmDeleteFlow = async () => {
    if (!deletingFlow) return;
    try {
      await k.deleteChatflow(deletingFlow.chatflowId);
      enqueueSnackbar(`${deletingFlow.name} deleted`, { variant: 'success' });
      setDeletingFlow(null);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', {
        variant: 'error',
      });
    }
  };

  const openUploader = (knowledgeBaseId: string) => {
    const base = k.bases.find((b) => b.knowledgeBaseId === knowledgeBaseId) ?? null;
    setUploaderFor(base);
    if (base) void k.loadDocuments(base.knowledgeBaseId);
  };

  const save = async () => {
    if (draft.content.trim().length < 3) return;
    setSaving(true);
    try {
      await k.createMemory(draft.content.trim(), draft.kind);
      enqueueSnackbar('Memory stored and embedded', { variant: 'success' });
      setAddOpen(false);
      setDraft({ content: '', kind: 'semantic' });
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
      await k.deleteMemory(deleting.memoryId);
      enqueueSnackbar('Memory deleted', { variant: 'success' });
      setDeleting(null);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', { variant: 'error' });
    }
  };

  const reembed = async () => {
    setReembedding(true);
    try {
      const res = await k.reembed();
      enqueueSnackbar(
        `Embedded ${res.embedded}${res.failed ? `, ${res.failed} failed` : ''}`,
        { variant: res.failed ? 'warning' : 'success' },
      );
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Re-embed failed', {
        variant: 'error',
      });
    } finally {
      setReembedding(false);
    }
  };

  const tiles = [
    {
      label: 'Knowledge bases',
      value: k.dashboard.knowledgeBases,
      sub: `${k.dashboard.documents} documents`,
    },
    { label: 'Memories', value: k.dashboard.memories, sub: `${k.dashboard.embedded} embedded` },
    { label: 'Semantic', value: k.stats?.counts.semantic ?? 0, sub: 'distilled facts' },
    { label: 'Episodic', value: k.stats?.counts.episodic ?? 0, sub: 'events' },
    {
      label: 'Graph',
      value: k.dashboard.graphNodes,
      sub: `${k.dashboard.graphRelationships} relationships`,
    },
    {
      label: 'Index size',
      value: formatBytes(k.dashboard.approxVectorBytes),
      sub: `${k.memoryHealth?.vectorStore?.dimensions ?? 0}-dim vectors`,
    },
  ];

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Knowledge Studio"
        subtitle="Enterprise memory, semantic retrieval and graph-backed knowledge in one place"
        actions={
          <Stack direction="row" spacing={1.5}>
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={k.refresh}
              disabled={k.loading}
            >
              Refresh
            </Button>
            {tab === 'bases' ? (
              <Button startIcon={<AddIcon />} onClick={() => openBaseForm(null)}>
                New knowledge base
              </Button>
            ) : tab === 'chat' ? (
              <Button startIcon={<AddIcon />} onClick={() => openFlowForm(null)}>
                New chatflow
              </Button>
            ) : (
              <Button startIcon={<AddIcon />} onClick={() => setAddOpen(true)}>
                Add memory
              </Button>
            )}
          </Stack>
        }
      />

      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v as StudioTab)} variant="scrollable" sx={{ px: 1 }}>
          <Tab value="overview" label="Overview" />
          <Tab value="bases" label={`Knowledge bases (${k.bases.length})`} />
          <Tab value="search" label="Semantic search" />
          <Tab value="chat" label={`Chatflows (${k.chatflows.length})`} />
          <Tab value="library" label={`Library (${k.stats?.total ?? 0})`} />
          <Tab value="evaluation" label="Evaluation" />
          <Tab value="diagnostics" label="Diagnostics" />
        </Tabs>
      </Card>

      {k.error ? (
        <Card>
          <CardContent>
            <ErrorState description={k.error} onRetry={k.refresh} />
          </CardContent>
        </Card>
      ) : tab === 'overview' ? (
        <>
          <Grid container spacing={2.5}>
            {tiles.map((t, i) => (
              <Grid key={t.label} size={{ xs: 6, sm: 4, lg: 2 }}>
                <Card
                  component={motion.div}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: i * 0.05 }}
                >
                  <CardContent sx={{ p: 2 }}>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {t.label}
                    </Typography>
                    <Typography variant="h5" sx={{ fontWeight: 750, mt: 0.5 }}>
                      {k.loading ? <Skeleton width={60} /> : t.value}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      {t.sub}
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>

          <MemoryInspector
            stats={k.stats}
            memoryHealth={k.memoryHealth}
            graphStats={k.graphStats}
            graphHealth={k.graphHealth}
            reembedding={reembedding}
            onReembed={reembed}
          />
        </>
      ) : tab === 'bases' ? (
        k.basesLoading ? (
          <Grid container spacing={2.5}>
            {Array.from({ length: 3 }).map((_, i) => (
              <Grid key={i} size={{ xs: 12, md: 6, xl: 4 }}>
                <Skeleton variant="rounded" height={280} />
              </Grid>
            ))}
          </Grid>
        ) : k.bases.length === 0 ? (
          <Card>
            <CardContent>
              <EmptyState
                icon={LibraryBooksIcon}
                title="No knowledge bases yet"
                description="Create a base, upload documents, and they are chunked and embedded into the shared vector index."
                action={{ label: 'New knowledge base', onClick: () => openBaseForm(null) }}
              />
            </CardContent>
          </Card>
        ) : (
          <Grid container spacing={2.5}>
            {k.bases.map((base, i) => (
              <Grid key={base.knowledgeBaseId} size={{ xs: 12, md: 6, xl: 4 }}>
                <KnowledgeBaseCard
                  knowledgeBase={base}
                  index={i}
                  onOpen={openUploader}
                  onUpload={openUploader}
                  onEdit={() => openBaseForm(base)}
                  onDelete={() => setDeletingBase(base)}
                />
              </Grid>
            ))}
          </Grid>
        )
      ) : tab === 'search' ? (
        <SearchPanel
          hits={k.hits}
          took={k.took}
          searching={k.searching}
          kind={k.kind}
          onKindChange={k.setKind}
          onSearch={k.search}
          onClear={k.clearSearch}
        />
      ) : tab === 'chat' ? (
        <ChatflowPanel
          chatflows={k.chatflows}
          bases={k.bases}
          loading={k.chatflowsLoading}
          onCreate={() => openFlowForm(null)}
          onEdit={openFlowForm}
          onDelete={setDeletingFlow}
          onExecute={k.executeChatflow}
        />
      ) : tab === 'evaluation' ? (
        <EvaluationPanel
          evaluations={k.evaluations}
          summary={k.evaluationSummary}
          loading={k.evaluationsLoading}
          onRun={k.runEvaluation}
          onDelete={k.deleteEvaluation}
        />
      ) : tab === 'library' ? (
        <>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <TextField
              fullWidth
              value={k.filter}
              onChange={(e) => k.setFilter(e.target.value)}
              placeholder="Filter the library by content, source or tag…"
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
            <TextField
              select
              label="Kind"
              value={k.kind}
              onChange={(e) => k.setKind(e.target.value as MemoryKind | 'all')}
              sx={{ minWidth: 160 }}
            >
              <MenuItem value="all">All kinds</MenuItem>
              {KIND_OPTIONS.map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  {o.label}
                </MenuItem>
              ))}
            </TextField>
          </Stack>

          {k.loading ? (
            <Stack spacing={1.5}>
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} variant="rounded" height={112} />
              ))}
            </Stack>
          ) : k.filteredMemories.length === 0 ? (
            <Card>
              <CardContent>
                <EmptyState
                  icon={MemoryIcon}
                  title={k.filter.trim() ? 'No matching memories' : 'Nothing stored yet'}
                  description={
                    k.filter.trim()
                      ? 'No record matches your filter. Try different wording.'
                      : 'Memories are written automatically as agents run, or you can add one here.'
                  }
                  action={
                    k.filter.trim()
                      ? { label: 'Clear filter', onClick: () => k.setFilter('') }
                      : { label: 'Add memory', onClick: () => setAddOpen(true) }
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <Stack spacing={1.5}>
              {k.filteredMemories.map((entry, i) => (
                <Card
                  key={entry.memoryId}
                  component={motion.div}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(i * 0.04, 0.3) }}
                  sx={{ '&:hover': { borderColor: 'primary.main' } }}
                >
                  <CardContent sx={{ p: 2 }}>
                    <Stack direction="row" spacing={1.5} alignItems="flex-start">
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack
                          direction="row"
                          spacing={0.75}
                          alignItems="center"
                          flexWrap="wrap"
                          useFlexGap
                          sx={{ mb: 0.75 }}
                        >
                          <Chip size="small" color={KIND_COLOR[entry.kind]} label={entry.kind} />
                          <Chip size="small" variant="outlined" label={entry.source} />
                          {entry.tags.map((t) => (
                            <Chip
                              key={t}
                              size="small"
                              variant="outlined"
                              label={t}
                              sx={{ opacity: 0.75 }}
                            />
                          ))}
                          {!entry.embedded && (
                            <Tooltip title="Invisible to semantic search until embedded">
                              <Chip size="small" color="warning" label="not embedded" />
                            </Tooltip>
                          )}
                        </Stack>

                        <Typography variant="body2" sx={{ lineHeight: 1.65 }}>
                          {entry.content}
                        </Typography>

                        <Stack direction="row" spacing={2} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                          <Typography
                            variant="caption"
                            sx={{ color: 'text.disabled', fontFamily: MONO_STACK }}
                          >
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
                        <IconButton size="small" color="error" onClick={() => setDeleting(entry)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </CardContent>
                </Card>
              ))}
            </Stack>
          )}
        </>
      ) : (
        <MemoryInspector
          stats={k.stats}
          memoryHealth={k.memoryHealth}
          graphStats={k.graphStats}
          graphHealth={k.graphHealth}
          reembedding={reembedding}
          onReembed={reembed}
        />
      )}

      <Dialog
        open={addOpen}
        onClose={saving ? undefined : () => setAddOpen(false)}
        maxWidth="sm"
        fullWidth
      >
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
              {KIND_OPTIONS.map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  {o.label} — {o.blurb}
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

      {/* Knowledge base create / edit */}
      <Dialog
        open={baseFormOpen}
        onClose={savingBase ? undefined : () => setBaseFormOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle component="div">
          <Typography variant="h6">
            {editingBase ? 'Edit knowledge base' : 'New knowledge base'}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Chunk settings apply to documents uploaded after saving.
          </Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Name"
              value={baseDraft.name}
              onChange={(e) => setBaseDraft((d) => ({ ...d, name: e.target.value }))}
              autoFocus
            />
            <TextField
              label="Description"
              multiline
              rows={3}
              value={baseDraft.description}
              onChange={(e) => setBaseDraft((d) => ({ ...d, description: e.target.value }))}
              placeholder="What lives in this base, and who should use it?"
            />
            <TextField
              select
              label="Provider"
              value={baseDraft.provider}
              onChange={(e) =>
                setBaseDraft((d) => ({ ...d, provider: e.target.value as KnowledgeProvider }))
              }
              helperText="Local uses this platform's embedding model and vector store."
            >
              <MenuItem value="Local">Local</MenuItem>
              <MenuItem value="Dify">Dify</MenuItem>
              <MenuItem value="Custom">Custom</MenuItem>
            </TextField>
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                type="number"
                label="Chunk size"
                value={baseDraft.chunkSize}
                onChange={(e) =>
                  setBaseDraft((d) => ({ ...d, chunkSize: Number(e.target.value) }))
                }
                helperText="Characters per chunk (200–8000)"
              />
              <TextField
                fullWidth
                type="number"
                label="Overlap"
                value={baseDraft.chunkOverlap}
                onChange={(e) =>
                  setBaseDraft((d) => ({ ...d, chunkOverlap: Number(e.target.value) }))
                }
                helperText="Carried between chunks"
              />
            </Stack>
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setBaseFormOpen(false)} disabled={savingBase}>
            Cancel
          </Button>
          <Button onClick={saveBase} disabled={savingBase || baseDraft.name.trim().length < 2}>
            {savingBase ? 'Saving…' : editingBase ? 'Save changes' : 'Create'}
          </Button>
        </DialogActions>
      </Dialog>

      <DocumentUploader
        open={Boolean(uploaderFor)}
        knowledgeBase={uploaderFor}
        documents={k.documents}
        loading={k.documentsLoading}
        onClose={() => setUploaderFor(null)}
        onUpload={async (file, onProgress) => {
          if (!uploaderFor) return;
          await k.uploadDocument(uploaderFor.knowledgeBaseId, file, onProgress);
        }}
        onReindex={async (documentId) => {
          if (!uploaderFor) return;
          await k.reindexDocument(uploaderFor.knowledgeBaseId, documentId);
        }}
        onDelete={async (documentId) => {
          if (!uploaderFor) return;
          await k.deleteDocument(uploaderFor.knowledgeBaseId, documentId);
        }}
      />

      {/* Chatflow create / edit */}
      <Dialog
        open={flowFormOpen}
        onClose={savingFlow ? undefined : () => setFlowFormOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle component="div">
          <Typography variant="h6">
            {editingFlow ? 'Edit chatflow' : 'New chatflow'}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Binds a knowledge base to a model for grounded question answering.
          </Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Name"
              value={flowDraft.name}
              onChange={(e) => setFlowDraft((d) => ({ ...d, name: e.target.value }))}
              autoFocus
            />
            <TextField
              label="Description"
              multiline
              rows={2}
              value={flowDraft.description}
              onChange={(e) =>
                setFlowDraft((d) => ({ ...d, description: e.target.value }))
              }
            />
            <TextField
              select
              label="Knowledge base"
              value={flowDraft.knowledgeBaseId ?? ''}
              onChange={(e) =>
                setFlowDraft((d) => ({ ...d, knowledgeBaseId: e.target.value || null }))
              }
              helperText="Leave unset to search all memory, not just one base."
            >
              <MenuItem value="">All memory</MenuItem>
              {k.bases.map((b) => (
                <MenuItem key={b.knowledgeBaseId} value={b.knowledgeBaseId}>
                  {b.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Model"
              value={flowDraft.llm}
              onChange={(e) => setFlowDraft((d) => ({ ...d, llm: e.target.value }))}
              placeholder="Leave blank for the platform default"
            />
            <TextField
              label="System prompt"
              multiline
              rows={3}
              value={flowDraft.systemPrompt}
              onChange={(e) =>
                setFlowDraft((d) => ({ ...d, systemPrompt: e.target.value }))
              }
              placeholder="Leave blank to use the grounded-answer default."
            />
            <Stack direction="row" spacing={2} alignItems="center">
              <TextField
                type="number"
                label="Top K"
                value={flowDraft.topK}
                onChange={(e) =>
                  setFlowDraft((d) => ({ ...d, topK: Number(e.target.value) }))
                }
                sx={{ width: 110 }}
              />
              <TextField
                type="number"
                label="Temperature"
                value={flowDraft.temperature}
                onChange={(e) =>
                  setFlowDraft((d) => ({ ...d, temperature: Number(e.target.value) }))
                }
                slotProps={{ htmlInput: { step: 0.1, min: 0, max: 2 } }}
                sx={{ width: 130 }}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={flowDraft.hybridSearch}
                    onChange={(e) =>
                      setFlowDraft((d) => ({ ...d, hybridSearch: e.target.checked }))
                    }
                  />
                }
                label={<Typography variant="body2">Hybrid</Typography>}
              />
            </Stack>
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setFlowFormOpen(false)} disabled={savingFlow}>
            Cancel
          </Button>
          <Button onClick={saveFlow} disabled={savingFlow || flowDraft.name.trim().length < 2}>
            {savingFlow ? 'Saving…' : editingFlow ? 'Save changes' : 'Create'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingFlow)}
        title="Delete chatflow"
        message={`Delete "${deletingFlow?.name}"? Its configuration is removed; documents and memories are untouched.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeletingFlow(null)}
        onConfirm={confirmDeleteFlow}
      />

      <ConfirmDialog
        open={Boolean(deletingBase)}
        title="Delete knowledge base"
        message={`Delete "${deletingBase?.name}"? Its documents and their vectors are removed from the index too.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeletingBase(null)}
        onConfirm={confirmDeleteBase}
      />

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

export default function KnowledgeStudioPage() {
  return (
    <AppShell>
      <KnowledgeContent />
    </AppShell>
  );
}
