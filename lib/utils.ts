import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * Роли кеглей из `tailwind.config.ts` (fontSize). Список повторён здесь, потому
 * что `tailwind-merge` не знает о кастомных ключах: без регистрации `text-body`
 * попадает в группу «цвет текста», и `cn('text-body text-agentos-muted')`
 * молча выкидывает размер. Обратная сторона так же важна: после регистрации
 * `cn('text-body', 'text-[17px]')` схлопывается в последний класс, а не в два.
 *
 * Синхронизировано с `fontSize` в `tailwind.config.ts` и с таблицей ролей в
 * docs/ui/TOKENS.md §4.3. Новый ключ добавляется в оба места в одном PR.
 */
const FONT_SIZE_ROLES = [
  'meta',
  'eyebrow',
  'caption',
  'small',
  'ui',
  'body',
  'body-lg',
  'article',
  'lead',
  'lead-lg',
  'h3',
  'h3-lg',
  'metric',
  'h2',
  'h2-lg',
  'h1',
  'display',
] as const;

/**
 * Кастомные радиусы из `tailwind.config.ts` (borderRadius.agentos / control /
 * card). Та же проблема, что у ролей кеглей: `tailwind-merge` не знает эти
 * ключи и не считает `rounded-agentos` радиусом. Из-за этого
 * `cn('rounded-agentos', 'sm:rounded-lg')` оставлял оба класса, и в shadcn
 * DialogContent побеждал `sm:rounded-lg` (8px) вместо наших 10px.
 *
 * Синхронизировано с `borderRadius` в `tailwind.config.ts`.
 */
const RADIUS_KEYS = ['agentos', 'control', 'card'] as const;

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: [...FONT_SIZE_ROLES] }],
      rounded: [{ rounded: [...RADIUS_KEYS] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
