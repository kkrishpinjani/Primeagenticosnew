'use client';

/**
 * Quick Install (Sprint 1/7) — extracted unchanged from the original
 * `app/marketplace/page.tsx` when Sprint 19's Enterprise AI Marketplace &
 * Asset Hub workspace took over that route. Same component, same
 * `marketplaceApi` (`services/platformApi.ts`), same behaviour: browse and
 * one-click install a real Agent/Tool/Workflow/Crew (plus the Sprint 7
 * extension's Prompt/Knowledge Pack/Evaluation kinds) into the workspace.
 * Kept as its own tab so that install flow keeps working exactly as before
 * alongside the new governed catalog.
 */

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  InputAdornment,
  Rating,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/CloudDownload';
import SearchIcon from '@mui/icons-material/Search';
import StorefrontIcon from '@mui/icons-material/Storefront';
import VerifiedIcon from '@mui/icons-material/Verified';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import { EmptyState, ErrorState } from '@/components/common/StateViews';
import ToolIcon from '@/components/common/ToolIcon';
import { marketplaceApi } from '@/services/platformApi';
import type { Listing, ListingKind } from '@/types/platform';

const TABS: { value: ListingKind | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'agent', label: 'Agents' },
  { value: 'tool', label: 'Tools' },
  { value: 'workflow', label: 'Workflows' },
  { value: 'crew', label: 'Crews' },
];

const KIND_COLOR: Record<ListingKind, 'primary' | 'info' | 'secondary' | 'success'> = {
  agent: 'primary',
  tool: 'info',
  workflow: 'secondary',
  crew: 'success',
};

export default function QuickInstall() {
  const { enqueueSnackbar } = useSnackbar();

  const [tab, setTab] = React.useState<ListingKind | 'all'>('all');
  const [listings, setListings] = React.useState<Listing[]>([]);
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async (kind: ListingKind | 'all', q: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await marketplaceApi.list(kind, q || undefined);
      setListings(res.listings);
      setCounts(res.counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the marketplace');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const id = setTimeout(() => load(tab, query), query ? 300 : 0);
    return () => clearTimeout(id);
  }, [tab, query, load]);

  const install = async (listing: Listing) => {
    setBusy(listing.listingId);
    try {
      const res = await marketplaceApi.install(listing.listingId);
      enqueueSnackbar(res.message, { variant: 'success' });
      await load(tab, query);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Install failed', {
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Stack spacing={3}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        One-click install of ready-made agents, tools, workflows and crews directly into your workspace.
      </Typography>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center">
        <TextField
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the marketplace…"
          sx={{ flex: 1, maxWidth: { sm: 380 }, width: '100%' }}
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
      </Stack>

      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 1 }} variant="scrollable">
          {TABS.map((t) => (
            <Tab key={t.value} value={t.value} label={`${t.label}${counts[t.value] ? ` (${counts[t.value]})` : ''}`} />
          ))}
        </Tabs>
      </Card>

      {error ? (
        <Card>
          <CardContent>
            <ErrorState description={error} onRetry={() => load(tab, query)} />
          </CardContent>
        </Card>
      ) : loading ? (
        <Grid container spacing={2.5}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Skeleton variant="rounded" height={250} />
            </Grid>
          ))}
        </Grid>
      ) : listings.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={StorefrontIcon}
              title="Nothing matches"
              description="Try a different search term or switch category."
              action={{ label: 'Clear search', onClick: () => setQuery('') }}
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          {listings.map((listing, i) => (
            <Grid key={listing.listingId} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Card
                component={motion.div}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: Math.min(i * 0.05, 0.35) }}
                whileHover={{ y: -3 }}
                sx={{
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  '&:hover': { borderColor: 'primary.main' },
                }}
              >
                <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  <Stack direction="row" spacing={1.5} alignItems="flex-start">
                    <Box
                      sx={(t) => ({
                        width: 42,
                        height: 42,
                        flexShrink: 0,
                        borderRadius: 2,
                        display: 'grid',
                        placeItems: 'center',
                        color: t.vars.palette[KIND_COLOR[listing.kind]].main,
                        bgcolor: `rgba(${t.vars.palette[KIND_COLOR[listing.kind]].mainChannel} / 0.12)`,
                      })}
                    >
                      <ToolIcon slug={listing.icon} fontSize={21} />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
                          {listing.name}
                        </Typography>
                        {listing.verified && (
                          <Tooltip title="Verified publisher">
                            <VerifiedIcon sx={{ fontSize: 16, color: 'primary.main' }} />
                          </Tooltip>
                        )}
                      </Stack>
                      <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
                        {listing.publisher} · v{listing.version}
                      </Typography>
                    </Box>
                    <Chip size="small" color={KIND_COLOR[listing.kind]} label={listing.kind} />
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
                    {listing.summary}
                  </Typography>

                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    {listing.tags.slice(0, 3).map((t) => (
                      <Chip key={t} size="small" variant="outlined" label={t} />
                    ))}
                  </Stack>

                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Rating value={listing.rating} precision={0.1} size="small" readOnly />
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      {listing.rating.toFixed(1)} ({listing.ratingsCount})
                    </Typography>
                    <Box sx={{ flex: 1 }} />
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      {listing.downloads.toLocaleString()} installs
                    </Typography>
                  </Stack>

                  <Box sx={{ flex: 1 }} />
                  <Divider />

                  <Button
                    fullWidth
                    variant={listing.installed ? 'outlined' : 'contained'}
                    startIcon={<DownloadIcon />}
                    disabled={busy === listing.listingId}
                    onClick={() => install(listing)}
                  >
                    {busy === listing.listingId ? 'Installing…' : listing.installed ? 'Install again' : 'Install'}
                  </Button>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
    </Stack>
  );
}
