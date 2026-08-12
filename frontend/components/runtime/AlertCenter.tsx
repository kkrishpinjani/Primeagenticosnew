'use client';

import * as React from 'react';
import {
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControlLabel,
  MenuItem,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import LaunchIcon from '@mui/icons-material/Launch';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import { AnimatePresence, motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import { SEVERITY_TONE, relativeTime } from '@/components/runtime/runtimeMeta';
import type { RuntimeAlert, Severity } from '@/types/runtime';

const SEVERITIES: (Severity | 'All')[] = ['All', 'Critical', 'Error', 'Warning', 'Info'];

/** Most urgent first, then newest — the order an operator triages in. */
const RANK: Record<Severity, number> = { Critical: 0, Error: 1, Warning: 2, Info: 3 };

export interface AlertCenterProps {
  alerts: RuntimeAlert[];
  loading?: boolean;
  /** When true the list also includes alerts already acknowledged. */
  showAcknowledged?: boolean;
  onShowAcknowledgedChange?: (value: boolean) => void;
  onAcknowledge: (alertId: string) => Promise<void> | void;
  onOpenExecution?: (executionId: string) => void;
}

/**
 * Operational alerts.
 *
 * The backend raises these by fingerprint, so an unresolved condition appears
 * once rather than repeating on every refresh. Acknowledging retires it until
 * the condition recurs.
 */
export default function AlertCenter({
  alerts,
  loading,
  showAcknowledged = false,
  onShowAcknowledgedChange,
  onAcknowledge,
  onOpenExecution,
}: AlertCenterProps) {
  const [severity, setSeverity] = React.useState<Severity | 'All'>('All');
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const visible = React.useMemo(
    () =>
      alerts
        .filter((a) => severity === 'All' || a.severity === severity)
        .sort((a, b) => {
          const bySeverity = RANK[a.severity] - RANK[b.severity];
          if (bySeverity !== 0) return bySeverity;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }),
    [alerts, severity],
  );

  const counts = React.useMemo(() => {
    const out: Record<string, number> = {};
    alerts.forEach((a) => {
      out[a.severity] = (out[a.severity] ?? 0) + 1;
    });
    return out;
  }, [alerts]);

  const acknowledge = async (alertId: string) => {
    setBusyId(alertId);
    try {
      await onAcknowledge(alertId);
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <Stack spacing={1.5}>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} variant="rounded" height={92} />
        ))}
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
        <TextField
          select
          size="small"
          label="Severity"
          value={severity}
          onChange={(e) => setSeverity(e.target.value as Severity | 'All')}
          sx={{ minWidth: 140 }}
        >
          {SEVERITIES.map((s) => (
            <MenuItem key={s} value={s}>
              {s}
              {s !== 'All' && counts[s] ? ` (${counts[s]})` : ''}
            </MenuItem>
          ))}
        </TextField>

        {onShowAcknowledgedChange && (
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={showAcknowledged}
                onChange={(e) => onShowAcknowledgedChange(e.target.checked)}
              />
            }
            label={<Typography variant="body2">Show acknowledged</Typography>}
          />
        )}

        <Box sx={{ flex: 1 }} />

        {(['Critical', 'Error', 'Warning'] as Severity[]).map(
          (s) =>
            counts[s] > 0 && (
              <Badge key={s} color={SEVERITY_TONE[s]} badgeContent={counts[s]}>
                <Chip
                  size="small"
                  variant="outlined"
                  color={SEVERITY_TONE[s]}
                  label={s}
                  sx={{ pr: 1 }}
                />
              </Badge>
            ),
        )}
      </Stack>

      {visible.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={NotificationsNoneIcon}
              title={severity === 'All' ? 'Nothing needs attention' : `No ${severity} alerts`}
              description={
                severity === 'All'
                  ? 'Failed runs, stuck executions and SLA breaches will appear here automatically.'
                  : 'Try a different severity filter.'
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={1.5}>
          <AnimatePresence mode="popLayout">
            {visible.map((alert, i) => (
              <Card
                key={alert.alertId}
                component={motion.div}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.28, delay: Math.min(i * 0.03, 0.2) }}
                sx={(t) => ({
                  borderLeft: `3px solid ${t.vars.palette[SEVERITY_TONE[alert.severity]].main}`,
                })}
              >
                <CardContent sx={{ p: 2 }}>
                  <Stack direction="row" spacing={1.5} alignItems="flex-start">
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        flexWrap="wrap"
                        useFlexGap
                      >
                        <Chip
                          size="small"
                          color={SEVERITY_TONE[alert.severity]}
                          label={alert.severity}
                        />
                        <Typography variant="body2" sx={{ fontWeight: 650 }}>
                          {alert.title}
                        </Typography>
                        {alert.acknowledged && (
                          <Chip size="small" variant="outlined" label="acknowledged" />
                        )}
                      </Stack>

                      <Typography
                        variant="body2"
                        sx={{ color: 'text.secondary', mt: 0.5 }}
                      >
                        {alert.description}
                      </Typography>

                      <Stack
                        direction="row"
                        spacing={1.5}
                        sx={{ mt: 0.75 }}
                        flexWrap="wrap"
                        useFlexGap
                      >
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {alert.source}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {relativeTime(alert.createdAt)}
                        </Typography>
                        {alert.acknowledgedBy && (
                          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                            by {alert.acknowledgedBy}
                          </Typography>
                        )}
                      </Stack>
                    </Box>

                    <Stack direction="row" spacing={0.75} sx={{ flexShrink: 0 }}>
                      {alert.executionId && onOpenExecution && (
                        <Tooltip title="Open the related execution">
                          <span>
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<LaunchIcon />}
                              onClick={() => onOpenExecution(alert.executionId!)}
                            >
                              Inspect
                            </Button>
                          </span>
                        </Tooltip>
                      )}
                      {!alert.acknowledged && (
                        <Button
                          size="small"
                          startIcon={<CheckIcon />}
                          disabled={busyId === alert.alertId}
                          onClick={() => void acknowledge(alert.alertId)}
                        >
                          {busyId === alert.alertId ? 'Saving…' : 'Acknowledge'}
                        </Button>
                      )}
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>
            ))}
          </AnimatePresence>
        </Stack>
      )}

      <Divider />
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        Alerts are raised automatically for failed runs, executions running over 15 minutes,
        and approvals past their SLA.
      </Typography>
    </Stack>
  );
}
