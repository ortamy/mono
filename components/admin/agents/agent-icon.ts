import { createElement } from 'react';
import {
  BookOpen,
  Bot,
  Braces,
  Briefcase,
  Calendar,
  ClipboardCheck,
  Code2,
  Crosshair,
  Eye,
  FileCode2,
  FileSearch,
  FileText,
  Film,
  Gauge,
  Handshake,
  HeartHandshake,
  Image,
  Layers,
  LayoutGrid,
  Lightbulb,
  Link2,
  Mail,
  Megaphone,
  Moon,
  Network,
  PenTool,
  Percent,
  Phone,
  Pointer,
  Radar,
  Receipt,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Telescope,
  TrendingUp,
  UserCheck,
  Users,
  Video,
  Wallet,
  Wand2,
  type LucideIcon,
} from 'lucide-react';

/**
 * Иконка роли: одна на slug, чтобы совет читался с первого взгляда.
 *
 * Вынесена из `agents-panel.tsx`, потому что её теперь рисуют двое — карточка
 * в сетке и шапка паспорта. Копия карты разошлась бы при первой новой роли:
 * карточка получила бы иконку, а паспорт остался с `Bot`.
 *
 * Слаг — стабильный ключ: миграции меняют имя, но не slug. Для незнакомых
 * строк остаётся `Bot`: ростер пополняется миграциями без правок UI.
 */
const AGENT_ICONS: Record<string, LucideIcon> = {
  'outreach-hunter': Crosshair,
  // Краулер базы (074): радар — «сканирую выдачу и вытаскиваю контакты».
  crawler: Radar,
  'linkedin-scribe': PenTool,
  'system-doctor': Stethoscope,
  'migration-guardian': ShieldCheck,
  'revenue-guardian': TrendingUp,
  'cto-architect': Code2,
  'ceo-strategist': Briefcase,
  'marketing-strategist': Megaphone,
  'customer-success-officer': HeartHandshake,
  'meta-orchestrator': Network,
  'visual-prompt-smith': Image,
  'revenue-scout': Telescope,
  'lead-developer': FileCode2,
  // Двухфазный промпт для DSH (миграция 076): та же иконка, что на кнопке
  // отправки в модалке брифа, — «собираю промпт», а не «пишу код».
  'prompt-architect': Wand2,
  // Машиночитаемый контракт (078): фигурные скобки — «проектирую схему», а не
  // «пишу текст» и не «смотрю скриншот».
  'ax-designer': Braces,
  // Роли Phase 2 (миграция 075): иконки по смыслу роли.
  'video-creator': Video,
  'email-hunter': Mail,
  'case-study-writer': FileText,
  'invoice-collector': Receipt,
  'onboarding-specialist': UserCheck,
  'video-scripter': Film,
  'product-manager': Briefcase,
  // Клиентские роли HR-вертикали: подбор людей и поисковая видимость.
  'client-hr-hunter': Users,
  'client-aeo-auditor': Search,
  // Остальной ростер: без иконок эти роли выпадали в `Bot` и в списке агентов,
  // и в чате — теперь карта покрывает весь каталог, а не только «новые» роли.
  'night-shift': Moon,
  'seo-auditor': FileSearch,
  'link-keeper': Link2,
  'competitor-scout': Eye,
  'knowledge-keeper': BookOpen,
  operator: Settings,
  'legal-compliance': Scale,
  'sales-closer': Handshake,
  'qa-inspector': ClipboardCheck,
  'finance-controller': Wallet,
  'cro-optimizer': Percent,
  'ui-auditor': LayoutGrid,
  'ux-auditor': Pointer,
  'meta-agent': Layers,
  'security-auditor': ShieldAlert,
  'content-scheduler': Calendar,
  'client-onboarder': UserCheck,
  'support-concierge': HeartHandshake,
  'value-translator': Sparkles,
  'client-reception': Phone,
  'client-sales': Handshake,
  'client-insights': Gauge,
  // Phase 9 бэклога: «лампочка» — идея, которую валидатор проверяет до кода.
  // Роль-заглушка, но иконка нужна уже сейчас: карточка должна читаться в списке
  // заглушек, которые стоят первыми (`sortAgentsForAdmin`).
  'pet-project-validator': Lightbulb,
};

/** Иконка агента по slug; неизвестный slug (новая миграция) получает `Bot`. */
export function agentIcon(slug: string): LucideIcon {
  return AGENT_ICONS[slug] ?? Bot;
}

/**
 * Глиф роли для JSX — единственный способ рисовать иконку в разметке.
 *
 * Почему не `const Icon = agentIcon(slug)` в компоненте: правило
 * `react-hooks/static-components` считает такой компонент созданным в рендере и
 * требует постоянной идентичности. Лукавые иконки stateless, но правило этого
 * не знает. `createElement` с элементом константной карты даёт ту же иконку и
 * ту же стабильную идентичность между рендерами, не споря с линтером.
 */
export function AgentGlyph({
  slug,
  size = 16,
  strokeWidth = 1.8,
  className,
}: {
  slug: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return createElement(AGENT_ICONS[slug] ?? Bot, {
    size,
    strokeWidth,
    className,
    'aria-hidden': true,
  });
}
