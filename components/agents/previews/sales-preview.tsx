/**
 * Превью кейса sales-agent-b2b: воронка лидов, диалоги и календарь демо.
 *
 * Тёмная тема (mono-tokens DARK). Три яруса в одном мокапе:
 *   верх — горизонтальная воронка (Заявка → Ответ → ICP → Демо),
 *   середина — активные диалоги с ICP-бейджами,
 *   низ — календарь демо на Пн–Пт и кнопка записи.
 *
 * Размеры в cqw, цвета инлайновые — макет не перекрашивается темой страницы.
 */
import { User } from 'lucide-react';
import { DARK } from '@/components/design/previews/mono-tokens';
import type { AgentSalesPreview } from '@/data/agent-cases';

const OK = '#16a34a';
const WARN = '#eab308';

export default function SalesPreview({ data }: { data: AgentSalesPreview }) {
  const C = DARK;

  return (
    <div
      className="flex h-full w-full min-w-0 flex-col overflow-hidden"
      style={{ background: C.bg, color: C.ink }}
    >
      {/* ВЕРХ: горизонтальная воронка */}
      <section
        className="shrink-0 border-b px-[2cqw] py-[1.3cqw]"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div className="flex items-center justify-between gap-[1cqw]">
          <span className="truncate text-[1.35cqw] font-semibold tracking-[-0.02em]">Воронка лидов</span>
          <span className="shrink-0 text-[0.95cqw]" style={{ color: C.faint }}>
            30 дней
          </span>
        </div>
        <ol className="mt-[0.85cqw] flex items-stretch gap-[0.55cqw]">
          {data.funnel.map((stage, i) => {
            const prev = data.funnel[i - 1];
            const conv = prev ? Math.round((stage.value / prev.value) * 100) : null;
            return (
              <li key={stage.label} className="flex min-w-0 flex-1 items-stretch gap-[0.55cqw]">
                <div
                  className="flex min-w-0 flex-1 flex-col justify-center rounded-[1cqw] border px-[1.1cqw] py-[0.7cqw]"
                  style={{ borderColor: C.line, background: C.bg }}
                >
                  <span className="truncate text-[0.95cqw]" style={{ color: C.muted }}>
                    {stage.label}
                  </span>
                  <span className="flex items-baseline gap-[0.5cqw]">
                    <span className="text-[2.2cqw] font-bold leading-none tabular-nums tracking-[-0.04em]">
                      {stage.value}
                    </span>
                    {conv !== null ? (
                      <span className="text-[0.95cqw] tabular-nums" style={{ color: conv >= 40 ? OK : WARN }}>
                        {conv}%
                      </span>
                    ) : (
                      <span className="text-[0.95cqw]" style={{ color: C.faint }}>
                        вход
                      </span>
                    )}
                  </span>
                </div>
                {i < data.funnel.length - 1 ? (
                  <span
                    className="flex shrink-0 items-center self-center text-[1.4cqw] leading-none"
                    style={{ color: C.faint }}
                    aria-hidden
                  >
                    →
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      {/* СЕРЕДИНА: активные диалоги */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div
          className="flex shrink-0 items-center justify-between border-b px-[2cqw] py-[1cqw]"
          style={{ borderColor: C.line }}
        >
          <span className="text-[1.25cqw] font-semibold">Диалоги в работе</span>
          <span className="text-[0.9cqw]" style={{ color: C.faint }}>
            {data.dialogues.length}
          </span>
        </div>
        <ul className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {data.dialogues.map((d) => {
            const icp = Number.parseFloat(d.icp);
            const hot = icp >= 80;
            return (
              <li
                key={d.name}
                className="flex min-h-0 flex-1 items-center gap-[1cqw] border-b px-[2cqw]"
                style={{ borderColor: C.lineSoft }}
              >
                <span
                  className="flex h-[2.5cqw] w-[2.5cqw] shrink-0 items-center justify-center rounded-full"
                  style={{ background: C.ink, color: C.bg }}
                  aria-hidden
                >
                  <User size="1.25cqw" strokeWidth={1.6} />
                </span>
                <span className="w-[8.5cqw] shrink-0 truncate text-[1.2cqw] font-semibold">{d.name}</span>
                <span
                  className="shrink-0 rounded-full px-[0.9cqw] py-[0.25cqw] text-[0.95cqw] font-semibold tabular-nums"
                  style={
                    hot
                      ? { background: 'rgba(22,163,74,0.14)', color: OK }
                      : { background: 'rgba(234,179,8,0.14)', color: WARN }
                  }
                >
                  ICP {d.icp}
                </span>
                <span className="min-w-0 flex-1 truncate text-[1.15cqw]" style={{ color: C.muted }}>
                  «{d.last}»
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* НИЗ: календарь демо + CTA */}
      <section
        className="shrink-0 border-t px-[2cqw] py-[1.2cqw]"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div className="flex items-center justify-between gap-[1cqw]">
          <span className="text-[1.2cqw] font-semibold">Демо на неделю</span>
          <span className="text-[0.9cqw]" style={{ color: C.faint }}>
            {data.demos.length} слота
          </span>
        </div>
        <div className="mt-[0.7cqw] grid grid-cols-5 gap-[0.5cqw]">
          {data.weekDays.map((day, i) => {
            const demo = data.demos.find((item) => item.time.startsWith(day));
            const has = data.demoDays[i];
            return (
              <div
                key={day}
                className="flex min-w-0 flex-col items-center rounded-[0.9cqw] border px-[0.4cqw] py-[0.55cqw]"
                style={{
                  borderColor: has ? C.ink : C.line,
                  background: has ? C.bg : 'transparent',
                }}
              >
                <span className="text-[0.95cqw]" style={{ color: C.muted }}>
                  {day}
                </span>
                <span
                  className="mt-[0.35cqw] h-[0.7cqw] w-[0.7cqw] rounded-full"
                  style={{ background: has ? OK : C.soft }}
                  aria-hidden
                />
                <span className="mt-[0.3cqw] w-full truncate text-center text-[0.85cqw] tabular-nums" style={{ color: C.faint }}>
                  {demo ? demo.time.replace(`${day} `, '') : '—'}
                </span>
                <span className="w-full truncate text-center text-[0.85cqw]" style={{ color: has ? C.ink : C.faint }}>
                  {demo ? demo.name : 'свободно'}
                </span>
              </div>
            );
          })}
        </div>
        <span
          className="mt-[0.9cqw] flex w-full cursor-pointer items-center justify-center rounded-[1.2cqw] px-[2cqw] py-[0.9cqw] text-[1.15cqw] font-semibold transition-opacity hover:opacity-85"
          style={{ background: C.ink, color: C.bg }}
        >
          Записать на демо
        </span>
      </section>
    </div>
  );
}
