'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControlLabel,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Slider,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import SearchIcon from '@mui/icons-material/Search';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import type {
  MatchKind,
  MemoryKind,
  MemorySearchHit,
  MemorySearchOptions,
} from '@/types/knowledge';

const KIND_OPTIONS: { value: MemoryKind | 'all'; label: string }[] = [
  { value: 'all', label: 'All kinds' },
  { value: 'vector', label: 'Vector' },
  { value: 'semantic', label: 'Semantic' },
  { value: 'episodic', label: 'Episodic' },
];

const KIND_COLOR: Record<MemoryKind, 'primary' | 'secondary' | 'info'> = {
  vector: 'primary',
  semantic: 'secondary',
  episodic: 'info',
};

const SUGGESTIONS = [
  'What did we decide about pricing?',
  'Which contracts mention indemnity?',
  'Summarise the last customer escalation',
];

export interface SearchPanelProps {
  hits: MemorySearchHit[] | null;
  took: string;
  searching: boolean;
  kind: MemoryKind | 'all';
  onKindChange: (kind: MemoryKind | 'all') => void;
  onSearch: (
    query: string,
    limit?: number,
    options?: MemorySearchOptions,
  ) => Promise<void> | void;
  onClear: () => void;
}

const MATCH_COLOR: Record<MatchKind, 'success' | 'info' | 'secondary'> = {
  semantic: 'success',
  keyword: 'info',
  hybrid: 'secondary',
};

const MATCH_HINT: Record<MatchKind, string> = {
  semantic: 'Matched by meaning (cosine similarity)',
  keyword: 'Matched on exact terms — no vector hit',
  hybrid: 'Matched by both meaning and exact terms',
};

/**
 * Natural-language search over the vector store.
 *
 * Results are ranked by cosine similarity and cite the memory they came from,
 * so a reviewer can tell *why* something was retrieved rather than just seeing
 * that it was.
 */
export default function SearchPanel({
  hits,
  took,
  searching,
  kind,
  onKindChange,
  onSearch,
  onClear,
}: SearchPanelProps) {
  const [query, setQuery] = React.useState('');
  const [topK, setTopK] = React.useState(10);
  const [hybrid, setHybrid] = React.useState(true);
  const [threshold, setThreshold] = React.useState(0);

  const run = () => {
    if (!query.trim()) return;
    void onSearch(query.trim(), topK, {
      hybridSearch: hybrid,
      // 0 means "no floor" — sending it would filter out keyword-only hits,
      // which report a cosine score of zero by definition.
      ...(threshold > 0 ? { similarityThreshold: threshold } : {}),
    });
  };

  const clear = () => {
    setQuery('');
    onClear();
  };

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent>
          <Stack spacing={1.5}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
              <TextField
                fullWidth
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && run()}
                placeholder="Ask in plain language — meaning is matched, not keywords"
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
                value={kind}
                onChange={(e) => onKindChange(e.target.value as MemoryKind | 'all')}
                sx={{ minWidth: 140 }}
              >
                {KIND_OPTIONS.map((o) => (
                  <MenuItem key={o.value} value={o.value}>
                    {o.label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Top K"
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                sx={{ minWidth: 100 }}
              >
                {[5, 10, 20, 50].map((n) => (
                  <MenuItem key={n} value={n}>
                    {n}
                  </MenuItem>
                ))}
              </TextField>
              <Button
                onClick={run}
                disabled={searching || !query.trim()}
                startIcon={<AutoAwesomeIcon />}
                sx={{ flexShrink: 0 }}
              >
                {searching ? 'Searching…' : 'Search'}
              </Button>
              {hits && (
                <Button variant="text" onClick={clear} sx={{ flexShrink: 0 }}>
                  Clear
                </Button>
              )}
            </Stack>

            {/* Retrieval controls */}
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              alignItems={{ xs: 'stretch', sm: 'center' }}
            >
              <Tooltip title="Fuse an exact-term pass with the vector search. Catches codes and names an embedding blurs away.">
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={hybrid}
                      onChange={(e) => setHybrid(e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="body2">
                      Hybrid search
                    </Typography>
                  }
                />
              </Tooltip>

              <Box sx={{ flex: 1, minWidth: 180 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Minimum similarity: {threshold === 0 ? 'off' : threshold.toFixed(2)}
                </Typography>
                <Slider
                  size="small"
                  value={threshold}
                  onChange={(_, v) => setThreshold(v as number)}
                  min={0}
                  max={0.95}
                  step={0.05}
                  disabled={searching}
                />
              </Box>
            </Stack>

            {!hits && !searching && (
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {SUGGESTIONS.map((s) => (
                  <Chip
                    key={s}
                    size="small"
                    variant="outlined"
                    label={s}
                    onClick={() => setQuery(s)}
                    sx={{ cursor: 'pointer' }}
                  />
                ))}
              </Stack>
            )}

            {searching && <LinearProgress />}

            {hits && !searching && (
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {hits.length} result{hits.length === 1 ? '' : 's'} ranked by cosine similarity
                {took ? ` · ${took}` : ''}
              </Typography>
            )}
          </Stack>
        </CardContent>
      </Card>

      {hits && hits.length === 0 && !searching && (
        <Card>
          <CardContent>
            <EmptyState
              dense
              title="No semantic matches"
              description="Nothing in this store is close enough to your query. Try different wording or widen the kind filter."
            />
          </CardContent>
        </Card>
      )}

      {hits && hits.length > 0 && (
        <Stack spacing={1.5}>
          {hits.map((hit, i) => (
            <Card
              key={hit.memory.memoryId}
              component={motion.div}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: Math.min(i * 0.04, 0.3) }}
            >
              <CardContent sx={{ p: 2 }}>
                <Stack
                  direction="row"
                  spacing={0.75}
                  alignItems="center"
                  flexWrap="wrap"
                  useFlexGap
                  sx={{ mb: 1 }}
                >
                  {hit.score > 0 && (
                    <Tooltip title="Cosine similarity to your query">
                      <Chip
                        size="small"
                        color="success"
                        label={`${(hit.score * 100).toFixed(1)}%`}
                      />
                    </Tooltip>
                  )}
                  <Tooltip title={MATCH_HINT[hit.match] ?? hit.match}>
                    <Chip
                      size="small"
                      variant="outlined"
                      color={MATCH_COLOR[hit.match] ?? 'default'}
                      label={hit.match}
                    />
                  </Tooltip>
                  <Chip size="small" color={KIND_COLOR[hit.memory.kind]} label={hit.memory.kind} />
                  <Chip size="small" variant="outlined" label={hit.memory.source} />
                  {hit.memory.tags.map((t) => (
                    <Chip key={t} size="small" variant="outlined" label={t} sx={{ opacity: 0.75 }} />
                  ))}
                </Stack>

                <Typography variant="body2" sx={{ lineHeight: 1.65 }}>
                  {hit.memory.content}
                </Typography>

                <Divider sx={{ my: 1.25 }} />

                {/* Citation — where this chunk came from. */}
                <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                  <Typography
                    variant="caption"
                    sx={{ color: 'text.disabled', fontFamily: MONO_STACK }}
                  >
                    {hit.memory.memoryId}
                  </Typography>
                  {hit.memory.agentId && (
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      agent {hit.memory.agentId}
                    </Typography>
                  )}
                  {hit.memory.embedded && (
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      {hit.memory.dimensions}-dim
                    </Typography>
                  )}
                  <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                    recalled {hit.memory.accessCount}×
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}

      {!hits && !searching && (
        <Card>
          <CardContent>
            <Box sx={{ py: 2 }}>
              <EmptyState
                dense
                title="Search the knowledge base"
                description="Ask a question the way you would ask a colleague. Results are matched on meaning, with a similarity score and citation for each hit."
              />
            </Box>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
