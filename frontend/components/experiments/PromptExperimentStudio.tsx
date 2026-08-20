'use client';

import ChatIcon from '@mui/icons-material/Chat';
import SpeedIcon from '@mui/icons-material/Speed';
import TokenIcon from '@mui/icons-material/Token';
import TrophyIcon from '@mui/icons-material/EmojiEvents';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { DatasetVersion, PromptVariant } from '@/types/research';

interface PromptExperimentStudioProps {
  prompts: PromptVariant[];
  datasets: DatasetVersion[];
}

function scoreColor(score: number): 'success' | 'warning' | 'error' | 'default' {
  if (score >= 80) return 'success';
  if (score >= 50) return 'warning';
  if (score > 0) return 'error';
  return 'default';
}

export default function PromptExperimentStudio({ prompts, datasets }: PromptExperimentStudioProps) {
  const totalTokens = prompts.reduce((sum, p) => sum + p.tokenUsage, 0);
  const bestScore = prompts.length ? Math.max(...prompts.map((p) => p.score)) : 0;

  return (
    <Stack spacing={3}>
      <Typography variant="h6">Prompt Experiment Studio</Typography>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{prompts.length}</Typography>
            <Typography>Prompt Variants</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{bestScore}%</Typography>
            <Typography>Best Success Rate</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{totalTokens.toLocaleString()}</Typography>
            <Typography>Total Tokens Used</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Prompt Variant Leaderboard</Typography>
          <Divider sx={{ my: 2 }} />
          {prompts.length === 0 ? (
            <EmptyState
              title="No prompts to compare yet"
              description="Create prompts and execute them in Prompt Studio — variants and scores appear here automatically."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Rank</TableCell>
                  <TableCell>Prompt</TableCell>
                  <TableCell>Version</TableCell>
                  <TableCell>Success Rate</TableCell>
                  <TableCell>Token Usage</TableCell>
                  <TableCell>Avg. Latency</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {prompts.map((prompt, index) => (
                  <TableRow key={prompt.promptId}>
                    <TableCell>
                      {index === 0 ? <TrophyIcon fontSize="small" color="warning" /> : `#${index + 1}`}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 320 }}>
                      <Typography variant="body2" noWrap title={prompt.promptText}>
                        {prompt.promptText || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>{prompt.version}</TableCell>
                    <TableCell>
                      <Chip color={scoreColor(prompt.score)} label={`${prompt.score}%`} />
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <TokenIcon fontSize="small" />
                        <Typography>{prompt.tokenUsage.toLocaleString()}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <SpeedIcon fontSize="small" />
                        <Typography>{prompt.averageLatencyMs}ms</Typography>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Dataset Versions</Typography>
          <Divider sx={{ my: 2 }} />
          {datasets.length === 0 ? (
            <EmptyState title="No datasets tracked yet" description="Register a dataset in LLMOps — it appears here automatically." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Dataset</TableCell>
                  <TableCell>Version</TableCell>
                  <TableCell>Records</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {datasets.map((dataset) => (
                  <TableRow key={dataset.datasetVersionId}>
                    <TableCell>
                      <Typography fontWeight={700}>{dataset.datasetName}</Typography>
                    </TableCell>
                    <TableCell>{dataset.version}</TableCell>
                    <TableCell>{dataset.recordCount.toLocaleString()}</TableCell>
                    <TableCell>
                      <Chip color="success" label={dataset.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <ChatIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>Derived, Not Duplicated</Typography>
            <Typography color="text.secondary">
              Neither table above is a separate store — both are computed live from your real Prompt Studio
              prompts/executions and real LLMOps datasets. Score is the real percentage of executions that
              succeeded; token usage and latency are real sums/averages over that same history.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
