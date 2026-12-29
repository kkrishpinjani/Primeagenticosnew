'use client';

/**
 * n8n Sales & Marketing template library.
 *
 * Browse ~1,800 ready-made workflows (lead generation, CRM sync, outreach,
 * social, content & SEO, analytics), inspect what a template contains and which
 * credentials it needs, then copy it into the connected n8n instance. Imports
 * always arrive inactive — the user connects their own credentials in n8n first.
 */

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  InputAdornment,
  MenuItem,
  Pagination,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import SearchIcon from '@mui/icons-material/Search';

import { EmptyState } from '@/components/common/StateViews';
import n8nService from '@/services/n8n';
import type { N8nTemplate, N8nTemplateDetail, N8nTemplateFacets, N8nTemplateImportResult } from '@/types/n8n';

const PAGE_SIZE = 24;

type CategoryFilter = 'all' | 'sales' | 'marketing';

interface N8nTemplatesProps {
  connected: boolean;
  consoleUrl: string;
  /** Called after a successful import so the workflow list can refresh. */
  onImported?: () => void;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Request failed');

export default function N8nTemplates({ connected, consoleUrl, onImported }: N8nTemplatesProps) {
  const [facets, setFacets] = React.useState<N8nTemplateFacets | null>(null);
  const [templates, setTemplates] = React.useState<N8nTemplate[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [search, setSearch] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [category, setCategory] = React.useState<CategoryFilter>('all');
  const [tag, setTag] = React.useState('');
  const [integration, setIntegration] = React.useState('');
  const [aiOnly, setAiOnly] = React.useState(false);
  const [page, setPage] = React.useState(1);

  const [detail, setDetail] = React.useState<N8nTemplateDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [imported, setImported] = React.useState<N8nTemplateImportResult | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  React.useEffect(() => {
    n8nService.templateFacets().then(setFacets).catch(() => undefined);
  }, []);

  React.useEffect(() => {
    setPage(1);
  }, [debounced, category, tag, integration, aiOnly]);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    n8nService
      .templates({
        q: debounced || undefined,
        category: category === 'all' ? undefined : category,
        tag: tag || undefined,
        integration: integration || undefined,
        ai: aiOnly ? true : undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      })
      .then((res) => {
        if (cancelled) return;
        setTemplates(res.templates);
        setTotal(res.total);
        setError(null);
      })
      .catch((e) => !cancelled && setError(errMsg(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [debounced, category, tag, integration, aiOnly, page]);

  const openDetail = async (t: N8nTemplate) => {
    setImported(null);
    setImportError(null);
    setDetail({ ...t, nodes: [], connectionCount: 0 });
    setDetailLoading(true);
    try {
      setDetail(await n8nService.template(t.id));
    } catch (e) {
      setImportError(errMsg(e));
    } finally {
      setDetailLoading(false);
    }
  };

  const doImport = async () => {
    if (!detail) return;
    setImporting(true);
    setImportError(null);
    try {
      setImported(await n8nService.importTemplate(detail.id));
      onImported?.();
    } catch (e) {
      setImportError(errMsg(e));
    } finally {
      setImporting(false);
    }
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <Stack spacing={2.5}>
      {!connected && (
        <Alert severity="warning">n8n is not connected — you can browse templates, but importing needs a connected instance (Governance tab).</Alert>
      )}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
        <TextField
          size="small"
          placeholder="Search templates — e.g. hubspot lead, linkedin post, seo…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ flex: 1, minWidth: 240 }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
        />
        <ToggleButtonGroup size="small" exclusive value={category} onChange={(_, v: CategoryFilter | null) => v && setCategory(v)}>
          <ToggleButton value="all">All{facets ? ` (${facets.total})` : ''}</ToggleButton>
          <ToggleButton value="sales">Sales</ToggleButton>
          <ToggleButton value="marketing">Marketing</ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
        <TextField select size="small" label="Use case" value={tag} onChange={(e) => setTag(e.target.value)} sx={{ minWidth: 200 }}>
          <MenuItem value="">Any</MenuItem>
          {facets?.tags.map(([name, n]) => (
            <MenuItem key={name} value={name}>
              {name} ({n})
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Integration" value={integration} onChange={(e) => setIntegration(e.target.value)} sx={{ minWidth: 200 }}>
          <MenuItem value="">Any</MenuItem>
          {facets?.integrations.map(([name, n]) => (
            <MenuItem key={name} value={name}>
              {name} ({n})
            </MenuItem>
          ))}
        </TextField>
        <Chip
          icon={<AutoAwesomeIcon />}
          label={`AI-powered${facets ? ` (${facets.aiPowered})` : ''}`}
          color={aiOnly ? 'primary' : 'default'}
          variant={aiOnly ? 'filled' : 'outlined'}
          onClick={() => setAiOnly((v) => !v)}
          sx={{ alignSelf: { sm: 'center' } }}
        />
        <Typography variant="body2" sx={{ color: 'text.secondary', alignSelf: 'center', ml: { sm: 'auto' } }}>
          {loading ? 'Loading…' : `${total.toLocaleString()} templates`}
        </Typography>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      {loading && templates.length === 0 ? (
        <Grid container spacing={2}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, md: 6, xl: 4 }}>
              <Skeleton variant="rounded" height={170} />
            </Grid>
          ))}
        </Grid>
      ) : templates.length === 0 && !error ? (
        <EmptyState title="No templates match" description="Try fewer filters or a different search term." />
      ) : (
        <Grid container spacing={2} sx={{ opacity: loading ? 0.6 : 1, transition: 'opacity 120ms' }}>
          {templates.map((t) => (
            <Grid key={t.id} size={{ xs: 12, md: 6, xl: 4 }}>
              <Card
                onClick={() => void openDetail(t)}
                sx={(th) => ({ p: 2, height: '100%', cursor: 'pointer', border: 1, borderColor: th.vars.palette.divider, display: 'flex', flexDirection: 'column', gap: 1, '&:hover': { borderColor: th.vars.palette.primary.main } })}
              >
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  <Chip size="small" label={t.category === 'both' ? 'Sales + Marketing' : t.category === 'sales' ? 'Sales' : 'Marketing'} color={t.category === 'sales' ? 'primary' : t.category === 'marketing' ? 'secondary' : 'default'} />
                  {t.ai && <Chip size="small" variant="outlined" icon={<AutoAwesomeIcon />} label="AI" />}
                </Stack>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
                  {t.name}
                </Typography>
                <Typography variant="body2" sx={{ color: 'text.secondary', flex: 1, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {t.description || `${t.tags.join(' · ')} workflow using ${t.integrations.slice(0, 4).join(', ') || 'core n8n nodes'}.`}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                  {t.nodeCount} nodes · {t.trigger} trigger{t.integrations.length ? ` · ${t.integrations.slice(0, 3).join(', ')}` : ''}
                </Typography>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      {pages > 1 && (
        <Box display="flex" justifyContent="center">
          <Pagination count={pages} page={page} onChange={(_, p) => setPage(p)} shape="rounded" siblingCount={1} />
        </Box>
      )}

      <Dialog open={!!detail} onClose={() => !importing && setDetail(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ pr: 6 }}>{detail?.name}</DialogTitle>
        <DialogContent dividers>
          {detail && (
            <Stack spacing={2}>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {detail.tags.map((x) => (
                  <Chip key={x} size="small" label={x} />
                ))}
                {detail.ai && <Chip size="small" variant="outlined" icon={<AutoAwesomeIcon />} label="AI-powered" />}
              </Stack>
              {detail.description && <Typography variant="body2">{detail.description}</Typography>}
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {detail.nodeCount} nodes · {detail.trigger} trigger
              </Typography>

              <Box>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  CONNECTS TO
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap mt={0.5}>
                  {detail.integrations.length ? detail.integrations.map((i) => <Chip key={i} size="small" variant="outlined" label={i} />) : <Typography variant="body2">Core n8n nodes only</Typography>}
                </Stack>
              </Box>

              <Box>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  NODES
                </Typography>
                {detailLoading ? (
                  <Box py={1}><CircularProgress size={18} /></Box>
                ) : (
                  <Typography variant="body2" sx={{ mt: 0.5, maxHeight: 120, overflow: 'auto' }}>
                    {detail.nodes.map((n) => n.name).join(' → ')}
                  </Typography>
                )}
              </Box>

              <Alert severity="info" variant="outlined">
                Imports as an <b>inactive</b> workflow. Open it in n8n, connect your own credentials for the apps above, then activate it.
              </Alert>

              {importError && <Alert severity="error">{importError}</Alert>}
              {imported && (
                <Alert severity="success" action={<Button color="inherit" size="small" endIcon={<OpenInNewIcon />} href={`${consoleUrl}/workflow/${imported.workflow.id}`} target="_blank" rel="noreferrer">Open in n8n</Button>}>
                  Imported as “{imported.workflow.name}” (inactive).
                </Alert>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetail(null)} disabled={importing}>
            Close
          </Button>
          <Button variant="contained" startIcon={importing ? <CircularProgress size={16} color="inherit" /> : <FileDownloadIcon />} disabled={!connected || importing || detailLoading || !!imported} onClick={() => void doImport()}>
            {imported ? 'Imported' : 'Import to n8n'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
