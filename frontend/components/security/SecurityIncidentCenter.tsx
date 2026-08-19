'use client';

import * as React from 'react';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import ReportProblemIcon from '@mui/icons-material/ReportProblem';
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
  MenuItem,
  Paper,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { IncidentCategory, IncidentStatus, SecurityIncident, SecuritySeverity } from '@/types/security';

interface SecurityIncidentCenterProps {
  incidents: SecurityIncident[];
  onCreate(incident: Partial<SecurityIncident>): Promise<void>;
  onUpdate(incidentId: string, incident: Partial<SecurityIncident>): Promise<void>;
  onDelete(incidentId: string): Promise<void>;
}

const SEVERITIES: SecuritySeverity[] = ['Info', 'Low', 'Medium', 'High', 'Critical'];
const CATEGORIES: IncidentCategory[] = [
  'Prompt Injection',
  'Jailbreak',
  'Data Leakage',
  'Model Abuse',
  'MCP Compromise',
  'Access Violation',
  'Vulnerability',
  'Other',
];
const STATUSES: IncidentStatus[] = ['Detected', 'Investigating', 'Contained', 'Remediated', 'Closed'];

const EMPTY_INCIDENT: Partial<SecurityIncident> = {
  title: '',
  description: '',
  severity: 'Medium',
  category: 'Other',
  owner: '',
  source: 'Manual',
  status: 'Detected',
  investigationNotes: '',
  remediationPlan: '',
  lessonsLearned: '',
};

function severityColor(severity: SecuritySeverity): 'default' | 'info' | 'warning' | 'error' {
  switch (severity) {
    case 'Critical':
    case 'High':
      return 'error';
    case 'Medium':
      return 'warning';
    case 'Low':
      return 'info';
    default:
      return 'default';
  }
}

function severityIconColor(severity: SecuritySeverity): 'action' | 'info' | 'warning' | 'error' {
  const color = severityColor(severity);
  return color === 'default' ? 'action' : color;
}

export default function SecurityIncidentCenter({ incidents, onCreate, onUpdate, onDelete }: SecurityIncidentCenterProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<SecurityIncident>>(EMPTY_INCIDENT);
  const [busy, setBusy] = React.useState(false);

  const open = incidents.filter((i) => i.status !== 'Remediated' && i.status !== 'Closed').length;
  const critical = incidents.filter((i) => i.severity === 'Critical' && i.status !== 'Closed').length;
  const closed = incidents.filter((i) => i.status === 'Closed').length;

  function openCreate() {
    setEditing(EMPTY_INCIDENT);
    setDialogOpen(true);
  }

  async function save() {
    setBusy(true);
    try {
      if (editing.incidentId) {
        await onUpdate(editing.incidentId, editing);
      } else {
        await onCreate(editing);
      }
      setDialogOpen(false);
      setEditing(EMPTY_INCIDENT);
    } finally {
      setBusy(false);
    }
  }

  const activeStep = STATUSES.indexOf(editing.status ?? 'Detected');

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Typography variant="h6">Security Incident Response</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
          New Incident
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{open}</Typography>
            <Typography>Open</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{critical}</Typography>
            <Typography>Critical (open)</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{closed}</Typography>
            <Typography>Closed</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Incident Case Files</Typography>
          <Divider sx={{ my: 2 }} />
          {incidents.length === 0 ? (
            <EmptyState
              title="No security incidents"
              description="Open a case to investigate a threat, track remediation, and record lessons learned."
              dense
              action={{ label: 'New Incident', onClick: openCreate }}
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Title</TableCell>
                  <TableCell>Severity</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Source</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Detected</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {incidents.map((incident) => (
                  <TableRow key={incident.incidentId} hover>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <ReportProblemIcon fontSize="small" color={severityIconColor(incident.severity)} />
                        <Typography fontWeight={700}>{incident.title}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={severityColor(incident.severity)} label={incident.severity} />
                    </TableCell>
                    <TableCell>{incident.category}</TableCell>
                    <TableCell>{incident.owner || '—'}</TableCell>
                    <TableCell>
                      <Typography variant="caption">{incident.source}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={incident.status} />
                    </TableCell>
                    <TableCell>{new Date(incident.detectedAt).toLocaleString()}</TableCell>
                    <TableCell align="right">
                      <IconButton
                        size="small"
                        onClick={() => {
                          setEditing(incident);
                          setDialogOpen(true);
                        }}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => void onDelete(incident.incidentId)}>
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
        <DialogTitle>{editing.incidentId ? 'Edit Incident' : 'New Incident'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <Stepper activeStep={activeStep >= 0 ? activeStep : 0} alternativeLabel sx={{ mb: 1 }}>
              {STATUSES.map((s) => (
                <Step key={s}>
                  <StepLabel>{s}</StepLabel>
                </Step>
              ))}
            </Stepper>

            <TextField label="Title" value={editing.title ?? ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <TextField
              label="Description"
              multiline
              rows={2}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                select
                fullWidth
                label="Severity"
                value={editing.severity ?? 'Medium'}
                onChange={(e) => setEditing({ ...editing, severity: e.target.value as SecuritySeverity })}
              >
                {SEVERITIES.map((s) => (
                  <MenuItem key={s} value={s}>
                    {s}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                fullWidth
                label="Category"
                value={editing.category ?? 'Other'}
                onChange={(e) => setEditing({ ...editing, category: e.target.value as IncidentCategory })}
              >
                {CATEGORIES.map((c) => (
                  <MenuItem key={c} value={c}>
                    {c}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                fullWidth
                label="Owner"
                value={editing.owner ?? ''}
                onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
              />
              <TextField
                select
                fullWidth
                label="Status"
                value={editing.status ?? 'Detected'}
                onChange={(e) => setEditing({ ...editing, status: e.target.value as IncidentStatus })}
              >
                {STATUSES.map((s) => (
                  <MenuItem key={s} value={s}>
                    {s}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <TextField
              label="Source"
              placeholder="e.g. guardrail_service, security_monitor, Manual"
              value={editing.source ?? 'Manual'}
              onChange={(e) => setEditing({ ...editing, source: e.target.value })}
            />
            <TextField
              label="Investigation Notes"
              multiline
              rows={2}
              value={editing.investigationNotes ?? ''}
              onChange={(e) => setEditing({ ...editing, investigationNotes: e.target.value })}
            />
            <TextField
              label="Remediation Plan"
              multiline
              rows={2}
              value={editing.remediationPlan ?? ''}
              onChange={(e) => setEditing({ ...editing, remediationPlan: e.target.value })}
            />
            <TextField
              label="Lessons Learned"
              multiline
              rows={2}
              value={editing.lessonsLearned ?? ''}
              onChange={(e) => setEditing({ ...editing, lessonsLearned: e.target.value })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy || !(editing.title ?? '').trim()} onClick={() => void save()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
