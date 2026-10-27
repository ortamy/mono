/**
 * График обращений за неделю в дашборде поддержки — статичный mock без chart-библиотек.
 *
 * Recharts удалён из проекта (конфликт React.createContext в Next 16 + Turbopack),
 * а пустая заглушка «график недоступен» в hi-fi макете выглядит как баг. Поэтому
 * график собран на CSS-столбиках: семь колонок Пн–Вс, высоты — доля от пикового
 * дня. Данные согласованы с остальными цифрами экрана: 248 диалогов за неделю,
 * 44 в пиковую субботу, 74% без оператора.
 *
 * Высота области графика не фиксирована в px: карточка тянется по высоте колонки
 * (grid items-stretch), а плот занимает остаток через flex-1 — поэтому график
 * масштабируется вместе с макетом (cqw) и не оставляет пустоты.
 */
'use client';

import { AGENT_MONO, AGENT_THEME, AgentBadge, AgentCard } from '@/components/design/agent-ui';

const MONO = AGENT_MONO;

/** Обращения по дням недели: [день, диалогов]. Сумма — 248. */
const WEEK: [string, number][] = [
  ['пн', 28],
  ['вт', 34],
  ['ср', 31],
  ['чт', 41],
  ['пт', 38],
  ['сб', 44],
  ['вс', 32],
];

/** Пиковый день — по нему считается высота столбиков. */
const PEAK = Math.max(...WEEK.map(([, value]) => value));

/** Максимальная высота столбика, % от площади графика: остаток — воздух под подписи. */
const BAR_SCALE = 86;

export function QualityChart() {
  return (
    <AgentCard className="flex h-full min-h-0 flex-col gap-[0.6cqw] overflow-hidden">
      <div className="flex shrink-0 items-baseline justify-between gap-[0.6cqw]">
        <span
          className="truncate"
          style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}
        >
          Обращения · неделя
        </span>
        <span className="shrink-0 tabular-nums" style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.ink }}>
          248 диалогов
        </span>
      </div>

      {/* Плот: семь столбиков, подпись значения над каждым, hairline-базовая линия. */}
      <div
        className="flex min-h-0 w-full flex-1 items-end justify-between gap-[0.8cqw] border-b"
        style={{ borderColor: AGENT_THEME.hairline }}
        role="img"
        aria-label="Обращения по дням за неделю: от 28 до 44 диалогов, пик в субботу"
      >
        {WEEK.map(([day, value]) => (
          <div key={day} className="flex h-full min-w-0 flex-1 items-end justify-center">
            {/* Высота в % от площади графика: flex-колонка даёт определённую высоту. */}
            <div className="relative w-[62%]" style={{ height: `${(value / PEAK) * BAR_SCALE}%` }}>
              <span
                className="absolute inset-x-0 -top-[1.15cqw] text-center tabular-nums"
                style={{ fontFamily: MONO, fontSize: '0.8cqw', color: AGENT_THEME.slate }}
                aria-hidden
              >
                {value}
              </span>
              <span
                className="block h-full w-full rounded-t-[0.15cqw]"
                style={{ background: AGENT_THEME.ink }}
                aria-hidden
              />
            </div>
          </div>
        ))}
      </div>

      {/* Подписи дней — та же сетка, что у столбиков. */}
      <div className="flex shrink-0 items-center gap-[1cqw]">
        {WEEK.map(([day]) => (
          <span
            key={day}
            className="min-w-0 flex-1 text-center uppercase"
            style={{ fontFamily: MONO, fontSize: '0.8cqw', letterSpacing: '0.04em', color: AGENT_THEME.slate }}
          >
            {day}
          </span>
        ))}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-[0.6cqw]">
        <AgentBadge variant="success">+18% к прошлой неделе</AgentBadge>
        <AgentBadge variant="soft">74% без оператора</AgentBadge>
      </div>
    </AgentCard>
  );
}
