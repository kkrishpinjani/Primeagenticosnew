'use client';

import * as React from 'react';
import { Add, CheckCircle, History, Search } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import llmOpsService from '@/services/llmops';
import type { PromptTemplate, PromptVersion } from '@/types/llmops';

interface PromptVersioningProps {
  templates: PromptTemplate[];
  onCreateTemplate: (template: Partial<PromptTemplate>) => Promise<void>;
}

const EMPTY_TEMPLATE: Partial<PromptTemplate> = { name: '', description: '', owner: '', tags: [] };
const EMPTY_VERSION = { version: '', prompt: '', approved: false };

export default function PromptVersioning({ templates, onCreateTemplate }: PromptVersioningProps) {
  const [search, setSearch] = React.useState('');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [template, setTemplate] = React.useState<Partial<PromptTemplate>>(EMPTY_TEMPLATE);
  const [busy, setBusy] = React.useState(false);

  const [versionsFor, setVersionsFor] = React.useState<PromptTemplate | null>(null);
  const [versions, setVersions] = React.useState<PromptVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = React.useState(false);
  const [newVersion, setNewVersion] = React.useState(EMPTY_VERSION);
  const [versionError, setVersionError] = React.useState<string | null>(null);

  const filtered = React.useMemo(
    () =>
      templates.filter(
        (item) =>
          item.name.toLowerCase().includes(search.toLowerCase()) ||
          item.owner.toLowerCase().includes(search.toLowerCase()),
      ),
    [templates, search],
  );

  async function save() {
    setBusy(true);
    try {
      await onCreateTemplate(template);
      setTemplate(EMPTY_TEMPLATE);
      setDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function openVersions(item: PromptTemplate) {
    setVersionsFor(item);
    setVersionError(null);
    setNewVersion(EMPTY_VERSION);
    setVersionsLoading(true);
    try {
      setVersions(await llmOpsService.promptVersions(item.templateId));
    } catch (err) {
      setVersionError(err instanceof Error ? err.message : 'Could not load versions.');
    } finally {
      setVersionsLoading(false);
    }
  }

  async function addVersion() {
    if (!versionsFor) return;
    setVersionError(null);
    try {
      const created = await llmOpsService.createPromptVersion(versionsFor.templateId, newVersion);
      setVersions((prev) => [created, ...prev]);
      setNewVersion(EMPTY_VERSION);
    } catch (err) {
      setVersionError(err instanceof Error ? err.message : 'Could not create the version.');
    }
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Prompt Versioning</Typography>
            <Button variant="contained" startIcon={<Add />} onClick={() => setDialogOpen(true)}>
              New Template
            </Button>
          </Box>

          <Divider />

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 8 }}>
              <TextField
                fullWidth
                placeholder="Search prompt templates..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                slotProps={{ input: { startAdornment: <Search sx={{ mr: 1 }} /> } }}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Chip icon={<History />} color="primary" sx={{ width: '100%' }} label={`${filtered.length} Templates`} />
            </Grid>
          </Grid>

          {filtered.length === 0 ? (
            <EmptyState title="No prompt templates" description="Create a template to start versioning a reusable prompt." />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Template</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Tags</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((item) => (
                  <TableRow hover key={item.templateId}>
                    <TableCell>
                      <Typography fontWeight={700}>{item.name}</Typography>
                    </TableCell>
                    <TableCell>{item.owner}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap">
                        {item.tags.map((tag) => (
                          <Chip key={tag} size="small" label={tag} />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell>{item.description}</TableCell>
                    <TableCell align="right">
                      <Button size="small" startIcon={<History />} onClick={() => void openVersions(item)}>
                        Versions
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Stack>
      </CardContent>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create Prompt Template</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Template Name"
              fullWidth
              value={template.name ?? ''}
              onChange={(e) => setTemplate({ ...template, name: e.target.value })}
            />
            <TextField
              label="Description"
              fullWidth
              multiline
              rows={3}
              value={template.description ?? ''}
              onChange={(e) => setTemplate({ ...template, description: e.target.value })}
            />
            <TextField
              label="Owner"
              fullWidth
              value={template.owner ?? ''}
              onChange={(e) => setTemplate({ ...template, owner: e.target.value })}
            />
            <TextField
              label="Tags"
              helperText="Comma separated"
              fullWidth
              onChange={(e) =>
                setTemplate({ ...template, tags: e.target.value.split(',').map((tag) => tag.trim()).filter(Boolean) })
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void save()}>
            Create
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={versionsFor !== null} onClose={() => setVersionsFor(null)} maxWidth="md" fullWidth>
        <DialogTitle>{versionsFor?.name} — Versions</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            {versionError && <Alert severity="error">{versionError}</Alert>}
            {versionsLoading ? (
              <Box display="flex" justifyContent="center" py={4}>
                <CircularProgress size={28} />
              </Box>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Version</TableCell>
                    <TableCell>Prompt</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Created</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {versions.map((v) => (
                    <TableRow key={v.versionId}>
                      <TableCell>{v.version}</TableCell>
                      <TableCell sx={{ maxWidth: 320, whiteSpace: 'pre-wrap' }}>{v.prompt}</TableCell>
                      <TableCell>
                        {v.approved ? (
                          <Chip size="small" color="success" icon={<CheckCircle />} label="Approved" />
                        ) : (
                          <Chip size="small" label="Draft" />
                        )}
                      </TableCell>
                      <TableCell>{new Date(v.createdAt).toLocaleString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            <Divider />
            <Typography variant="subtitle2">New version</Typography>
            <TextField
              label="Version (e.g. 1.1.0)"
              value={newVersion.version}
              onChange={(e) => setNewVersion({ ...newVersion, version: e.target.value })}
            />
            <TextField
              label="Prompt text"
              multiline
              rows={4}
              value={newVersion.prompt}
              onChange={(e) => setNewVersion({ ...newVersion, prompt: e.target.value })}
            />
            <Button
              variant="outlined"
              startIcon={<Add />}
              disabled={!newVersion.version.trim() || !newVersion.prompt.trim()}
              onClick={() => void addVersion()}
            >
              Add version
            </Button>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setVersionsFor(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
