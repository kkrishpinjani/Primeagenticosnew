'use client';

import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import BoltIcon from '@mui/icons-material/Bolt';
import BuildIcon from '@mui/icons-material/Build';
import FlagIcon from '@mui/icons-material/Flag';
import HubIcon from '@mui/icons-material/Hub';
import NotificationsIcon from '@mui/icons-material/NotificationsActive';
import PsychologyIcon from '@mui/icons-material/Psychology';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import type { SvgIconComponent } from '@mui/icons-material';

import type { NodeKind } from '@/types/workflow';

export interface NodeMeta {
  label: string;
  icon: SvgIconComponent;
  /** Theme palette key used for the node accent. */
  tone: 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info';
  hint: string;
  /** Which entity list the inspector should offer for `data.ref`. */
  binds: 'agent' | 'crew' | 'tool' | 'text' | 'none';
}

export const NODE_META: Record<NodeKind, NodeMeta> = {
  trigger: {
    label: 'Trigger',
    icon: BoltIcon,
    tone: 'success',
    hint: 'Starts the workflow',
    binds: 'text',
  },
  agent: {
    label: 'Agent',
    icon: SmartToyIcon,
    tone: 'primary',
    hint: 'Runs a single agent',
    binds: 'agent',
  },
  crew: {
    label: 'Crew',
    icon: HubIcon,
    tone: 'secondary',
    hint: 'Runs a multi-agent crew',
    binds: 'crew',
  },
  approval: {
    label: 'Approval',
    icon: AssignmentTurnedInIcon,
    tone: 'warning',
    hint: 'Pauses for a human decision',
    binds: 'text',
  },
  tool: {
    label: 'Tool',
    icon: BuildIcon,
    tone: 'info',
    hint: 'Invokes one tool directly',
    binds: 'tool',
  },
  n8n: {
    label: 'n8n',
    icon: AccountTreeIcon,
    tone: 'error',
    hint: 'Calls an n8n workflow',
    binds: 'text',
  },
  dify: {
    label: 'Dify',
    icon: PsychologyIcon,
    tone: 'info',
    hint: 'Calls a Dify application',
    binds: 'text',
  },
  notification: {
    label: 'Notification',
    icon: NotificationsIcon,
    tone: 'primary',
    hint: 'Sends a message',
    binds: 'text',
  },
  end: {
    label: 'End',
    icon: FlagIcon,
    tone: 'success',
    hint: 'Terminates the workflow',
    binds: 'none',
  },
};

export const NODE_KINDS = Object.keys(NODE_META) as NodeKind[];
