'use client';

import ApiIcon from '@mui/icons-material/Api';
import BuildIcon from '@mui/icons-material/Build';
import CalculateIcon from '@mui/icons-material/Calculate';
import DescriptionIcon from '@mui/icons-material/Description';
import ForumIcon from '@mui/icons-material/Forum';
import InventoryIcon from '@mui/icons-material/Inventory2';
import LanguageIcon from '@mui/icons-material/Language';
import MailIcon from '@mui/icons-material/MailOutline';
import SearchIcon from '@mui/icons-material/ManageSearch';
import StorageIcon from '@mui/icons-material/Storage';
import TerminalIcon from '@mui/icons-material/Terminal';
import type { SvgIconComponent } from '@mui/icons-material';

/** Maps the backend `icon` slug to a Material icon. */
const REGISTRY: Record<string, SvgIconComponent> = {
  calculate: CalculateIcon,
  inventory: InventoryIcon,
  mail: MailIcon,
  language: LanguageIcon,
  terminal: TerminalIcon,
  api: ApiIcon,
  storage: StorageIcon,
  search: SearchIcon,
  description: DescriptionIcon,
  forum: ForumIcon,
  build: BuildIcon,
};

export function toolIconFor(slug: string): SvgIconComponent {
  return REGISTRY[slug] ?? BuildIcon;
}

export default function ToolIcon({
  slug,
  fontSize = 20,
}: {
  slug: string;
  fontSize?: number;
}) {
  const Icon = toolIconFor(slug);
  return <Icon sx={{ fontSize }} />;
}
