'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  List,
  ListItem,
  ListItemText,
  Paper,
  Rating,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DownloadIcon from '@mui/icons-material/CloudDownload';
import InfoIcon from '@mui/icons-material/Info';
import LabelIcon from '@mui/icons-material/Label';
import PersonIcon from '@mui/icons-material/Person';
import StarIcon from '@mui/icons-material/Star';
import VerifiedIcon from '@mui/icons-material/Verified';
import ArchiveIcon from '@mui/icons-material/Archive';
import RateReviewIcon from '@mui/icons-material/RateReview';
import HistoryIcon from '@mui/icons-material/History';
import { useSnackbar } from 'notistack';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import { ASSET_TYPE_ICONS, STATUS_COLOR } from '@/components/marketplace/AssetCatalog';
import { useAuthStore } from '@/store/authStore';
import type {
  AssetCertification,
  AssetRating,
  AssetStatus,
  AssetVersion,
  MarketplaceAsset,
} from '@/types/marketplace';

const LIFECYCLE: AssetStatus[] = ['Draft', 'Review', 'Certified', 'Published', 'Deprecated', 'Archived'];

interface AssetDetailsProps {
  asset: MarketplaceAsset | null;
  onInstall(assetId: string): Promise<void>;
  onCertify(assetId: string, comments?: string): Promise<void>;
  onUpdateStatus(assetId: string, status: AssetStatus): Promise<void>;
  onAddRating(assetId: string, rating: { stars: number; review?: string }): Promise<void>;
  fetchVersions(assetId: string): Promise<AssetVersion[]>;
  fetchCertifications(assetId: string): Promise<AssetCertification[]>;
  fetchRatings(assetId: string): Promise<AssetRating[]>;
}

export default function AssetDetails({
  asset,
  onInstall,
  onCertify,
  onUpdateStatus,
  onAddRating,
  fetchVersions,
  fetchCertifications,
  fetchRatings,
}: AssetDetailsProps) {
  const { enqueueSnackbar } = useSnackbar();
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin' || s.user?.isSuperuser === true);
  const reviewerName = useAuthStore((s) => s.user?.fullName ?? 'You');

  const [versions, setVersions] = React.useState<AssetVersion[]>([]);
  const [certifications, setCertifications] = React.useState<AssetCertification[]>([]);
  const [ratings, setRatings] = React.useState<AssetRating[]>([]);
  const [loadingSub, setLoadingSub] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [stars, setStars] = React.useState<number | null>(5);
  const [review, setReview] = React.useState('');

  const load = React.useCallback(
    async (assetId: string) => {
      setLoadingSub(true);
      try {
        const [v, c, r] = await Promise.all([fetchVersions(assetId), fetchCertifications(assetId), fetchRatings(assetId)]);
        setVersions(v);
        setCertifications(c);
        setRatings(r);
      } catch {
        enqueueSnackbar('Could not load asset history.', { variant: 'error' });
      } finally {
        setLoadingSub(false);
      }
    },
    [fetchVersions, fetchCertifications, fetchRatings, enqueueSnackbar],
  );

  React.useEffect(() => {
    if (asset) void load(asset.assetId);
    else {
      setVersions([]);
      setCertifications([]);
      setRatings([]);
    }
  }, [asset, load]);

  if (!asset) {
    return (
      <Paper sx={{ p: 5 }}>
        <EmptyState icon={InfoIcon} title="No asset selected" description="Select an asset from the catalog to view its details." dense />
      </Paper>
    );
  }

  const Icon = ASSET_TYPE_ICONS[asset.assetType];
  const installable = asset.status === 'Published' || asset.status === 'Certified' || asset.status === 'Deprecated';
  const alreadyRated = ratings.some((r) => r.reviewer === reviewerName);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
      enqueueSnackbar('Done.', { variant: 'success' });
      await load(asset.assetId);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Action failed.', { variant: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const submitRating = async () => {
    if (!stars) return;
    await run('rate', () => onAddRating(asset.assetId, { stars, review }));
    setReview('');
  };

  return (
    <Stack spacing={3} component={motion.div} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
      <Card>
        <CardContent>
          <Stack direction="row" spacing={2} alignItems="flex-start" flexWrap="wrap">
            <Box
              sx={(t) => ({
                width: 48,
                height: 48,
                flexShrink: 0,
                borderRadius: 2,
                display: 'grid',
                placeItems: 'center',
                color: t.vars.palette.primary.main,
                bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.12)`,
              })}
            >
              <Icon sx={{ fontSize: 24 }} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 200 }}>
              <Typography variant="h5" sx={{ fontWeight: 700 }}>
                {asset.name}
              </Typography>
              <Typography sx={{ color: 'text.secondary', mt: 0.5 }}>{asset.description || 'No description provided.'}</Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
                <Chip label={asset.assetType} color="primary" />
                <Chip label={asset.status} color={STATUS_COLOR[asset.status]} />
                <Chip label={asset.visibility} variant="outlined" />
                {asset.tags.map((t) => (
                  <Chip key={t} size="small" icon={<LabelIcon />} label={t} variant="outlined" />
                ))}
              </Stack>
            </Box>
            <Button
              variant="contained"
              startIcon={<DownloadIcon />}
              disabled={!installable || busy === 'install'}
              onClick={() => void run('install', () => onInstall(asset.assetId))}
            >
              {busy === 'install' ? 'Installing…' : 'Install Asset'}
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Metadata
              </Typography>
              <Divider sx={{ my: 2 }} />
              <List dense disablePadding>
                <ListItem disableGutters>
                  <PersonIcon sx={{ mr: 2, color: 'text.secondary' }} fontSize="small" />
                  <ListItemText primary="Publisher" secondary={asset.publisher || 'Unpublished'} />
                </ListItem>
                <ListItem disableGutters>
                  <InfoIcon sx={{ mr: 2, color: 'text.secondary' }} fontSize="small" />
                  <ListItemText primary="Current Version" secondary={asset.currentVersion} />
                </ListItem>
                <ListItem disableGutters>
                  <StarIcon sx={{ mr: 2, color: 'text.secondary' }} fontSize="small" />
                  <ListItemText primary="Rating" secondary={`${asset.rating.toFixed(1)} / 5.0 (${asset.ratingsCount} review(s))`} />
                </ListItem>
                <ListItem disableGutters>
                  <DownloadIcon sx={{ mr: 2, color: 'text.secondary' }} fontSize="small" />
                  <ListItemText primary="Downloads" secondary={asset.downloads.toLocaleString()} />
                </ListItem>
                <ListItem disableGutters>
                  <VerifiedIcon sx={{ mr: 2, color: 'text.secondary' }} fontSize="small" />
                  <ListItemText primary="License" secondary={asset.license || 'Unspecified'} />
                </ListItem>
                {asset.sourceModule && (
                  <ListItem disableGutters>
                    <LabelIcon sx={{ mr: 2, color: 'text.secondary' }} fontSize="small" />
                    <ListItemText primary="Linked source" secondary={`${asset.sourceModule} · ${asset.sourceId}`} />
                  </ListItem>
                )}
              </List>
              {asset.documentation && (
                <>
                  <Divider sx={{ my: 2 }} />
                  <Typography variant="subtitle2" gutterBottom>
                    Documentation
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary', whiteSpace: 'pre-wrap' }}>
                    {asset.documentation}
                  </Typography>
                </>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Asset Lifecycle
              </Typography>
              <Divider sx={{ my: 2 }} />
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
                {LIFECYCLE.map((stage) => (
                  <Chip
                    key={stage}
                    label={stage}
                    color={stage === asset.status ? STATUS_COLOR[stage] : 'default'}
                    variant={stage === asset.status ? 'filled' : 'outlined'}
                  />
                ))}
              </Stack>

              {isAdmin ? (
                <Stack spacing={1.5}>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    Governance actions (administrator)
                  </Typography>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    {(asset.status === 'Draft') && (
                      <Button size="small" variant="outlined" disabled={busy === 'review'} onClick={() => void run('review', () => onUpdateStatus(asset.assetId, 'Review'))}>
                        Submit for Review
                      </Button>
                    )}
                    {(asset.status === 'Draft' || asset.status === 'Review') && (
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<VerifiedIcon />}
                        disabled={busy === 'certify'}
                        onClick={() => void run('certify', () => onCertify(asset.assetId, 'Certified from Asset Details.'))}
                      >
                        Certify
                      </Button>
                    )}
                    {(asset.status === 'Certified' || asset.status === 'Review') && (
                      <Button size="small" variant="contained" color="success" disabled={busy === 'publish'} onClick={() => void run('publish', () => onUpdateStatus(asset.assetId, 'Published'))}>
                        Publish
                      </Button>
                    )}
                    {(asset.status === 'Published' || asset.status === 'Certified') && (
                      <Button size="small" variant="outlined" color="warning" disabled={busy === 'deprecate'} onClick={() => void run('deprecate', () => onUpdateStatus(asset.assetId, 'Deprecated'))}>
                        Deprecate
                      </Button>
                    )}
                    {asset.status !== 'Archived' && (
                      <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        startIcon={<ArchiveIcon />}
                        disabled={busy === 'archive'}
                        onClick={() => void run('archive', () => onUpdateStatus(asset.assetId, 'Archived'))}
                      >
                        Archive
                      </Button>
                    )}
                  </Stack>
                </Stack>
              ) : (
                <Typography variant="body2" sx={{ color: 'text.disabled' }}>
                  Lifecycle transitions require the administrator role.
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack direction="row" spacing={1} alignItems="center">
                <HistoryIcon fontSize="small" />
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  Version History
                </Typography>
              </Stack>
              <Divider sx={{ my: 2 }} />
              {loadingSub ? (
                <Skeleton variant="rounded" height={80} />
              ) : versions.length === 0 ? (
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  No versions published yet.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {versions.map((v) => (
                    <Box key={v.versionId}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip size="small" label={`v${v.version}`} color={v.version === asset.currentVersion ? 'primary' : 'default'} />
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {new Date(v.publishedAt).toLocaleString()}
                        </Typography>
                      </Stack>
                      {v.releaseNotes && (
                        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                          {v.releaseNotes}
                        </Typography>
                      )}
                    </Box>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack direction="row" spacing={1} alignItems="center">
                <CheckCircleIcon fontSize="small" />
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  Certification History
                </Typography>
              </Stack>
              <Divider sx={{ my: 2 }} />
              {loadingSub ? (
                <Skeleton variant="rounded" height={80} />
              ) : certifications.length === 0 ? (
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  This asset has not been through certification yet.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {certifications.map((c) => (
                    <Box key={c.certificationId}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip size="small" label={c.status} color={c.status === 'Approved' ? 'success' : c.status === 'Rejected' ? 'error' : 'default'} />
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {c.reviewer}
                        </Typography>
                        {c.reviewedAt && (
                          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                            {new Date(c.reviewedAt).toLocaleDateString()}
                          </Typography>
                        )}
                      </Stack>
                      {c.comments && (
                        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                          {c.comments}
                        </Typography>
                      )}
                    </Box>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Stack direction="row" spacing={1} alignItems="center">
            <RateReviewIcon fontSize="small" />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              Ratings & Reviews
            </Typography>
          </Stack>
          <Divider sx={{ my: 2 }} />

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} sx={{ mb: 3 }}>
            <Rating value={stars} onChange={(_, v) => setStars(v)} />
            <TextField
              fullWidth
              size="small"
              placeholder="Share your experience with this asset…"
              value={review}
              onChange={(e) => setReview(e.target.value)}
            />
            <Button variant="contained" disabled={!stars || busy === 'rate'} onClick={() => void submitRating()}>
              {alreadyRated ? 'Update Rating' : 'Submit Rating'}
            </Button>
          </Stack>

          {loadingSub ? (
            <Skeleton variant="rounded" height={60} />
          ) : ratings.length === 0 ? (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              No reviews yet — be the first to rate this asset.
            </Typography>
          ) : (
            <Stack spacing={2}>
              {ratings.map((r) => (
                <Box key={r.ratingId}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Rating value={r.stars} size="small" readOnly />
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {r.reviewer}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      {new Date(r.createdAt).toLocaleDateString()}
                    </Typography>
                  </Stack>
                  {r.review && (
                    <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                      {r.review}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <VerifiedIcon color="success" />
          <Box>
            <Typography sx={{ fontWeight: 700 }}>Trust & Governance</Typography>
            <Typography sx={{ color: 'text.secondary' }}>
              Marketplace assets undergo certification and governance review before organization-wide
              publication. Certified and Published assets are safe to install; Draft and Review assets are
              still under authoring and cannot yet be installed.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
