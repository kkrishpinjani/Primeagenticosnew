'use client';

/**
 * Platform configuration, grouped by category.
 *
 * The control is chosen from the setting's declared `valueType` rather than
 * guessed from the current value — a text setting that happens to read "true"
 * would otherwise turn into a switch and lose every other value it could hold.
 *
 * Secrets arrive masked and are write-only. Leaving a secret field untouched
 * sends the mask back, which the backend treats as "unchanged" rather than
 * overwriting the stored value with dots.
 */

import * as React from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  InputAdornment,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LockIcon from '@mui/icons-material/LockOutlined';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import SaveIcon from '@mui/icons-material/Save';
import SearchIcon from '@mui/icons-material/Search';
import TuneIcon from '@mui/icons-material/Tune';
import UndoIcon from '@mui/icons-material/Undo';
import { useSnackbar } from 'notistack';

import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import type { PlatformSetting } from '@/types/admin';

/** Category order — the ones an operator reaches for most come first. */
const ORDER = [
  'General',
  'Security',
  'Authentication',
  'LLM Providers',
  'Runtime',
  'Storage',
  'Email',
  'Feature Flags',
  'Backup',
];

interface Props {
  settings: PlatformSetting[];
  loading: boolean;
  saving: boolean;
  onUpdate: (key: string, value: string) => Promise<void>;
}

export default function SystemSettings({ settings, loading, saving, onUpdate }: Props) {
  const { enqueueSnackbar } = useSnackbar();

  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [filter, setFilter] = React.useState('');

  // Drop drafts that the server has caught up with, so a saved row stops
  // showing as dirty without wiping edits still in flight elsewhere.
  React.useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(prev)) {
        const setting = settings.find((s) => s.key === key);
        if (setting && setting.value !== value) next[key] = value;
      }
      return next;
    });
  }, [settings]);

  const valueOf = (setting: PlatformSetting) => drafts[setting.key] ?? setting.value;
  const isDirty = (setting: PlatformSetting) => drafts[setting.key] !== undefined;

  const setDraft = (key: string, value: string) =>
    setDrafts((prev) => ({ ...prev, [key]: value }));

  const revert = (key: string) =>
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const save = async (setting: PlatformSetting) => {
    try {
      await onUpdate(setting.key, valueOf(setting));
      revert(setting.key);
      enqueueSnackbar(
        setting.restartRequired
          ? `${setting.key} saved — restart the backend for it to take effect`
          : `${setting.key} saved`,
        { variant: setting.restartRequired ? 'warning' : 'success' },
      );
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not save that setting', {
        variant: 'error',
      });
    }
  };

  const grouped = React.useMemo(() => {
    const keyword = filter.trim().toLowerCase();
    const matching = keyword
      ? settings.filter((s) =>
          `${s.key} ${s.category} ${s.description ?? ''}`.toLowerCase().includes(keyword),
        )
      : settings;

    const buckets = matching.reduce<Record<string, PlatformSetting[]>>((acc, setting) => {
      (acc[setting.category] ??= []).push(setting);
      return acc;
    }, {});

    return Object.entries(buckets).sort(
      ([a], [b]) =>
        (ORDER.indexOf(a) === -1 ? 99 : ORDER.indexOf(a)) -
        (ORDER.indexOf(b) === -1 ? 99 : ORDER.indexOf(b)),
    );
  }, [settings, filter]);

  const dirtyCount = Object.keys(drafts).length;

  return (
    <PanelCard
      title="System Settings"
      subtitle={`${settings.length} settings across ${new Set(settings.map((s) => s.category)).size} categories`}
      action={
        <Chip
          size="small"
          icon={<TuneIcon />}
          color={dirtyCount > 0 ? 'warning' : 'default'}
          variant={dirtyCount > 0 ? 'filled' : 'outlined'}
          label={dirtyCount > 0 ? `${dirtyCount} unsaved` : 'In sync'}
        />
      }
    >
      {loading ? (
        <Stack spacing={1.5}>
          <Skeleton variant="rounded" height={56} />
          <Skeleton variant="rounded" height={56} />
          <Skeleton variant="rounded" height={56} />
        </Stack>
      ) : settings.length === 0 ? (
        <EmptyState
          icon={TuneIcon}
          title="No settings registered"
          description="The configuration registry is empty. Re-run the backend seed to populate it."
          dense
        />
      ) : (
        <Stack spacing={2}>
          <TextField
            size="small"
            fullWidth
            placeholder="Find a setting by key or description…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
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

          {grouped.length === 0 ? (
            <EmptyState title="No settings match" description="Try a different search." dense />
          ) : (
            grouped.map(([category, items], index) => (
              <Accordion key={category} defaultExpanded={index < 2} disableGutters>
                <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography sx={{ fontWeight: 650 }}>{category}</Typography>
                    <Chip size="small" label={items.length} sx={{ height: 18 }} />
                    {items.some((s) => isDirty(s)) && (
                      <Chip size="small" color="warning" label="unsaved" sx={{ height: 18 }} />
                    )}
                  </Stack>
                </AccordionSummary>

                <AccordionDetails>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' },
                      gap: 2,
                    }}
                  >
                    {items.map((setting) => {
                      const dirty = isDirty(setting);
                      const value = valueOf(setting);

                      return (
                        <Box
                          key={setting.key}
                          sx={(t) => ({
                            p: 1.75,
                            borderRadius: 2,
                            border: 1,
                            borderColor: dirty
                              ? `rgba(${t.vars.palette.warning.mainChannel} / 0.5)`
                              : t.vars.palette.divider,
                            bgcolor: dirty
                              ? `rgba(${t.vars.palette.warning.mainChannel} / 0.05)`
                              : 'transparent',
                          })}
                        >
                          <Stack spacing={1}>
                            <Stack direction="row" spacing={0.75} alignItems="center">
                              <Typography
                                variant="body2"
                                sx={{ fontWeight: 650, fontFamily: MONO_STACK, flex: 1, minWidth: 0 }}
                                noWrap
                              >
                                {setting.key}
                              </Typography>
                              {!setting.editable && (
                                <Tooltip title="Managed by the platform — read-only">
                                  <LockIcon sx={{ fontSize: 15, color: 'text.disabled' }} />
                                </Tooltip>
                              )}
                              {setting.restartRequired && (
                                <Tooltip title="Read at boot — a change needs a backend restart">
                                  <RestartAltIcon sx={{ fontSize: 15, color: 'warning.main' }} />
                                </Tooltip>
                              )}
                            </Stack>

                            {setting.description && (
                              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                                {setting.description}
                              </Typography>
                            )}

                            {setting.valueType === 'boolean' ? (
                              <Stack direction="row" spacing={1} alignItems="center">
                                <Switch
                                  size="small"
                                  checked={value === 'true'}
                                  disabled={!setting.editable || saving}
                                  onChange={(e) =>
                                    setDraft(setting.key, e.target.checked ? 'true' : 'false')
                                  }
                                />
                                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                                  {value === 'true' ? 'Enabled' : 'Disabled'}
                                </Typography>
                              </Stack>
                            ) : (
                              <TextField
                                size="small"
                                fullWidth
                                type={setting.valueType === 'number' ? 'number' : 'text'}
                                value={value}
                                disabled={!setting.editable || saving}
                                placeholder={setting.secret ? 'Write-only' : undefined}
                                helperText={
                                  setting.secret
                                    ? 'Leave unchanged to keep the stored secret.'
                                    : undefined
                                }
                                onChange={(e) => setDraft(setting.key, e.target.value)}
                                slotProps={{
                                  input: {
                                    sx: { fontFamily: MONO_STACK, fontSize: '0.8125rem' },
                                  },
                                }}
                              />
                            )}

                            <Stack direction="row" spacing={1} alignItems="center">
                              <Button
                                size="small"
                                variant="outlined"
                                startIcon={<SaveIcon />}
                                disabled={!setting.editable || !dirty || saving}
                                onClick={() => save(setting)}
                              >
                                Save
                              </Button>
                              {dirty && (
                                <Button
                                  size="small"
                                  variant="text"
                                  startIcon={<UndoIcon />}
                                  onClick={() => revert(setting.key)}
                                >
                                  Revert
                                </Button>
                              )}
                              <Box sx={{ flex: 1 }} />
                              {setting.updatedBy && !dirty && (
                                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                                  by {setting.updatedBy}
                                </Typography>
                              )}
                            </Stack>
                          </Stack>
                        </Box>
                      );
                    })}
                  </Box>
                </AccordionDetails>
              </Accordion>
            ))
          )}

          <Alert severity="info" icon={<LockIcon fontSize="inherit" />}>
            Settings marked read-only are managed by the platform. Ones marked with a restart icon
            are read from the environment at boot — saving records the intent, but the backend must
            be restarted for it to take effect.
          </Alert>
        </Stack>
      )}
    </PanelCard>
  );
}
