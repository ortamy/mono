import { createElement } from 'react';
import {
  Bot,
  Braces,
  Briefcase,
  Code2,
  Crosshair,
  FileCode2,
  FileText,
  Film,
  HeartHandshake,
  Image,
  Lightbulb,
  Mail,
  Megaphone,
  Network,
  PenTool,
  Radar,
  Receipt,
  Search,
  ShieldCheck,
  Stethoscope,
  Telescope,
  TrendingUp,
  UserCheck,
  Users,
  Video,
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
