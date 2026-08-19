'use client';

import AccountTreeIcon from '@mui/icons-material/AccountTree';
import ApiIcon from '@mui/icons-material/Api';
import BuildIcon from '@mui/icons-material/Build';
import HubIcon from '@mui/icons-material/Hub';
import MemoryIcon from '@mui/icons-material/Memory';
import PsychologyIcon from '@mui/icons-material/Psychology';
import SearchIcon from '@mui/icons-material/Search';
import SettingsSuggestIcon from '@mui/icons-material/SettingsSuggest';
import StorageIcon from '@mui/icons-material/Storage';
import type { SvgIconComponent } from '@mui/icons-material';

import type { SafetySeverity, SpanType, TraceStatus } from '@/types/observability';

type Tone = 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info';

/** One mapping of trace/span status to colour, shared by every observability panel. */
export const TRACE_STATUS_TONE: Record<TraceStatus, Tone> = {
  Running: 'primary',
  Completed: 'success',
  Failed: 'error',
  Cancelled: 'default',
};

export const SAFETY_SEVERITY_TONE: Record<SafetySeverity, 'success' | 'warning' | 'error'> = {
  Low: 'success',
  Medium: 'warning',
  High: 'error',
  Critical: 'error',
};

export const SPAN_TYPE_ICON: Record<SpanType, SvgIconComponent> = {
  Prompt: SettingsSuggestIcon,
  LLM: PsychologyIcon,
  Tool: BuildIcon,
  Agent: PsychologyIcon,
  RAG: SearchIcon,
  Memory: MemoryIcon,
  Embedding: MemoryIcon,
  VectorSearch: StorageIcon,
  MCP: ApiIcon,
  Workflow: AccountTreeIcon,
  System: HubIcon,
};

// Reused verbatim from the Runtime Operations Center — the same formatting
// rules apply to a trace/span duration or timestamp as to a workflow run's.
export { formatDuration, formatTimestamp, relativeTime } from '@/components/runtime/runtimeMeta';
