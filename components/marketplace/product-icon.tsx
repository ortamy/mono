import {
  Activity,
  Boxes,
  ChartColumn,
  Cpu,
  Database,
  Globe,
  Inbox,
  LifeBuoy,
  Megaphone,
  Receipt,
  Scale,
  ScanSearch,
  ShieldCheck,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react';

/**
 * Иконка товара на витрине.
 *
 * `marketplace_products.icon` — это слаг lucide (`scan-search`, `cable`, …),
 * а не id инструмента стека. Набор намеренно совпадает с иконками
 * `TOOL_ICONS` в админском паспорте агента (`components/admin/agents/passport/
 * stack-tab.tsx`): один и тот же продукт не должен выглядеть по-разному в
 * админке и в магазине. Карту не импортируем из админки — тот файл тянет
 * клиентские панели, и витрина получила бы лишний вес.
 *
 * Неизвестный слаг не рисует «битую» иконку: падаем на иконку категории,
 * затем на нейтральный `Boxes`. Ошибка данных не должна ломать раскладку.
 *
 * Стиль: только `lucide-react`, `strokeWidth` 1.5–2, цвет — `currentColor`
 * (docs/ui/RULES.md §5).
 */

/** Слаг иконки из БД → иконка. */
const ICONS: Record<string, LucideIcon> = {
  'scan-search': ScanSearch,
  'aeo-site': ScanSearch,
  cable: Activity,
  'ax-site': Activity,
  boxes: Boxes,
  'ax-repo': Boxes,
  globe: Globe,
  'site-seo': Globe,
  inbox: Inbox,
  'leads-db': Inbox,
  users: Users,
  'tenant-leads': Users,
  'trending-up': TrendingUp,
  'tenant-metrics': TrendingUp,
  'chart-column': ChartColumn,
  'metrics-db': ChartColumn,
  cpu: Cpu,
  database: Database,
  migrations: Database,
  megaphone: Megaphone,
  'social-canon': Megaphone,
  receipt: Receipt,
  'account-ledger': Receipt,
  shield: ShieldCheck,
  'life-buoy': LifeBuoy,
  scale: Scale,
};

/** Категория → иконка, если у товара не задан `icon`. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  audit: ScanSearch,
  sales: TrendingUp,
  support: LifeBuoy,
  marketing: Megaphone,
  hr: Users,
  ops: Boxes,
  analytics: ChartColumn,
  security: ShieldCheck,
  legal: Scale,
};

export function productIcon(icon: string | null, category: string): LucideIcon {
  if (icon && ICONS[icon]) return ICONS[icon];
  return CATEGORY_ICONS[category] ?? Boxes;
}

export default function ProductIcon({
  icon,
  category,
  size = 18,
  className,
}: {
  icon: string | null;
  category: string;
  size?: number;
  className?: string;
}) {
  const Icon = productIcon(icon, category);
  return <Icon size={size} strokeWidth={1.7} aria-hidden="true" className={className} />;
}
