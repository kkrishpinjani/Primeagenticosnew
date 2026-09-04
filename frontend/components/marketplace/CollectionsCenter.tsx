'use client';

import * as React from 'react';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import AppsIcon from '@mui/icons-material/Apps';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import BusinessIcon from '@mui/icons-material/Business';
import CollectionsBookmarkIcon from '@mui/icons-material/CollectionsBookmark';
import FolderSpecialIcon from '@mui/icons-material/FolderSpecial';
import GroupsIcon from '@mui/icons-material/Groups';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { AssetCollection, CollectionType } from '@/types/marketplace';

const COLLECTION_ICON: Record<CollectionType, typeof GroupsIcon> = {
  Team: GroupsIcon,
  Department: BusinessIcon,
  Industry: FolderSpecialIcon,
  StarterKit: AppsIcon,
  SolutionBundle: AutoAwesomeIcon,
};

const COLLECTION_COLOR: Record<CollectionType, 'primary' | 'secondary' | 'success' | 'warning'> = {
  Team: 'primary',
  Department: 'secondary',
  Industry: 'success',
  StarterKit: 'warning',
  SolutionBundle: 'warning',
};

interface CollectionsCenterProps {
  collections: AssetCollection[];
  loading: boolean;
}

export default function CollectionsCenter({ collections, loading }: CollectionsCenterProps) {
  const totalAssets = collections.reduce((sum, c) => sum + c.assetCount, 0);
  const owners = new Set(collections.map((c) => c.owner)).size;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          Collections Center
        </Typography>
        <Chip color="primary" icon={<CollectionsBookmarkIcon />} label={`${collections.length} Collections`} />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            {loading ? <Skeleton width={50} height={42} /> : <Typography variant="h4" sx={{ fontWeight: 750 }}>{collections.length}</Typography>}
            <Typography sx={{ color: 'text.secondary' }}>Collections</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            {loading ? <Skeleton width={50} height={42} /> : <Typography variant="h4" sx={{ fontWeight: 750 }}>{totalAssets}</Typography>}
            <Typography sx={{ color: 'text.secondary' }}>Assets Included</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            {loading ? <Skeleton width={50} height={42} /> : <Typography variant="h4" sx={{ fontWeight: 750 }}>{owners}</Typography>}
            <Typography sx={{ color: 'text.secondary' }}>Collection Owners</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            Marketplace Collections
          </Typography>
          <Divider sx={{ my: 2 }} />
          {loading ? (
            <Skeleton variant="rounded" height={160} />
          ) : collections.length === 0 ? (
            <EmptyState icon={CollectionsBookmarkIcon} title="No collections yet" description="Curated collections will appear here once published." dense />
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Collection</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell>Owner</TableCell>
                    <TableCell>Assets</TableCell>
                    <TableCell>Description</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {collections.map((collection, i) => {
                    const Icon = COLLECTION_ICON[collection.type];
                    return (
                      <TableRow
                        key={collection.collectionId}
                        hover
                        component={motion.tr}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.25, delay: Math.min(i * 0.04, 0.3) }}
                      >
                        <TableCell>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Icon fontSize="small" sx={{ color: 'text.secondary' }} />
                            <Typography sx={{ fontWeight: 700 }}>{collection.name}</Typography>
                          </Stack>
                        </TableCell>
                        <TableCell>
                          <Chip size="small" color={COLLECTION_COLOR[collection.type]} label={collection.type} />
                        </TableCell>
                        <TableCell>{collection.owner}</TableCell>
                        <TableCell>{collection.assetCount}</TableCell>
                        <TableCell sx={{ maxWidth: 320 }}>
                          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                            {collection.description}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Box>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom sx={{ fontWeight: 700 }}>
          Collection Categories
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip icon={<GroupsIcon />} label="Team" />
          <Chip icon={<BusinessIcon />} label="Department" />
          <Chip icon={<FolderSpecialIcon />} label="Industry" />
          <Chip icon={<AppsIcon />} label="Starter Kit" />
          <Chip icon={<AutoAwesomeIcon />} label="Solution Bundle" />
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <CollectionsBookmarkIcon color="primary" />
          <Box>
            <Typography sx={{ fontWeight: 700 }}>Collection Guidance</Typography>
            <Typography sx={{ color: 'text.secondary' }}>
              Organize related AI assets into reusable collections such as industry solutions, departmental
              toolkits, onboarding packs, and project accelerators. Curated collections improve discoverability,
              governance, and enterprise reuse.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
