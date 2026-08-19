'use client';

import * as React from 'react';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import LinkIcon from '@mui/icons-material/Link';
import SearchIcon from '@mui/icons-material/Search';
import StorageIcon from '@mui/icons-material/Storage';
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
import { knowledgeBaseApi } from '@/services/knowledgeApi';
import type { DataAsset, DataAssetType, DataClassification } from '@/types/dataops';
import type { KnowledgeBase } from '@/types/knowledge';

interface DataCatalogProps {
  assets: DataAsset[];
  onCreate(asset: Partial<DataAsset>): Promise<void>;
  onUpdate(assetId: string, asset: Partial<DataAsset>): Promise<void>;
  onDelete(assetId: string): Promise<void>;
}

const ASSET_TYPES: DataAssetType[] = [
  'Table',
  'View',
  'File',
  'Document',
  'API',
  'Stream',
  'VectorIndex',
  'KnowledgeBase',
];

const CLASSIFICATIONS: DataClassification[] = ['Public', 'Internal', 'Confidential', 'Restricted'];

const EMPTY_ASSET: Partial<DataAsset> = {
  name: '',
  description: '',
  assetType: 'Table',
  owner: '',
  sourceSystem: '',
  classification: 'Internal',
  tags: [],
  linkedKnowledgeBaseId: null,
};

function classificationColor(value: DataClassification): 'error' | 'warning' | 'default' {
  if (value === 'Restricted') return 'error';
  if (value === 'Confidential') return 'warning';
  return 'default';
}

export default function DataCatalog({ assets, onCreate, onUpdate, onDelete }: DataCatalogProps) {
  const [search, setSearch] = React.useState('');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<DataAsset>>(EMPTY_ASSET);
  const [tagsInput, setTagsInput] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [knowledgeBases, setKnowledgeBases] = React.useState<KnowledgeBase[]>([]);

  React.useEffect(() => {
    let cancelled = false;
    knowledgeBaseApi
      .list()
      .then((bases) => {
        if (!cancelled) setKnowledgeBases(bases);
      })
      .catch(() => {
        // Non-fatal: linking is an optional enhancement, the catalog works without it.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const knowledgeBaseName = React.useCallback(
    (id: string | null | undefined) => knowledgeBases.find((kb) => kb.knowledgeBaseId === id)?.name,
    [knowledgeBases],
  );

  const filtered = React.useMemo(() => {
    const q = search.toLowerCase();
    return assets.filter(
      (asset) =>
        asset.name.toLowerCase().includes(q) ||
        asset.owner.toLowerCase().includes(q) ||
        asset.sourceSystem.toLowerCase().includes(q) ||
        asset.tags.some((tag) => tag.toLowerCase().includes(q)),
    );
  }, [assets, search]);

  const restricted = assets.filter((a) => a.classification === 'Restricted' || a.classification === 'Confidential').length;

  function openCreate() {
    setEditing(EMPTY_ASSET);
    setTagsInput('');
    setDialogOpen(true);
  }

  function openEdit(asset: DataAsset) {
    setEditing(asset);
    setTagsInput(asset.tags.join(', '));
    setDialogOpen(true);
  }

  async function save() {
    setBusy(true);
    try {
      const payload: Partial<DataAsset> = {
        ...editing,
        tags: tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      };
      if (editing.assetId) {
        await onUpdate(editing.assetId, payload);
      } else {
        await onCreate(payload);
      }
      setDialogOpen(false);
      setEditing(EMPTY_ASSET);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Typography variant="h6">Enterprise Data Catalog</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
          New Asset
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{assets.length}</Typography>
            <Typography>Data Assets</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{restricted}</Typography>
            <Typography>Confidential / Restricted</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField
            fullWidth
            placeholder="Search assets by name, owner, source, or tag..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            }}
            sx={{ height: '100%', '& .MuiOutlinedInput-root': { height: '100%' } }}
          />
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Registered Assets</Typography>
          <Divider sx={{ my: 2 }} />
          {assets.length === 0 ? (
            <EmptyState
              title="No data assets registered"
              description="Register a real dataset, table, API, or knowledge base to start building the enterprise catalog."
              dense
              action={{ label: 'New Asset', onClick: openCreate }}
            />
          ) : filtered.length === 0 ? (
            <EmptyState title="No matches" description="No assets match this search." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Source</TableCell>
                  <TableCell>Classification</TableCell>
                  <TableCell>Tags</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((asset) => (
                  <TableRow key={asset.assetId} hover>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <StorageIcon fontSize="small" color="action" />
                        <Box>
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Typography fontWeight={700}>{asset.name}</Typography>
                            {asset.linkedKnowledgeBaseId && (
                              <Tooltip
                                title={`Linked to knowledge base "${knowledgeBaseName(asset.linkedKnowledgeBaseId) ?? asset.linkedKnowledgeBaseId}" — quality score uses its real indexing state`}
                              >
                                <LinkIcon fontSize="inherit" color="primary" sx={{ fontSize: 15 }} />
                              </Tooltip>
                            )}
                          </Stack>
                          {asset.description && (
                            <Typography variant="caption" color="text.secondary">
                              {asset.description}
                            </Typography>
                          )}
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={asset.assetType} />
                    </TableCell>
                    <TableCell>{asset.owner || '—'}</TableCell>
                    <TableCell>{asset.sourceSystem || '—'}</TableCell>
                    <TableCell>
                      <Chip size="small" color={classificationColor(asset.classification)} label={asset.classification} />
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        {asset.tags.map((tag) => (
                          <Chip key={tag} size="small" variant="outlined" label={tag} />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <IconButton size="small" onClick={() => openEdit(asset)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => void onDelete(asset.assetId)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} maxWidth="sm" fullWidth onClose={() => setDialogOpen(false)}>
        <DialogTitle>{editing.assetId ? 'Edit Data Asset' : 'Register Data Asset'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Asset Name"
              value={editing.name ?? ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <TextField
              label="Description"
              multiline
              rows={2}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            />
            <TextField
              label="Owner"
              value={editing.owner ?? ''}
              onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
            />
            <TextField
              label="Source System"
              placeholder="e.g. Snowflake, PostgreSQL, Knowledge Studio"
              value={editing.sourceSystem ?? ''}
              onChange={(e) => setEditing({ ...editing, sourceSystem: e.target.value })}
            />
            <TextField
              select
              label="Asset Type"
              value={editing.assetType ?? 'Table'}
              onChange={(e) => setEditing({ ...editing, assetType: e.target.value as DataAssetType })}
            >
              {ASSET_TYPES.map((type) => (
                <MenuItem key={type} value={type}>
                  {type}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Classification"
              value={editing.classification ?? 'Internal'}
              onChange={(e) => setEditing({ ...editing, classification: e.target.value as DataClassification })}
            >
              {CLASSIFICATIONS.map((level) => (
                <MenuItem key={level} value={level}>
                  {level}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Tags"
              placeholder="comma, separated, tags"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
            />
            <TextField
              select
              label="Link to Knowledge Base"
              helperText="Optional — links this entry to a real Knowledge Studio base so its quality score reflects real document indexing, not just metadata."
              value={editing.linkedKnowledgeBaseId ?? ''}
              onChange={(e) =>
                setEditing({ ...editing, linkedKnowledgeBaseId: e.target.value === '' ? null : e.target.value })
              }
            >
              <MenuItem value="">
                <em>None</em>
              </MenuItem>
              {knowledgeBases.map((kb) => (
                <MenuItem key={kb.knowledgeBaseId} value={kb.knowledgeBaseId}>
                  {kb.name} ({kb.documentCount} doc{kb.documentCount === 1 ? '' : 's'})
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy || !(editing.name ?? '').trim()} onClick={() => void save()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
