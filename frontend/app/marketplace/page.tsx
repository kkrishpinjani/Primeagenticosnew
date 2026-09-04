'use client';

/**
 * Enterprise AI Marketplace & Asset Hub (Sprint 19).
 *
 * Composition root only — `useMarketplace` owns every fetch and mutation,
 * and each panel (dashboard, catalog, details, publishing, collections,
 * reports) is a self-contained component. Tabbed rather than one long
 * scroll, same decision every prior sprint's dashboard made (see
 * `app/experiments/page.tsx`).
 *
 * The pre-existing Sprint 1/7 marketplace (browse/install real Agents,
 * Tools, Workflows, Crews, Prompts, Knowledge Packs and Evaluations) lived
 * at this exact route before Sprint 19. Rather than replace it, its
 * component moved to `components/marketplace/QuickInstall.tsx` unchanged
 * and now lives in its own "Install" tab — nothing about that flow
 * regressed, it just now shares a home with the governed asset catalog.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, CircularProgress, Divider, Grid, Skeleton, Stack, Tab, Tabs, Typography } from '@mui/material';
import AssessmentIcon from '@mui/icons-material/Assessment';
import CollectionsBookmarkIcon from '@mui/icons-material/CollectionsBookmark';
import DashboardIcon from '@mui/icons-material/Dashboard';
import GetAppIcon from '@mui/icons-material/GetApp';
import InfoIcon from '@mui/icons-material/Info';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import PublishIcon from '@mui/icons-material/Publish';
import RefreshIcon from '@mui/icons-material/Refresh';
import StorefrontIcon from '@mui/icons-material/Storefront';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import AssetCatalog from '@/components/marketplace/AssetCatalog';
import AssetDetails from '@/components/marketplace/AssetDetails';
import AssetPublishingCenter from '@/components/marketplace/AssetPublishingCenter';
import CollectionsCenter from '@/components/marketplace/CollectionsCenter';
import MarketplaceDashboard from '@/components/marketplace/MarketplaceDashboard';
import MarketplaceReports from '@/components/marketplace/MarketplaceReports';
import QuickInstall from '@/components/marketplace/QuickInstall';
import { useMarketplace } from '@/hooks/useMarketplace';
import { useAuthStore } from '@/store/authStore';
import type { MarketplaceAsset } from '@/types/marketplace';

type TabKey = 'dashboard' | 'catalog' | 'details' | 'publish' | 'collections' | 'reports' | 'install';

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
  icon: typeof StorefrontIcon;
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

function MarketplaceContent() {
  const [tab, setTab] = React.useState<TabKey>('dashboard');
  const [selectedAsset, setSelectedAsset] = React.useState<MarketplaceAsset | null>(null);
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin' || s.user?.isSuperuser === true);

  const {
    dashboard,
    assets,
    collections,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    publishAsset,
    updateAsset,
    installAsset,
    certifyAsset,
    versions,
    certifications,
    ratings,
    addRating,
    generateReport,
    exportReport,
  } = useMarketplace();

  React.useEffect(() => {
    if (!selectedAsset && assets.length > 0) setSelectedAsset(assets[0]);
    else if (selectedAsset) {
      const fresh = assets.find((a) => a.assetId === selectedAsset.assetId);
      if (fresh && fresh !== selectedAsset) setSelectedAsset(fresh);
    }
  }, [assets, selectedAsset]);

  const selectAsset = (asset: MarketplaceAsset) => {
    setSelectedAsset(asset);
    setTab('details');
  };

  if (error && !loading && !dashboard) {
    return (
      <AppShell>
        <ErrorState description={error} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const cards: { label: string; value: string | number; sub: string; icon: typeof StorefrontIcon; tone: 'primary' | 'success' | 'warning' | 'secondary'; to: TabKey }[] = [
    { label: 'Assets', value: assets.length, sub: `${dashboard?.publishedAssets ?? 0} published`, icon: Inventory2Icon, tone: 'primary', to: 'catalog' },
    { label: 'Downloads', value: (dashboard?.totalDownloads ?? 0).toLocaleString(), sub: 'total installs', icon: StorefrontIcon, tone: 'success', to: 'catalog' },
    { label: 'Publishers', value: dashboard?.activePublishers ?? 0, sub: `${dashboard?.certifiedAssets ?? 0} certified assets`, icon: PublishIcon, tone: 'secondary', to: 'publish' },
    { label: 'Collections', value: collections.length, sub: 'curated bundles', icon: CollectionsBookmarkIcon, tone: 'warning', to: 'collections' },
    { label: 'Reports', value: reports.length, sub: `avg rating ${dashboard?.averageRating ?? 0}`, icon: AssessmentIcon, tone: 'primary', to: 'reports' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="Enterprise AI Marketplace"
          subtitle="Discover, publish, certify and reuse enterprise AI assets across every team."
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
                  <SummaryCard label={card.label} value={card.value} sub={card.sub} icon={card.icon} tone={card.tone} loading={false} onClick={() => setTab(card.to)} />
                </Grid>
              ))}
            </Grid>

            <Divider />

            <Card>
              <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" sx={{ px: 1 }}>
                <Tab value="dashboard" icon={<DashboardIcon />} iconPosition="start" label="Dashboard" />
                <Tab value="catalog" icon={<Inventory2Icon />} iconPosition="start" label="Catalog" />
                <Tab value="details" icon={<InfoIcon />} iconPosition="start" label="Asset Details" />
                <Tab value="publish" icon={<PublishIcon />} iconPosition="start" label="Publishing" />
                <Tab value="collections" icon={<CollectionsBookmarkIcon />} iconPosition="start" label="Collections" />
                <Tab value="reports" icon={<AssessmentIcon />} iconPosition="start" label="Reports" />
                <Tab value="install" icon={<GetAppIcon />} iconPosition="start" label="Quick Install" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'dashboard' && <MarketplaceDashboard dashboard={dashboard} assets={assets} loading={loading} />}

                {tab === 'catalog' && (
                  <AssetCatalog
                    assets={assets}
                    loading={loading}
                    selectedAssetId={selectedAsset?.assetId}
                    onSelectAsset={selectAsset}
                    onInstall={installAsset}
                  />
                )}

                {tab === 'details' && (
                  <AssetDetails
                    asset={selectedAsset}
                    onInstall={installAsset}
                    onCertify={certifyAsset}
                    onUpdateStatus={(assetId, status) => updateAsset(assetId, { status })}
                    onAddRating={addRating}
                    fetchVersions={versions}
                    fetchCertifications={certifications}
                    fetchRatings={ratings}
                  />
                )}

                {tab === 'publish' && <AssetPublishingCenter assets={assets} onPublish={publishAsset} onCertify={certifyAsset} />}

                {tab === 'collections' && <CollectionsCenter collections={collections} loading={loading} />}

                {tab === 'reports' && (
                  <MarketplaceReports reports={reports} loading={loading} isAdmin={isAdmin} onGenerate={generateReport} onExport={exportReport} />
                )}

                {tab === 'install' && <QuickInstall />}
              </Box>
            </Card>
          </>
        )}
      </Stack>
    </AppShell>
  );
}

export default function MarketplacePage() {
  return <MarketplaceContent />;
}
