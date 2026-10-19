/**
 * Превью кейса wb-content-agent — «партия карточек» в работе.
 * Тёмная тема (mono-tokens DARK), три колонки 30/50/20:
 *   слева — очередь из 9 SKU со статусами,
 *   по центру — активная карточка (фото, описание, действия),
 *   справа — прогресс партии и экспорт на WB.
 *
 * Размеры в cqw — мокап целиком масштабируется и на 375px (см. chat-preview).
 */
import { CheckCircle, FileText, Image as ImageIcon, Send } from 'lucide-react';
import { DARK } from '@/components/design/previews/mono-tokens';

const OK = '#16a34a';
const WARN = '#eab308';

type SkuStatus = 'ready' | 'draft' | 'review';

interface SkuCard {
  sku: string;
  name: string;
  status: SkuStatus;
  active?: boolean;
}

const SKUS: SkuCard[] = [
  { sku: '4821', name: 'Бельё «Лофт»', status: 'ready', active: true },
  { sku: '4018', name: 'Плед «Кашемир»', status: 'draft' },
  { sku: '3390', name: 'Подушка 70×70', status: 'review' },
  { sku: '2214', name: 'Наволочки', status: 'ready' },
  { sku: '1102', name: 'Одеяло «Зима»', status: 'draft' },
  { sku: '0911', name: 'Плед детский', status: 'ready' },
  { sku: '5503', name: 'Простыня «Сатин»', status: 'ready' },
  { sku: '6610', name: 'Чехол матрас', status: 'review' },
  { sku: '7742', name: 'Покрывало «Лён»', status: 'ready' },
];

const STATUS_LABEL: Record<SkuStatus, string> = {
  ready: 'готово',
  draft: 'черновик',
  review: 'на проверке',
};

const READY_COUNT = SKUS.filter((s) => s.status === 'ready').length;

function statusColor(status: SkuStatus): string {
  if (status === 'ready') return OK;
  if (status === 'review') return WARN;
  return DARK.muted;
}

export default function ContentPreview() {
  const C = DARK;
  const active = SKUS.find((s) => s.active) ?? SKUS[0];

  return (
    <div className="flex h-full w-full" style={{ background: C.bg, color: C.ink }}>
      {/* ЛЕВАЯ: очередь карточек, 30% */}
      <aside
        className="flex w-[30%] shrink-0 flex-col border-r"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-[1.6cqw] py-[1.2cqw]"
          style={{ borderColor: C.line }}
        >
          <span className="text-[1.3cqw] font-semibold">Очередь</span>
          <span className="text-[0.9cqw] tabular-nums" style={{ color: C.faint }}>
            {READY_COUNT} из {SKUS.length}
          </span>
        </div>
        <div className="shrink-0 border-b px-[1.6cqw] py-[0.85cqw]" style={{ borderColor: C.line }}>
          <div className="h-[0.55cqw] overflow-hidden rounded-full" style={{ background: C.soft }}>
            <div
              className="h-full rounded-full"
              style={{ width: `${(READY_COUNT / SKUS.length) * 100}%`, background: OK }}
            />
          </div>
        </div>
        <ul className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {SKUS.map((item) => {
            const color = statusColor(item.status);
            return (
              <li
                key={item.sku}
                className="flex min-h-0 flex-1 cursor-pointer select-none items-center gap-[0.8cqw] border-b px-[1.6cqw]"
                style={{ borderColor: C.lineSoft, background: item.active ? C.bg : undefined }}
              >
                <span
                  className="flex h-[2.2cqw] w-[2.2cqw] shrink-0 items-center justify-center rounded-[0.55cqw]"
                  style={{
                    background: item.active ? C.ink : C.soft,
                    color: item.active ? C.bg : C.muted,
                  }}
                  aria-hidden
                >
                  <ImageIcon size="1.15cqw" strokeWidth={1.6} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[1.1cqw] font-medium">{item.name}</span>
                  <span className="block truncate font-mono text-[0.85cqw]" style={{ color: C.faint }}>
                    SKU-{item.sku}
                  </span>
                </span>
                <span
                  className="shrink-0 rounded-full px-[0.7cqw] py-[0.18cqw] text-[0.8cqw] font-semibold"
                  style={{ background: `${color}22`, color }}
                >
                  {STATUS_LABEL[item.status]}
                </span>
              </li>
            );
          })}
        </ul>
      </aside>
      {/* ЦЕНТР: активная карточка, 50% */}
      <main className="flex min-w-0 flex-1 flex-col" style={{ background: C.bg }}>
        <div
          className="flex shrink-0 items-center justify-between gap-[1cqw] border-b px-[2cqw] py-[1.2cqw]"
          style={{ borderColor: C.line, background: C.panel }}
        >
          <span className="min-w-0">
            <span className="block truncate text-[1.35cqw] font-semibold">{active.name}</span>
            <span className="block truncate text-[1cqw]" style={{ color: C.muted }}>
              SKU-{active.sku} · 5 слайдов · 100% хлопок
            </span>
          </span>
          <span
            className="flex shrink-0 items-center gap-[0.4cqw] rounded-full px-[0.9cqw] py-[0.3cqw] text-[0.95cqw] font-semibold"
            style={{ background: 'rgba(22,163,74,0.14)', color: OK }}
          >
            <CheckCircle size="1.1cqw" strokeWidth={2} aria-hidden />
            готово
          </span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-[2cqw] py-[1.2cqw]">
          <div
            className="flex min-h-0 flex-[1.4] items-center justify-center rounded-[1.1cqw] border"
            style={{ borderColor: C.line, background: C.panel }}
          >
            <span className="flex flex-col items-center gap-[0.6cqw]" style={{ color: C.faint }}>
              <ImageIcon size="3.4cqw" strokeWidth={1.4} aria-hidden />
              <span className="text-[1cqw]">слайд 1 из 5</span>
            </span>
          </div>
          <div className="mt-[0.9cqw] flex shrink-0 gap-[0.4cqw]">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="h-[3.2cqw] flex-1 rounded-[0.5cqw] border"
                style={{ borderColor: i === 0 ? C.ink : C.line, background: i === 0 ? C.soft : C.panel }}
                aria-hidden
              />
            ))}
          </div>
          <p className="mt-[0.9cqw] shrink-0 text-[1.1cqw] leading-[1.45]" style={{ color: C.muted }}>
            Комплект постельного белья «Лофт». Сатин, евро, нейтральный тон по гайду бренда.
            Состав и размеры сверяются со спецификацией — без выдуманных фактов.
          </p>
        </div>
        <div
          className="flex shrink-0 items-center gap-[0.7cqw] border-t px-[2cqw] py-[1.1cqw]"
          style={{ borderColor: C.line, background: C.panel }}
        >
          <span
            className="flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-[0.5cqw] rounded-[1.1cqw] px-[1.4cqw] py-[0.85cqw] text-[1.15cqw] font-semibold transition-opacity hover:opacity-85"
            style={{ background: C.ink, color: C.bg }}
          >
            <Send size="1.2cqw" strokeWidth={1.6} aria-hidden />
            Опубликовать
          </span>
          <span
            className="flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-[0.5cqw] rounded-[1.1cqw] border px-[1.4cqw] py-[0.85cqw] text-[1.15cqw] font-semibold transition-opacity hover:opacity-80"
            style={{ borderColor: C.line, color: C.ink }}
          >
            <FileText size="1.2cqw" strokeWidth={1.6} aria-hidden />
            В черновик
          </span>
        </div>
      </main>
      {/* ПРАВАЯ: статус партии, 20% */}
      <aside
        className="flex w-[20%] shrink-0 flex-col border-l"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div
          className="flex shrink-0 items-center border-b px-[1.4cqw] py-[1.2cqw]"
          style={{ borderColor: C.line }}
        >
          <span className="text-[1.25cqw] font-semibold">Статус</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-[1.1cqw] overflow-hidden px-[1.4cqw] py-[1.1cqw]">
          <div
            className="rounded-[1cqw] border px-[1.1cqw] py-[1cqw]"
            style={{ borderColor: C.line, background: C.bg }}
          >
            <div className="text-[0.85cqw] uppercase tracking-[0.1em]" style={{ color: C.faint }}>
              Готово
            </div>
            <div className="mt-[0.2cqw] flex items-baseline gap-[0.4cqw]">
              <span className="text-[2.8cqw] font-bold leading-none tabular-nums tracking-[-0.05em]">
                {READY_COUNT}
              </span>
              <span className="text-[0.95cqw]" style={{ color: C.muted }}>
                из {SKUS.length}
              </span>
            </div>
          </div>
          <ul>
            {(
              [
                ['готово', READY_COUNT, OK],
                ['черновик', SKUS.filter((s) => s.status === 'draft').length, C.muted],
                ['на проверке', SKUS.filter((s) => s.status === 'review').length, WARN],
              ] as const
            ).map(([label, value, color], i, arr) => (
              <li
                key={label}
                className={`flex items-baseline justify-between gap-[0.6cqw] px-[0.3cqw] py-[0.65cqw] ${
                  i < arr.length - 1 ? 'border-b' : ''
                }`}
                style={{ borderColor: C.lineSoft }}
              >
                <span className="text-[1cqw]" style={{ color }}>
                  {label}
                </span>
                <span className="text-[1.1cqw] font-semibold tabular-nums">{value}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex shrink-0 flex-col gap-[0.55cqw] px-[1.4cqw] pb-[1.4cqw]">
          <span
            className="flex w-full cursor-pointer items-center justify-center rounded-[1.1cqw] px-[1cqw] py-[0.85cqw] text-center text-[1.05cqw] font-semibold transition-opacity hover:opacity-85"
            style={{ background: C.ink, color: C.bg }}
          >
            Экспорт в WB
          </span>
          <span
            className="flex w-full cursor-pointer items-center justify-center rounded-[1.1cqw] border px-[1cqw] py-[0.75cqw] text-center text-[1cqw] font-semibold transition-opacity hover:opacity-80"
            style={{ borderColor: C.line, color: C.ink }}
          >
            Добавить в очередь
          </span>
        </div>
      </aside>
    </div>
  );
}
