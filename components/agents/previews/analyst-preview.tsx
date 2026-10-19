/**
 * Превью кейса marketplace-analyst — интерактивный «Аналитик» с ответами
 * цифрами. Светлая тема (mono-tokens LIGHT), три колонки 25/50/25:
 *   слева — список запросов, по центру — чат с KPI-блоком и мини-графиком,
 *   справа — источники данных и выгрузка отчёта.
 *
 * Размеры в cqw — мокап целиком масштабируется и на 375px (см. chat-preview).
 * Анимация печатающего агента — те же motion-safe-точки, что в
 * support-chat-preview. Цвета инлайновые: превью — «скриншот» чужого продукта.
 */
import type { LucideIcon } from 'lucide-react';
import {
  BarChart3,
  Bot,
  Check,
  Download,
  Package,
  Paperclip,
  Send,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { LIGHT } from '@/components/design/previews/mono-tokens';

/** Зелёный «успех» — токен agentos.up (#16A34A). */
const OK = '#16a34a';

interface Query {
  icon: LucideIcon;
  title: string;
  last: string;
  time: string;
  active?: boolean;
  badge?: string;
}

const QUERIES: Query[] = [
  {
    icon: BarChart3,
    title: 'Выручка за неделю',
    last: '4,1 млн ₽ за вчера по WB',
    time: '09:14',
    active: true,
    badge: '2',
  },
  {
    icon: TrendingUp,
    title: 'Топ товаров',
    last: 'Топ-5 по выручке готов',
    time: '09:02',
  },
  {
    icon: Package,
    title: 'Остатки на складе',
    last: '14 SKU ниже 10 шт.',
    time: 'вчера',
  },
  {
    icon: ShoppingCart,
    title: 'Заказы по кабинетам',
    last: 'WB 8 240 · Ozon 3 120',
    time: 'вчера',
  },
];

/** Высоты столбиков мини-графика, % от максимума. */
const BARS = [58, 46, 68, 52, 82, 64, 94];
const DAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

const SOURCES = [
  { name: 'WB API', meta: 'кабинет 1 · синхро 07:15' },
  { name: 'Ozon API', meta: 'кабинет 2 · синхро 07:15' },
  { name: 'PostgreSQL', meta: 'Text-to-SQL · 07:15' },
];

export default function AnalystPreview() {
  const C = LIGHT;
  return (
    <div className="flex h-full w-full" style={{ background: C.bg, color: C.ink }}>
      {/* ЛЕВАЯ: список запросов, 25% */}
      <aside
        className="flex w-[25%] shrink-0 flex-col border-r"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-[2cqw] py-[1.4cqw]"
          style={{ borderColor: C.line }}
        >
          <span className="text-[1.35cqw] font-semibold">Запросы</span>
          <span className="text-[0.9cqw]" style={{ color: C.faint }}>
            4
          </span>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          {QUERIES.map((q) => (
            <div
              key={q.title}
              className={`flex cursor-pointer select-none items-center gap-[1cqw] px-[2cqw] py-[1.35cqw] transition-colors ${
                q.active ? '' : 'hover:bg-[#EFEFED]'
              }`}
              style={q.active ? { background: C.bg } : undefined}
            >
              <span
                className="flex h-[2.4cqw] w-[2.4cqw] shrink-0 items-center justify-center rounded-[0.7cqw]"
                style={
                  q.active
                    ? { background: C.ink, color: C.bg }
                    : { background: C.soft, color: C.muted }
                }
                aria-hidden
              >
                <q.icon size="1.3cqw" strokeWidth={1.6} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-[0.5cqw]">
                  <span className="truncate text-[1.2cqw] font-semibold">{q.title}</span>
                  {q.badge ? (
                    <span
                      className="flex h-[1.3cqw] min-w-[1.3cqw] shrink-0 items-center justify-center rounded-full px-[0.3cqw] text-[8px] font-bold"
                      style={{ background: C.ink, color: C.bg }}
                      aria-label="новые ответы"
                    >
                      {q.badge}
                    </span>
                  ) : null}
                </span>
                <span className="block truncate text-[1.05cqw]" style={{ color: C.muted }}>
                  {q.last}
                </span>
              </span>
              <span className="shrink-0 text-[0.9cqw]" style={{ color: C.faint }}>
                {q.time}
              </span>
            </div>
          ))}
        </div>
      </aside>
      {/* ЦЕНТРАЛЬНАЯ: чат с агентом, 50% */}
      <main className="flex min-w-0 flex-1 flex-col" style={{ background: C.bg }}>
        <div
          className="flex shrink-0 items-center justify-between gap-[1.2cqw] border-b px-[2.2cqw] py-[1.3cqw]"
          style={{ borderColor: C.line, background: C.panel }}
        >
          <div className="flex items-center gap-[1cqw]">
            <span
              className="flex h-[2.6cqw] w-[2.6cqw] items-center justify-center rounded-full"
              style={{ background: C.ink, color: C.bg }}
              aria-hidden
            >
              <Bot size="1.3cqw" strokeWidth={1.5} />
            </span>
            <span className="min-w-0">
              <span className="block text-[1.4cqw] font-semibold">Аналитик · маркетплейсы</span>
              <span className="block text-[1.05cqw]" style={{ color: C.muted }}>
                WB · Ozon · ответ за минуту
              </span>
            </span>
          </div>
          <span className="flex shrink-0 items-center gap-[0.5cqw] text-[1.05cqw]" style={{ color: C.muted }}>
            <span className="h-[0.8cqw] w-[0.8cqw] rounded-full" style={{ background: OK }} aria-hidden />
            онлайн
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-[1cqw] overflow-hidden px-[2.2cqw] py-[1.4cqw]">
          {/* Вопрос */}
          <div className="self-start max-w-[84%]">
            <div
              className="rounded-[1.1cqw] border px-[1.3cqw] py-[0.6cqw] text-[1.15cqw] leading-[1.4]"
              style={{ borderColor: C.line, background: C.soft }}
            >
              <span className="inline-flex items-baseline gap-[0.9cqw]">
                <span>Какая выручка за вчера по WB?</span>
                <span className="text-[0.85cqw]" style={{ color: C.faint }}>
                  09:14
                </span>
              </span>
            </div>
          </div>

          {/* Ответ агента: текст + интерактивный блок с цифрами и графиком */}
          <div className="self-end max-w-[92%]">
            <div
              className="rounded-[1.1cqw] px-[1.3cqw] py-[0.6cqw] text-[1.15cqw] leading-[1.4]"
              style={{ background: C.ink, color: C.bg }}
            >
              <span className="inline-flex items-baseline gap-[0.9cqw]">
                <span>Считаю по данным WB за вчера:</span>
                <span className="text-[0.85cqw]" style={{ color: C.faint }}>
                  09:14
                </span>
              </span>

              <div
                className="mt-[0.8cqw] w-full rounded-[1cqw] border px-[1.3cqw] py-[1cqw]"
                style={{ borderColor: C.lineSoft, background: C.bg, color: C.ink }}
              >
                {/* KPI */}
                <div className="flex gap-[1.4cqw]">
                  <div className="min-w-0 flex-1">
                    <div className="text-[0.85cqw]" style={{ color: C.muted }}>
                      Выручка
                    </div>
                    <div className="flex items-baseline gap-[0.5cqw]">
                      <span className="text-[1.7cqw] font-bold tabular-nums tracking-[-0.04em]">4,1 млн ₽</span>
                      <span className="text-[0.85cqw] tabular-nums" style={{ color: OK }}>
                        +9%
                      </span>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[0.85cqw]" style={{ color: C.muted }}>
                      Заказы
                    </div>
                    <div className="flex items-baseline gap-[0.5cqw]">
                      <span className="text-[1.7cqw] font-bold tabular-nums tracking-[-0.04em]">8 240</span>
                      <span className="text-[0.85cqw] tabular-nums" style={{ color: OK }}>
                        +6%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Мини-график: CSS-столбики за 7 дней */}
                <div
                  className="mt-[1cqw] flex items-end gap-[0.55cqw] border-t pt-[0.9cqw]"
                  style={{ borderColor: C.lineSoft, height: '9.4cqw' }}
                >
                  {BARS.map((h, i) => (
                    <div
                      key={DAYS[i]}
                      title={`${DAYS[i]}: ${h}%`}
                      className="flex-1 cursor-pointer rounded-t-[0.35cqw] transition-opacity hover:opacity-70"
                      style={{
                        height: `${h}%`,
                        background: i === BARS.length - 1 ? C.ink : C.muted,
                      }}
                    />
                  ))}
                </div>
                <div className="mt-[0.45cqw] flex gap-[0.55cqw]">
                  {DAYS.map((d) => (
                    <span key={d} className="flex-1 text-center text-[0.75cqw]" style={{ color: C.faint }}>
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Эффект печатающего агента — как в support-chat-preview */}
          <div className="flex items-center gap-[0.6cqw] pl-[0.4cqw]">
            <span className="text-[0.95cqw]" style={{ color: C.muted }}>
              Аналитик печатает
            </span>
            <span className="flex items-end gap-[0.15cqw]">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-[0.4cqw] w-[0.4cqw] rounded-full motion-safe:animate-pulse"
                  style={{ background: C.muted, animationDelay: `${i * 0.18}s` }}
                  aria-hidden
                />
              ))}
            </span>
          </div>
        </div>
        <div
          className="flex shrink-0 items-center gap-[0.9cqw] border-t px-[2.2cqw] py-[1.2cqw]"
          style={{ borderColor: C.line, background: C.panel }}
        >
          <Paperclip size="1.5cqw" strokeWidth={1.5} style={{ color: C.muted }} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[1.15cqw]" style={{ color: C.faint }}>
            Спросить о данных…
          </span>
          <span
            className="flex shrink-0 items-center gap-[0.5cqw] rounded-[1.2cqw] px-[1.5cqw] py-[0.8cqw] text-[1.1cqw] font-semibold"
            style={{ background: C.ink, color: C.bg }}
          >
            <Send size="1.2cqw" strokeWidth={1.5} aria-hidden />
            Отправить
          </span>
        </div>
      </main>
      {/* ПРАВАЯ: источники данных, 25% */}
      <aside
        className="flex w-[25%] shrink-0 flex-col border-l"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-[2cqw] py-[1.4cqw]"
          style={{ borderColor: C.line }}
        >
          <span className="text-[1.35cqw] font-semibold">Источники данных</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-[1.4cqw] overflow-hidden px-[2cqw] py-[1.2cqw]">
          <ul>
            {SOURCES.map((s, i) => (
              <li
                key={s.name}
                className={`flex items-center gap-[0.9cqw] px-[0.6cqw] py-[0.85cqw] ${
                  i < SOURCES.length - 1 ? 'border-b' : ''
                }`}
                style={{ borderColor: C.lineSoft }}
              >
                <span
                  className="flex h-[1.7cqw] w-[1.7cqw] shrink-0 items-center justify-center rounded-full"
                  style={{ background: 'rgba(22,163,74,0.12)' }}
                  aria-hidden
                >
                  <Check size="1.1cqw" strokeWidth={2.6} style={{ color: OK }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[1.1cqw] font-medium">{s.name}</span>
                  <span className="block truncate text-[0.9cqw]" style={{ color: C.muted }}>
                    {s.meta}
                  </span>
                </span>
                <span className="shrink-0 text-[0.9cqw]" style={{ color: OK }}>
                  активно
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[0.95cqw] leading-[1.5]" style={{ color: C.faint }}>
            Синхронизация каждый час. Ответ опирается на свежие данные — без галлюцинаций.
          </p>
        </div>
        <div className="shrink-0 px-[2cqw] pb-[1.5cqw]">
          <span
            className="flex w-full cursor-pointer items-center justify-center gap-[0.6cqw] rounded-[1.2cqw] px-[2cqw] py-[1cqw] text-[1.2cqw] font-semibold transition-opacity hover:opacity-85"
            style={{ background: C.ink, color: C.bg }}
          >
            <Download size="1.3cqw" strokeWidth={1.8} aria-hidden />
            Скачать отчёт
          </span>
          <span className="mt-[0.55cqw] block text-center text-[0.85cqw]" style={{ color: C.faint }}>
            CSV · XLSX
          </span>
        </div>
      </aside>
    </div>
  );
}
