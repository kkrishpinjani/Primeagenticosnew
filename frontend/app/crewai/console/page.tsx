'use client';

/**
 * CrewAI Console (Sprint 22) — the deep authoring workspace.
 *
 * Unlike Dify/n8n's "Console" (a real, separate self-hosted product opened
 * externally), CrewAI ships no such web product — it is a Python framework.
 * Building/authoring here is therefore native and internal: this page is
 * where agents, crews, tasks and topology are actually created and edited,
 * and where crews are actually run and watched, all against the exact same
 * real data as the lighter `/crewai` governance surface (one `useCrewAi`
 * instance, not a disconnected copy). Sections are accordions rather than
 * tabs so the builder, the topology graph and the run console can stay
 * visible together — the point of a console over a dashboard.
 */

import * as React from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip, CircularProgress, Divider, Grid, Stack, Typography } from '@mui/material';
import AssignmentIcon from '@mui/icons-material/Assignment';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArticleIcon from '@mui/icons-material/Article';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import GroupsIcon from '@mui/icons-material/Groups';
import HubIcon from '@mui/icons-material/Hub';
import SettingsIcon from '@mui/icons-material/Settings';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import Link from 'next/link';

import PageHeader from '@/components/common/PageHeader';
import PanelCard from '@/components/common/PanelCard';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import CrewAiConfiguration from '@/components/crewai/CrewAiConfiguration';
import CrewAiCrews from '@/components/crewai/CrewAiCrews';
import CrewAiLogs from '@/components/crewai/CrewAiLogs';
import CrewAiRoster from '@/components/crewai/CrewAiRoster';
import CrewAiTasks from '@/components/crewai/CrewAiTasks';
import CrewAiTopology from '@/components/crewai/CrewAiTopology';
import { useCrewAi } from '@/hooks/useCrewAi';

function Section({
  icon: Icon,
  title,
  subtitle,
  defaultExpanded = false,
  children,
}: {
  icon: typeof GroupsIcon;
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

export default function CrewAiConsolePage() {
  const crewAi = useCrewAi();

  if (crewAi.error && !crewAi.loading && !crewAi.dashboard) {
    return (
      <AppShell>
        <ErrorState description={crewAi.error} onRetry={() => void crewAi.refresh()} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <Stack spacing={3}>
        <PageHeader
          title="CrewAI Console"
          subtitle="Build agents, compose crews, configure tasks and run them against the real CrewAI runtime."
          actions={
            <>
              <Chip icon={<HubIcon />} label="Builder Workspace" color="primary" variant="outlined" />
              <Button component={Link} href="/crewai" startIcon={<ArrowBackIcon />} variant="outlined">
                Back to CrewAI
              </Button>
            </>
          }
        />

        {crewAi.error && <Alert severity="error">{crewAi.error}</Alert>}

        {crewAi.loading ? (
          <Box py={8} display="flex" justifyContent="center">
            <CircularProgress />
          </Box>
        ) : (
          <Stack spacing={2}>
            <Section icon={GroupsIcon} title="Crew builder & execution" subtitle="Compose members, choose the engine, and run the crew for real" defaultExpanded>
              <Grid container spacing={2.5}>
                <Grid size={{ xs: 12, xl: 8 }}>
                  <CrewAiCrews crewAi={crewAi} />
                </Grid>
                <Grid size={{ xs: 12, xl: 4 }}>
                  <PanelCard title="Topology" subtitle="How the brief flows through this crew">
                    <CrewAiTopology crew={crewAi.selectedCrew} />
                  </PanelCard>
                </Grid>
              </Grid>
            </Section>

            <Section icon={AssignmentIcon} title="Task configuration" subtitle="Give each member a real, reusable task template">
              <CrewAiTasks crewAi={crewAi} />
            </Section>

            <Section icon={SmartToyIcon} title="Agent builder" subtitle="Quick-create agents and see which crews they belong to">
              <CrewAiRoster crewAi={crewAi} />
            </Section>

            <Section icon={SettingsIcon} title="Monitoring & configuration" subtitle="Sidecar status, engine detail and the live crew event log">
              <Grid container spacing={2.5}>
                <Grid size={{ xs: 12, lg: 6 }}>
                  <CrewAiConfiguration crewAi={crewAi} />
                </Grid>
                <Grid size={{ xs: 12, lg: 6 }}>
                  <PanelCard title="Logs" subtitle="Live 'crew' channel feed">
                    <CrewAiLogs crewAi={crewAi} />
                  </PanelCard>
                </Grid>
              </Grid>
            </Section>
          </Stack>
        )}

        <Divider />
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          <ArticleIcon sx={{ fontSize: 14, verticalAlign: 'text-bottom', mr: 0.5 }} />
          Everything above operates on the same real crews/agents/tasks as the CrewAI overview — this is a builder view of that data, not a separate copy.
        </Typography>
      </Stack>
    </AppShell>
  );
}
