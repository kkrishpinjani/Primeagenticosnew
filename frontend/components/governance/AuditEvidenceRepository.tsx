'use client';

import * as React from 'react';
import DescriptionIcon from '@mui/icons-material/Description';
import DownloadIcon from '@mui/icons-material/Download';
import GavelIcon from '@mui/icons-material/Gavel';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import SearchIcon from '@mui/icons-material/Search';
import VisibilityIcon from '@mui/icons-material/Visibility';
import {
  Box,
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
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
  Button,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { AIAsset, AuditEvidence } from '@/types/governance';

interface AuditEvidenceRepositoryProps {
  evidence: AuditEvidence[];
  assets: AIAsset[];
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function AuditEvidenceRepository({ evidence, assets }: AuditEvidenceRepositoryProps) {
  const [search, setSearch] = React.useState('');
  const [viewing, setViewing] = React.useState<AuditEvidence | null>(null);

  const filteredEvidence = React.useMemo(() => {
    const query = search.toLowerCase();
    return evidence.filter(
      (item) =>
        item.title.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.source.toLowerCase().includes(query),
    );
  }, [evidence, search]);

  const categorizedCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    evidence.forEach((item) => {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    });
    return counts;
  }, [evidence]);

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Audit Evidence Repository</Typography>
        <Chip icon={<GavelIcon />} label="Audit Ready" color="primary" />
      </Box>

      <TextField
        fullWidth
        placeholder="Search evidence"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon />
            </InputAdornment>
          ),
        }}
      />

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{evidence.length}</Typography>
            <Typography>Evidence Items</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{assets.length}</Typography>
            <Typography>Linked Assets</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="subtitle2" gutterBottom>
              Evidence by Category
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {Array.from(categorizedCounts.entries()).map(([category, count]) => (
                <Chip key={category} label={`${category}: ${count}`} />
              ))}
            </Stack>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Evidence Repository</Typography>
          <Divider sx={{ my: 2 }} />
          {filteredEvidence.length === 0 ? (
            <EmptyState
              title="No evidence yet"
              description="Evidence accumulates automatically as LLMOps evaluations, evaluation reports and audit log entries are recorded."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Evidence</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Source</TableCell>
                  <TableCell>Linked Asset</TableCell>
                  <TableCell>Created</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredEvidence.slice(0, 200).map((item) => {
                  const linkedAsset = assets.find((asset) => asset.assetId === item.linkedAssetId);
                  return (
                    <TableRow key={item.evidenceId}>
                      <TableCell>
                        <Typography fontWeight={700}>{item.title}</Typography>
                      </TableCell>
                      <TableCell>
                        <Chip label={item.category} />
                      </TableCell>
                      <TableCell>{item.source}</TableCell>
                      <TableCell>
                        {linkedAsset ? (
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Inventory2Icon fontSize="small" />
                            <Typography>{linkedAsset.name}</Typography>
                          </Stack>
                        ) : (
                          '-'
                        )}
                      </TableCell>
                      <TableCell>{new Date(item.createdAt).toLocaleString()}</TableCell>
                      <TableCell align="right">
                        <IconButton onClick={() => setViewing(item)}>
                          <VisibilityIcon />
                        </IconButton>
                        <IconButton onClick={() => downloadJson(`${item.evidenceId}.json`, item)}>
                          <DownloadIcon />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          {filteredEvidence.length > 200 && (
            <Typography variant="caption" color="text.secondary">
              Showing the 200 most recent of {filteredEvidence.length} items — refine your search to narrow further.
            </Typography>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          Connected Evidence Sources
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip icon={<DescriptionIcon />} label="Evaluation Reports" />
          <Chip label="Audit Logs" />
        </Stack>
      </Paper>

      <Dialog open={!!viewing} onClose={() => setViewing(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Evidence Detail</DialogTitle>
        <DialogContent>
          {viewing && (
            <Stack spacing={1.5} mt={1}>
              <Typography variant="subtitle2">Title</Typography>
              <Typography>{viewing.title}</Typography>
              <Typography variant="subtitle2">Category</Typography>
              <Typography>{viewing.category}</Typography>
              <Typography variant="subtitle2">Source</Typography>
              <Typography>{viewing.source}</Typography>
              <Typography variant="subtitle2">Linked Asset</Typography>
              <Typography>{viewing.linkedAssetId ?? '-'}</Typography>
              <Typography variant="subtitle2">Created</Typography>
              <Typography>{new Date(viewing.createdAt).toLocaleString()}</Typography>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setViewing(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
