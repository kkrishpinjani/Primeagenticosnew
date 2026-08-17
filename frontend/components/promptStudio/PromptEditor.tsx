'use client';

import * as React from 'react';
import { Add, Archive, ContentCopy, Edit } from '@mui/icons-material';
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
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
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
import type { Prompt, PromptCategory, PromptRole, PromptStatus } from '@/types/promptStudio';

interface PromptEditorProps {
  prompts: Prompt[];
  onCreate: (prompt: Partial<Prompt>) => Promise<void>;
  onUpdate: (promptId: string, prompt: Partial<Prompt>) => Promise<void>;
  onDuplicate: (promptId: string) => Promise<void>;
  onArchive: (promptId: string) => Promise<void>;
}

const CATEGORIES: PromptCategory[] = [
  'General',
  'Coding',
  'RAG',
  'Reasoning',
  'Summarization',
  'Translation',
  'Classification',
  'Extraction',
  'Agent',
  'SQL',
  'Planning',
  'Vision',
  'Custom',
];

const ROLES: PromptRole[] = ['System', 'User', 'Assistant', 'Developer'];
const STATUSES: PromptStatus[] = ['Draft', 'Review', 'Approved', 'Production', 'Archived'];

const EMPTY_PROMPT: Partial<Prompt> = {
  name: '',
  description: '',
  category: 'General',
  role: 'System',
  status: 'Draft',
  version: '1.0.0',
  content: '',
  owner: '',
  tags: [],
};

function statusColor(status: Prompt['status']) {
  switch (status) {
    case 'Production':
      return 'success' as const;
    case 'Approved':
      return 'info' as const;
    case 'Review':
      return 'warning' as const;
    case 'Archived':
      return 'default' as const;
    default:
      return 'warning' as const;
  }
}

export default function PromptEditor({ prompts, onCreate, onUpdate, onDuplicate, onArchive }: PromptEditorProps) {
  const [dialog, setDialog] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<Prompt>>(EMPTY_PROMPT);
  const [busy, setBusy] = React.useState(false);

  async function savePrompt() {
    setBusy(true);
    try {
      if (editing.promptId) {
        await onUpdate(editing.promptId, editing);
      } else {
        await onCreate(editing);
      }
      setEditing(EMPTY_PROMPT);
      setDialog(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Prompt Editor</Typography>
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => {
                setEditing(EMPTY_PROMPT);
                setDialog(true);
              }}
            >
              New Prompt
            </Button>
          </Box>

          <Divider />

          {prompts.length === 0 ? (
            <EmptyState title="No prompts yet" description="Create a prompt to start authoring, testing and optimizing it." />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Role</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Version</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {prompts.map((prompt) => (
                  <TableRow hover key={prompt.promptId}>
                    <TableCell>
                      <Typography fontWeight={700}>{prompt.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {prompt.description}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip label={prompt.category} size="small" />
                    </TableCell>
                    <TableCell>{prompt.role}</TableCell>
                    <TableCell>
                      <Chip color={statusColor(prompt.status)} label={prompt.status} size="small" />
                    </TableCell>
                    <TableCell>{prompt.version}</TableCell>
                    <TableCell>{prompt.owner}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" justifyContent="flex-end">
                        <Button
                          size="small"
                          startIcon={<Edit />}
                          onClick={() => {
                            setEditing(prompt);
                            setDialog(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button size="small" startIcon={<ContentCopy />} onClick={() => void onDuplicate(prompt.promptId)}>
                          Duplicate
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          startIcon={<Archive />}
                          disabled={prompt.status === 'Archived'}
                          onClick={() => void onArchive(prompt.promptId)}
                        >
                          Archive
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Stack>
      </CardContent>

      <Dialog open={dialog} onClose={() => setDialog(false)} fullWidth maxWidth="lg">
        <DialogTitle>{editing.promptId ? 'Edit Prompt' : 'New Prompt'}</DialogTitle>
        <DialogContent>
          <Stack spacing={3} mt={2}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField
                  fullWidth
                  label="Prompt Name"
                  value={editing.name ?? ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField
                  fullWidth
                  label="Owner"
                  value={editing.owner ?? ''}
                  onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
                />
              </Grid>
            </Grid>

            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 4 }}>
                <FormControl fullWidth>
                  <InputLabel>Category</InputLabel>
                  <Select
                    value={editing.category ?? 'General'}
                    label="Category"
                    onChange={(e) => setEditing({ ...editing, category: e.target.value as PromptCategory })}
                  >
                    {CATEGORIES.map((item) => (
                      <MenuItem key={item} value={item}>
                        {item}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <FormControl fullWidth>
                  <InputLabel>Role</InputLabel>
                  <Select
                    value={editing.role ?? 'System'}
                    label="Role"
                    onChange={(e) => setEditing({ ...editing, role: e.target.value as PromptRole })}
                  >
                    {ROLES.map((item) => (
                      <MenuItem key={item} value={item}>
                        {item}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <FormControl fullWidth>
                  <InputLabel>Status</InputLabel>
                  <Select
                    value={editing.status ?? 'Draft'}
                    label="Status"
                    onChange={(e) => setEditing({ ...editing, status: e.target.value as PromptStatus })}
                  >
                    {STATUSES.map((item) => (
                      <MenuItem key={item} value={item}>
                        {item}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>

            <TextField
              label="Description"
              multiline
              rows={2}
              fullWidth
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            />

            <TextField
              label="Prompt"
              multiline
              rows={16}
              fullWidth
              value={editing.content ?? ''}
              onChange={(e) => setEditing({ ...editing, content: e.target.value })}
              placeholder={'You are an enterprise AI assistant...\n\n{{customer_name}}\n{{invoice_number}}\n{{country}}\n\nRespond in JSON format.'}
            />

            <TextField
              label="Tags"
              helperText="Comma separated"
              fullWidth
              value={(editing.tags ?? []).join(', ')}
              onChange={(e) =>
                setEditing({ ...editing, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void savePrompt()}>
            Save Prompt
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
