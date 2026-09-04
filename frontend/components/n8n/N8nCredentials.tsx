'use client';

/**
 * Embedded n8n Workflow Automation Studio — integrations & credentials
 * (Sprint 21).
 *
 * White-labelled as platform "Integrations" rather than exposing n8n's raw
 * credential list. Metadata (name, type, provider, usage) is derived from
 * real workflow node data — n8n's public API has no "list credentials"
 * endpoint, by design, so no secret value is ever fetched, stored or shown
 * here:
 *
 *   AgenticOS Secret Manager -> n8n credential -> workflow
 *
 * Test/Rotate are real calls; where n8n's public API genuinely cannot
 * perform them (it can't, for either action, on a stored credential), that
 * is reported honestly with a direct link into the n8n console instead of a
 * fabricated success.
 */

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  InputAdornment,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import KeyIcon from '@mui/icons-material/Key';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import SecurityIcon from '@mui/icons-material/Security';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';

import { EmptyState } from '@/components/common/StateViews';
import type { N8nCredential } from '@/types/n8n';

interface N8nCredentialsProps {
  credentials: N8nCredential[];
  loading?: boolean;
  consoleUrl: string;
  onTest: (credentialId: string) => Promise<{ valid: boolean; message: string }>;
  onRotate: (credentialId: string) => Promise<void>;
}

const STATUS_COLOR: Record<N8nCredential['status'], 'default' | 'success' | 'warning' | 'error'> = {
  connected: 'success',
  expired: 'warning',
  invalid: 'error',
  revoked: 'error',
  unknown: 'default',
};

function formatRelative(value: string | null): string {
  if (!value) return 'Never';
  const diffMs = Date.now() - new Date(value).getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return `${Math.round(hours / 24)} day(s) ago`;
}

function CredentialCard({
  credential,
  consoleUrl,
  onTest,
  onRotate,
}: {
  credential: N8nCredential;
  consoleUrl: string;
  onTest: (id: string) => Promise<{ valid: boolean; message: string }>;
  onRotate: (id: string) => Promise<void>;
}) {
  const [testing, setTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{ valid: boolean; message: string } | null>(null);
  const [rotating, setRotating] = React.useState(false);
  const [rotateError, setRotateError] = React.useState<string | null>(null);

  const test = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await onTest(credential.id));
    } finally {
      setTesting(false);
    }
  };

  const rotate = async () => {
    setRotating(true);
    setRotateError(null);
    try {
      await onRotate(credential.id);
    } catch (err) {
      setRotateError(err instanceof Error ? err.message : 'Rotation is not available from here.');
    } finally {
      setRotating(false);
    }
  };

  return (
    <Card variant="outlined" sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Stack direction="row" spacing={1.5} alignItems="flex-start">
          <Box
            sx={(t) => ({
              width: 40, height: 40, flexShrink: 0, borderRadius: 2, display: 'grid', placeItems: 'center',
              color: t.vars.palette.primary.main, bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.12)`,
            })}
          >
            <KeyIcon sx={{ fontSize: 20 }} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
              {credential.displayName || credential.name}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
              {credential.provider}
            </Typography>
          </Box>
          <Chip size="small" color={STATUS_COLOR[credential.status]} label={credential.status} />
        </Stack>

        <Stack spacing={0.5}>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Used by
            </Typography>
            <Typography variant="caption" sx={{ fontWeight: 600 }}>
              {credential.usageCount} workflow{credential.usageCount === 1 ? '' : 's'}
            </Typography>
          </Stack>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Last used
            </Typography>
            <Typography variant="caption" sx={{ fontWeight: 600 }}>
              {formatRelative(credential.lastUsedAt)}
            </Typography>
          </Stack>
        </Stack>

        {testResult && (
          <Alert severity={testResult.valid ? 'success' : 'info'} variant="outlined" sx={{ py: 0 }}>
            {testResult.message}
          </Alert>
        )}
        {rotateError && (
          <Alert severity="info" variant="outlined" sx={{ py: 0 }}>
            {rotateError}
          </Alert>
        )}
      </CardContent>

      <Stack direction="row" spacing={1} sx={{ p: 1.5, pt: 0 }}>
        <Tooltip title={`Open '${credential.name}' in the n8n console`}>
          <Button size="small" variant="outlined" startIcon={<OpenInNewIcon />} component="a" href={`${consoleUrl}/home/credentials`} target="_blank" rel="noopener noreferrer">
            Manage
          </Button>
        </Tooltip>
        <Button size="small" variant="outlined" startIcon={<VerifiedUserIcon />} disabled={testing} onClick={() => void test()}>
          {testing ? 'Testing…' : 'Test'}
        </Button>
        <Button size="small" variant="outlined" startIcon={<RefreshIcon />} disabled={rotating} onClick={() => void rotate()}>
          {rotating ? 'Rotating…' : 'Rotate'}
        </Button>
      </Stack>
    </Card>
  );
}

export default function N8nCredentials({ credentials, loading = false, consoleUrl, onTest, onRotate }: N8nCredentialsProps) {
  const [search, setSearch] = React.useState('');

  const filtered = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return credentials;
    return credentials.filter((c) => c.name.toLowerCase().includes(needle) || c.provider.toLowerCase().includes(needle));
  }, [credentials, search]);

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={2}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            Integrations
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Credentials referenced by real n8n workflows — never their secret values. Manage and rotate them in the n8n console.
          </Typography>
        </Box>
        <Chip icon={<SecurityIcon />} label="Secrets never leave n8n" variant="outlined" />
      </Box>

      <TextField
        size="small"
        value={search}
        placeholder="Search integrations by name or provider…"
        onChange={(e) => setSearch(e.target.value)}
        slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> } }}
        sx={{ maxWidth: 420 }}
      />

      {loading ? (
        <Grid container spacing={2}>
          {Array.from({ length: 3 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Skeleton variant="rounded" height={190} />
            </Grid>
          ))}
        </Grid>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={KeyIcon}
              title={credentials.length === 0 ? 'No integrations detected yet' : 'No matching integrations'}
              description={
                credentials.length === 0
                  ? 'Integrations appear here automatically once a real n8n workflow references a credential (SAP, Salesforce, Slack, PostgreSQL, REST API, and more).'
                  : 'Try a different search term.'
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2}>
          {filtered.map((credential) => (
            <Grid key={credential.id} size={{ xs: 12, sm: 6, lg: 4 }}>
              <CredentialCard credential={credential} consoleUrl={consoleUrl} onTest={onTest} onRotate={onRotate} />
            </Grid>
          ))}
        </Grid>
      )}
    </Stack>
  );
}
