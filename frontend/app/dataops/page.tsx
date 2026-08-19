'use client';

/**
 * AI DataOps & Enterprise Data Platform (Sprint 15).
 *
 * Composition root only — `useDataOps` owns every fetch and mutation, and
 * each panel (catalog, pipelines, quality, semantic layer, vectorization,
 * reports) is a self-contained component. Tabbed rather than one long
 * scroll, same decision every prior sprint's dashboard made.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, CircularProgress, Divider, Grid, Skeleton, Stack, Tab, Tabs, Typography } from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AssessmentIcon from '@mui/icons-material/Assessment';
import AutoGraphIcon from '@mui/icons-material/AutoGraph';
import PsychologyIcon from '@mui/icons-material/Psychology';
import RefreshIcon from '@mui/icons-material/Refresh';
import SchemaIcon from '@mui/icons-material/Schema';
import StorageIcon from '@mui/icons-material/Storage';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import DataCatalog from '@/components/dataops/DataCatalog';
import DataOpsReports from '@/components/dataops/DataOpsReports';
import DataPipelineStudio from '@/components/dataops/DataPipelineStudio';
import DataQualityCenter from '@/components/dataops/DataQualityCenter';
import SemanticLayerManager from '@/components/dataops/SemanticLayerManager';
import VectorizationCenter from '@/components/dataops/VectorizationCenter';
import { useDataOps } from '@/hooks/useDataOps';

type TabKey = 'catalog' | 'pipelines' | 'quality' | 'semantic' | 'vectorization' | 'reports';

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
  icon: typeof StorageIcon;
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

function DataOpsContent() {
  const [tab, setTab] = React.useState<TabKey>('catalog');

  const {
    dashboard,
    assets,
    pipelines,
    qualityMetrics,
    lineage,
    semanticObjects,
    vectorizationJobs,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createAsset,
    updateAsset,
    deleteAsset,
    createPipeline,
    updatePipeline,
    deletePipeline,
    runPipeline,
    createSemanticObject,
    updateSemanticObject,
    deleteSemanticObject,
    runVectorization,
    generateReport,
  } = useDataOps();

  if (error && !loading && !dashboard) {
    return (
      <AppShell>
        <ErrorState description={error} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const cards: {
    label: string;
    value: string | number;
    sub: string;
    icon: typeof StorageIcon;
    tone: 'primary' | 'success' | 'warning' | 'secondary';
    to: TabKey;
  }[] = [
    { label: 'Data Assets', value: dashboard?.totalAssets ?? 0, sub: `${assets.length} cataloged`, icon: StorageIcon, tone: 'primary', to: 'catalog' },
    { label: 'Pipelines', value: dashboard?.pipelines ?? 0, sub: `${dashboard?.runningPipelines ?? 0} running`, icon: AccountTreeIcon, tone: 'secondary', to: 'pipelines' },
    { label: 'Quality Score', value: `${dashboard?.qualityScore ?? 0}%`, sub: `${qualityMetrics.length} asset(s) scored`, icon: AutoGraphIcon, tone: 'success', to: 'quality' },
    { label: 'Semantic Objects', value: dashboard?.semanticObjects ?? 0, sub: `${lineage.filter((l) => l.edges.length > 0).length} with lineage`, icon: SchemaIcon, tone: 'warning', to: 'semantic' },
    { label: 'Vector Indexes', value: dashboard?.vectorIndexes ?? 0, sub: `${vectorizationJobs.length} embedding job(s)`, icon: PsychologyIcon, tone: 'primary', to: 'vectorization' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="Enterprise DataOps Platform"
          subtitle="Manage enterprise data assets, pipelines, semantic models, and vectorization workflows"
          actions={
            <Button startIcon={<RefreshIcon />} disabled={loading || refreshing} onClick={() => void refresh()}>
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
                <Grid key={card.label} size={{ xs: 6, sm: 'grow' }}>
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
                <Tab value="catalog" icon={<StorageIcon />} iconPosition="start" label="Data Catalog" />
                <Tab value="pipelines" icon={<AccountTreeIcon />} iconPosition="start" label="Pipeline Studio" />
                <Tab value="quality" icon={<AutoGraphIcon />} iconPosition="start" label="Data Quality" />
                <Tab value="semantic" icon={<SchemaIcon />} iconPosition="start" label="Semantic Layer" />
                <Tab value="vectorization" icon={<PsychologyIcon />} iconPosition="start" label="Vectorization" />
                <Tab value="reports" icon={<AssessmentIcon />} iconPosition="start" label="Reports" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'catalog' && (
                  <DataCatalog assets={assets} onCreate={createAsset} onUpdate={updateAsset} onDelete={deleteAsset} />
                )}

                {tab === 'pipelines' && (
                  <DataPipelineStudio
                    pipelines={pipelines}
                    onCreate={createPipeline}
                    onUpdate={updatePipeline}
                    onDelete={deletePipeline}
                    onRun={runPipeline}
                  />
                )}

                {tab === 'quality' && <DataQualityCenter metrics={qualityMetrics} />}

                {tab === 'semantic' && (
                  <SemanticLayerManager
                    semanticObjects={semanticObjects}
                    lineage={lineage}
                    onCreate={createSemanticObject}
                    onUpdate={updateSemanticObject}
                    onDelete={deleteSemanticObject}
                  />
                )}

                {tab === 'vectorization' && <VectorizationCenter jobs={vectorizationJobs} onRun={runVectorization} />}

                {tab === 'reports' && <DataOpsReports reports={reports} onGenerate={generateReport} />}
              </Box>
            </Card>
          </>
        )}
      </Stack>
    </AppShell>
  );
}

export default function DataOpsPage() {
  return <DataOpsContent />;
}
