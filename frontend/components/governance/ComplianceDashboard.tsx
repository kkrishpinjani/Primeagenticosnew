'use client';

import * as React from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import GavelIcon from '@mui/icons-material/Gavel';
import SecurityIcon from '@mui/icons-material/Security';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';

import type { ComplianceControl, ComplianceFramework } from '@/types/governance';

interface ComplianceDashboardProps {
  frameworks: ComplianceFramework[];
  controls: ComplianceControl[];
}

function statusColor(status: ComplianceControl['status']): 'success' | 'warning' | 'error' | 'default' {
  switch (status) {
    case 'Compliant':
      return 'success';
    case 'Partially Compliant':
      return 'warning';
    case 'Non-Compliant':
      return 'error';
    default:
      return 'default';
  }
}

export default function ComplianceDashboard({ frameworks, controls }: ComplianceDashboardProps) {
  const compliant = controls.filter((control) => control.status === 'Compliant');
  const nonCompliant = controls.filter((control) => control.status === 'Non-Compliant');

  const complianceScore =
    controls.length === 0 ? 0 : Math.round((compliant.length / controls.length) * 100);

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Compliance Dashboard</Typography>
        <Chip icon={<FactCheckIcon />} label="Regulatory Compliance" color="primary" />
      </Box>

      <Paper sx={{ p: 4 }}>
        <Stack spacing={2}>
          <Typography>Overall Compliance Score</Typography>
          <Typography variant="h2" fontWeight={700}>
            {complianceScore}%
          </Typography>
          <LinearProgress variant="determinate" value={complianceScore} />
        </Stack>
      </Paper>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{frameworks.length}</Typography>
            <Typography>Frameworks</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{controls.length}</Typography>
            <Typography>Controls</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{compliant.length}</Typography>
            <Typography>Compliant</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{nonCompliant.length}</Typography>
            <Typography>Non-Compliant</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Supported Frameworks</Typography>
          <Divider sx={{ my: 2 }} />
          <Grid container spacing={2}>
            {frameworks.map((framework) => (
              <Grid key={framework.frameworkId} size={{ xs: 12, md: 4 }}>
                <Paper sx={{ p: 3 }}>
                  <Stack spacing={1}>
                    <GavelIcon />
                    <Typography fontWeight={700}>{framework.name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      Version {framework.version}
                    </Typography>
                    <Typography variant="body2">{framework.description}</Typography>
                  </Stack>
                </Paper>
              </Grid>
            ))}
          </Grid>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Compliance Controls</Typography>
          <Divider sx={{ my: 2 }} />
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Control</TableCell>
                <TableCell>Framework</TableCell>
                <TableCell>Owner</TableCell>
                <TableCell>Evidence</TableCell>
                <TableCell>Status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {controls.map((control) => {
                const framework = frameworks.find((item) => item.frameworkId === control.frameworkId);
                return (
                  <TableRow key={control.controlId}>
                    <TableCell>
                      <Stack>
                        <Typography fontWeight={700}>{control.code}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {control.title}
                        </Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>{framework?.name ?? '-'}</TableCell>
                    <TableCell>{control.owner || '-'}</TableCell>
                    <TableCell>{control.evidenceCount}</TableCell>
                    <TableCell>
                      <Chip
                        icon={
                          control.status === 'Compliant' ? (
                            <CheckCircleIcon />
                          ) : control.status === 'Non-Compliant' ? (
                            <WarningAmberIcon />
                          ) : (
                            <SecurityIcon />
                          )
                        }
                        label={control.status}
                        color={statusColor(control.status)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </Stack>
  );
}
