'use client';

import * as React from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import PublishIcon from '@mui/icons-material/Publish';
import VerifiedIcon from '@mui/icons-material/Verified';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useSnackbar } from 'notistack';

import { STATUS_COLOR } from '@/components/marketplace/AssetCatalog';
import { useAuthStore } from '@/store/authStore';
import type { AssetType, AssetVisibility, MarketplaceAsset } from '@/types/marketplace';

interface AssetPublishingCenterProps {
  assets: MarketplaceAsset[];
  onPublish(asset: Partial<MarketplaceAsset>): Promise<void>;
  onCertify(assetId: string, comments?: string): Promise<void>;
}

const ASSET_TYPES: AssetType[] = [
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

const VISIBILITIES: AssetVisibility[] = ['Private', 'Team', 'Organization', 'Public'];

const LIFECYCLE = ['Draft', 'Review', 'Certified', 'Published', 'Deprecated', 'Archived'];

export default function AssetPublishingCenter({ assets, onPublish, onCertify }: AssetPublishingCenterProps) {
  const { enqueueSnackbar } = useSnackbar();
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin' || s.user?.isSuperuser === true);
  const currentUser = useAuthStore((s) => s.user?.fullName ?? '');

  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [assetType, setAssetType] = React.useState<AssetType>('Agent');
  const [visibility, setVisibility] = React.useState<AssetVisibility>('Organization');
  const [publisher, setPublisher] = React.useState(currentUser);
  const [license, setLicense] = React.useState('Internal Use Only');
  const [tagsInput, setTagsInput] = React.useState('');
  const [publishing, setPublishing] = React.useState(false);

  const [certifyTarget, setCertifyTarget] = React.useState<MarketplaceAsset | null>(null);
  const [certifyComments, setCertifyComments] = React.useState('');
  const [certifying, setCertifying] = React.useState(false);

  const certifiable = assets.filter((a) => a.status === 'Draft' || a.status === 'Review');

  const handlePublish = async () => {
    if (!name.trim()) {
      enqueueSnackbar('An asset needs a name.', { variant: 'warning' });
      return;
    }
    setPublishing(true);
    try {
      await onPublish({
        name,
        description,
        assetType,
        visibility,
        publisher: publisher || currentUser,
        license,
        tags: tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      enqueueSnackbar(`'${name}' published to the marketplace.`, { variant: 'success' });
      setName('');
      setDescription('');
      setTagsInput('');
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Publish failed.', { variant: 'error' });
    } finally {
      setPublishing(false);
    }
  };

  const handleCertify = async () => {
    if (!certifyTarget) {
      enqueueSnackbar('Choose an asset to certify.', { variant: 'warning' });
      return;
    }
    setCertifying(true);
    try {
      await onCertify(certifyTarget.assetId, certifyComments || 'Certified via Asset Publishing Center.');
      enqueueSnackbar(`'${certifyTarget.name}' certified.`, { variant: 'success' });
      setCertifyTarget(null);
      setCertifyComments('');
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Certification failed.', { variant: 'error' });
    } finally {
      setCertifying(false);
    }
  };

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          Asset Publishing Center
        </Typography>
        <Chip icon={<PublishIcon />} color="primary" label="Publishing Workflow" />
      </Box>

      {!isAdmin && (
        <Alert severity="info">
          Publishing and certification are administrator actions. You can still browse the catalog and install
          published assets.
        </Alert>
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            Publish Marketplace Asset
          </Typography>
          <Divider sx={{ my: 2 }} />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField fullWidth label="Asset Name" value={name} onChange={(e) => setName(e.target.value)} disabled={!isAdmin} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField fullWidth select label="Asset Type" value={assetType} onChange={(e) => setAssetType(e.target.value as AssetType)} disabled={!isAdmin}>
                {ASSET_TYPES.map((type) => (
                  <MenuItem key={type} value={type}>
                    {type}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth
                multiline
                minRows={3}
                label="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!isAdmin}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <TextField fullWidth label="Publisher" value={publisher} onChange={(e) => setPublisher(e.target.value)} disabled={!isAdmin} />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <TextField fullWidth select label="Visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as AssetVisibility)} disabled={!isAdmin}>
                {VISIBILITIES.map((v) => (
                  <MenuItem key={v} value={v}>
                    {v}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <TextField fullWidth label="License" value={license} onChange={(e) => setLicense(e.target.value)} disabled={!isAdmin} />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth
                label="Tags (comma separated)"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="e.g. compliance, support, retrieval"
                disabled={!isAdmin}
              />
            </Grid>
          </Grid>

          <Stack direction="row" spacing={2} mt={3}>
            <Button variant="contained" startIcon={<CloudUploadIcon />} disabled={!isAdmin || publishing} onClick={() => void handlePublish()}>
              {publishing ? 'Publishing…' : 'Publish'}
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            Certification Workflow
          </Typography>
          <Divider sx={{ my: 2 }} />
          <Typography sx={{ color: 'text.secondary', mb: 2 }}>
            Published assets should complete governance review before becoming organization-wide standards.
          </Typography>

          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, md: 6 }}>
              <Autocomplete
                options={certifiable}
                value={certifyTarget}
                getOptionLabel={(a) => `${a.name} (${a.status})`}
                onChange={(_, value) => setCertifyTarget(value)}
                disabled={!isAdmin}
                renderInput={(params) => <TextField {...params} label="Asset awaiting certification" placeholder="Select a Draft or Review asset" />}
                noOptionsText="Nothing awaiting certification"
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                fullWidth
                label="Reviewer comments"
                value={certifyComments}
                onChange={(e) => setCertifyComments(e.target.value)}
                disabled={!isAdmin}
              />
            </Grid>
          </Grid>

          <Box mt={3}>
            <Button
              variant="outlined"
              startIcon={<VerifiedIcon />}
              disabled={!isAdmin || !certifyTarget || certifying}
              onClick={() => void handleCertify()}
            >
              {certifying ? 'Certifying…' : 'Submit for Certification'}
            </Button>
          </Box>
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom sx={{ fontWeight: 700 }}>
          Publishing Lifecycle
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {LIFECYCLE.map((stage) => (
            <Chip key={stage} label={stage} color={STATUS_COLOR[stage as keyof typeof STATUS_COLOR]} variant="outlined" />
          ))}
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <WarningAmberIcon color="warning" />
          <Box>
            <Typography sx={{ fontWeight: 700 }}>Publishing Guidance</Typography>
            <Typography sx={{ color: 'text.secondary' }}>
              Publish assets with clear documentation, semantic versioning, meaningful tags, compatibility
              information, and governance metadata. Submit assets for certification before recommending them
              for enterprise-wide adoption.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
