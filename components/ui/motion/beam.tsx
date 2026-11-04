import { cn } from '@/lib/utils';

/**
 * Медленный блик по инверсному блоку (упрощённый Border Beam / Meteors из
 * Kokonut UI и Magic UI — без canvas и без частиц).
 *
 * Только CSS: `background-image` с `background-size: 200%` и анимацией позиции.
 * `aria-hidden` и `pointer-events-none` — это декор, он не должен попадать ни в
 * дерево доступности, ни в порядок табуляции. Под `prefers-reduced-motion`
 * блик выключается целиком (`display:none` в `app/globals.css`), а не
 * застывает посередине блока.
 *
 * Использовать только на поверхностях с контрастным фоном — инверсный CTA-блок,
 * тёмная панель. На обычной карточке блик читается как царапина.
 */
export default function Beam({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('beam-sweep pointer-events-none absolute inset-0', className)} />;
}
