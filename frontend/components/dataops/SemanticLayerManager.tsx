'use client';

import * as React from 'react';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AddIcon from '@mui/icons-material/Add';
import CategoryIcon from '@mui/icons-material/Category';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import HubIcon from '@mui/icons-material/Hub';
import LinkIcon from '@mui/icons-material/Link';
import SchemaIcon from '@mui/icons-material/Schema';
import SearchIcon from '@mui/icons-material/Search';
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
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { DataLineage, SemanticObject, SemanticObjectType } from '@/types/dataops';

interface SemanticLayerManagerProps {
  semanticObjects: SemanticObject[];
  lineage: DataLineage[];
  onCreate(object: Partial<SemanticObject>): Promise<void>;
  onUpdate(objectId: string, object: Partial<SemanticObject>): Promise<void>;
  onDelete(objectId: string): Promise<void>;
}

const OBJECT_TYPES: SemanticObjectType[] = ['Entity', 'Metric', 'Dimension', 'Relationship'];

const EMPTY_OBJECT: Partial<SemanticObject> = { name: '', description: '', objectType: 'Entity', owner: '' };

function typeColor(type: SemanticObject['objectType']): 'primary' | 'success' | 'warning' | 'secondary' {
  switch (type) {
    case 'Entity':
      return 'primary';
    case 'Metric':
      return 'success';
    case 'Dimension':
      return 'warning';
    case 'Relationship':
      return 'secondary';
  }
}

export default function SemanticLayerManager({ semanticObjects, lineage, onCreate, onUpdate, onDelete }: SemanticLayerManagerProps) {
  const [search, setSearch] = React.useState('');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<SemanticObject>>(EMPTY_OBJECT);
  const [busy, setBusy] = React.useState(false);

  const filteredObjects = React.useMemo(() => {
    const q = search.toLowerCase();
    return semanticObjects.filter(
      (object) =>
        object.name.toLowerCase().includes(q) ||
        object.description.toLowerCase().includes(q) ||
        object.owner.toLowerCase().includes(q),
    );
  }, [semanticObjects, search]);

  const entityCount = semanticObjects.filter((o) => o.objectType === 'Entity').length;
  const metricCount = semanticObjects.filter((o) => o.objectType === 'Metric').length;
  const relationshipCount = semanticObjects.filter((o) => o.objectType === 'Relationship').length;
  const lineageWithEdges = lineage.filter((l) => l.edges.length > 0);

  function openCreate() {
    setEditing(EMPTY_OBJECT);
    setDialogOpen(true);
  }

  async function save() {
    setBusy(true);
    try {
      if (editing.objectId) {
        await onUpdate(editing.objectId, editing);
      } else {
        await onCreate(editing);
      }
      setDialogOpen(false);
      setEditing(EMPTY_OBJECT);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Typography variant="h6">Semantic Layer Manager</Typography>
        <Stack direction="row" spacing={1.5}>
          <Chip icon={<SchemaIcon />} label="Business Semantics" color="primary" />
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            New Object
          </Button>
        </Stack>
      </Box>

      <TextField
        fullWidth
        placeholder="Search semantic objects..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          ),
        }}
      />

      <Grid container spacing={2}>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{semanticObjects.length}</Typography>
            <Typography>Semantic Objects</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{entityCount}</Typography>
            <Typography>Entities</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{metricCount}</Typography>
            <Typography>Metrics</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{relationshipCount}</Typography>
            <Typography>Relationships</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Semantic Catalog</Typography>
          <Divider sx={{ my: 2 }} />
          {semanticObjects.length === 0 ? (
            <EmptyState
              title="No business semantics defined"
              description="Define entities, metrics, dimensions, and relationships so AI agents can reason over business concepts."
              dense
              action={{ label: 'New Object', onClick: openCreate }}
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredObjects.map((object) => (
                  <TableRow key={object.objectId} hover>
                    <TableCell>
                      <Typography fontWeight={700}>{object.name}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={typeColor(object.objectType)} label={object.objectType} />
                    </TableCell>
                    <TableCell>{object.description || '—'}</TableCell>
                    <TableCell>{object.owner || '—'}</TableCell>
                    <TableCell align="right">
                      <IconButton
                        size="small"
                        onClick={() => {
                          setEditing(object);
                          setDialogOpen(true);
                        }}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => void onDelete(object.objectId)}>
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

      <Card>
        <CardContent>
          <Typography variant="h6">Lineage Overview</Typography>
          <Divider sx={{ my: 2 }} />
          {lineageWithEdges.length === 0 ? (
            <EmptyState
              title="No lineage yet"
              description="Lineage is derived live from real pipelines whose source or destination references a cataloged asset."
              dense
            />
          ) : (
            <Grid container spacing={2}>
              {lineageWithEdges.map((item) => (
                <Grid key={item.lineageId} size={{ xs: 12, md: 4 }}>
                  <Paper sx={{ p: 3 }}>
                    <Stack spacing={1.5}>
                      <AccountTreeIcon color="primary" />
                      <Typography fontWeight={700} noWrap>
                        {item.nodes.find((n) => n.nodeId === item.assetId)?.name ?? item.assetId}
                      </Typography>
                      <Stack direction="row" spacing={1}>
                        <Chip size="small" icon={<CategoryIcon />} label={`${item.nodes.length} Nodes`} />
                        <Chip size="small" icon={<LinkIcon />} label={`${item.edges.length} Edges`} />
                      </Stack>
                    </Stack>
                  </Paper>
                </Grid>
              ))}
            </Grid>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <HubIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>Semantic Layer Guidance</Typography>
            <Typography color="text.secondary">
              Build business entities, metrics, and relationships rather than exposing raw tables directly to AI. A
              well-designed semantic layer improves RAG accuracy, enables business reasoning, and simplifies
              enterprise analytics.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Dialog open={dialogOpen} maxWidth="sm" fullWidth onClose={() => setDialogOpen(false)}>
        <DialogTitle>{editing.objectId ? 'Edit Semantic Object' : 'New Semantic Object'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Name"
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
              select
              label="Object Type"
              value={editing.objectType ?? 'Entity'}
              onChange={(e) => setEditing({ ...editing, objectType: e.target.value as SemanticObjectType })}
            >
              {OBJECT_TYPES.map((type) => (
                <MenuItem key={type} value={type}>
                  {type}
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
