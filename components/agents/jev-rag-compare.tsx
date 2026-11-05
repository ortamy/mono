/**
 * Схема «Обычный RAG vs Jev + RAG» для блока контроля галлюцинаций на /ai-agents.
 *
 * Две колонки в языке секции (d-card, --d-*): слева путь без фильтра —
 * модель отвечает на сыром поиске и может выдумать; справа Rerank + Gate
 * отсекает мусор и либо даёт точный ответ, либо передаёт оператору.
 */
import {
  CheckCircle,
  MessageCircle,
  Search,
  Shield,
  Sparkles,
  XCircle,
  type LucideIcon,
} from 'lucide-react';

/** Шаг потока: полноширинная плашка-шаг с иконкой и подписью. */
interface FlowStep {
  label: string;
  /** Иконка слева в плашке. */
  icon: LucideIcon;
  /** Выделить шаг как слой контроля качества. */
  accent?: boolean;
}

const PLAIN_STEPS: FlowStep[] = [
  { label: 'Запрос', icon: MessageCircle },
  { label: 'Векторный поиск', icon: Search },
  { label: 'LLM', icon: Sparkles },
];

const JEV_STEPS: FlowStep[] = [
  { label: 'Запрос', icon: MessageCircle },
  { label: 'Векторный поиск', icon: Search },
  { label: 'Rerank + Gate', icon: Shield, accent: true },
  { label: 'LLM', icon: Sparkles },
];

/**
 * Вертикальный таймлайн шагов: плашки на всю ширину карточки,
 * между ними — тонкая линия с точкой на конце, строго по центру плашек.
 * `accent` — колонка Jev + RAG: рамки и линии чёрные, у обычного RAG — серые.
 */
function Flow({ steps, accent = false }: { steps: FlowStep[]; accent?: boolean }) {
  const lineCls = accent ? 'bg-[var(--d-ink)]' : 'bg-[var(--d-line)]';
  const dotCls = accent ? 'bg-[var(--d-ink)]' : 'bg-[var(--d-faint)]';

  return (
    <ol className="mt-5 mb-5 flex flex-col">
      {steps.map((step, i) => {
        const Icon = step.icon;
        return (
          <li key={`${step.label}-${i}`} className="flex flex-col">
            <span
              className={`flex w-full items-center gap-2.5 rounded-lg border px-4 py-3 text-left text-[13px] leading-[1.4] ${
                step.accent
                  ? 'border-[var(--d-ink)] bg-[var(--d-soft)] font-semibold text-[var(--d-ink)]'
                  : accent
                    ? 'border-[var(--d-ink)] bg-[var(--d-card)] font-medium text-[var(--d-ink)]'
                    : 'border-[var(--d-line)] bg-[var(--d-soft)] font-medium text-[var(--d-muted)]'
              }`}
            >
              <Icon
                size={15}
                strokeWidth={1.7}
                className={step.accent ? 'shrink-0' : 'shrink-0 opacity-70'}
                aria-hidden
              />
              {step.label}
            </span>
            {i < steps.length - 1 ? (
              <span className="relative flex h-5 justify-center" aria-hidden>
                <span className={`h-full w-px ${lineCls}`} />
                <span
                  className={`absolute bottom-0 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${dotCls}`}
                />
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export default function JevRagCompare() {
  return (
    <div className="mt-8 sm:mt-10">
      <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Сравнение</p>
      <h3 className="mt-2 text-[17px] font-semibold text-[var(--d-ink)]">
        Обычный RAG vs Jev + RAG
      </h3>
      <p className="mt-2 max-w-[620px] text-[14px] leading-[1.6] d-muted">
        Разница не в модели, а в контроле качества: что попадает в ответ
        и что отсекается до клиента.
      </p>

      <div className="mt-5 grid gap-4 sm:gap-5 lg:grid-cols-2">
        <article className="d-card flex flex-col p-5 sm:p-6">
          <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Обычный RAG</p>
          <h4 className="mt-2 text-[15px] font-semibold text-[var(--d-ink)]">
            Поиск без фильтра
          </h4>
          <Flow steps={PLAIN_STEPS} />
          <p className="mt-auto flex w-full items-start gap-2.5 rounded-lg border border-[var(--d-line)] bg-[var(--d-soft)] p-4 text-[13px] leading-[1.5] d-muted">
            <XCircle size={16} strokeWidth={1.6} className="mt-0.5 shrink-0 d-faint" aria-hidden />
            <span>
              <strong className="font-semibold text-[var(--d-ink)]">Галлюцинация.</strong>{' '}
              В модель попадает всё подряд — она додумывает пробелы.
            </span>
          </p>
        </article>

        <article className="d-card flex flex-col p-5 sm:p-6">
          <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Jev + RAG</p>
          <h4 className="mt-2 text-[15px] font-semibold text-[var(--d-ink)]">
            Контроль качества перед ответом
          </h4>
          <Flow steps={JEV_STEPS} accent />
          <p className="mt-auto flex w-full items-start gap-2.5 rounded-lg border border-[var(--d-ink)] bg-[var(--d-soft)] p-4 text-[13px] leading-[1.5] text-[var(--d-ink)]">
            <CheckCircle size={16} strokeWidth={1.6} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold">Точный ответ</strong>
              {' / '}
              передача оператору. Мусор отсечён, выдумывать не из чего.
            </span>
          </p>
        </article>
      </div>
    </div>
  );
}
