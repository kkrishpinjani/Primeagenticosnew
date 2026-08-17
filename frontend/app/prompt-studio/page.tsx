'use client';

/**
 * Prompt Engineering Studio (Sprint 9).
 *
 * Composition root only — `usePromptStudio` owns every fetch and mutation,
 * and each panel is a self-contained component. Tabbed rather than one long
 * scroll, same decision the LLMOps Center and Integration Hub pages made.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, CircularProgress, Divider, Grid, Skeleton, Stack, Tab, Tabs, Typography } from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import AnalyticsIcon from '@mui/icons-material/Analytics';
import EditNoteIcon from '@mui/icons-material/EditNote';
import HubIcon from '@mui/icons-material/Hub';
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import RefreshIcon from '@mui/icons-material/Refresh';
import TimelineIcon from '@mui/icons-material/Timeline';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import PromptAnalytics from '@/components/promptStudio/PromptAnalytics';
import PromptChainBuilder from '@/components/promptStudio/PromptChainBuilder';
import PromptEditor from '@/components/promptStudio/PromptEditor';
import PromptLibrary from '@/components/promptStudio/PromptLibrary';
import PromptOptimizer from '@/components/promptStudio/PromptOptimizer';
import PromptPlayground from '@/components/promptStudio/PromptPlayground';
import { usePromptStudio } from '@/hooks/usePromptStudio';

type TabKey = 'editor' | 'playground' | 'library' | 'chains' | 'optimizer' | 'analytics';

function SummaryCard({
  label,
  value,
  sub,
  icon: Icon,
  tone,
  loading,
  onClick,
}: {
  label: string;
  value: string | number;
  sub: string;
  icon: typeof EditNoteIcon;
  tone: 'primary' | 'success' | 'warning' | 'secondary';
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <Card
      onClick={onClick}
      sx={(t) => ({
        p: 2,
        height: '100%',
        cursor: 'pointer',
        border: 1,
        borderColor: t.vars.palette.divider,
        transition: 'border-color 160ms ease',
        '&:hover': { borderColor: t.vars.palette[tone].main },
      })}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
          {label}
        </Typography>
        <Box
          sx={(t) => ({
            width: 32,
            height: 32,
            borderRadius: 1.5,
            display: 'grid',
            placeItems: 'center',
            color: t.vars.palette[tone].main,
            bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.1)`,
          })}
        >
          <Icon sx={{ fontSize: 18 }} />
        </Box>
      </Stack>
      {loading ? (
        <Skeleton variant="text" width={60} height={40} sx={{ mt: 0.5 }} />
      ) : (
        <Typography variant="h4" sx={{ fontWeight: 750, mt: 0.5, letterSpacing: '-0.02em' }}>
          {value}
        </Typography>
      )}
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        {sub}
      </Typography>
    </Card>
  );
}

function PromptStudioContent() {
  const [tab, setTab] = React.useState<TabKey>('editor');

  const {
    dashboard,
    prompts,
    executions,
    chains,
    tests,
    analytics,
    collections,
    loading,
    saving,
    error,
    refresh,
    createPrompt,
    updatePrompt,
    deletePrompt,
    duplicatePrompt,
    archivePrompt,
    executePrompt,
    createChain,
    updateChain,
    deleteChain,
    runTest,
    optimizePrompt,
    createCollection,
    deleteCollection,
  } = usePromptStudio();

  if (error && !loading && !dashboard) {
    return (
      <AppShell>
        <ErrorState description={error} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const cards: { label: string; value: string | number; sub: string; icon: typeof EditNoteIcon; tone: 'primary' | 'success' | 'warning' | 'secondary'; to: TabKey }[] = [
    { label: 'Prompts', value: dashboard?.totalPrompts ?? 0, sub: `${dashboard?.approvedPrompts ?? 0} approved/production`, icon: EditNoteIcon, tone: 'primary', to: 'editor' },
    { label: 'Executions Today', value: dashboard?.executionsToday ?? 0, sub: `${executions.length} total`, icon: PlayCircleIcon, tone: 'success', to: 'playground' },
    { label: 'Average Latency', value: `${dashboard?.averageLatencyMs ?? 0} ms`, sub: 'real execution history', icon: TimelineIcon, tone: 'warning', to: 'playground' },
    { label: 'Average Cost', value: `$${dashboard?.averageCost ?? 0}`, sub: 'local Ollama = $0', icon: AutoAwesomeIcon, tone: 'secondary', to: 'analytics' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="Prompt Engineering Studio"
          subtitle="Design, test, optimize and deploy enterprise prompts"
          actions={
            <Button startIcon={<RefreshIcon />} disabled={loading || saving} onClick={() => void refresh()}>
              Refresh
            </Button>
          }
        />

        {error && <Alert severity="error">{error}</Alert>}

        {loading ? (
          <Box py={8} display="flex" justifyContent="center">
            <CircularProgress />
          </Box>
        ) : (
          <>
            <Grid container spacing={2}>
              {cards.map((card) => (
                <Grid key={card.label} size={{ xs: 6, sm: 3 }}>
                  <SummaryCard
                    label={card.label}
                    value={card.value}
                    sub={card.sub}
                    icon={card.icon}
                    tone={card.tone}
                    loading={false}
                    onClick={() => setTab(card.to)}
                  />
                </Grid>
              ))}
            </Grid>

            <Divider />

            <Card>
              <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" sx={{ px: 1 }}>
                <Tab value="editor" icon={<EditNoteIcon />} iconPosition="start" label="Editor" />
                <Tab value="playground" icon={<PlayCircleIcon />} iconPosition="start" label="Playground" />
                <Tab value="library" icon={<LibraryBooksIcon />} iconPosition="start" label="Library" />
                <Tab value="chains" icon={<HubIcon />} iconPosition="start" label="Chains" />
                <Tab value="optimizer" icon={<AutoAwesomeIcon />} iconPosition="start" label="Optimizer" />
                <Tab value="analytics" icon={<AnalyticsIcon />} iconPosition="start" label="Analytics" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'editor' && (
                  <PromptEditor
                    prompts={prompts}
                    onCreate={createPrompt}
                    onUpdate={updatePrompt}
                    onDuplicate={duplicatePrompt}
                    onArchive={archivePrompt}
                  />
                )}

                {tab === 'playground' && (
                  <PromptPlayground prompts={prompts} executions={executions} tests={tests} onExecute={executePrompt} onRunTest={runTest} />
                )}

                {tab === 'library' && (
                  <PromptLibrary
                    prompts={prompts}
                    collections={collections}
                    onDelete={deletePrompt}
                    onCreateCollection={createCollection}
                    onDeleteCollection={deleteCollection}
                    onImported={refresh}
                  />
                )}

                {tab === 'chains' && (
                  <PromptChainBuilder chains={chains} prompts={prompts} onCreate={createChain} onUpdate={updateChain} onDelete={deleteChain} />
                )}

                {tab === 'optimizer' && <PromptOptimizer prompts={prompts} onOptimize={optimizePrompt} />}

                {tab === 'analytics' && <PromptAnalytics analytics={analytics} />}
              </Box>
            </Card>
          </>
        )}
      </Stack>
    </AppShell>
  );
}

export default function PromptStudioPage() {
  return <PromptStudioContent />;
}
