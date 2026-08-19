'use client';

import * as React from 'react';
import AnalyticsIcon from '@mui/icons-material/Analytics';
import PaidIcon from '@mui/icons-material/Paid';
import SearchIcon from '@mui/icons-material/Search';
import SpeedIcon from '@mui/icons-material/Speed';
import TokenIcon from '@mui/icons-material/Token';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  InputAdornment,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { TokenUsage } from '@/types/finops';

interface TokenAnalyticsProps {
  usage: TokenUsage[];
}

export default function TokenAnalytics({ usage }: TokenAnalyticsProps) {
  const [search, setSearch] = React.useState('');

  const filtered = React.useMemo(() => {
    const q = search.toLowerCase();
    return usage.filter((item) => item.provider.toLowerCase().includes(q) || item.model.toLowerCase().includes(q));
  }, [usage, search]);

  const totals = React.useMemo(
    () =>
      filtered.reduce(
        (acc, item) => {
          acc.prompt += item.promptTokens;
          acc.completion += item.completionTokens;
          acc.cached += item.cachedTokens;
          acc.embedding += item.embeddingTokens;
          acc.total += item.totalTokens;
          acc.requests += item.requests;
          acc.cost += item.totalCost;
          return acc;
        },
        { prompt: 0, completion: 0, cached: 0, embedding: 0, total: 0, requests: 0, cost: 0 },
      ),
    [filtered],
  );

  const cacheEfficiency = totals.total === 0 ? 0 : Math.round((totals.cached / totals.total) * 100);

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Token Analytics</Typography>
        <Chip icon={<TokenIcon />} label="Usage Intelligence" color="primary" />
      </Box>

      <TextField
        fullWidth
        placeholder="Search provider or model"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon />
            </InputAdornment>
          ),
        }}
      />

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h5">{totals.total.toLocaleString()}</Typography>
            <Typography>Total Tokens</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h5">{totals.requests.toLocaleString()}</Typography>
            <Typography>Requests</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h5">${totals.cost.toFixed(2)}</Typography>
            <Typography>Token Cost</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h5">{cacheEfficiency}%</Typography>
            <Typography>Cache Efficiency</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Paper sx={{ p: 3 }}>
        <Typography gutterBottom>Cached Token Utilization</Typography>
        <LinearProgress variant="determinate" value={cacheEfficiency} />
        {totals.cached === 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
            No cache-hit signal exists anywhere in this platform yet, so this is honestly 0% rather than estimated.
          </Typography>
        )}
      </Paper>

      <Card>
        <CardContent>
          <Typography variant="h6">Token Usage Details</Typography>
          <Divider sx={{ my: 2 }} />
          {filtered.length === 0 ? (
            <EmptyState
              title="No token usage yet"
              description="Run a Prompt Studio execution or chain to generate real token and cost data."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Provider</TableCell>
                  <TableCell>Model</TableCell>
                  <TableCell>Prompt</TableCell>
                  <TableCell>Completion</TableCell>
                  <TableCell>Cached</TableCell>
                  <TableCell>Embedding</TableCell>
                  <TableCell>Requests</TableCell>
                  <TableCell>Cost</TableCell>
                  <TableCell>Latency</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((item) => (
                  <TableRow key={item.usageId}>
                    <TableCell>{item.provider}</TableCell>
                    <TableCell>
                      <Typography fontWeight={700}>{item.model}</Typography>
                    </TableCell>
                    <TableCell>{item.promptTokens.toLocaleString()}</TableCell>
                    <TableCell>{item.completionTokens.toLocaleString()}</TableCell>
                    <TableCell>{item.cachedTokens.toLocaleString()}</TableCell>
                    <TableCell>{item.embeddingTokens.toLocaleString()}</TableCell>
                    <TableCell>{item.requests.toLocaleString()}</TableCell>
                    <TableCell>${item.totalCost.toFixed(2)}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <SpeedIcon fontSize="small" />
                        <Typography>{item.averageLatencyMs} ms</Typography>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          Token Distribution
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip icon={<TokenIcon />} label={`Prompt: ${totals.prompt.toLocaleString()}`} />
          <Chip icon={<AnalyticsIcon />} label={`Completion: ${totals.completion.toLocaleString()}`} />
          <Chip icon={<PaidIcon />} label={`Cached: ${totals.cached.toLocaleString()}`} />
          <Chip label={`Embedding: ${totals.embedding.toLocaleString()}`} />
        </Stack>
      </Paper>
    </Stack>
  );
}
