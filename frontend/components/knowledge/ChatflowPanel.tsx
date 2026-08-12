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
  IconButton,
  LinearProgress,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import SendIcon from '@mui/icons-material/Send';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import type { Chatflow, ChatflowAnswer, KnowledgeBase } from '@/types/knowledge';

export interface ChatflowPanelProps {
  chatflows: Chatflow[];
  bases: KnowledgeBase[];
  loading?: boolean;
  onCreate: () => void;
  onEdit: (chatflow: Chatflow) => void;
  onDelete: (chatflow: Chatflow) => void;
  onExecute: (chatflowId: string, prompt: string) => Promise<ChatflowAnswer>;
}

/**
 * Ask a question against a saved chatflow and see the answer with its sources.
 *
 * The citation list is the point: an answer you cannot trace back to retrieved
 * text is not auditable, so both are always shown together.
 */
export default function ChatflowPanel({
  chatflows,
  bases,
  loading = false,
  onCreate,
  onEdit,
  onDelete,
  onExecute,
}: ChatflowPanelProps) {
  const [selectedId, setSelectedId] = React.useState('');
  const [prompt, setPrompt] = React.useState('');
  const [answer, setAnswer] = React.useState<ChatflowAnswer | null>(null);
  const [asking, setAsking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Default to the first flow, and recover if the selected one is deleted.
  React.useEffect(() => {
    if (chatflows.length === 0) {
      setSelectedId('');
      return;
    }
    if (!chatflows.some((c) => c.chatflowId === selectedId)) {
      setSelectedId(chatflows[0].chatflowId);
    }
  }, [chatflows, selectedId]);

  const selected = chatflows.find((c) => c.chatflowId === selectedId) ?? null;
  const baseName = (id: string | null) =>
    id ? (bases.find((b) => b.knowledgeBaseId === id)?.name ?? id) : 'All memory';

  const ask = async () => {
    if (!selected || !prompt.trim()) return;
    setAsking(true);
    setError(null);
    setAnswer(null);
    try {
      setAnswer(await onExecute(selected.chatflowId, prompt.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The chatflow could not answer');
    } finally {
      setAsking(false);
    }
  };

  if (loading) {
    return (
      <Stack spacing={2}>
        <Skeleton variant="rounded" height={140} />
        <Skeleton variant="rounded" height={220} />
      </Stack>
    );
  }

  if (chatflows.length === 0) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            title="No chatflows yet"
            description="A chatflow binds a knowledge base to a model so you can ask questions and get answers grounded in your own documents."
            action={{ label: 'New chatflow', onClick: onCreate }}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField
                select
                label="Chatflow"
                value={selectedId}
                onChange={(e) => {
                  setSelectedId(e.target.value);
                  setAnswer(null);
                }}
                sx={{ minWidth: 240 }}
              >
                {chatflows.map((c) => (
                  <MenuItem key={c.chatflowId} value={c.chatflowId}>
                    {c.name}
                  </MenuItem>
                ))}
              </TextField>

              <Box sx={{ flex: 1 }} />

              <Stack direction="row" spacing={0.5} alignItems="center">
                <Button size="small" startIcon={<AddIcon />} onClick={onCreate}>
                  New
                </Button>
                {selected && (
                  <>
                    <Tooltip title="Edit chatflow">
                      <IconButton size="small" onClick={() => onEdit(selected)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete chatflow">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => onDelete(selected)}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </>
                )}
              </Stack>
            </Stack>

            {selected && (
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                <Chip size="small" variant="outlined" label={selected.llm || 'default model'} />
                <Chip
                  size="small"
                  variant="outlined"
                  label={baseName(selected.knowledgeBaseId)}
                />
                <Chip size="small" variant="outlined" label={`top ${selected.topK}`} />
                <Chip
                  size="small"
                  variant="outlined"
                  color={selected.hybridSearch ? 'secondary' : 'default'}
                  label={selected.hybridSearch ? 'hybrid' : 'semantic'}
                />
                <Chip size="small" variant="outlined" label={`temp ${selected.temperature}`} />
                <Chip
                  size="small"
                  variant="outlined"
                  label={`${selected.executions} run${selected.executions === 1 ? '' : 's'}`}
                />
              </Stack>
            )}

            {selected?.description && (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {selected.description}
              </Typography>
            )}

            <Divider />

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField
                fullWidth
                multiline
                maxRows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void ask();
                  }
                }}
                placeholder="Ask a question answerable from your documents…"
              />
              <Button
                startIcon={<SendIcon />}
                onClick={ask}
                disabled={asking || !prompt.trim() || !selected}
                sx={{ flexShrink: 0, alignSelf: { sm: 'flex-start' }, mt: { sm: 0.5 } }}
              >
                {asking ? 'Thinking…' : 'Ask'}
              </Button>
            </Stack>

            {asking && (
              <Box>
                <LinearProgress />
                <Typography variant="caption" sx={{ color: 'text.secondary', mt: 0.5, display: 'block' }}>
                  Retrieving context, then generating locally — this can take a minute.
                </Typography>
              </Box>
            )}

            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </CardContent>
      </Card>

      {answer && (
        <Card component={motion.div} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <CardContent>
            <Stack spacing={2}>
              {!answer.grounded && (
                <Alert severity="warning">
                  Nothing was retrieved for this question, so no grounded answer could be
                  given.
                </Alert>
              )}

              <Box>
                <Typography variant="overline" sx={{ color: 'text.secondary' }}>
                  Answer
                </Typography>
                <Typography variant="body1" sx={{ lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                  {answer.answer}
                </Typography>
              </Box>

              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Chip size="small" variant="outlined" label={answer.model} />
                <Chip size="small" variant="outlined" label={`${answer.elapsedMs} ms`} />
                <Chip
                  size="small"
                  variant="outlined"
                  color={answer.grounded ? 'success' : 'warning'}
                  label={answer.grounded ? 'grounded' : 'no sources'}
                />
              </Stack>

              {answer.citations.length > 0 && (
                <>
                  <Divider />
                  <Typography variant="overline" sx={{ color: 'text.secondary' }}>
                    Sources
                  </Typography>
                  <Stack spacing={1}>
                    {answer.citations.map((c) => (
                      <Box
                        key={c.memoryId}
                        sx={(t) => ({
                          border: 1,
                          borderColor: t.vars.palette.divider,
                          borderRadius: 2,
                          px: 1.75,
                          py: 1.25,
                        })}
                      >
                        <Stack
                          direction="row"
                          spacing={0.75}
                          alignItems="center"
                          sx={{ mb: 0.5 }}
                          flexWrap="wrap"
                          useFlexGap
                        >
                          <Chip size="small" color="primary" label={`[${c.index}]`} />
                          <Chip size="small" variant="outlined" label={c.source} />
                          <Chip size="small" variant="outlined" label={c.match} />
                          {c.score > 0 && (
                            <Chip
                              size="small"
                              variant="outlined"
                              color="success"
                              label={`${(c.score * 100).toFixed(1)}%`}
                            />
                          )}
                        </Stack>
                        <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.6 }}>
                          {c.excerpt}
                          {c.excerpt.length >= 400 ? '…' : ''}
                        </Typography>
                        <Typography
                          variant="caption"
                          sx={{ color: 'text.disabled', fontFamily: MONO_STACK }}
                        >
                          {c.memoryId}
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                </>
              )}
            </Stack>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
