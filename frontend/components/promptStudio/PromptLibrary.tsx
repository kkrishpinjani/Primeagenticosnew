'use client';

import * as React from 'react';
import { Add, Delete, Download, Folder, Search, Upload, Visibility } from '@mui/icons-material';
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
  List,
  ListItem,
  ListItemText,
  Paper,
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
import promptStudioService from '@/services/promptStudio';
import type { Prompt, PromptCollection } from '@/types/promptStudio';

interface PromptLibraryProps {
  prompts: Prompt[];
  collections: PromptCollection[];
  onDelete: (promptId: string) => Promise<void>;
  onCreateCollection: (collection: Partial<PromptCollection>) => Promise<void>;
  onDeleteCollection: (collectionId: string) => Promise<void>;
  onImported: () => Promise<void>;
}

export default function PromptLibrary({
  prompts,
  collections,
  onDelete,
  onCreateCollection,
  onDeleteCollection,
  onImported,
}: PromptLibraryProps) {
  const [search, setSearch] = React.useState('');
  const [collectionDialog, setCollectionDialog] = React.useState(false);
  const [collectionName, setCollectionName] = React.useState('');
  const [viewing, setViewing] = React.useState<Prompt | null>(null);
  const [importDialog, setImportDialog] = React.useState(false);
  const [importJson, setImportJson] = React.useState('');
  const [importError, setImportError] = React.useState<string | null>(null);

  const filtered = React.useMemo(
    () =>
      prompts.filter(
        (prompt) =>
          prompt.name.toLowerCase().includes(search.toLowerCase()) ||
          prompt.category.toLowerCase().includes(search.toLowerCase()) ||
          prompt.owner.toLowerCase().includes(search.toLowerCase()),
      ),
    [prompts, search],
  );

  async function saveCollection() {
    await onCreateCollection({ name: collectionName, prompts: [] });
    setCollectionName('');
    setCollectionDialog(false);
  }

  async function exportPrompt(promptId: string) {
    const prompt = await promptStudioService.exportPrompt(promptId);
    const blob = new Blob([JSON.stringify(prompt, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${prompt.name.replace(/\s+/g, '-').toLowerCase()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function importPrompt() {
    setImportError(null);
    let parsed: Partial<Prompt>;
    try {
      parsed = JSON.parse(importJson);
    } catch {
      setImportError('Invalid JSON.');
      return;
    }
    try {
      await promptStudioService.importPrompt(parsed);
      setImportJson('');
      setImportDialog(false);
      await onImported();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Prompt Library</Typography>
        <Stack direction="row" spacing={1}>
          <Button startIcon={<Upload />} onClick={() => setImportDialog(true)}>
            Import
          </Button>
          <Button variant="contained" startIcon={<Add />} onClick={() => setCollectionDialog(true)}>
            Collection
          </Button>
        </Stack>
      </Box>

      <TextField
        fullWidth
        placeholder="Search prompts..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        slotProps={{ input: { startAdornment: <Search sx={{ mr: 1 }} /> } }}
      />

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{prompts.length}</Typography>
            <Typography>Prompts</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{collections.length}</Typography>
            <Typography>Collections</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{prompts.filter((p) => p.status === 'Production').length}</Typography>
            <Typography>Production</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Prompt Repository</Typography>
          <Divider sx={{ my: 2 }} />
          {filtered.length === 0 ? (
            <EmptyState title="No prompts found" description="Create a prompt in the editor above, or import one." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Prompt</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Tags</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((prompt) => (
                  <TableRow key={prompt.promptId} hover>
                    <TableCell>
                      <Typography fontWeight={700}>{prompt.name}</Typography>
                      <Typography variant="caption">{prompt.description}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip label={prompt.category} size="small" />
                    </TableCell>
                    <TableCell>
                      <Chip label={prompt.status} size="small" />
                    </TableCell>
                    <TableCell>{prompt.owner}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap">
                        {prompt.tags.map((tag) => (
                          <Chip key={tag} label={tag} size="small" />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <IconButton onClick={() => setViewing(prompt)} title="View">
                        <Visibility />
                      </IconButton>
                      <IconButton onClick={() => void exportPrompt(prompt.promptId)} title="Export">
                        <Download />
                      </IconButton>
                      <IconButton color="error" onClick={() => void onDelete(prompt.promptId)} title="Delete">
                        <Delete />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Collections</Typography>
          <Divider sx={{ my: 2 }} />
          {collections.length === 0 ? (
            <EmptyState title="No collections yet" description="Group related prompts together, e.g. Customer Support, SQL Templates." dense />
          ) : (
            <List>
              {collections.map((collection) => (
                <ListItem
                  key={collection.collectionId}
                  secondaryAction={
                    <IconButton color="error" onClick={() => void onDeleteCollection(collection.collectionId)}>
                      <Delete />
                    </IconButton>
                  }
                >
                  <Folder sx={{ mr: 2 }} />
                  <ListItemText primary={collection.name} secondary={`${collection.prompts.length} prompts`} />
                </ListItem>
              ))}
            </List>
          )}
        </CardContent>
      </Card>

      <Dialog open={collectionDialog} onClose={() => setCollectionDialog(false)}>
        <DialogTitle>New Collection</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            margin="normal"
            label="Collection Name"
            value={collectionName}
            onChange={(e) => setCollectionName(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCollectionDialog(false)}>Cancel</Button>
          <Button variant="contained" disabled={!collectionName.trim()} onClick={() => void saveCollection()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={viewing !== null} onClose={() => setViewing(null)} maxWidth="md" fullWidth>
        <DialogTitle>{viewing?.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <Typography variant="caption" color="text.secondary">
              {viewing?.category} · {viewing?.role} · v{viewing?.version} · {viewing?.status}
            </Typography>
            <TextField multiline rows={12} fullWidth value={viewing?.content ?? ''} slotProps={{ input: { readOnly: true } }} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setViewing(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={importDialog} onClose={() => setImportDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Import Prompt</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            {importError && <Alert severity="error">{importError}</Alert>}
            <Typography variant="caption" color="text.secondary">
              Paste JSON exported from this library (or any object with at least a &quot;name&quot; field).
            </Typography>
            <TextField
              multiline
              rows={10}
              fullWidth
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
              placeholder='{"name": "My Prompt", "content": "...", "category": "General"}'
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setImportDialog(false)}>Cancel</Button>
          <Button variant="contained" disabled={!importJson.trim()} onClick={() => void importPrompt()}>
            Import
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
