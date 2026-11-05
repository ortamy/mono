import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Единый бейдж интерфейса: один рост, один кегль, один радиус.
 *
 * Зачем отдельный компонент, а не классы на месте. До него в админке жили
 * четыре «пилюли» с разными метриками: тариф — `px-2 py-0.5 text-[11px]`,
 * уровень — `px-1.5 py-0.5 text-[10px]`, статус — `px-2 py-0.5`, сегмент —
 * `px-1.5 py-0.5 text-[10px]`. В одной строке таблицы они прыгали по высоте
 * (16 / 18 / 20 px), из-за чего строка либо разъезжалась, либо бейдж
 * вываливался за вертикаль текста. Метрики ниже — не «стиль на вкус», а
 * контракт: бейджи в одном ряду обязаны стоять по одной линии.
 *
 * `md` (24 px) — таблицы и списки: высота бейджа входит в фиксированную
 * строку 56 px и не увеличивает её. `sm` (20 px) — карточки и плотные
 * мета-строки, где 24 px дали бы лишний воздух.
 *
 * Кегль один на оба размера — `text-meta` (11 px, нижняя граница
 * QUALITY_FLOOR §1.1). `text-xs` (12 px) сознательно не взят: «Super Smart» и
 * «Виджет выключен» в нём перестают помещаться в колонку на 1280 px.
 * `leading-none` обязателен: без него `line-height` роли (1.4) подмешивает
 * 4 px к строке, и высота бейджа перестаёт быть 24 px.
 *
 * Цвет — только токены `agentos.*` (RULES §2). `tone` задаёт семантику, а не
 * оттенок: акцент — `accent` (тёмный текст на мягкой подложке), статус —
 * `success` / `danger`. Классы мягких поверхностей пишутся слитно
 * (`bg-agentos-upSoft`, `border-agentos-downLine`): в `tailwind.config.ts` ключи
 * называются `upSoft` / `downLine`, а kebab-вариант `bg-agentos-up-soft` не
 * существует и молча не генерируется. `className` идёт последним и
 * переопределяет цвет, когда бейдж берёт палитру из общего источника
 * (ADMIN_STATUS_META).
 */

export type BadgeTone = 'neutral' | 'muted' | 'accent' | 'success' | 'danger';
export type BadgeSize = 'md' | 'sm';

const TONES: Record<BadgeTone, string> = {
  /** Обычное состояние: рамка + фон карточки. */
  neutral: 'border-agentos-line bg-agentos-bg text-agentos-graphite',
  /** Второй план: заливка `soft`, текст приглушён. Для «не задано» и демо. */
  muted: 'border-agentos-line bg-agentos-soft text-agentos-muted',
  /** Намерение / выбранный тариф: читаемый `ink` на мягкой подложке. */
  accent: 'border-agentos-line bg-agentos-soft text-agentos-ink',
  /** Статус «всё хорошо»: зелёная рамка и заливка, текст `upText`. */
  success: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  /** Статус-ошибка: красная рамка и заливка, текст `down`. */
  danger: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
};

const SIZES: Record<BadgeSize, string> = {
  md: 'h-6 gap-1.5 px-2.5',
  sm: 'h-5 gap-1 px-2',
};

const DOTS: Record<BadgeSize, string> = {
  md: 'h-1.5 w-1.5',
  sm: 'h-1 w-1',
};

export interface BadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'title' | 'children'> {
  /** Семантика цвета. По умолчанию — нейтральная рамка. */
  tone?: BadgeTone;
  /** `md` — 24 px (таблицы), `sm` — 20 px (плотные карточки). */
  size?: BadgeSize;
  /** Точка-индикатор слева. Цвет по умолчанию — `currentColor`. */
  dot?: boolean;
  /** Класс точки, когда цвет не совпадает с текстом (ADMIN_STATUS_META.dot). */
  dotClassName?: string;
  /** Полный текст для нативного тултипа — бейдж режется по ширине ячейки. */
  title?: string;
  /**
   * true — длинный текст усекается многоточием внутри колонки вместо
   * наложения на соседнюю. Полная подпись должна быть в `title`.
   */
  truncate?: boolean;
  className?: string;
  children: ReactNode;
}

export function Badge({
  tone = 'neutral',
  size = 'md',
  dot = false,
  dotClassName,
  truncate = false,
  title,
  className,
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      title={title}
      className={cn(
        // Кегль общий для обоих размеров: 11 px — нижняя граница QUALITY_FLOOR,
        // `leading-none` нужен, чтобы 24 px были ровно 24 px, а не 28.
        'inline-flex max-w-full shrink-0 items-center justify-center whitespace-nowrap rounded-full border text-meta font-medium leading-none',
        SIZES[size],
        TONES[tone],
        className,
      )}
      {...rest}
    >
      {dot && (
        <span
          className={cn('shrink-0 rounded-full', DOTS[size], dotClassName ?? 'bg-current')}
          aria-hidden="true"
        />
      )}
      {truncate ? <span className="min-w-0 truncate">{children}</span> : children}
    </span>
  );
}

export default Badge;
