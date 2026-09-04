'use client';

/**
 * DSPy Console (Sprint 23) — the deep authoring workspace.
 *
 * Same rationale as `app/crewai/console/page.tsx`: DSPy ships no separate
 * self-hosted web product to open externally — it is a Python framework —
 * so building/authoring here is native and internal, against the exact same
 * real data as the lighter `/dspy` governance surface (one `useDspy`
 * instance, not a disconnected copy). Sections are accordions rather than
 * tabs so the builder, the architecture graph and the run/eval/optimize
 * consoles can stay visible together.
 */

import * as React from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip, CircularProgress, Divider, Grid, Stack, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArticleIcon from '@mui/icons-material/Article';
import DatasetIcon from '@mui/icons-material/Dataset';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PsychologyAltIcon from '@mui/icons-material/PsychologyAlt';
import SettingsIcon from '@mui/icons-material/Settings';
import Link from 'next/link';

import PageHeader from '@/components/common/PageHeader';
import PanelCard from '@/components/common/PanelCard';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import DspyConfiguration from '@/components/dspy/DspyConfiguration';
import DspyDatasets from '@/components/dspy/DspyDatasets';
import DspyEvaluation from '@/components/dspy/DspyEvaluation';
import DspyExecutionConsole from '@/components/dspy/DspyExecutionConsole';
import DspyLogs from '@/components/dspy/DspyLogs';
import DspyOptimization from '@/components/dspy/DspyOptimization';
import DspyProgramGraph from '@/components/dspy/DspyProgramGraph';
import DspyPrograms from '@/components/dspy/DspyPrograms';
import { useDspy } from '@/hooks/useDspy';

function Section({
  icon: Icon,
  title,
  subtitle,
  defaultExpanded = false,
  children,
}: {
  icon: typeof PsychologyAltIcon;
  title: string;
  subtitle: string;
  defaultExpanded?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Accordion defaultExpanded={defaultExpanded} disableGutters sx={{ borderRadius: 2, overflow: 'hidden', '&:before': { display: 'none' } }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Icon color="primary" fontSize="small" />
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {title}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {subtitle}
            </Typography>
          </Box>
        </Stack>
      </AccordionSummary>
      <AccordionDetails sx={{ pt: 0 }}>{children}</AccordionDetails>
    </Accordion>
  );
}

export default function DspyConsolePage() {
  const dspy = useDspy();

  if (dspy.error && !dspy.loading && !dspy.dashboard) {
    return (
      <AppShell>
        <ErrorState description={dspy.error} onRetry={() => void dspy.refresh()} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <Stack spacing={3}>
        <PageHeader
          title="DSPy Console"
          subtitle="Build programs, define signatures, configure modules and optimizers, and run them against the real DSPy runtime."
          actions={
            <>
              <Chip icon={<PsychologyAltIcon />} label="Builder Workspace" color="primary" variant="outlined" />
              <Button component={Link} href="/dspy" startIcon={<ArrowBackIcon />} variant="outlined">
                Back to DSPy
              </Button>
            </>
          }
        />

        {dspy.error && <Alert severity="error">{dspy.error}</Alert>}

        {dspy.loading ? (
          <Box py={8} display="flex" justifyContent="center">
            <CircularProgress />
          </Box>
        ) : (
          <Stack spacing={2}>
            <Section icon={PsychologyAltIcon} title="Program builder & architecture" subtitle="Compose a signature, choose a module and LM, and see the real architecture graph" defaultExpanded>
              <Grid container spacing={2.5}>
                <Grid size={{ xs: 12, xl: 8 }}>
                  <DspyPrograms dspy={dspy} />
                </Grid>
                <Grid size={{ xs: 12, xl: 4 }}>
                  <PanelCard title="Architecture" subtitle="Signature → Module → Output, compiled">
                    <DspyProgramGraph program={dspy.selectedProgram} />
                  </PanelCard>
                </Grid>
              </Grid>
            </Section>

            <Section icon={PlayArrowIcon} title="Execution console" subtitle="Test the selected program against the real DSPy runtime">
              <DspyExecutionConsole dspy={dspy} />
            </Section>

            <Section icon={DatasetIcon} title="Datasets" subtitle="Labelled examples for evaluation and optimization">
              <DspyDatasets dspy={dspy} />
            </Section>

            <Section icon={EmojiEventsIcon} title="Evaluation & optimization" subtitle="Score the program, then compile it with a real DSPy optimizer">
              <Stack spacing={3}>
                <DspyEvaluation dspy={dspy} />
                <Divider />
                <DspyOptimization dspy={dspy} />
              </Stack>
            </Section>

            <Section icon={SettingsIcon} title="Monitoring & configuration" subtitle="Sidecar status, supported modules and the live event log">
              <Grid container spacing={2.5}>
                <Grid size={{ xs: 12, lg: 6 }}>
                  <DspyConfiguration dspy={dspy} />
                </Grid>
                <Grid size={{ xs: 12, lg: 6 }}>
                  <PanelCard title="Logs" subtitle="Live 'dspy' channel feed">
                    <DspyLogs dspy={dspy} />
                  </PanelCard>
                </Grid>
              </Grid>
            </Section>
          </Stack>
        )}

        <Divider />
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          <ArticleIcon sx={{ fontSize: 14, verticalAlign: 'text-bottom', mr: 0.5 }} />
          Everything above operates on the same real programs/datasets as the DSPy overview — this is a builder view of that data, not a separate copy.
        </Typography>
      </Stack>
    </AppShell>
  );
}
