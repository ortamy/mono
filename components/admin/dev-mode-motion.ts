import type { Transition } from 'framer-motion';

/**
 * Один язык движения для обеих поверхностей Developer Mode — пилюли и листа.
 *
 * Почему отдельный модуль, а не константа в каждом файле: до этого кривая
 * `[0.22, 1, 0.36, 1]` уже лежала копией в листе, а пилюле понадобилась бы
 * третья. `components/ui/motion/reveal.tsx` — канон для лендингов, но это
 * другой слой (scroll-reveal) и он не коммитился в этот срез, поэтому
 * админский лист держит свою пару значений.
 *
 * Пружины и bounce запрещены docs/ui/RULES.md §6: только tween 180–220 мс.
 * `prefers-reduced-motion` обнуляет длительность — поверхность появляется, но
 * не едет; это же правило действует и для свёрнутой пилюли.
 */

/** Та же кривая, что у `Reveal` и у листа: движение читается как одно. */
export const DEV_MODE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Лист приезжает снизу — чуть медленнее пилюли: у него больше путь. */
const SHEET_MS = 220;
/** Пилюля — компактная, 180 мс хватает. */
const PILL_MS = 180;
/** Оверлей гаснет/появляется вместе с листом, но без движения. */
const OVERLAY_MS = 180;

function tween(ms: number, reduceMotion: boolean | null): Transition {
  return reduceMotion ? { duration: 0 } : { type: 'tween', duration: ms / 1000, ease: DEV_MODE_EASE };
}

/** Вход/выход полного листа. */
export function sheetTransition(reduceMotion: boolean | null): Transition {
  return tween(SHEET_MS, reduceMotion);
}

/** Вход/выход свёрнутой пилюли. */
export function pillTransition(reduceMotion: boolean | null): Transition {
  return tween(PILL_MS, reduceMotion);
}

/** Затухание подложки. */
export function overlayTransition(reduceMotion: boolean | null): Transition {
  return { duration: reduceMotion ? 0 : OVERLAY_MS / 1000 };
}

/**
 * Сколько держится вспышка капсулы с текстом последнего шага.
 *
 * Две секунды — компромисс: строка успевает прочитаться, но не превращает HUD
 * в тикер. Новое событие внутри окна не ставит вторую вспышку, а заменяет текст
 * и перезапускает таймер (см. `dev-mode-pill.tsx`).
 */
export const DEV_MODE_FLASH_MS = 2000;
