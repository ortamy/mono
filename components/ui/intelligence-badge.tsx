import type { IntelligenceLevel } from '@/lib/accounts/types';
import { cn } from '@/lib/utils';
import { Badge } from './badge';

/**
 * Бейдж уровня интеллекта агентов: Standard / Mindful / Super Smart.
 *
 * Три уровня — три разных цвета, а не три оттенка серого: администратор должен
 * отличать глубину анализа на беглом взгляде по сетке карточек. Standard остаётся
 * приглушённым (это база, её не продают), Mindful — циановый, Super Smart —
 * фиолетовый: те же токены, что у «умных» состояний в остальном Agent OS.
 *
 * Подписи — продуктовые имена, а не перевод: Standard/Mindful/Super Smart
 * совпадают в RU, EN и KA-интерфейсе, поэтому словарь здесь не нужен и не
 * разъедется с промптом, где эти же имена видит модель.
 *
 * Геометрия — из общего `<Badge>` (`components/ui/badge.tsx`): в таблице
 * клиентов этот бейдж стоит в одной строке с бейджем тарифа и бейджем статуса,
 * поэтому все три обязаны иметь один рост. `size="sm"` (24 px) — табличный,
 * `size="xs"` (20 px) — мета-строка карточки.
 *
 * `muted` — уровень действует по умолчанию для сегмента, а не выдан админом
 * явно: цвет снимается, чтобы колонка «Уровень» не кричала цветом там, где
 * ничего не настраивали, и подсвечивала только исключения.
 *
 * Компонент изоморфный: без хуков, без `'use client'`, без словарей. Его читают
 * и админка (карточка роли), и кабинет клиента (уровень аккаунта).
 */

interface LevelMeta {
  label: string;
  /** Рамка, фон и цвет текста — только токены `agentos.*`. */
  className: string;
  dot: string;
}

const LEVELS: Record<IntelligenceLevel, LevelMeta> = {
  standard: {
    label: 'Standard',
    className: 'border-agentos-line bg-agentos-bg text-agentos-muted',
    dot: 'bg-agentos-faint',
  },
  mindful: {
    label: 'Mindful',
    className:
      'border-agentos-level-mindful-line bg-agentos-level-mindful-soft text-agentos-level-mindful',
    dot: 'bg-agentos-level-mindful',
  },
  'super-smart': {
    label: 'Super Smart',
    className:
      'border-agentos-level-smart-line bg-agentos-level-smart-soft text-agentos-level-smart',
    dot: 'bg-agentos-level-smart',
  },
};

/** Подпись уровня для `aria-label`, title и текстовых отчётов. */
export function intelligenceLabel(level: IntelligenceLevel): string {
  return LEVELS[level].label;
}

export function IntelligenceBadge({
  level,
  size = 'sm',
  withDot = true,
  muted = false,
  title,
  className,
}: {
  level: IntelligenceLevel;
  /** `xs` — строка метаданных в карточке (20 px), `sm` — шапка паспорта и таблица (24 px). */
  size?: 'xs' | 'sm';
  withDot?: boolean;
  /** Уровень выведен из сегмента, а не задан явно: цвет снимается. */
  muted?: boolean;
  title?: string;
  className?: string;
}) {
  const meta = LEVELS[level];

  return (
    <Badge
      size={size === 'xs' ? 'sm' : 'md'}
      dot={withDot}
      dotClassName={muted ? 'bg-agentos-faint' : meta.dot}
      title={title ?? meta.label}
      truncate
      className={cn(meta.className, muted && 'border-agentos-line bg-agentos-bg text-agentos-muted', className)}
      data-intelligence-level={level}
    >
      {meta.label}
    </Badge>
  );
}

export default IntelligenceBadge;
