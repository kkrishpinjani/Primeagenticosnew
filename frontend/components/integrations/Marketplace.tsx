'use client';

/**
 * AI marketplace for reusable assets (Sprint 7, file 7/10).
 *
 * Browse, search, filter, install, update, remove and rate the seven asset
 * types: agents, workflows, tools, prompts, knowledge packs, templates and
 * evaluation suites.
 *
 * Every install materialises a real platform object — an agent, a workflow, a
 * chatflow, an embedded knowledge base — so the result panel names what was
 * created rather than reporting a bare success. Where a listing has moved ahead
 * of what is installed, the row offers an update instead of quietly diverging.
 */

import * as React from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Rating,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import DownloadIcon from '@mui/icons-material/Download';
import SearchIcon from '@mui/icons-material/Search';
import StarIcon from '@mui/icons-material/StarBorder';
import StorefrontIcon from '@mui/icons-material/Storefront';
import UpgradeIcon from '@mui/icons-material/Upgrade';
import VerifiedIcon from '@mui/icons-material/VerifiedOutlined';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import { formatWhen, IntegrationAvatar } from '@/components/integrations/shared';
import type {
  AssetInstallResult,
  InstalledAsset,
  MarketplaceAsset,
  MarketplaceAssetType,
} from '@/types/integration';

/** The seven types the brief names, in its order. */
const ASSET_TYPES: MarketplaceAssetType[] = [
  'Agent',
  'Workflow',
  'Tool',
  'Prompt',
  'Knowledge Pack',
  'Template',
  'Evaluation',
];

type Sort = 'downloads' | 'rating' | 'name';

interface MarketplaceProps {
  assets: MarketplaceAsset[];
  counts: Record<string, number>;
  installedAssets: InstalledAsset[];
  loading: boolean;
  saving: boolean;
  onInstall: (assetId: string) => Promise<AssetInstallResult>;
  onUninstall: (assetId: string) => Promise<AssetInstallResult>;
  onUpdate: (assetId: string) => Promise<AssetInstallResult>;
  onRate: (assetId: string, rating: number, comment?: string) => Promise<void>;
}

function AssetCard({
  asset,
  busy,
  onInstall,
  onUninstall,
  onUpdate,
  onRate,
}: {
  asset: MarketplaceAsset;
  busy: boolean;
  onInstall: () => void;
  onUninstall: () => void;
  onUpdate: () => void;
  onRate: () => void;
}) {
  return (
    <Card
      sx={(t) => ({
        p: 2,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
        transition: 'border-color 160ms ease, transform 160ms ease',
        border: 1,
        borderColor: asset.installed
          ? `rgba(${t.vars.palette.success.mainChannel} / 0.35)`
          : t.vars.palette.divider,
        '&:hover': { borderColor: t.vars.palette.primary.main, transform: 'translateY(-2px)' },
      })}
    >
      <Stack direction="row" spacing={1.25} alignItems="flex-start">
        <IntegrationAvatar
          icon={asset.icon}
          tone={asset.installed ? 'success' : 'primary'}
          size={38}
        />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Stack direction="row" spacing={0.5} alignItems="center">
            <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>
              {asset.name}
            </Typography>
            {asset.verified && (
              <Tooltip title="Verified publisher">
                <VerifiedIcon sx={{ fontSize: 15, color: 'primary.main' }} />
              </Tooltip>
            )}
          </Stack>
          <Typography variant="caption" sx={{ color: 'text.disabled' }} noWrap>
            {asset.publisher} · v{asset.version}
          </Typography>
        </Box>
        <Chip size="small" variant="outlined" label={asset.type} sx={{ flexShrink: 0 }} />
      </Stack>

      <Typography
        variant="caption"
        sx={{
          color: 'text.secondary',
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          minHeight: 32,
        }}
      >
        {asset.description}
      </Typography>

      {asset.tags.length > 0 && (
        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
          {asset.tags.slice(0, 4).map((tag) => (
            <Chip key={tag} size="small" label={tag} sx={{ height: 19, fontSize: '0.6875rem' }} />
          ))}
        </Stack>
      )}

      <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 'auto' }}>
        <Rating value={asset.rating} precision={0.5} size="small" readOnly />
        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
          {asset.rating.toFixed(1)} ({asset.ratingsCount})
        </Typography>
        <Box sx={{ flex: 1 }} />
        <Tooltip title="Downloads">
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            ↓ {asset.downloads.toLocaleString()}
          </Typography>
        </Tooltip>
      </Stack>

      <Divider />

      <Stack direction="row" spacing={0.75} alignItems="center">
        {busy ? (
          <CircularProgress size={18} sx={{ mx: 'auto', my: 0.5 }} />
        ) : asset.installed ? (
          <>
            {asset.updateAvailable ? (
              <Button
                size="small"
                variant="contained"
                color="warning"
                startIcon={<UpgradeIcon />}
                onClick={onUpdate}
                sx={{ flex: 1 }}
              >
                Update to {asset.version}
              </Button>
            ) : (
              <Chip
                size="small"
                color="success"
                variant="outlined"
                label={`Installed · v${asset.installedVersion ?? asset.version}`}
                sx={{ flex: 1 }}
              />
            )}
            <Tooltip title="Rate this asset">
              <IconButton size="small" onClick={onRate}>
                <StarIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Remove">
              <IconButton size="small" color="error" onClick={onUninstall}>
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </>
        ) : (
          <>
            <Button
              size="small"
              variant="contained"
              startIcon={<DownloadIcon />}
              onClick={onInstall}
              sx={{ flex: 1 }}
            >
              Install
            </Button>
            <Tooltip title="Rate this asset">
              <IconButton size="small" onClick={onRate}>
                <StarIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </>
        )}
      </Stack>
    </Card>
  );
}

export default function Marketplace({
  assets,
  counts,
  installedAssets,
  loading,
  saving,
  onInstall,
  onUninstall,
  onUpdate,
  onRate,
}: MarketplaceProps) {
  const [search, setSearch] = React.useState('');
  const [type, setType] = React.useState<'All' | MarketplaceAssetType>('All');
  const [sort, setSort] = React.useState<Sort>('downloads');

  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<AssetInstallResult | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState<MarketplaceAsset | null>(null);

  const [rating, setRating] = React.useState<MarketplaceAsset | null>(null);
  const [score, setScore] = React.useState<number | null>(4);
  const [comment, setComment] = React.useState('');

  const filtered = React.useMemo(() => {
    const keyword = search.trim().toLowerCase();

    const rows = assets.filter((asset) => {
      const matchesSearch =
        !keyword ||
        [asset.name, asset.publisher, asset.description, asset.category, ...asset.tags]
          .join(' ')
          .toLowerCase()
          .includes(keyword);
      return matchesSearch && (type === 'All' || asset.type === type);
    });

    return rows.sort((a, b) => {
      if (sort === 'rating') return b.rating - a.rating;
      if (sort === 'name') return a.name.localeCompare(b.name);
      return b.downloads - a.downloads;
    });
  }, [assets, search, type, sort]);

  const run = async (assetId: string, action: () => Promise<AssetInstallResult>) => {
    setBusyId(assetId);
    try {
      setResult(await action());
    } catch {
      // Recorded by the hook and shown in the page-level banner.
    } finally {
      setBusyId(null);
    }
  };

  const submitRating = async () => {
    if (!rating || score === null) return;
    try {
      await onRate(rating.assetId, score, comment);
    } finally {
      setRating(null);
      setComment('');
    }
  };

  return (
    <PanelCard
      title="AI Marketplace"
      subtitle={`${assets.length} assets from ${new Set(assets.map((a) => a.publisher)).size} publishers · ${installedAssets.length} installed`}
      action={
        <Chip
          size="small"
          color="primary"
          variant="outlined"
          icon={<StorefrontIcon />}
          label={`${filtered.length} shown`}
        />
      }
      flush
    >
      <Stack spacing={2} sx={{ p: 1 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
          <TextField
            size="small"
            fullWidth
            placeholder="Search assets, publishers, tags…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField
            select
            size="small"
            label="Asset type"
            value={type}
            onChange={(e) => setType(e.target.value as 'All' | MarketplaceAssetType)}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="All">All types ({counts.All ?? assets.length})</MenuItem>
            {ASSET_TYPES.map((item) => (
              <MenuItem key={item} value={item}>
                {item} ({counts[item] ?? 0})
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Sort by"
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            sx={{ minWidth: 150 }}
          >
            <MenuItem value="downloads">Most downloaded</MenuItem>
            <MenuItem value="rating">Highest rated</MenuItem>
            <MenuItem value="name">Name</MenuItem>
          </TextField>
        </Stack>

        {/* Type ribbon — a one-click filter and a census in the same row. */}
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          <Chip
            size="small"
            label="All"
            color={type === 'All' ? 'primary' : 'default'}
            variant={type === 'All' ? 'filled' : 'outlined'}
            onClick={() => setType('All')}
          />
          {ASSET_TYPES.map((item) => (
            <Badge key={item} badgeContent={counts[item] ?? 0} color="default" showZero={false}>
              <Chip
                size="small"
                label={item}
                color={type === item ? 'primary' : 'default'}
                variant={type === item ? 'filled' : 'outlined'}
                onClick={() => setType(item)}
              />
            </Badge>
          ))}
        </Stack>

        <Divider />

        {loading ? (
          <Grid container spacing={1.5}>
            {Array.from({ length: 6 }).map((_, index) => (
              <Grid key={index} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Skeleton variant="rounded" height={210} />
              </Grid>
            ))}
          </Grid>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={StorefrontIcon}
            title="Nothing matches"
            description="No marketplace asset matches that search. Try a different term or clear the type filter."
            action={
              search || type !== 'All'
                ? {
                    label: 'Clear filters',
                    onClick: () => {
                      setSearch('');
                      setType('All');
                    },
                  }
                : undefined
            }
            dense
          />
        ) : (
          <Grid container spacing={1.5}>
            {filtered.map((asset) => (
              <Grid key={asset.assetId} size={{ xs: 12, sm: 6, lg: 4 }}>
                <AssetCard
                  asset={asset}
                  busy={busyId === asset.assetId}
                  onInstall={() => void run(asset.assetId, () => onInstall(asset.assetId))}
                  onUpdate={() => void run(asset.assetId, () => onUpdate(asset.assetId))}
                  onUninstall={() => setConfirmRemove(asset)}
                  onRate={() => {
                    setRating(asset);
                    setScore(asset.rating || 4);
                    setComment('');
                  }}
                />
              </Grid>
            ))}
          </Grid>
        )}

        {installedAssets.length > 0 && (
          <>
            <Divider />
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                Installed assets
              </Typography>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {installedAssets.map((installation) => (
                  <Tooltip
                    key={installation.installationId}
                    title={`Installed by ${installation.installedBy} ${formatWhen(installation.installedAt)}${
                      installation.createdKind ? ` · created a ${installation.createdKind}` : ''
                    }`}
                  >
                    <Chip
                      size="small"
                      variant="outlined"
                      color="success"
                      label={`${installation.assetName} v${installation.version}`}
                    />
                  </Tooltip>
                ))}
              </Stack>
            </Box>
          </>
        )}
      </Stack>

      {/* --------------------------------------------------- install result */}
      <Dialog open={Boolean(result)} onClose={() => setResult(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Marketplace</DialogTitle>
        <DialogContent>
          <Alert severity="success" sx={{ mt: 1 }}>
            {result?.message}
          </Alert>
          {result?.created && (
            <Typography variant="caption" sx={{ color: 'text.secondary', mt: 1.5, display: 'block' }}>
              Created a {result.created}
              {result.name ? ` named "${result.name}"` : ''}. It is usable now — no further setup
              is needed.
            </Typography>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setResult(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* ---------------------------------------------------------- rating */}
      <Dialog open={Boolean(rating)} onClose={() => setRating(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Rate {rating?.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1, alignItems: 'center' }}>
            <Rating
              value={score}
              precision={0.5}
              size="large"
              onChange={(_, value) => setScore(value)}
            />
            <TextField
              label="Comment (optional)"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              fullWidth
              multiline
              rows={3}
            />
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              Rating again replaces your previous score rather than adding to it.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="text" onClick={() => setRating(null)} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => void submitRating()}
            disabled={saving || score === null}
          >
            Submit rating
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        title="Remove asset"
        message={`Remove '${confirmRemove?.name}'? The object it created is deleted with it. Evaluation runs are kept, because they record what was actually measured.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmRemove(null)}
        onConfirm={async () => {
          if (confirmRemove) {
            await run(confirmRemove.assetId, () => onUninstall(confirmRemove.assetId));
          }
          setConfirmRemove(null);
        }}
      />
    </PanelCard>
  );
}
