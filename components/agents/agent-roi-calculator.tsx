'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, Calculator } from 'lucide-react';
import type { AgentsLang } from '@/lib/locale';

/** Стоимость проекта «под ключ» для расчёта окупаемости. */
const PROJECT_COST = 150000;
/** Доля диалогов без человека по умолчанию — это допущение, а не обещание. */
const DEFAULT_AUTO_PCT = 74;


const COPY: Record<AgentsLang, {
  title: string;
  lead: string;
  requests: string;
  minutes: string;
  rate: string;
  assumption: string;
  assumptionHint: string;
  basedOn: string;
  losing: string;
  save: string;
  payback: string;
  note: string;
  cta: string;
  perMonth: string;
  lessThanMonth: string;
  months: string;
}> = {
  ru: {
    title: 'Сколько вы теряете на рутине?',
    lead: 'Посчитайте за 20 секунд. Долю диалогов без человека задаёте сами — это допущение, а не обещание агента.',
    requests: 'Обращений в месяц',
    minutes: 'Среднее время на ответ, мин (5–30)',
    rate: 'Ставка оператора, ₽/час (500–3 000)',
    assumption: 'Доля диалогов без человека',
    assumptionHint: 'Допущение для расчёта: 40–90%.',
    basedOn: 'На основе ваших данных и допущения:',
    losing: 'Вы теряете',
    save: 'С агентом сэкономите',
    payback: 'Окупаемость проекта',
    note: 'Расчёт ориентировочный: доля диалогов без человека — ваше допущение, проект — 150 000 ₽. Точную цифру фиксируем после диагностики.',
    cta: 'Получить расчёт',
    perMonth: '/мес',
    lessThanMonth: 'меньше месяца',
    months: 'мес.',
  },
  en: {
    title: 'How much does routine cost you?',
    lead: 'A 20-second estimate. You set the share of conversations handled without a human — it is an assumption, not a promise.',
    requests: 'Requests per month',
    minutes: 'Average time to reply, min (5–30)',
    rate: 'Operator rate, ₽/hour (500–3,000)',
    assumption: 'Share of conversations without a human',
    assumptionHint: 'Assumption for the calculation: 40–90%.',
    basedOn: 'Based on your numbers and the assumption:',
    losing: 'You lose',
    save: 'You save with an agent',
    payback: 'Project payback',
    note: 'Ballpark only: the share without a human is your assumption, the project is 150,000 ₽. We lock the exact figure after a diagnostic.',
    cta: 'Get quote',
    perMonth: '/mo',
    lessThanMonth: 'less than a month',
    months: 'mo.',
  },
};

function formatRub(value: number, lang: AgentsLang): string {
  const locale = lang === 'en' ? 'en-US' : 'ru-RU';
  return `${Math.round(value).toLocaleString(locale)} ₽`;
}

function formatPayback(months: number, lang: AgentsLang): string {
  const copy = COPY[lang];
  if (!Number.isFinite(months) || months <= 0) return '—';
  if (months < 1) return copy.lessThanMonth;
  const formatted = lang === 'en' ? months.toFixed(1) : months.toFixed(1).replace('.', ',');
  return `${formatted} ${copy.months}`;
}

export default function AgentRoiCalculator({ lang = 'ru' }: { lang?: AgentsLang }) {
  const copy = COPY[lang];
  const [requests, setRequests] = useState(800);
  const [minutes, setMinutes] = useState(12);
  const [rate, setRate] = useState(800);
  const [autoPct, setAutoPct] = useState(DEFAULT_AUTO_PCT);

  const { loss, savings, payback } = useMemo(() => {
    const r = Math.min(5000, Math.max(100, requests || 0));
    const m = Math.min(30, Math.max(5, minutes || 0));
    const h = Math.min(3000, Math.max(500, rate || 0));
    const computedLoss = r * (m / 60) * h;
    const computedSavings = computedLoss * (autoPct / 100);
    return { loss: computedLoss, savings: computedSavings, payback: computedSavings > 0 ? PROJECT_COST / computedSavings : NaN };
  }, [requests, minutes, rate, autoPct]);

  const numberLocale = lang === 'en' ? 'en-US' : 'ru-RU';

  return (
    <section id="roi" aria-labelledby="roi-title" className="d-surface scroll-mt-20 border-b border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
          <Calculator size={19} strokeWidth={1.6} />
        </span>
        <h2 id="roi-title" className="mt-4 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          {copy.title}
        </h2>
        <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] d-muted">
          {copy.lead}
        </p>
        <div className="mt-8 grid gap-5 sm:mt-10 lg:grid-cols-2">
          <div className="d-card space-y-4 p-6 sm:p-7">
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="roi-requests" className="d-label text-sm font-medium">{copy.requests}</label>
                <span className="text-[15px] font-bold tabular-nums text-[var(--d-ink)]" aria-live="polite">
                  {requests.toLocaleString(numberLocale)}
                </span>
              </div>
              <input id="roi-requests" type="range" min={100} max={5000} step={50} value={requests} onChange={(e) => setRequests(Number(e.target.value))} className="mt-3 h-12 w-full" />
              <div className="mt-1 flex justify-between text-[12px] d-faint tabular-nums"><span>100</span>{lang === 'en' ? <span>5,000</span> : <span>5 000</span>}</div>
            </div>
            <div>
              <label htmlFor="roi-minutes" className="d-label text-sm font-medium">{copy.minutes}</label>
              <input id="roi-minutes" type="number" min={5} max={30} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="d-input h-12 w-full py-4 text-base" />
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="roi-auto" className="d-label text-sm font-medium">{copy.assumption}</label>
                <span className="text-[15px] font-bold tabular-nums text-[var(--d-ink)]" aria-live="polite">{autoPct}%</span>
              </div>
              <input id="roi-auto" type="range" min={40} max={90} step={1} value={autoPct} onChange={(e) => setAutoPct(Number(e.target.value))} className="mt-3 h-12 w-full" />
              <div className="mt-1 flex justify-between text-[12px] d-faint tabular-nums"><span>40%</span><span>90%</span></div>
              <p className="mt-1 text-[12px] d-faint">{copy.assumptionHint}</p>
            </div>
            <div>
              <label htmlFor="roi-rate" className="d-label text-sm font-medium">{copy.rate}</label>
              <input id="roi-rate" type="number" min={500} max={3000} step={50} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="d-input h-12 w-full py-4 text-base" />
            </div>
          </div>
          <div className="d-card flex flex-col p-6 sm:p-7" aria-live="polite">
            <p className="text-sm font-medium text-[var(--d-ink)]">{copy.basedOn}</p>
            <dl className="mt-4 space-y-4">
              <div className="border-b border-[var(--d-line)] pb-4">
                <dt className="text-[11px] uppercase tracking-[0.06em] d-faint">{copy.losing}</dt>
                <dd className="mt-1 text-3xl font-bold tabular-nums text-[var(--d-ink)] sm:text-4xl">{formatRub(loss, lang)}{copy.perMonth}</dd>
              </div>
              <div className="border-b border-[var(--d-line)] pb-4">
                <dt className="text-[11px] uppercase tracking-[0.06em] d-faint">{copy.save}</dt>
                <dd className="mt-1 text-3xl font-bold tabular-nums text-[var(--d-ink)] sm:text-4xl">{formatRub(savings, lang)}{copy.perMonth}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.06em] d-faint">{copy.payback}</dt>
                <dd className="mt-1 text-3xl font-bold tabular-nums text-[var(--d-ink)] sm:text-4xl">{formatPayback(payback, lang)}</dd>
              </div>
            </dl>
            <p className="mt-4 text-[12px] leading-[1.55] d-faint">{copy.note}</p>
            <a href="#contact" className="d-btn d-btn-primary mt-6 h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold">{copy.cta} <ArrowRight size={16} strokeWidth={1.5} aria-hidden /></a>
          </div>
        </div>
      </div>
    </section>
  );
}
