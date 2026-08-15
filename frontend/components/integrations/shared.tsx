'use client';

/**
 * Pieces the six Integration Hub panels share.
 *
 * Lifted out rather than repeated: a status pill whose colour disagreed between
 * the connector table and the monitor would be worse than no colour at all, and
 * the same is true of how a timestamp is phrased.
 */

import * as React from 'react';
import { Box, Chip, Tooltip } from '@mui/material';
import type { SvgIconComponent } from '@mui/icons-material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import CloudIcon from '@mui/icons-material/CloudQueue';
import CodeIcon from '@mui/icons-material/Code';
import DescriptionIcon from '@mui/icons-material/Description';
import ExtensionIcon from '@mui/icons-material/Extension';
import FolderIcon from '@mui/icons-material/FolderOpen';
import ForumIcon from '@mui/icons-material/Forum';
import HubIcon from '@mui/icons-material/Hub';
import InventoryIcon from '@mui/icons-material/Inventory2';
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks';
import SecurityIcon from '@mui/icons-material/Security';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import SpeedIcon from '@mui/icons-material/Speed';
import StorageIcon from '@mui/icons-material/Storage';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import WorkspacesIcon from '@mui/icons-material/Workspaces';

/** The five states every integration surface collapses to. */
export type Tone = 'running' | 'success' | 'failed' | 'pending' | 'idle';

const STATUS_TONE: Record<string, Tone> = {
  /* MCP lifecycle */
  Running: 'running',
  Starting: 'pending',
  Stopping: 'pending',
  Stopped: 'idle',
  /* Connectors */
  Installed: 'success',
  Syncing: 'running',
  Disconnected: 'idle',
  Disabled: 'idle',
  /* Sync jobs */
  Completed: 'success',
  Idle: 'idle',
  /* Health */
  Healthy: 'success',
  Warning: 'pending',
  Critical: 'failed',
  /* Deliveries */
  Succeeded: 'success',
  Rejected: 'failed',
  /* Shared */
  Error: 'failed',
  Failed: 'failed',
};

export function toneFor(status: string): Tone {
  return STATUS_TONE[status] ?? 'idle';
}

/**
 * A dense status pill. Live states pulse so a running sync is legible at a
 * glance without the operator reading the label.
 */
export function StatusPill({
  status,
  title,
  size = 'small',
}: {
  status: string;
  title?: string;
  size?: 'small' | 'medium';
}) {
  const tone = toneFor(status);
  const live = tone === 'running';

  const chip = (
    <Chip
      size={size}
      label={
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.625 }}>
          <Box
            component="span"
            sx={(t) => ({
              width: 6,
              height: 6,
              borderRadius: '50%',
              flexShrink: 0,
              bgcolor: t.vars.palette.agentic[tone],
              ...(live && { animation: 'integrationPulse 1.6s ease-in-out infinite' }),
              '@keyframes integrationPulse': {
                '0%, 100%': { opacity: 1, transform: 'scale(1)' },
                '50%': { opacity: 0.25, transform: 'scale(0.82)' },
              },
            })}
          />
          {status}
        </Box>
      }
      sx={(t) => ({
        fontWeight: 600,
        color: t.vars.palette.agentic[tone],
        bgcolor: `color-mix(in srgb, ${t.vars.palette.agentic[tone]} 12%, transparent)`,
        border: 1,
        borderColor: `color-mix(in srgb, ${t.vars.palette.agentic[tone]} 26%, transparent)`,
      })}
    />
  );

  return title ? (
    <Tooltip title={title}>
      <span>{chip}</span>
    </Tooltip>
  ) : (
    chip
  );
}

/** Maps the backend's `icon` slug to a Material icon. */
const ICONS: Record<string, SvgIconComponent> = {
  code: CodeIcon,
  cloud: CloudIcon,
  storage: StorageIcon,
  folder: FolderIcon,
  forum: ForumIcon,
  hub: HubIcon,
  security: SecurityIcon,
  smart_toy: SmartToyIcon,
  workspaces: WorkspacesIcon,
  support_agent: SupportAgentIcon,
  assignment: SupportAgentIcon,
  inventory: InventoryIcon,
  account_tree: AccountTreeIcon,
  description: DescriptionIcon,
  library_books: LibraryBooksIcon,
  speed: SpeedIcon,
  extension: ExtensionIcon,
  build: ExtensionIcon,
};

export function iconFor(slug: string): SvgIconComponent {
  return ICONS[slug] ?? ExtensionIcon;
}

/** A tinted square holding the integration's icon. */
export function IntegrationAvatar({
  icon,
  tone = 'primary',
  size = 34,
}: {
  icon: string;
  tone?: 'primary' | 'success' | 'warning' | 'info' | 'error' | 'secondary';
  size?: number;
}) {
  const Icon = iconFor(icon);
  return (
    <Box
      sx={(t) => ({
        width: size,
        height: size,
        borderRadius: 1.5,
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
        color: t.vars.palette[tone].main,
        bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.12)`,
      })}
    >
      <Icon sx={{ fontSize: size * 0.55 }} />
    </Box>
  );
}

/**
 * "4 min ago" for anything recent, an absolute date beyond a week.
 *
 * Relative time is what an operator scanning a table actually reads; an
 * absolute one is what they need when the event is old enough to look up.
 */
export function formatWhen(value?: string | null): string {
  if (!value) return '—';
  const then = new Date(value);
  if (Number.isNaN(then.getTime())) return '—';

  const seconds = Math.round((Date.now() - then.getTime()) / 1000);
  if (seconds < 0) return then.toLocaleString();
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 604_800) return `${Math.floor(seconds / 86_400)} d ago`;
  return then.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The full timestamp, for a tooltip on top of `formatWhen`. */
export function formatExact(value?: string | null): string {
  if (!value) return 'Never';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Never' : parsed.toLocaleString();
}

export function formatDuration(ms: number): string {
  if (!ms) return '—';
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

/** Wraps a numeric count so a zero reads as absence rather than a failure. */
export function countLabel(value: number, singular: string, plural?: string): string {
  return `${value} ${value === 1 ? singular : (plural ?? `${singular}s`)}`;
}
