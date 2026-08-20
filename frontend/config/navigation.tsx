import type { SvgIconComponent } from '@mui/icons-material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import BuildIcon from '@mui/icons-material/Build';
import EngineeringIcon from '@mui/icons-material/Engineering';
import ScienceIcon from '@mui/icons-material/Science';
import GavelIcon from '@mui/icons-material/Gavel';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import DashboardIcon from '@mui/icons-material/Dashboard';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import ExtensionIcon from '@mui/icons-material/Extension';
import HubIcon from '@mui/icons-material/Hub';
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks';
import MemoryIcon from '@mui/icons-material/Memory';
import ModelTrainingIcon from '@mui/icons-material/ModelTraining';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import PsychologyIcon from '@mui/icons-material/Psychology';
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
      { label: 'Dynamic Crew', href: '/crew', icon: HubIcon },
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
