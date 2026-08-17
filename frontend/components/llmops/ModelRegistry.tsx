'use client';

import * as React from 'react';
import { Add, Delete, Edit, Search, SmartToy } from '@mui/icons-material';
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
import type { AIModel, ModelFamily, ModelProvider, ModelType } from '@/types/llmops';

interface ModelRegistryProps {
  models: AIModel[];
  onRegister: (model: Partial<AIModel>) => Promise<void>;
  onUpdate: (modelId: string, model: Partial<AIModel>) => Promise<void>;
  onDelete: (modelId: string) => Promise<void>;
}

const PROVIDERS: ModelProvider[] = [
  'OpenAI',
  'Anthropic',
  'Google',
  'Meta',
  'Microsoft',
  'DeepSeek',
  'Alibaba',
  'Moonshot',
  'Mistral',
  'NVIDIA',
  'xAI',
  'Cohere',
  'Custom',
];

const FAMILIES: ModelFamily[] = [
  'GPT',
  'Claude',
  'Gemini',
  'Llama',
  'Qwen',
  'DeepSeek',
  'Mistral',
  'Gemma',
  'Phi',
  'Kimi',
  'Embedding',
  'Custom',
];

const TYPES: ModelType[] = ['Foundation', 'FineTuned', 'Embedding', 'Vision', 'Speech', 'Multimodal'];

const EMPTY_MODEL: Partial<AIModel> = {
  name: '',
  provider: 'Custom',
  family: 'Custom',
  type: 'Foundation',
  version: '1.0.0',
  contextWindow: 8192,
  license: '',
  owner: '',
  tags: [],
};

export default function ModelRegistry({ models, onRegister, onUpdate, onDelete }: ModelRegistryProps) {
  const [search, setSearch] = React.useState('');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<AIModel>>(EMPTY_MODEL);
  const [busy, setBusy] = React.useState(false);

  const filtered = React.useMemo(
    () =>
      models.filter(
        (model) =>
          model.name.toLowerCase().includes(search.toLowerCase()) ||
          model.provider.toLowerCase().includes(search.toLowerCase()) ||
          model.family.toLowerCase().includes(search.toLowerCase()),
      ),
    [models, search],
  );

  async function save() {
    setBusy(true);
    try {
      if (editing.modelId) {
        await onUpdate(editing.modelId, editing);
      } else {
        await onRegister(editing);
      }
      setDialogOpen(false);
      setEditing(EMPTY_MODEL);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Model Registry</Typography>
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => {
                setEditing(EMPTY_MODEL);
                setDialogOpen(true);
              }}
            >
              Register Model
            </Button>
          </Box>

          <Divider />

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 8 }}>
              <TextField
                fullWidth
                placeholder="Search models..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                slotProps={{ input: { startAdornment: <Search sx={{ mr: 1 }} /> } }}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Chip
                icon={<SmartToy />}
                color="primary"
                sx={{ width: '100%' }}
                label={`${filtered.length} Models`}
              />
            </Grid>
          </Grid>

          {filtered.length === 0 ? (
            <EmptyState
              title="No models registered"
              description="Register a foundation, fine-tuned or embedding model to bring it under LLMOps management."
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Provider</TableCell>
                  <TableCell>Family</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Version</TableCell>
                  <TableCell>Context</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>License</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((model) => (
                  <TableRow hover key={model.modelId}>
                    <TableCell>
                      <Typography fontWeight={700}>{model.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {model.description}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={model.provider} />
                    </TableCell>
                    <TableCell>{model.family}</TableCell>
                    <TableCell>{model.type}</TableCell>
                    <TableCell>{model.version}</TableCell>
                    <TableCell>{model.contextWindow.toLocaleString()}</TableCell>
                    <TableCell>{model.owner}</TableCell>
                    <TableCell>{model.license}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" justifyContent="flex-end">
                        <Button
                          size="small"
                          startIcon={<Edit />}
                          onClick={() => {
                            setEditing(model);
                            setDialogOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          startIcon={<Delete />}
                          onClick={() => void onDelete(model.modelId)}
                        >
                          Delete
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

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editing.modelId ? 'Edit Model' : 'Register Model'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Model Name"
              fullWidth
              value={editing.name ?? ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <FormControl fullWidth>
              <InputLabel>Provider</InputLabel>
              <Select
                value={editing.provider ?? 'Custom'}
                label="Provider"
                onChange={(e) => setEditing({ ...editing, provider: e.target.value as ModelProvider })}
              >
                {PROVIDERS.map((item) => (
                  <MenuItem key={item} value={item}>
                    {item}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel>Family</InputLabel>
              <Select
                value={editing.family ?? 'Custom'}
                label="Family"
                onChange={(e) => setEditing({ ...editing, family: e.target.value as ModelFamily })}
              >
                {FAMILIES.map((item) => (
                  <MenuItem key={item} value={item}>
                    {item}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel>Model Type</InputLabel>
              <Select
                value={editing.type ?? 'Foundation'}
                label="Model Type"
                onChange={(e) => setEditing({ ...editing, type: e.target.value as ModelType })}
              >
                {TYPES.map((item) => (
                  <MenuItem key={item} value={item}>
                    {item}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Version"
              fullWidth
              value={editing.version ?? ''}
              onChange={(e) => setEditing({ ...editing, version: e.target.value })}
            />
            <TextField
              label="Parameter Count (e.g. 7B)"
              fullWidth
              value={editing.parameterCount ?? ''}
              onChange={(e) => setEditing({ ...editing, parameterCount: e.target.value })}
            />
            <TextField
              label="Context Window"
              type="number"
              fullWidth
              value={editing.contextWindow ?? 8192}
              onChange={(e) => setEditing({ ...editing, contextWindow: Number(e.target.value) })}
            />
            <TextField
              label="License"
              fullWidth
              value={editing.license ?? ''}
              onChange={(e) => setEditing({ ...editing, license: e.target.value })}
            />
            <TextField
              label="Owner"
              fullWidth
              value={editing.owner ?? ''}
              onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
            />
            <TextField
              label="Description"
              fullWidth
              multiline
              rows={2}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void save()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
