import {
  Activity,
  Archive,
  Cpu,
  Database,
  GitBranch,
  Layers,
  Network,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { AgentOsIcon } from './copy';

/** Every glyph on the Agent OS page comes from the shared lucide set. */
export const AGENT_OS_ICONS: Record<AgentOsIcon, LucideIcon> = {
  cpu: Cpu,
  network: Network,
  shield: ShieldCheck,
  database: Database,
  terminal: Terminal,
  archive: Archive,
  layers: Layers,
  'git-branch': GitBranch,
  sparkles: Sparkles,
  search: Search,
  wrench: Wrench,
  activity: Activity,
};
