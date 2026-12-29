'use client';

/** Advanced Ontology — the Explore & Query, Reasoning, Versions and AI Assistant tabs. */

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';

import { MONO_STACK } from '@/theme/theme';
import { ontologyService } from '@/services/ontology';
import type {
  AssistantProposal,
  AuditEntry,
  DiffResult,
  OntologyGraphData,
  OntologyVersion,
  QueryResult,
  ReasoningResult,
  SearchHit,
  VersionList,
} from '@/types/ontology';

const errMsg = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

const SPARQL_EXAMPLES = [
  { label: 'All classes', text: 'SELECT ?class ?label WHERE {\n  ?class a owl:Class ; rdfs:label ?label .\n} ORDER BY ?label' },
  {
    label: 'Relationships',
    text: 'SELECT ?property ?domain ?range WHERE {\n  ?property a owl:ObjectProperty ;\n           rdfs:domain ?domain ; rdfs:range ?range .\n}',
  },
];

function ResultTable({ columns, rows }: { columns: string[]; rows: unknown[][] }) {
  return (
    <Box sx={(t) => ({ border: 1, borderColor: t.vars.palette.divider, borderRadius: 2, overflow: 'auto', maxHeight: 360 })}>
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow>
            {columns.map((c) => (
              <TableCell key={c} sx={{ fontWeight: 700 }}>
                {c}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {row.map((v, j) => (
                <TableCell key={j} sx={{ fontFamily: MONO_STACK, fontSize: '0.75rem' }}>
                  {v === null || v === undefined ? '—' : String(v)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

/* ------------------------------------------------------------ Explore */

export function ExploreTab({ id, graph }: { id: number; graph: OntologyGraphData | null }) {
  const { enqueueSnackbar } = useSnackbar();
  const [term, setTerm] = React.useState('');
  const [hits, setHits] = React.useState<SearchHit[] | null>(null);
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [route, setRoute] = React.useState<string | null>(null);
  const [kind, setKind] = React.useState<'natural' | 'sparql'>('natural');
  const [text, setText] = React.useState('Find customers who placed orders');
  const [result, setResult] = React.useState<QueryResult | null>(null);
  const [running, setRunning] = React.useState(false);

  const names = graph?.nodes.map((n) => n.id) ?? [];

  const search = async () => {
    if (!term.trim()) return;
    try {
      setHits(await ontologyService.search(id, term.trim()));
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Search failed'), { variant: 'error' });
    }
  };

  const findPath = async () => {
    if (!from || !to) return;
    try {
      const res = await ontologyService.path(id, from, to);
      if (!res.connected || !res.path) return setRoute('Not connected.');
      const steps = res.path as { from: string; property: string; to: string; forward: boolean }[];
      setRoute(steps.map((s) => `${s.from} —${s.property}${s.forward ? '' : ' (inverse)'}→ ${s.to}`).join('  ·  ') || 'Same class.');
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Path lookup failed'), { variant: 'error' });
    }
  };

  const run = async () => {
    setRunning(true);
    try {
      setResult(await ontologyService.query(id, kind, text));
    } catch (err) {
      setResult(null);
      enqueueSnackbar(errMsg(err, 'Query failed'), { variant: 'error' });
    } finally {
      setRunning(false);
    }
  };

  const table = result?.result ?? result;

  return (
    <Grid container spacing={2.5}>
      <Grid size={{ xs: 12, lg: 5 }}>
        <Stack spacing={2.5}>
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 1.5 }}>
                Search concepts
              </Typography>
              <Stack direction="row" spacing={1}>
                <TextField
                  size="small"
                  fullWidth
                  placeholder="customer, order, price…"
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void search()}
                />
                <Button onClick={() => void search()}>Search</Button>
              </Stack>
              {hits && (
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
                  {hits.length === 0 && (
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      No matches.
                    </Typography>
                  )}
                  {hits.map((h) => (
                    <Chip key={`${h.kind}-${h.id}`} size="small" variant="outlined" label={`${h.id} · ${h.kind}`} />
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 1.5 }}>
                How are two classes connected?
              </Typography>
              <Stack direction="row" spacing={1}>
                <TextField select size="small" label="From" value={from} onChange={(e) => setFrom(e.target.value)} sx={{ flex: 1 }}>
                  {names.map((n) => (
                    <MenuItem key={n} value={n}>
                      {n}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField select size="small" label="To" value={to} onChange={(e) => setTo(e.target.value)} sx={{ flex: 1 }}>
                  {names.map((n) => (
                    <MenuItem key={n} value={n}>
                      {n}
                    </MenuItem>
                  ))}
                </TextField>
                <Button onClick={() => void findPath()} disabled={!from || !to}>
                  Find
                </Button>
              </Stack>
              {route && (
                <Typography variant="body2" sx={{ mt: 1.5, fontFamily: MONO_STACK, fontSize: '0.75rem' }}>
                  {route}
                </Typography>
              )}
            </CardContent>
          </Card>
        </Stack>
      </Grid>

      <Grid size={{ xs: 12, lg: 7 }}>
        <Card>
          <CardContent>
            <Stack spacing={1.5}>
              <Typography variant="h6">Query</Typography>
              <ToggleButtonGroup size="small" exclusive value={kind} onChange={(_, v) => v && setKind(v)}>
                <ToggleButton value="natural">Ask in words</ToggleButton>
                <ToggleButton value="sparql">SPARQL</ToggleButton>
              </ToggleButtonGroup>
              <TextField
                multiline
                minRows={kind === 'sparql' ? 5 : 2}
                fullWidth
                value={text}
                onChange={(e) => setText(e.target.value)}
                slotProps={{ input: { sx: kind === 'sparql' ? { fontFamily: MONO_STACK, fontSize: '0.8125rem' } : {} } }}
              />
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
                <Button onClick={() => void run()} disabled={running || !text.trim()}>
                  {running ? 'Running…' : 'Run'}
                </Button>
                {kind === 'sparql' &&
                  SPARQL_EXAMPLES.map((e) => (
                    <Chip key={e.label} size="small" variant="outlined" label={e.label} onClick={() => setText(e.text)} />
                  ))}
              </Stack>
              {result?.sparql && (
                <Box component="pre" sx={{ m: 0, p: 1.5, borderRadius: 2, bgcolor: 'action.hover', fontFamily: MONO_STACK, fontSize: '0.75rem', overflow: 'auto' }}>
                  {result.sparql}
                </Box>
              )}
              {table?.columns && table.rows && (
                <>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {table.count} row{table.count === 1 ? '' : 's'}
                  </Typography>
                  <ResultTable columns={table.columns} rows={table.rows} />
                </>
              )}
            </Stack>
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
}

/* ---------------------------------------------------------- Reasoning */

export function ReasoningTab({ id }: { id: number }) {
  const { enqueueSnackbar } = useSnackbar();
  const [profile, setProfile] = React.useState<'owlrl' | 'rdfs'>('owlrl');
  const [res, setRes] = React.useState<ReasoningResult | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setRes(null), [id]);

  const run = async () => {
    setBusy(true);
    try {
      setRes(await ontologyService.reason(id, profile));
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Reasoning failed'), { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            The reasoner checks the ontology is logically consistent and derives what follows from it. Results are not written back.
          </Typography>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <TextField select size="small" label="Profile" value={profile} onChange={(e) => setProfile(e.target.value as 'owlrl' | 'rdfs')} sx={{ minWidth: 200 }}>
              <MenuItem value="owlrl">OWL 2 RL</MenuItem>
              <MenuItem value="rdfs">RDFS</MenuItem>
            </TextField>
            <Button onClick={() => void run()} disabled={busy} startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}>
              Run reasoner
            </Button>
          </Stack>
          {res && (
            <>
              <Alert severity={res.consistent ? 'success' : 'error'}>
                {res.consistent
                  ? 'Ontology is consistent.'
                  : `Inconsistent: ${[...res.inconsistencies, ...res.unsatisfiableClasses.map((c) => `${c} is unsatisfiable`)].join('; ')}`}{' '}
                · {res.triplesBefore} → {res.triplesAfter} triples after inference
              </Alert>
              <Typography variant="subtitle2">Inferred subclass relationships</Typography>
              {res.inferredHierarchy.length === 0 && (
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  None beyond what is already stated.
                </Typography>
              )}
              {res.inferredHierarchy.map((h, i) => (
                <Typography key={i} variant="body2">
                  <strong>{h.subject}</strong> ⊑ <strong>{h.object}</strong>{' '}
                  <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}>
                    via {h.via}
                  </Typography>
                </Typography>
              ))}
              {res.inferredIndividualTypes.length > 0 && <Typography variant="subtitle2">Inferred types of individuals</Typography>}
              {res.inferredIndividualTypes.map((t) => (
                <Typography key={t.individual} variant="body2">
                  {t.individual}: {t.asserted} ⇒ {t.inferred.join(', ')}
                </Typography>
              ))}
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

/* ----------------------------------------------------------- Versions */

const NEXT_ACTIONS: Record<string, [string, string][]> = {
  draft: [['submit', 'Submit for review']],
  review: [
    ['approve', 'Approve'],
    ['reject', 'Reject'],
  ],
  approved: [['publish', 'Publish']],
};

const STATUS_COLOR: Record<string, 'default' | 'warning' | 'info' | 'success'> = {
  draft: 'default',
  review: 'warning',
  approved: 'info',
  published: 'success',
};

export function VersionsTab({ id, onChanged }: { id: number; onChanged: () => void }) {
  const { enqueueSnackbar } = useSnackbar();
  const [data, setData] = React.useState<VersionList | null>(null);
  const [audit, setAudit] = React.useState<AuditEntry[]>([]);
  const [message, setMessage] = React.useState('');
  const [diff, setDiff] = React.useState<DiffResult | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const [v, a] = await Promise.all([ontologyService.versions(id), ontologyService.audit(id)]);
      setData(v);
      setAudit(a);
      if (v.results[0]) setDiff(await ontologyService.diff(id, v.results[0].number));
      else setDiff(null);
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Failed to load versions'), { variant: 'error' });
    }
  }, [id, enqueueSnackbar]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      enqueueSnackbar(ok, { variant: 'success' });
      await load();
      onChanged();
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Action failed'), { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Grid container spacing={2.5}>
      <Grid size={{ xs: 12, lg: 8 }}>
        <Card>
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                Commit a snapshot, submit it for review, approve, then publish. A different person must approve than the one who committed it.
              </Typography>
              <Stack direction="row" spacing={1}>
                <TextField size="small" fullWidth placeholder="What changed?" value={message} onChange={(e) => setMessage(e.target.value)} />
                <Button
                  disabled={busy}
                  onClick={() => void act(async () => { await ontologyService.commit(id, message); setMessage(''); }, 'Version committed')}
                >
                  Commit
                </Button>
              </Stack>
              {data && data.results.length === 0 && (
                <Typography variant="body2" sx={{ color: 'text.disabled' }}>
                  No versions yet.
                </Typography>
              )}
              {data?.results.map((v: OntologyVersion) => (
                <Stack key={v.id} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ py: 1, borderTop: 1, borderColor: 'divider' }}>
                  <Typography variant="subtitle2" sx={{ width: 56 }}>
                    v{v.number}
                  </Typography>
                  <Chip size="small" color={STATUS_COLOR[v.status] ?? 'default'} label={v.status} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" noWrap>
                      {v.message || 'No message'}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {v.createdBy} · {v.stats.classes} classes
                    </Typography>
                  </Box>
                  {(NEXT_ACTIONS[v.status] ?? []).map(([action, label]) => (
                    <Button key={action} size="small" variant="outlined" disabled={busy} onClick={() => void act(() => ontologyService.versionAction(id, v.number, action), `${label}: done`)}>
                      {label}
                    </Button>
                  ))}
                  <Button size="small" variant="text" disabled={busy} onClick={() => void act(() => ontologyService.versionAction(id, v.number, 'rollback'), `Rolled back to v${v.number}`)}>
                    Roll back
                  </Button>
                </Stack>
              ))}
              {diff && (
                <>
                  <Divider />
                  <Typography variant="subtitle2">Changes since v{diff.from}</Typography>
                  {diff.lines.length === 0 ? (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      No changes.
                    </Typography>
                  ) : (
                    diff.lines.map((l, i) => (
                      <Typography key={i} variant="body2" sx={{ fontFamily: MONO_STACK, fontSize: '0.75rem' }}>
                        {l}
                      </Typography>
                    ))
                  )}
                </>
              )}
            </Stack>
          </CardContent>
        </Card>
      </Grid>
      <Grid size={{ xs: 12, lg: 4 }}>
        <Card>
          <CardContent>
            <Typography variant="h6" sx={{ mb: 1.5 }}>
              Audit trail
            </Typography>
            <Stack spacing={1} sx={{ maxHeight: 420, overflow: 'auto' }}>
              {audit.map((a) => (
                <Box key={a.id}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {a.action}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {a.actor} · {new Date(a.at).toLocaleString()}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
}

/* ---------------------------------------------------------- Assistant */

const PROMPTS = ['Create an ontology for sales', 'Add a class Supplier', 'Create an ontology for contracts'];

export function AssistantTab({ id, onChanged }: { id: number; onChanged: () => void }) {
  const { enqueueSnackbar } = useSnackbar();
  const [prompt, setPrompt] = React.useState('');
  const [proposal, setProposal] = React.useState<AssistantProposal | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setProposal(null), [id]);

  const propose = async () => {
    setBusy(true);
    try {
      setProposal(await ontologyService.propose(id, prompt));
    } catch (err) {
      setProposal(null);
      enqueueSnackbar(errMsg(err, 'Could not build a proposal'), { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!proposal) return;
    setBusy(true);
    try {
      await ontologyService.applyProposal(id, proposal.ops);
      setProposal(null);
      setPrompt('');
      enqueueSnackbar('Changes applied', { variant: 'success' });
      onChanged();
    } catch (err) {
      enqueueSnackbar(errMsg(err, 'Could not apply the changes'), { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Describe a change. You get a proposal with a diff first — nothing changes until you approve it.
          </Typography>
          <TextField multiline minRows={2} fullWidth placeholder="e.g. Add a class Supplier" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
            <Button onClick={() => void propose()} disabled={busy || !prompt.trim()}>
              Propose changes
            </Button>
            {PROMPTS.map((p) => (
              <Chip key={p} size="small" variant="outlined" label={p} onClick={() => setPrompt(p)} />
            ))}
          </Stack>
          {proposal && (
            <>
              <Divider />
              {proposal.diff.lines.length === 0 ? (
                <Alert severity="info">The assistant found nothing to change for that request.</Alert>
              ) : (
                <Stack spacing={0.5}>
                  {proposal.diff.lines.map((l, i) => (
                    <Typography key={i} variant="body2" sx={{ fontFamily: MONO_STACK, fontSize: '0.75rem' }}>
                      {l}
                    </Typography>
                  ))}
                </Stack>
              )}
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                After applying: health {proposal.validationAfter.health} · {proposal.validationAfter.errors} errors · {proposal.validationAfter.warnings} warnings
              </Typography>
              <Box>
                <Button onClick={() => void apply()} disabled={busy || proposal.ops.length === 0}>
                  Approve &amp; apply
                </Button>
              </Box>
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
