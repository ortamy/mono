'use client';

import type { ElementType } from 'react';
import { TextMorph } from 'torph/react';

/**
 * Морф-обёртка над `torph` для текста, который реально меняется на клиенте
 * (например, при переключении языка в демо). Статичный текст сюда оборачивать
 * нельзя: компонент тянет ~11 KB gzip, а анимация запускается только при смене
 * `children`, не при монтировании.
 *
 * Правила, которые заданы не нами, а самим torph:
 *
 * - `children` — только строка. На React-элемент torph бросает исключение,
 *   поэтому тип сужен до `string`, а не `ReactNode`.
 * - Корень получает `display: inline-block` и `white-space: nowrap`. Длинные
 *   абзацы и всё, что должно переноситься по строкам, оборачивать нельзя —
 *   текст перестанет переноситься. Для блочного элемента оборачивайте
 *   `MorphText` в свой `block`-контейнер.
 * - `prefers-reduced-motion` torph уважает сам (`respectReducedMotion` по
 *   умолчанию `true`): при reduced motion он ставит текст без анимации, включая
 *   смену настройки на лету. Поэтому `useReducedMotion` и `duration={0}` здесь
 *   не нужны — и `duration` всё равно игнорируется, пока `ease` остаётся кривой.
 * - `locale` не передаём: значения приходят строками, а не числами, поэтому
 *   форматирование чисел не участвует.
 *
 * Ease — кубическая кривая, а не spring: docs/ui/RULES.md §6 запрещает
 * bounce/spring в интерфейсе.
 */
const EASE = 'cubic-bezier(0.19, 1, 0.22, 1)';

type MorphTextProps = {
  /** Новое значение текста. Строка, а не ReactNode: см. ограничения torph выше. */
  children: string;
  /** DOM-тег обёртки. По умолчанию `span`. */
  as?: ElementType;
  className?: string;
  /** CSS-кривая. Строкой, чтобы spring-конфиг нельзя было передать случайно. */
  ease?: string;
};

export default function MorphText({ children, as = 'span', className, ease = EASE }: MorphTextProps) {
  return (
    <TextMorph as={as} className={className} ease={ease} respectReducedMotion>
      {children}
    </TextMorph>
  );
}
