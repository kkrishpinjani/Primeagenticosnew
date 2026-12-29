import type { SvgIconComponent } from '@mui/icons-material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import HubOutlinedIcon from '@mui/icons-material/HubOutlined';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import BuildIcon from '@mui/icons-material/Build';
import EngineeringIcon from '@mui/icons-material/Engineering';
import ScienceIcon from '@mui/icons-material/Science';
import GavelIcon from '@mui/icons-material/Gavel';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import DashboardIcon from '@mui/icons-material/Dashboard';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import ExtensionIcon from '@mui/icons-material/Extension';
import GroupsIcon from '@mui/icons-material/Groups';
import HubIcon from '@mui/icons-material/Hub';
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks';
import MemoryIcon from '@mui/icons-material/Memory';
import ModelTrainingIcon from '@mui/icons-material/ModelTraining';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import PsychologyAltIcon from '@mui/icons-material/PsychologyAlt';
import PsychologyIcon from '@mui/icons-material/Psychology';
import WebhookIcon from '@mui/icons-material/Webhook';
import SchemaIcon from '@mui/icons-material/Schema';
import SecurityIcon from '@mui/icons-material/Security';
import SettingsIcon from '@mui/icons-material/Settings';
import SpeedIcon from '@mui/icons-material/Speed';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import StorageIcon from '@mui/icons-material/Storage';
import StorefrontIcon from '@mui/icons-material/Storefront';
import TroubleshootIcon from '@mui/icons-material/Troubleshoot';

export interface NavItem {
  label: string;
  href: string;
  icon: SvgIconComponent;
  /** Rendered as a small pill on the right of the row. */
  badge?: number;
  /** Marks a route that is not yet implemented in the current phase. */
  soon?: boolean;
  /**
   * Full URL to an external service (e.g. the real, self-hosted Dify
   * console) rather than an internal Next.js route. Opens in a new tab and
   * is never treated as the active route.
   */
  external?: boolean;
}

export interface NavSection {
  heading: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    heading: 'Overview',
    items: [{ label: 'Dashboard', href: '/', icon: DashboardIcon }],
  },
  {
    heading: 'Build',
    items: [
      { label: 'Agents', href: '/agents', icon: SmartToyIcon },
      { label: 'Workflow Studio', href: '/workflows', icon: AccountTreeIcon },
      { label: 'Tools', href: '/tools', icon: BuildIcon },
    ],
  },
  {
    heading: 'Govern',
    items: [
      { label: 'Approvals', href: '/approvals', icon: AssignmentTurnedInIcon },
      { label: 'Runtime Ops', href: '/runtime', icon: SpeedIcon },
      { label: 'Monitoring', href: '/monitoring', icon: MonitorHeartIcon },
      { label: 'Observability', href: '/observability', icon: TroubleshootIcon },
    ],
  },
  {
    heading: 'Knowledge',
    items: [
      { label: 'Knowledge Studio', href: '/knowledge', icon: LibraryBooksIcon },
      { label: 'Memory', href: '/memory', icon: MemoryIcon },
      { label: 'GraphRAG', href: '/graphrag', icon: SchemaIcon },
      { label: 'Advanced Ontology', href: '/advanced-ontology', icon: HubOutlinedIcon },
    ],
  },
  {
    heading: 'LLMOps',
    items: [
      { label: 'LLMOps Center', href: '/llmops', icon: ModelTrainingIcon },
      { label: 'Prompt Studio', href: '/prompt-studio', icon: PsychologyIcon },
      { label: 'Evaluation Center', href: '/evaluation', icon: EmojiEventsIcon },
      { label: 'Research Studio', href: '/experiments', icon: ScienceIcon },
    ],
  },
  {
    heading: 'Governance',
    items: [
      { label: 'AI Governance', href: '/governance', icon: GavelIcon },
      { label: 'AI FinOps', href: '/finops', icon: AttachMoneyIcon },
      { label: 'AI Security', href: '/security', icon: SecurityIcon },
      { label: 'AI DataOps', href: '/dataops', icon: StorageIcon },
      { label: 'Platform Engineering', href: '/platform-engineering', icon: EngineeringIcon },
    ],
  },
  {
    heading: 'Ecosystem',
    items: [
      { label: 'Dify', href: '/dify', icon: AutoAwesomeIcon },
      {
        label: 'Dify Console',
        href: process.env.NEXT_PUBLIC_DIFY_CONSOLE_URL ?? 'http://localhost:3002',
        icon: AutoAwesomeIcon,
        external: true,
      },
      { label: 'n8n', href: '/n8n', icon: WebhookIcon },
      {
        label: 'n8n Console',
        href: process.env.NEXT_PUBLIC_N8N_CONSOLE_URL ?? 'http://localhost:5678',
        icon: WebhookIcon,
        external: true,
      },
      { label: 'CrewAI', href: '/crewai', icon: GroupsIcon },
      { label: 'CrewAI Console', href: '/crewai/console', icon: GroupsIcon },
      {
        label: 'CrewAI-UI',
        href: process.env.NEXT_PUBLIC_CREWAI_UI_URL ?? 'http://localhost:3003',
        icon: GroupsIcon,
        external: true,
      },
      { label: 'DSPy', href: '/dspy', icon: PsychologyAltIcon },
      { label: 'DSPy Console', href: '/dspy/console', icon: PsychologyAltIcon },
      { label: 'Integration Hub', href: '/integrations', icon: ExtensionIcon },
      { label: 'Marketplace', href: '/marketplace', icon: StorefrontIcon },
      { label: 'Administration', href: '/admin', icon: AdminPanelSettingsIcon },
      { label: 'Settings', href: '/settings', icon: SettingsIcon },
    ],
  },
];

export const SIDEBAR_WIDTH = 264;
export const SIDEBAR_WIDTH_COLLAPSED = 76;
export const TOPBAR_HEIGHT = 64;
