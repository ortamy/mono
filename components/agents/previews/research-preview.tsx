/**
 * Превью кейса competitive-research — «живой» терминал обхода сайтов
 * конкурентов. Тёмная тема (mono-tokens DARK), три колонки 25/50/25:
 *   слева — сайты со статусами обхода, по центру — поток лога crawler'а,
 *   справа — сводка изменений и отправка дайджеста.
 *
 * Строки лога появляются по одной: sequential fade-in на локальных
 * @keyframes rp-log-in (inline <style> — глобальные css не трогаем).
 * Размеры в cqw — на 375px мокап уменьшается целиком (см. chat-preview).
 */
import { Check, Globe, Send, Terminal } from 'lucide-react';
import { DARK } from '@/components/design/previews/mono-tokens';

/** Семантические цвета лога: зелёный — изменение найдено, янтарный — внимание. */
const OK = '#16a34a';
const WARN = '#eab308';

interface Site {
  host: string;
  pages: string;
  scanning?: boolean;
}

const SITES: Site[] = [
  { host: 'stolica.ru', pages: '40 страниц' },
  { host: 'liga.ru', pages: 'обход…', scanning: true },
  { host: 'olmebel.ru', pages: 'обход…', scanning: true },
  { host: 'tb-market.ru', pages: '31 страница' },
];

type Level = 'info' | 'ok' | 'warn';

interface LogLine {
  time: string;
  level: Level;
  text: string;
}

const LOG: LogLine[] = [
  { time: '06:00:04', level: 'info', text: 'Проверка stolica.ru...' },
  { time: '06:00:09', level: 'ok', text: 'Изменение цены: −15% (диван Loft)' },
  { time: '06:00:12', level: 'info', text: 'Проверка liga.ru...' },
  { time: '06:00:15', level: 'ok', text: 'Найден новый товар: кресло «Бостон»' },
  { time: '06:00:19', level: 'info', text: 'Проверка olmebel.ru...' },
  { time: '06:00:23', level: 'warn', text: 'Акция конкурента: скидка −8% на кровати' },
  { time: '06:00:27', level: 'info', text: 'Проверка tb-market.ru...' },
  { time: '06:00:31', level: 'ok', text: 'Найдено 40 новых SKU (stolica.ru)' },
];

const BREAKDOWN: [string, string][] = [
  ['Цены', '6'],
  ['Товары', '4'],
  ['Акции', '2'],
];

const LEVEL_COLOR: Record<Level, string> = { info: '#9CA0A6', ok: OK, warn: WARN };

export default function ResearchPreview() {
  const C = DARK;
  return (
    <div className="flex h-full w-full" style={{ background: C.bg, color: C.ink }}>
      {/* Локальные keyframes: печатная машинка для строк лога. */}
      <style>
        {`@keyframes rp-log-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.rp-log-in{animation:none!important}}`}
      </style>
      {/* ЛЕВАЯ: сайты конкурентов, 25% */}
      <aside
        className="flex w-[25%] shrink-0 flex-col border-r"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-[2cqw] py-[1.4cqw]"
          style={{ borderColor: C.line }}
        >
          <span className="text-[1.35cqw] font-semibold">Конкуренты</span>
          <span className="text-[0.9cqw]" style={{ color: C.faint }}>
            12 сайтов
          </span>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          {SITES.map((s) => (
            <div
              key={s.host}
              className="flex cursor-pointer select-none items-center gap-[1cqw] border-b px-[2cqw] py-[1.4cqw] transition-colors hover:bg-[#1B1B1E]"
              style={{ borderColor: C.lineSoft }}
            >
              <Globe size="1.5cqw" strokeWidth={1.6} style={{ color: C.muted }} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[1.15cqw]">{s.host}</span>
                <span className="block truncate text-[0.9cqw]" style={{ color: C.faint }}>
                  {s.pages}
                </span>
              </span>
              {s.scanning ? (
                <span className="flex shrink-0 items-center gap-[0.45cqw] text-[0.9cqw]" style={{ color: WARN }}>
                  <span
                    className="h-[0.7cqw] w-[0.7cqw] rounded-full motion-safe:animate-pulse"
                    style={{ background: WARN }}
                    aria-hidden
                  />
                  сканируется
                </span>
              ) : (
                <span className="flex shrink-0 items-center gap-[0.45cqw] text-[0.9cqw]" style={{ color: OK }}>
                  <Check size="1cqw" strokeWidth={2.6} aria-hidden />
                  готово
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="shrink-0 px-[2cqw] py-[1.3cqw] text-[0.9cqw] leading-[1.5]" style={{ color: C.faint }}>
          Playwright · обход каждый час
        </div>
      </aside>
      {/* ЦЕНТРАЛЬНАЯ: лог событий, 50% */}
      <main className="flex min-w-0 flex-1 flex-col" style={{ background: C.bg }}>
        <div
          className="flex shrink-0 items-center justify-between gap-[1.2cqw] border-b px-[2.2cqw] py-[1.3cqw]"
          style={{ borderColor: C.line, background: C.panel }}
        >
          <div className="flex min-w-0 items-center gap-[1cqw]">
            <Terminal size="1.5cqw" strokeWidth={1.6} style={{ color: C.muted }} aria-hidden />
            <span className="min-w-0 truncate font-mono text-[1.15cqw]" style={{ color: C.muted }}>
              marketwatch — crawler · prod
            </span>
          </div>
          <span className="flex shrink-0 items-center gap-[0.5cqw] text-[1.05cqw]" style={{ color: C.muted }}>
            <span className="h-[0.8cqw] w-[0.8cqw] rounded-full" style={{ background: OK }} aria-hidden />
            каждый час
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-[0.55cqw] overflow-hidden px-[2.2cqw] py-[1.4cqw] font-mono">
          {LOG.map((row, i) => (
            <div
              key={row.time}
              className="rp-log-in flex min-w-0 items-center gap-[1cqw] rounded-[0.4cqw] px-[0.9cqw] transition-colors hover:bg-[#1B1B1E]"
              style={{
                animation: `rp-log-in 0.4s ease-out ${i * 0.15}s both`,
                background: row.level === 'warn' ? C.soft : undefined,
              }}
            >
              <span className="shrink-0 text-[1.05cqw] tabular-nums" style={{ color: C.faint }}>
                {row.time}
              </span>
              <span
                className={`shrink-0 text-[0.95cqw] ${row.level === 'info' ? '' : 'rounded-[0.3cqw] px-[0.7cqw]'}`}
                style={
                  row.level === 'info'
                    ? { color: C.faint }
                    : { color: LEVEL_COLOR[row.level], border: `1px solid ${LEVEL_COLOR[row.level]}` }
                }
              >
                {row.level}
              </span>
              <span
                className="min-w-0 flex-1 truncate text-[1.15cqw]"
                style={{ color: row.level === 'info' ? C.muted : C.ink }}
              >
                {row.text}
              </span>
            </div>
          ))}
          {/* Курсор «ждущего» терминала */}
          <div className="flex items-center gap-[0.5cqw] px-[0.9cqw] text-[1.1cqw]" style={{ color: C.faint }}>
            <span>waiting for changes</span>
            <span className="motion-safe:animate-pulse" aria-hidden>
              ▌
            </span>
          </div>
        </div>

        <div
          className="flex shrink-0 items-center justify-between border-t px-[2.2cqw] py-[1.2cqw] text-[0.95cqw]"
          style={{ borderColor: C.line, background: C.panel, color: C.muted }}
        >
          <span>0 ошибок · 2 ретрая</span>
          <span className="tabular-nums">4 сайта за 38 сек</span>
        </div>
      </main>
      {/* ПРАВАЯ: сводка, 25% */}
      <aside
        className="flex w-[25%] shrink-0 flex-col border-l"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-[2cqw] py-[1.4cqw]"
          style={{ borderColor: C.line }}
        >
          <span className="text-[1.35cqw] font-semibold">Сводка</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-[1.4cqw] overflow-hidden px-[2cqw] py-[1.2cqw]">
          <div
            className="rounded-[1cqw] border px-[1.4cqw] py-[1.2cqw]"
            style={{ borderColor: C.line, background: C.bg }}
          >
            <div className="text-[0.9cqw] uppercase tracking-[0.1em]" style={{ color: C.faint }}>
              Найдено изменений
            </div>
            <div className="mt-[0.3cqw] flex items-baseline gap-[0.7cqw]">
              <span className="text-[3.2cqw] font-bold leading-none tabular-nums tracking-[-0.05em]">12</span>
              <span className="text-[1cqw]" style={{ color: C.muted }}>
                за сегодня
              </span>
            </div>
          </div>
          <ul>
            {BREAKDOWN.map(([label, value], i) => (
              <li
                key={label}
                className={`flex items-baseline justify-between gap-[1cqw] px-[0.6cqw] py-[0.75cqw] ${
                  i < BREAKDOWN.length - 1 ? 'border-b' : ''
                }`}
                style={{ borderColor: C.lineSoft }}
              >
                <span className="text-[1.05cqw]" style={{ color: C.muted }}>
                  {label}
                </span>
                <span className="text-[1.15cqw] font-semibold tabular-nums">{value}</span>
              </li>
            ))}
          </ul>
          <p className="text-[0.95cqw] leading-[1.5]" style={{ color: C.faint }}>
            Утренний дайджест по каждому сайту приходит в 9:00.
          </p>
        </div>
        <div className="shrink-0 px-[2cqw] pb-[1.5cqw]">
          <span
            className="flex w-full cursor-pointer items-center justify-center gap-[0.6cqw] rounded-[1.2cqw] px-[2cqw] py-[1cqw] text-[1.2cqw] font-semibold transition-opacity hover:opacity-85"
            style={{ background: C.ink, color: C.bg }}
          >
            <Send size="1.3cqw" strokeWidth={1.8} aria-hidden />
            Отправить в Telegram
          </span>
          <span className="mt-[0.55cqw] block text-center text-[0.85cqw]" style={{ color: C.faint }}>
            канал #mkt-research
          </span>
        </div>
      </aside>
    </div>
  );
}
