'use client';

/**
 * Embedded Dify AI Application Studio — Knowledge / RAG (Sprint 20).
 *
 * Every knowledge base here is a real Dify dataset, created through Dify's
 * documented Knowledge API (`POST /datasets`) and populated with real
 * documents (`.../document/create-by-file`). Retrieval testing calls Dify's
 * real hit-testing endpoint — results shown are genuine search hits, not
 * illustrative placeholders.
 */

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
  LinearProgress,
  MenuItem,
  Skeleton,
  Slider,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DescriptionIcon from '@mui/icons-material/Description';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import SearchIcon from '@mui/icons-material/Search';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { DifyKnowledgeBase, DifyKnowledgeCreatePayload, DifyKnowledgeDocument, DifyRetrievalOptions, DifyRetrievalResult } from '@/types/dify';

interface DifyKnowledgeProps {
  knowledgeBases: DifyKnowledgeBase[];
  loading?: boolean;
  onCreate: (payload: DifyKnowledgeCreatePayload) => Promise<DifyKnowledgeBase>;
  onDelete: (knowledgeId: string) => Promise<void>;
  fetchDocuments: (knowledgeId: string) => Promise<DifyKnowledgeDocument[]>;
  onUploadDocument: (knowledgeId: string, file: File) => Promise<DifyKnowledgeDocument>;
  onDeleteDocument: (knowledgeId: string, documentId: string) => Promise<void>;
  onTestRetrieval: (knowledgeId: string, query: string, options: DifyRetrievalOptions) => Promise<DifyRetrievalResult[]>;
}

const EMPTY_FORM: DifyKnowledgeCreatePayload = {
  name: '',
  description: '',
  embeddingModel: 'text-embedding-3-small',
  retrievalMode: 'hybrid',
  visibility: 'private',
  baseUrl: 'https://api.dify.ai/v1',
  apiKey: '',
};

const DEFAULT_RETRIEVAL: DifyRetrievalOptions = { topK: 5, scoreThreshold: 0.5, searchMode: 'hybrid' };

const STATUS_COLOR: Record<DifyKnowledgeBase['status'], 'default' | 'success' | 'warning' | 'error'> = {
  ready: 'success',
  indexing: 'warning',
  pending: 'default',
  failed: 'error',
};

export default function DifyKnowledge({ knowledgeBases, loading = false, onCreate, onDelete, fetchDocuments, onUploadDocument, onDeleteDocument, onTestRetrieval }: DifyKnowledgeProps) {
  const [selected, setSelected] = React.useState<DifyKnowledgeBase | null>(null);
  const [tab, setTab] = React.useState<'documents' | 'retrieval'>('documents');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [form, setForm] = React.useState(EMPTY_FORM);
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  const [documents, setDocuments] = React.useState<DifyKnowledgeDocument[]>([]);
  const [loadingDocuments, setLoadingDocuments] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = React.useState('');
  const [options, setOptions] = React.useState<DifyRetrievalOptions>(DEFAULT_RETRIEVAL);
  const [results, setResults] = React.useState<DifyRetrievalResult[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!selected && knowledgeBases.length > 0) setSelected(knowledgeBases[0]);
    else if (selected) {
      const fresh = knowledgeBases.find((k) => k.knowledgeId === selected.knowledgeId);
      if (!fresh) setSelected(knowledgeBases[0] ?? null);
    }
  }, [knowledgeBases, selected]);

  const loadDocuments = React.useCallback(
    async (knowledgeId: string) => {
      setLoadingDocuments(true);
      try {
        setDocuments(await fetchDocuments(knowledgeId));
      } finally {
        setLoadingDocuments(false);
      }
    },
    [fetchDocuments],
  );

  React.useEffect(() => {
    if (selected) void loadDocuments(selected.knowledgeId);
    else setDocuments([]);
    setResults(null);
  }, [selected, loadDocuments]);

  const handleCreate = async () => {
    if (!form.name.trim() || !form.baseUrl.trim() || !form.apiKey.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const created = await onCreate({ ...form, name: form.name.trim() });
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      setSelected(created);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create this dataset in Dify.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpload = async (file: File) => {
    if (!selected) return;
    setUploading(true);
    try {
      await onUploadDocument(selected.knowledgeId, file);
      await loadDocuments(selected.knowledgeId);
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDocument = async (documentId: string) => {
    if (!selected) return;
    await onDeleteDocument(selected.knowledgeId, documentId);
    await loadDocuments(selected.knowledgeId);
  };

  const handleSearch = async () => {
    if (!selected || !query.trim()) return;
    setSearching(true);
    setSearchError(null);
    try {
      setResults(await onTestRetrieval(selected.knowledgeId, query.trim(), options));
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Retrieval test failed.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <Grid container spacing={3}>
      {/* ============================================================ List */}
      <Grid size={{ xs: 12, md: 4 }}>
        <Stack spacing={2}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              Knowledge Bases
            </Typography>
            <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={() => setCreateOpen(true)}>
              New
            </Button>
          </Box>

          {loading ? (
            <Stack spacing={1.5}>
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} variant="rounded" height={72} />
              ))}
            </Stack>
          ) : knowledgeBases.length === 0 ? (
            <Card>
              <CardContent>
                <EmptyState icon={MenuBookIcon} title="No knowledge bases" description="Create a real Dify dataset to power RAG for your applications." dense />
              </CardContent>
            </Card>
          ) : (
            <Stack spacing={1.5}>
              {knowledgeBases.map((kb, i) => (
                <Card
                  key={kb.knowledgeId}
                  component={motion.div}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.24, delay: Math.min(i * 0.03, 0.24) }}
                  variant="outlined"
                  sx={(t) => ({
                    cursor: 'pointer',
                    borderColor: kb.knowledgeId === selected?.knowledgeId ? 'primary.main' : t.vars.palette.divider,
                    borderWidth: kb.knowledgeId === selected?.knowledgeId ? 2 : 1,
                  })}
                  onClick={() => setSelected(kb)}
                >
                  <CardContent sx={{ py: 1.5 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 600 }} noWrap>
                          {kb.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {kb.documentCount} docs · {kb.chunkCount} chunks
                        </Typography>
                      </Box>
                      <Chip size="small" label={kb.status} color={STATUS_COLOR[kb.status]} variant="outlined" />
                    </Stack>
                  </CardContent>
                </Card>
              ))}
            </Stack>
          )}
        </Stack>
      </Grid>

      {/* ========================================================== Detail */}
      <Grid size={{ xs: 12, md: 8 }}>
        {!selected ? (
          <Card>
            <CardContent>
              <EmptyState icon={MenuBookIcon} title="Select a knowledge base" description="Choose a knowledge base on the left, or create a new one." />
            </CardContent>
          </Card>
        ) : (
          <Stack spacing={2}>
            <Card>
              <CardContent>
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
                  <Box>
                    <Typography variant="h6" sx={{ fontWeight: 700 }}>
                      {selected.name}
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {selected.description || 'No description'}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Chip size="small" label={selected.retrievalMode} variant="outlined" />
                    <Tooltip title="Removes this dataset from AgenticOS and from Dify">
                      <IconButton color="error" size="small" onClick={() => void onDelete(selected.knowledgeId)}>
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>

            <Card>
              <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable">
                <Tab value="documents" label="Documents" icon={<DescriptionIcon fontSize="small" />} iconPosition="start" />
                <Tab value="retrieval" label="Retrieval Test" icon={<SearchIcon fontSize="small" />} iconPosition="start" />
              </Tabs>
              <Divider />
              <CardContent>
                {tab === 'documents' && (
                  <Stack spacing={2}>
                    <Box>
                      <input
                        ref={fileInputRef}
                        type="file"
                        hidden
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleUpload(file);
                          e.target.value = '';
                        }}
                      />
                      <Button variant="outlined" startIcon={<UploadFileIcon />} disabled={uploading} onClick={() => fileInputRef.current?.click()}>
                        {uploading ? 'Uploading…' : 'Upload Document'}
                      </Button>
                    </Box>
                    {uploading && <LinearProgress />}

                    {loadingDocuments ? (
                      <Skeleton variant="rounded" height={120} />
                    ) : documents.length === 0 ? (
                      <EmptyState icon={DescriptionIcon} title="No documents yet" description="Upload a file to index it into this Dify dataset." dense />
                    ) : (
                      <Stack spacing={1}>
                        {documents.map((doc) => (
                          <Card key={doc.documentId} variant="outlined" sx={{ p: 1.5 }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center">
                              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                                <DescriptionIcon fontSize="small" color="primary" />
                                <Box sx={{ minWidth: 0 }}>
                                  <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                                    {doc.name}
                                  </Typography>
                                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                                    {(doc.sizeBytes / 1024).toFixed(1)} KB · {doc.chunkCount} chunks
                                  </Typography>
                                </Box>
                              </Stack>
                              <Stack direction="row" spacing={1} alignItems="center">
                                <Chip size="small" label={doc.status} color={STATUS_COLOR[doc.status]} variant="outlined" />
                                <IconButton size="small" onClick={() => void handleDeleteDocument(doc.documentId)}>
                                  <DeleteOutlineIcon fontSize="small" />
                                </IconButton>
                              </Stack>
                            </Stack>
                          </Card>
                        ))}
                      </Stack>
                    )}
                  </Stack>
                )}

                {tab === 'retrieval' && (
                  <Stack spacing={2}>
                    <TextField
                      fullWidth
                      label="Query"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
                    />
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <TextField select fullWidth size="small" label="Search Mode" value={options.searchMode} onChange={(e) => setOptions((o) => ({ ...o, searchMode: e.target.value as DifyRetrievalOptions['searchMode'] }))}>
                          <MenuItem value="semantic">Semantic</MenuItem>
                          <MenuItem value="keyword">Keyword</MenuItem>
                          <MenuItem value="hybrid">Hybrid</MenuItem>
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          Top K: {options.topK}
                        </Typography>
                        <Slider size="small" min={1} max={20} value={options.topK} onChange={(_, v) => setOptions((o) => ({ ...o, topK: v as number }))} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          Score Threshold: {options.scoreThreshold.toFixed(2)}
                        </Typography>
                        <Slider size="small" min={0} max={1} step={0.05} value={options.scoreThreshold} onChange={(_, v) => setOptions((o) => ({ ...o, scoreThreshold: v as number }))} />
                      </Grid>
                    </Grid>
                    <Button variant="contained" startIcon={<SearchIcon />} disabled={searching || !query.trim()} onClick={() => void handleSearch()} sx={{ alignSelf: 'flex-start' }}>
                      {searching ? 'Searching…' : 'Run Retrieval Test'}
                    </Button>

                    {searchError && <Alert severity="error">{searchError}</Alert>}

                    {results && (
                      <Stack spacing={1}>
                        {results.length === 0 ? (
                          <EmptyState icon={SearchIcon} title="No matches" description="Nothing scored above the threshold for this query." dense />
                        ) : (
                          results.map((result, i) => (
                            <Card key={i} variant="outlined" sx={{ p: 2 }}>
                              <Stack spacing={1}>
                                <Stack direction="row" justifyContent="space-between" spacing={2}>
                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <DescriptionIcon fontSize="small" color="primary" />
                                    <Typography sx={{ fontWeight: 700 }}>{result.documentName}</Typography>
                                  </Stack>
                                  <Chip size="small" label={`Score ${result.score.toFixed(3)}`} color={result.score >= 0.75 ? 'success' : result.score >= 0.5 ? 'warning' : 'default'} />
                                </Stack>
                                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                                  {result.content}
                                </Typography>
                              </Stack>
                            </Card>
                          ))
                        )}
                      </Stack>
                    )}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Stack>
        )}
      </Grid>

      {/* =========================================================== Create */}
      <Dialog open={createOpen} onClose={() => !creating && setCreateOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create Knowledge Base</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info" variant="outlined">
              Creates a real dataset in Dify via its Knowledge API. Use a Knowledge API key from Dify (Knowledge &gt; API Access), separate from an app&apos;s
              Service API key.
            </Alert>
            {createError && <Alert severity="error">{createError}</Alert>}
            <TextField label="Name" fullWidth value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
            <TextField label="Description" fullWidth multiline minRows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            <TextField select label="Retrieval Mode" fullWidth value={form.retrievalMode} onChange={(e) => setForm((f) => ({ ...f, retrievalMode: e.target.value as DifyKnowledgeCreatePayload['retrievalMode'] }))}>
              <MenuItem value="vector">Vector</MenuItem>
              <MenuItem value="keyword">Keyword</MenuItem>
              <MenuItem value="hybrid">Hybrid</MenuItem>
            </TextField>
            <TextField
              label="Knowledge API Base URL"
              fullWidth
              value={form.baseUrl}
              placeholder="https://api.dify.ai/v1"
              onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))}
              required
            />
            <TextField label="Knowledge API Key" fullWidth type="password" value={form.apiKey} placeholder="dataset-…" onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))} required />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={creating}>
            Cancel
          </Button>
          <Button variant="contained" onClick={() => void handleCreate()} disabled={creating || !form.name.trim() || !form.baseUrl.trim() || !form.apiKey.trim()}>
            {creating ? 'Creating…' : 'Create'}
          </Button>
        </DialogActions>
      </Dialog>
    </Grid>
  );
}
