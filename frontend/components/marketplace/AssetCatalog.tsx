'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Divider,
  Grid,
  InputAdornment,
  MenuItem,
  Rating,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/CloudDownload';
import SearchIcon from '@mui/icons-material/Search';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import ChatIcon from '@mui/icons-material/Chat';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import MemoryIcon from '@mui/icons-material/Memory';
import StorageIcon from '@mui/icons-material/Storage';
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks';
import ExtensionIcon from '@mui/icons-material/Extension';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import GavelIcon from '@mui/icons-material/Gavel';
import DashboardCustomizeIcon from '@mui/icons-material/DashboardCustomize';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { AssetStatus, AssetType, MarketplaceAsset } from '@/types/marketplace';

export const ASSET_TYPE_ICONS: Record<AssetType, SvgIconComponent> = {
  Agent: SmartToyIcon,
  Prompt: ChatIcon,
  Workflow: AccountTreeIcon,
  Model: MemoryIcon,
  Dataset: StorageIcon,
  KnowledgePack: LibraryBooksIcon,
  Connector: ExtensionIcon,
  EvaluationSuite: FactCheckIcon,
  Policy: GavelIcon,
  UITemplate: DashboardCustomizeIcon,
};

export const STATUS_COLOR: Record<AssetStatus, 'default' | 'info' | 'success' | 'primary' | 'warning' | 'error'> = {
  Draft: 'default',
  Review: 'info',
  Certified: 'primary',
  Published: 'success',
  Deprecated: 'warning',
  Archived: 'error',
};

const ASSET_TYPES: Array<AssetType | 'All'> = [
  'All',
  'Agent',
  'Prompt',
  'Workflow',
  'Model',
  'Dataset',
  'KnowledgePack',
  'Connector',
  'EvaluationSuite',
  'Policy',
  'UITemplate',
];

const STATUSES: Array<AssetStatus | 'All'> = [
  'All',
  'Draft',
  'Review',
  'Certified',
  'Published',
  'Deprecated',
  'Archived',
];

interface AssetCatalogProps {
  assets: MarketplaceAsset[];
  loading: boolean;
  selectedAssetId?: string | null;
  onInstall(assetId: string): Promise<void>;
  onSelectAsset(asset: MarketplaceAsset): void;
}

export default function AssetCatalog({ assets, loading, selectedAssetId, onInstall, onSelectAsset }: AssetCatalogProps) {
  const [search, setSearch] = React.useState('');
  const [type, setType] = React.useState<AssetType | 'All'>('All');
  const [assetStatus, setAssetStatus] = React.useState<AssetStatus | 'All'>('All');
  const [installing, setInstalling] = React.useState<string | null>(null);

  const filteredAssets = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return assets.filter((asset) => {
      const matchesSearch =
        !needle ||
        asset.name.toLowerCase().includes(needle) ||
        asset.description.toLowerCase().includes(needle) ||
        asset.tags.some((t) => t.toLowerCase().includes(needle));
      const matchesType = type === 'All' || asset.assetType === type;
      const matchesStatus = assetStatus === 'All' || asset.status === assetStatus;
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [assets, search, type, assetStatus]);

  const install = async (asset: MarketplaceAsset, event: React.MouseEvent) => {
    event.stopPropagation();
    setInstalling(asset.assetId);
    try {
      await onInstall(asset.assetId);
    } finally {
      setInstalling(null);
    }
  };

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          Asset Catalog
        </Typography>
        <Chip color="primary" label={`${filteredAssets.length} of ${assets.length} assets`} />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField
            fullWidth
            size="small"
            value={search}
            placeholder="Search assets, tags, descriptions…"
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                  </InputAdornment>
                ),
              },
            }}
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <TextField fullWidth select size="small" label="Type" value={type} onChange={(e) => setType(e.target.value as AssetType | 'All')}>
            {ASSET_TYPES.map((value) => (
              <MenuItem key={value} value={value}>
                {value}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <TextField
            fullWidth
            select
            size="small"
            label="Status"
            value={assetStatus}
            onChange={(e) => setAssetStatus(e.target.value as AssetStatus | 'All')}
          >
            {STATUSES.map((value) => (
              <MenuItem key={value} value={value}>
                {value}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
      </Grid>

      {loading ? (
        <Grid container spacing={2.5}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Skeleton variant="rounded" height={220} />
            </Grid>
          ))}
        </Grid>
      ) : filteredAssets.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={SearchIcon}
              title="No matching assets"
              description="Try a different search term, or clear the type and status filters."
              action={{
                label: 'Clear filters',
                onClick: () => {
                  setSearch('');
                  setType('All');
                  setAssetStatus('All');
                },
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          {filteredAssets.map((asset, i) => {
            const Icon = ASSET_TYPE_ICONS[asset.assetType];
            const installable = asset.status === 'Published' || asset.status === 'Certified' || asset.status === 'Deprecated';
            return (
              <Grid key={asset.assetId} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Card
                  component={motion.div}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(i * 0.04, 0.3) }}
                  whileHover={{ y: -3 }}
                  sx={(t) => ({
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    border: 1,
                    borderColor: asset.assetId === selectedAssetId ? 'primary.main' : t.vars.palette.divider,
                    '&:hover': { borderColor: 'primary.main' },
                  })}
                >
                  {/* Install is a real <button> and cannot nest inside CardActionArea's
                      own <button>, so the action area wraps only the selectable content
                      and Install sits below it as a sibling. */}
                  <CardActionArea onClick={() => onSelectAsset(asset)} sx={{ flex: 1 }}>
                    <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, height: '100%' }}>
                      <Stack direction="row" spacing={1.5} alignItems="flex-start">
                        <Box
                          sx={(t) => ({
                            width: 40,
                            height: 40,
                            flexShrink: 0,
                            borderRadius: 2,
                            display: 'grid',
                            placeItems: 'center',
                            color: t.vars.palette.primary.main,
                            bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.12)`,
                          })}
                        >
                          <Icon sx={{ fontSize: 20 }} />
                        </Box>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
                            {asset.name}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
                            {asset.publisher || 'Unpublished'} · v{asset.currentVersion}
                          </Typography>
                        </Box>
                        <Chip size="small" color={STATUS_COLOR[asset.status]} label={asset.status} />
                      </Stack>

                      <Typography
                        variant="body2"
                        sx={{
                          color: 'text.secondary',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          minHeight: 40,
                        }}
                      >
                        {asset.description || 'No description provided.'}
                      </Typography>

                      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                        <Chip size="small" variant="outlined" label={asset.assetType} />
                        {asset.tags.slice(0, 2).map((t) => (
                          <Chip key={t} size="small" variant="outlined" label={t} />
                        ))}
                      </Stack>

                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Rating value={asset.rating} precision={0.1} size="small" readOnly />
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {asset.rating.toFixed(1)} ({asset.ratingsCount})
                        </Typography>
                        <Box sx={{ flex: 1 }} />
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {asset.downloads.toLocaleString()} installs
                        </Typography>
                      </Stack>

                      <Box sx={{ flex: 1 }} />
                    </CardContent>
                  </CardActionArea>

                  <Divider />
                  <CardContent sx={{ pt: 1.5 }}>
                    <Tooltip title={installable ? 'Install into your workspace' : `${asset.status} assets are not yet installable`}>
                      <span>
                        <Button
                          fullWidth
                          size="small"
                          variant="contained"
                          startIcon={<DownloadIcon />}
                          disabled={!installable || installing === asset.assetId}
                          onClick={(e) => void install(asset, e)}
                        >
                          {installing === asset.assetId ? 'Installing…' : 'Install'}
                        </Button>
                      </span>
                    </Tooltip>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}
    </Stack>
  );
}
