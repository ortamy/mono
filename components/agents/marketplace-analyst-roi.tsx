'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, Calculator } from 'lucide-react';

/** Стоимость проекта «под ключ» — нижняя граница вилки 70–150К (из кейса). */
const PROJECT_COST = 70000;
/** Доля экономии от автоматизации ручного анализа. */
const SAVINGS_RATE = 0.7;

function formatRub(value: number): string {
  return `${Math.round(value).toLocaleString('ru-RU')} ₽`;
}

function formatPayback(months: number): string {
  if (!Number.isFinite(months) || months <= 0) return '—';
  if (months < 1) return 'меньше месяца';
  return `${months.toFixed(1).replace('.', ',')} мес.`;
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * ROI-калькулятор кейса marketplace-analyst: сколько стоит ручной анализ
 * товаров в каталоге и за сколько окупается агент.
 */
export default function MarketplaceAnalystRoi() {
  const [items, setItems] = useState(1000);
  const [hoursPerWeek, setHoursPerWeek] = useState(10);
  const [rate, setRate] = useState(1500);

  const { loss, savings, payback } = useMemo(() => {
    const hw = clamp(hoursPerWeek, 2, 40, 10);
    const r = clamp(rate, 500, 3000, 1500);
    const computedLoss = hw * 4 * r; // 4 недели в месяц
    const computedSavings = computedLoss * SAVINGS_RATE;
    return {
      loss: computedLoss,
      savings: computedSavings,
      payback: computedSavings > 0 ? PROJECT_COST / computedSavings : NaN,
    };
  }, [hoursPerWeek, rate]);

  const pct = ((clamp(items, 100, 10000, 1000) - 100) / 9900) * 100;
  return (
    <section aria-labelledby="ma-roi-title" className="d-card mt-3 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
          <Calculator size={19} strokeWidth={1.6} />
        </span>
        <div>
          <h2 id="ma-roi-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
            Сколько вы теряете на ручной анализ?
          </h2>
          <p className="mt-0.5 text-[13px] leading-[1.55] d-muted">
            Посчитайте за 20 секунд. Агент забирает 70% рутины.
          </p>
        </div>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="ma-roi-items" className="d-label text-sm font-medium">
                Товаров в каталоге
              </label>
              <span className="text-[15px] font-bold tabular-nums text-[var(--d-ink)]" aria-live="polite">
                {clamp(items, 100, 10000, 1000).toLocaleString('ru-RU')}
              </span>
            </div>
            <input
              id="ma-roi-items"
              type="range"
              min={100}
              max={10000}
              step={100}
              value={clamp(items, 100, 10000, 1000)}
              onChange={(e) => setItems(Number(e.target.value))}
              className="calc-slider mt-3 h-12 w-full"
              style={{ background: `linear-gradient(to right, var(--d-ink) ${pct}%, var(--d-line) ${pct}%)` }}
            />
            <div className="mt-1 flex justify-between text-[12px] d-faint tabular-nums">
              <span>100</span>
              <span>10 000</span>
            </div>
          </div>
          <div>
            <label htmlFor="ma-roi-hours" className="d-label text-sm font-medium">
              Часов на ручной анализ в неделю (2–40)
            </label>
            <input
              id="ma-roi-hours"
              type="number"
              min={2}
              max={40}
              value={hoursPerWeek}
              onChange={(e) => setHoursPerWeek(Number(e.target.value))}
              className="d-input mt-2 h-12 w-full py-4 text-base"
            />
          </div>
          <div>
            <label htmlFor="ma-roi-rate" className="d-label text-sm font-medium">
              Ставка аналитика, ₽/час (500–3000)
            </label>
            <input
              id="ma-roi-rate"
              type="number"
              min={500}
              max={3000}
              step={50}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              className="d-input mt-2 h-12 w-full py-4 text-base"
            />
          </div>
        </div>
        <div className="flex flex-col rounded-lg bg-[var(--d-soft)] p-5 sm:p-6" aria-live="polite">
          <dl className="space-y-4">
            <div className="border-b border-[var(--d-line)] pb-4">
              <dt className="text-[11px] uppercase tracking-[0.06em] d-faint">Вы теряете</dt>
              <dd className="mt-1 text-[clamp(24px,3.5vw,30px)] font-bold tabular-nums text-[var(--d-ink)]">
                {formatRub(loss)}/мес
              </dd>
            </div>
            <div className="border-b border-[var(--d-line)] pb-4">
              <dt className="text-[11px] uppercase tracking-[0.06em] d-faint">С агентом сэкономите</dt>
              <dd className="mt-1 text-[clamp(24px,3.5vw,30px)] font-bold tabular-nums text-[var(--d-ink)]">
                {formatRub(savings)}/мес
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.06em] d-faint">Окупаемость</dt>
              <dd className="mt-1 text-[clamp(24px,3.5vw,30px)] font-bold tabular-nums text-[var(--d-ink)]">
                {formatPayback(payback)}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-[12px] leading-[1.55] d-faint">
            Формула: часы в неделю × 4 × ставка. Каталог — контекст масштаба, в расчёт не входит. Экономия — 70% потерь. Проект — 70 000 ₽ (вилка 70–150К). Точную цифру фиксируем после диагностики.
          </p>
          <a
            href="/agents/#contact"
            className="d-btn d-btn-primary mt-5 inline-flex h-14 min-h-[56px] w-full items-center justify-center gap-2 whitespace-nowrap px-8 py-4 text-base font-semibold"
          >
            Получить расчёт и план <ArrowRight size={16} strokeWidth={1.5} aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}