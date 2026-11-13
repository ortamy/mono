import {
  BookOpen,
  Bot,
  Code2,
  CreditCard,
  Plug,
  Rocket,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Tag,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import type { PublicDocIconName } from '@/lib/public-docs';

/**
 * Карта «имя иконки из whitelist → компонент lucide-react».
 *
 * Живёт в компоненте, а не в `lib/public-docs.ts`: серверный сборщик и тесты
 * не должны тянуть React-компоненты. Имена — стабильный контракт, поэтому
 * новая иконка добавляется в двух местах: union в `PublicDocIconName` и здесь.
 */
const ICONS: Record<PublicDocIconName, LucideIcon> = {
  rocket: Rocket,
  'book-open': BookOpen,
  'scan-search': ScanSearch,
  sparkles: Sparkles,
  'shield-check': ShieldCheck,
  bot: Bot,
  'code-2': Code2,
  wallet: Wallet,
  plug: Plug,
  tag: Tag,
  'credit-card': CreditCard,
};

interface DocIconProps {
  name: PublicDocIconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

export function DocIcon({ name, size = 18, strokeWidth = 1.7, className }: DocIconProps) {
  const Icon = ICONS[name] ?? BookOpen;

  return (
    <Icon
      size={size}
      strokeWidth={strokeWidth}
      aria-hidden="true"
      className={className}
    />
  );
}

export default DocIcon;
