'use client';

import * as React from 'react';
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
  Skeleton,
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
import AnalyticsIcon from '@mui/icons-material/Analytics';
import AssessmentIcon from '@mui/icons-material/Assessment';
import DescriptionIcon from '@mui/icons-material/Description';
import DownloadIcon from '@mui/icons-material/CloudDownload';
import InsightsIcon from '@mui/icons-material/Insights';
import ScheduleIcon from '@mui/icons-material/Schedule';
import VisibilityIcon from '@mui/icons-material/Visibility';
import { useSnackbar } from 'notistack';

import { EmptyState } from '@/components/common/StateViews';
import type { MarketplaceReport, MarketplaceReportExport } from '@/types/marketplace';

const REPORT_TYPES = ['Executive', 'Marketplace', 'Downloads', 'Adoption', 'Publisher', 'Governance'];

const STANDARD_REPORTS = [
  'Executive Marketplace Dashboard',
  'Asset Adoption Report',
  'Publisher Activity Report',
  'Certification Report',
  'Downloads & Usage',
  'Ratings & Reviews',
  'Collections Analysis',
  'Asset Lifecycle Report',
  'Marketplace Growth',
  'Governance Compliance',
];

interface MarketplaceReportsProps {
  reports: MarketplaceReport[];
  loading: boolean;
  isAdmin: boolean;
  onGenerate(reportType: string): Promise<void>;
  onExport(reportId: string): Promise<MarketplaceReportExport>;
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function MarketplaceReports({ reports, loading, isAdmin, onGenerate, onExport }: MarketplaceReportsProps) {
  const { enqueueSnackbar } = useSnackbar();
  const [reportType, setReportType] = React.useState('Executive');
  const [generating, setGenerating] = React.useState(false);
  const [viewing, setViewing] = React.useState<MarketplaceReportExport | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const reportSummary = React.useMemo(() => {
    const summary = new Map<string, number>();
    reports.forEach((r) => summary.set(r.reportType, (summary.get(r.reportType) ?? 0) + 1));
    return summary;
  }, [reports]);

  const generate = async () => {
    setGenerating(true);
    try {
      await onGenerate(reportType);
      enqueueSnackbar(`${reportType} report generated.`, { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Report generation failed.', { variant: 'error' });
    } finally {
      setGenerating(false);
    }
  };

  const view = async (report: MarketplaceReport) => {
    setBusyId(report.reportId);
    try {
      setViewing(await onExport(report.reportId));
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not load report.', { variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const download = async (report: MarketplaceReport) => {
    setBusyId(report.reportId);
    try {
      const data = await onExport(report.reportId);
      downloadJson(`${report.title.replace(/\s+/g, '-').toLowerCase()}.json`, data);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Export failed.', { variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          Marketplace Reports
        </Typography>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <TextField select size="small" value={reportType} onChange={(e) => setReportType(e.target.value)} sx={{ minWidth: 160 }}>
            {REPORT_TYPES.map((type) => (
              <MenuItem key={type} value={type}>
                {type}
              </MenuItem>
            ))}
          </TextField>
          <Tooltip title={isAdmin ? '' : 'Administrator role required'}>
            <span>
              <Button variant="contained" startIcon={<AssessmentIcon />} disabled={!isAdmin || generating} onClick={() => void generate()}>
                {generating ? 'Generating…' : 'Generate Report'}
              </Button>
            </span>
          </Tooltip>
        </Stack>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            {loading ? <Skeleton width={50} height={42} /> : <Typography variant="h4" sx={{ fontWeight: 750 }}>{reports.length}</Typography>}
            <Typography sx={{ color: 'text.secondary' }}>Reports</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 9 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="subtitle2" gutterBottom>
              Report Categories
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {reportSummary.size === 0 ? (
                <Typography variant="body2" sx={{ color: 'text.disabled' }}>
                  No reports generated yet.
                </Typography>
              ) : (
                Array.from(reportSummary.entries()).map(([type, count]) => <Chip key={type} label={`${type}: ${count}`} />)
              )}
            </Stack>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            Marketplace Report Repository
          </Typography>
          <Divider sx={{ my: 2 }} />
          {loading ? (
            <Skeleton variant="rounded" height={160} />
          ) : reports.length === 0 ? (
            <EmptyState icon={AssessmentIcon} title="No reports yet" description="Generate your first marketplace report above." dense />
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Report</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell>Generated By</TableCell>
                    <TableCell>Generated</TableCell>
                    <TableCell>Summary</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {reports.map((report) => (
                    <TableRow key={report.reportId} hover>
                      <TableCell>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <DescriptionIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                          <Typography sx={{ fontWeight: 700 }}>{report.title}</Typography>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={report.reportType} />
                      </TableCell>
                      <TableCell>{report.generatedBy}</TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <ScheduleIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                          <Typography variant="body2">{new Date(report.generatedAt).toLocaleString()}</Typography>
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ maxWidth: 320 }}>
                        <Typography variant="body2" sx={{ color: 'text.secondary' }} noWrap>
                          {report.summary}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip title="View">
                          <IconButton disabled={busyId === report.reportId} onClick={() => void view(report)}>
                            <VisibilityIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Download JSON">
                          <IconButton disabled={busyId === report.reportId} onClick={() => void download(report)}>
                            <DownloadIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom sx={{ fontWeight: 700 }}>
          Standard Marketplace Reports
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {STANDARD_REPORTS.map((label) => (
            <Chip key={label} label={label} variant="outlined" />
          ))}
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <InsightsIcon color="primary" />
          <Box>
            <Typography sx={{ fontWeight: 700 }}>Marketplace Intelligence</Typography>
            <Typography sx={{ color: 'text.secondary' }}>
              Track marketplace adoption, publication trends, downloads, certification progress, asset
              quality, publisher engagement, and governance compliance using standardized executive reports.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
          <Chip icon={<AnalyticsIcon />} label="Marketplace Analytics" />
          <Chip icon={<AssessmentIcon />} label="Executive Reporting" />
          <Chip icon={<InsightsIcon />} label="Adoption Intelligence" />
        </Stack>
      </Paper>

      <Dialog open={!!viewing} onClose={() => setViewing(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{viewing?.report.title}</DialogTitle>
        <DialogContent dividers>
          {viewing && (
            <Stack spacing={2}>
              <Typography variant="body2">{viewing.report.summary}</Typography>
              <Divider />
              <Grid container spacing={1.5}>
                {Object.entries(viewing.dashboard).map(([key, value]) => (
                  <Grid key={key} size={{ xs: 6 }}>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {key}
                    </Typography>
                    <Typography sx={{ fontWeight: 700 }}>{String(value)}</Typography>
                  </Grid>
                ))}
              </Grid>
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
