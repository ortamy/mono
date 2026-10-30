import {
  Briefcase,
  Database,
  Landmark,
  Layers,
  MessageSquare,
  Network,
  ShieldCheck,
  Target,
  TrendingUp,
  UserCheck,
  Users,
  Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { EnterpriseIcon } from './copy';

/**
 * One glyph per copy key. Keeping the map here (instead of on the copy object)
 * keeps `copy.ts` pure data and lets server sections resolve icons without
 * passing components from client boundaries.
 */
export const ENTERPRISE_ICONS: Record<EnterpriseIcon, LucideIcon> = {
  layers: Layers,
  users: Users,
  message: MessageSquare,
  target: Target,
  network: Network,
  workflow: Workflow,
  'user-check': UserCheck,
  database: Database,
  'trending-up': TrendingUp,
  landmark: Landmark,
  'shield-check': ShieldCheck,
  briefcase: Briefcase,
};
