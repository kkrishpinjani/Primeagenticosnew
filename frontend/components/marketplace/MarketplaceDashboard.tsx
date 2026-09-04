'use client';

import * as React from 'react';
import { Box, Card, CardContent, Chip, Divider, Grid, LinearProgress, Skeleton, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloudDownloadIcon from '@mui/icons-material/CloudDownload';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import PeopleIcon from '@mui/icons-material/People';
import StarIcon from '@mui/icons-material/Star';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

import { ASSET_TYPE_ICONS, STATUS_COLOR } from '@/components/marketplace/AssetCatalog';
import type { AssetType, MarketplaceAsset, MarketplaceDashboard as MarketplaceDashboardModel } from '@/types/marketplace';

interface MarketplaceDashboardProps {
  dashboard: MarketplaceDashboardModel | null;
  assets: MarketplaceAsset[];
  loading: boolean;
}

function kpiTone(rating: number): 'success' | 'primary' | 'warning' | 'error' {
  if (rating >= 4.5) return 'success';
  if (rating >= 4.0) return 'primary';
  if (rating >= 3.0) return 'warning';
  return 'error';
}

function KpiCard({
  label,
  value,
  icon: Icon,
  tone,
  loading,
}: {
  label: string;
  value: string | number;
  icon: SvgIconComponent;
  tone: 'primary' | 'success' | 'secondary' | 'warning' | 'info';
  loading: boolean;
}) {
  return (
    <Card component={motion.div} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} sx={{ p: 2.5, height: '100%' }}>
      <Stack spacing={1.5}>
        <Box
          sx={(t) => ({
            width: 36,
            height: 36,
            borderRadius: 1.5,
            display: 'grid',
            placeItems: 'center',
            color: t.vars.palette[tone].main,
            bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.12)`,
          })}
        >
          <Icon sx={{ fontSize: 19 }} />
        </Box>
        {loading ? (
          <Skeleton variant="text" width={70} height={42} />
        ) : (
          <Typography variant="h4" sx={{ fontWeight: 750, letterSpacing: '-0.02em' }}>
            {value}
          </Typography>
        )}
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {label}
        </Typography>
      </Stack>
    </Card>
  );
}

export default function MarketplaceDashboard({ dashboard, assets, loading }: MarketplaceDashboardProps) {
  const published = assets.filter((a) => a.status === 'Published').length;
  const certified = assets.filter((a) => a.status === 'Certified').length;
  const totalDownloads = dashboard?.totalDownloads ?? assets.reduce((sum, a) => sum + a.downloads, 0);

  const typeCounts = React.useMemo(() => {
    const counts = new Map<AssetType, number>();
    assets.forEach((a) => counts.set(a.assetType, (counts.get(a.assetType) ?? 0) + 1));
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [assets]);

  const maxTypeCount = Math.max(1, ...typeCounts.map(([, count]) => count));

  const statusCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    assets.forEach((a) => counts.set(a.status, (counts.get(a.status) ?? 0) + 1));
    return counts;
  }, [assets]);

  return (
    <Stack spacing={3}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <KpiCard label="Marketplace Assets" value={dashboard?.totalAssets ?? assets.length} icon={Inventory2Icon} tone="primary" loading={loading} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <KpiCard label="Certified Assets" value={dashboard?.certifiedAssets ?? certified} icon={CheckCircleIcon} tone="success" loading={loading} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <KpiCard label="Total Downloads" value={totalDownloads.toLocaleString()} icon={CloudDownloadIcon} tone="secondary" loading={loading} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <KpiCard label="Active Publishers" value={dashboard?.activePublishers ?? 0} icon={PeopleIcon} tone="warning" loading={loading} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
          <KpiCard label="Published Assets" value={dashboard?.publishedAssets ?? published} icon={TrendingUpIcon} tone="info" loading={loading} />
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Marketplace Quality Score
              </Typography>
              <Divider sx={{ my: 2 }} />
              <Stack direction="row" alignItems="center" spacing={2}>
                <StarIcon sx={{ color: 'warning.main' }} />
                <Box sx={{ flex: 1 }}>
                  <LinearProgress
                    variant="determinate"
                    value={((dashboard?.averageRating ?? 0) / 5) * 100}
                    color={kpiTone(dashboard?.averageRating ?? 0)}
                    sx={{ height: 8, borderRadius: 999 }}
                  />
                </Box>
                <Typography sx={{ fontWeight: 700, minWidth: 56, textAlign: 'right' }}>
                  {(dashboard?.averageRating ?? 0).toFixed(1)} / 5.0
                </Typography>
              </Stack>
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2 }}>
                Average rating across every asset with at least one review. Certification and consistent
                versioning are the strongest levers for improving this score.
              </Typography>

              <Divider sx={{ my: 2 }} />

              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Chip color="success" variant="outlined" label={`${published} Published`} />
                <Chip color="primary" variant="outlined" label={`${certified} Certified`} />
                <Chip color="warning" variant="outlined" label={`${statusCounts.get('Deprecated') ?? 0} Deprecated`} />
                <Chip variant="outlined" label={`${statusCounts.get('Draft') ?? 0} Draft`} />
                <Chip variant="outlined" label={`${statusCounts.get('Review') ?? 0} In Review`} />
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Assets by Category
              </Typography>
              <Divider sx={{ my: 2 }} />
              {typeCounts.length === 0 ? (
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  No assets published yet.
                </Typography>
              ) : (
                <Stack spacing={1.75}>
                  {typeCounts.map(([assetType, count], i) => {
                    const Icon = ASSET_TYPE_ICONS[assetType];
                    return (
                      <Stack
                        key={assetType}
                        component={motion.div}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.3, delay: i * 0.05 }}
                        direction="row"
                        alignItems="center"
                        spacing={1.25}
                      >
                        <Icon sx={{ fontSize: 17, color: 'text.secondary' }} />
                        <Typography variant="body2" sx={{ width: 128, fontWeight: 550 }} noWrap>
                          {assetType}
                        </Typography>
                        <Box sx={{ flex: 1 }}>
                          <LinearProgress variant="determinate" value={(count / maxTypeCount) * 100} sx={{ height: 6, borderRadius: 999 }} />
                        </Box>
                        <Typography variant="body2" sx={{ fontWeight: 700, minWidth: 24, textAlign: 'right' }}>
                          {count}
                        </Typography>
                      </Stack>
                    );
                  })}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card
        component={motion.div}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.15 }}
        sx={(t) => ({ border: 1, borderColor: t.vars.palette.divider })}
      >
        <CardContent>
          <Stack direction="row" spacing={2} alignItems="flex-start">
            <TrendingUpIcon color="primary" />
            <Box>
              <Typography sx={{ fontWeight: 700 }}>Marketplace Insight</Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                Monitor asset publishing, certification, quality, adoption, downloads, and publisher engagement
                to build a trusted enterprise AI ecosystem. {certified} asset(s) are certified and ready for
                organization-wide reuse; {statusCounts.get('Review') ?? 0} are awaiting certification review.
              </Typography>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
