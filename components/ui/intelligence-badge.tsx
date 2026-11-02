import type { IntelligenceLevel } from '@/lib/accounts/types';
import { cn } from '@/lib/utils';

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
  className,
}: {
  level: IntelligenceLevel;
  /** `xs` — строка метаданных в карточке, `sm` — шапка паспорта и панель клиента. */
  size?: 'xs' | 'sm';
  withDot?: boolean;
  className?: string;
}) {
  const meta = LEVELS[level];

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border font-medium',
        size === 'xs' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]',
        meta.className,
        className,
      )}
      data-intelligence-level={level}
    >
      {withDot && (
        <span
          className={cn('shrink-0 rounded-full', size === 'xs' ? 'h-1 w-1' : 'h-1.5 w-1.5', meta.dot)}
          aria-hidden="true"
        />
      )}
      {meta.label}
    </span>
  );
}

export default IntelligenceBadge;
