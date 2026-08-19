'use client';

import * as React from 'react';
import {
  Add,
  Delete,
  Edit,
  Search,
  Storage,
  Upload,
} from '@mui/icons-material';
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
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { EvaluationCase, EvaluationDataset } from '@/types/evaluation';

interface Props {
  datasets: EvaluationDataset[];
  onCreate(dataset: Partial<EvaluationDataset>): Promise<void>;
  onUpdate(datasetId: string, dataset: Partial<EvaluationDataset>): Promise<void>;
  onDelete(datasetId: string): Promise<void>;
}

const EMPTY_DATASET: Partial<EvaluationDataset> = {
  name: '',
  description: '',
  version: '1.0.0',
  domain: '',
  format: 'JSONL',
  tags: [],
  cases: [],
};

/** A minimal but real CSV line parser — handles quoted fields containing commas. */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function normalizeCase(raw: Record<string, unknown>): EvaluationCase {
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return '';
  };
  return {
    caseId: pick('caseId', 'case_id'),
    input: pick('input', 'prompt', 'question'),
    expectedOutput: pick('expectedOutput', 'expectedAnswer', 'expected', 'answer'),
    referenceAnswer: pick('referenceAnswer', 'reference'),
  };
}

function parseDatasetFile(text: string, format: EvaluationDataset['format']): EvaluationCase[] {
  if (format === 'JSONL') {
    return text
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => normalizeCase(JSON.parse(line)));
  }
  if (format === 'CSV') {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return [];
    const headers = parseCsvLine(lines[0]).map((h) => h.trim());
    return lines.slice(1).map((line) => {
      const cells = parseCsvLine(line);
      const row: Record<string, string> = {};
      headers.forEach((h, i) => {
        row[h] = cells[i] ?? '';
      });
      return normalizeCase(row);
    });
  }
  const parsed: unknown = JSON.parse(text);
  const list = Array.isArray(parsed)
    ? parsed
    : ((parsed as { cases?: unknown[]; records?: unknown[] })?.cases ??
      (parsed as { records?: unknown[] })?.records ??
      []);
  return (list as Record<string, unknown>[]).map(normalizeCase);
}

export default function EvaluationDatasetManager({ datasets, onCreate, onUpdate, onDelete }: Props) {
  const [dialog, setDialog] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<EvaluationDataset>>(EMPTY_DATASET);
  const [casesText, setCasesText] = React.useState('[]');
  const [parseError, setParseError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const filtered = React.useMemo(() => {
    const q = search.toLowerCase();
    return datasets.filter(
      (dataset) => dataset.name.toLowerCase().includes(q) || dataset.domain.toLowerCase().includes(q),
    );
  }, [datasets, search]);

  function openCreate() {
    setEditing(EMPTY_DATASET);
    setCasesText('[]');
    setParseError(null);
    setDialog(true);
  }

  function openEdit(dataset: EvaluationDataset) {
    setEditing(dataset);
    setCasesText(JSON.stringify(dataset.cases ?? [], null, 2));
    setParseError(null);
    setDialog(true);
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const ext = file.name.split('.').pop()?.toLowerCase();
    const format: EvaluationDataset['format'] = ext === 'csv' ? 'CSV' : ext === 'jsonl' ? 'JSONL' : 'JSON';
    try {
      const cases = parseDatasetFile(text, format);
      setEditing((prev) => ({ ...prev, format, name: prev.name || file.name.replace(/\.[^.]+$/, '') }));
      setCasesText(JSON.stringify(cases, null, 2));
      setParseError(null);
      if (!dialog) setDialog(true);
    } catch (err) {
      setParseError(err instanceof Error ? `Could not parse ${file.name}: ${err.message}` : 'Could not parse file');
    }
  }

  async function save() {
    let cases: EvaluationCase[];
    try {
      cases = JSON.parse(casesText || '[]');
      if (!Array.isArray(cases)) throw new Error('Test cases must be a JSON array.');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid test case JSON.');
      return;
    }
    setParseError(null);
    setSaving(true);
    try {
      const payload: Partial<EvaluationDataset> = { ...editing, cases };
      if (editing.datasetId) {
        await onUpdate(editing.datasetId, payload);
      } else {
        await onCreate(payload);
      }
      setDialog(false);
      setEditing(EMPTY_DATASET);
    } finally {
      setSaving(false);
    }
  }

  const totalCases = datasets.reduce((total, dataset) => total + dataset.totalCases, 0);
  const domainCount = new Set(datasets.map((d) => d.domain)).size;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Evaluation Dataset Manager</Typography>
          <Typography variant="body2" color="text.secondary">
            Upload, version and organize the test cases every evaluation run grades against.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.jsonl,.csv"
            hidden
            onChange={(e) => void handleFileSelected(e)}
          />
          <Button startIcon={<Upload />} onClick={() => fileInputRef.current?.click()}>
            Upload
          </Button>
          <Button variant="contained" startIcon={<Add />} onClick={openCreate}>
            New Dataset
          </Button>
        </Stack>
      </Box>

      <TextField
        fullWidth
        placeholder="Search datasets by name or domain…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <Search sx={{ fontSize: 19, color: 'text.disabled' }} />
              </InputAdornment>
            ),
          },
        }}
      />

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {datasets.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Datasets
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {totalCases}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Test cases
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {domainCount}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Domains
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Storage color="primary" />
            <Typography variant="body2" color="text.secondary">
              Local dataset repository
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Datasets
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {filtered.length === 0 ? (
            <EmptyState
              title="No evaluation datasets yet"
              description="Upload a JSON, JSONL or CSV file, or create one manually, to start grading evaluations."
            />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Domain</TableCell>
                  <TableCell>Version</TableCell>
                  <TableCell>Format</TableCell>
                  <TableCell>Cases</TableCell>
                  <TableCell>Tags</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((dataset) => (
                  <TableRow key={dataset.datasetId} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={650}>
                        {dataset.name}
                      </Typography>
                    </TableCell>
                    <TableCell>{dataset.domain}</TableCell>
                    <TableCell>{dataset.version}</TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" label={dataset.format} />
                    </TableCell>
                    <TableCell>{dataset.totalCases}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap">
                        {dataset.tags.map((tag) => (
                          <Chip key={tag} label={tag} size="small" />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Edit dataset">
                        <IconButton size="small" onClick={() => openEdit(dataset)}>
                          <Edit fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete dataset">
                        <IconButton
                          size="small"
                          color="error"
                          onClick={() => void onDelete(dataset.datasetId)}
                        >
                          <Delete fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialog} maxWidth="md" fullWidth onClose={() => setDialog(false)}>
        <DialogTitle>{editing.datasetId ? 'Edit Dataset' : 'New Evaluation Dataset'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            {parseError && <Alert severity="error">{parseError}</Alert>}
            <TextField
              label="Dataset Name"
              value={editing.name ?? ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              fullWidth
            />
            <TextField
              label="Description"
              multiline
              rows={2}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              fullWidth
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Domain"
                value={editing.domain ?? ''}
                onChange={(e) => setEditing({ ...editing, domain: e.target.value })}
                fullWidth
              />
              <TextField
                label="Version"
                value={editing.version ?? '1.0.0'}
                onChange={(e) => setEditing({ ...editing, version: e.target.value })}
                sx={{ width: 160 }}
              />
              <TextField
                select
                label="Format"
                value={editing.format ?? 'JSONL'}
                onChange={(e) =>
                  setEditing({ ...editing, format: e.target.value as EvaluationDataset['format'] })
                }
                sx={{ width: 160 }}
              >
                <MenuItem value="JSON">JSON</MenuItem>
                <MenuItem value="JSONL">JSONL</MenuItem>
                <MenuItem value="CSV">CSV</MenuItem>
              </TextField>
            </Stack>
            <TextField
              label="Tags (comma-separated)"
              value={(editing.tags ?? []).join(', ')}
              onChange={(e) =>
                setEditing({
                  ...editing,
                  tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                })
              }
              fullWidth
            />
            <TextField
              label={`Test Cases — JSON array (${(() => {
                try {
                  return JSON.parse(casesText || '[]').length;
                } catch {
                  return '?';
                }
              })()} cases)`}
              helperText='Each case: { "input": "...", "expectedOutput": "...", "referenceAnswer": "..." }. Use Upload to import a JSON/JSONL/CSV file instead of typing this by hand.'
              multiline
              minRows={6}
              maxRows={14}
              value={casesText}
              onChange={(e) => setCasesText(e.target.value)}
              fullWidth
              sx={{ '& textarea': { fontFamily: 'monospace', fontSize: '0.8rem' } }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(false)}>Cancel</Button>
          <Button variant="contained" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
