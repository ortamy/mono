/**
 * Блок «Ваша доля голоса в AI» для результата бесплатного сканера.
 *
 * Что это: ChatGPT получил пять реальных поисковых запросов клиента (их
 * генерирует модель по нише и городу из title/description сайта), ответил на
 * них, а мы посчитали, в скольких ответах назван домен клиента. «2 из 5
 * запросов (40%)» — измеренный факт, а не оценка рубрики.
 *
 * Честное пустое состояние: `visibility == null` значит «пробу не запускали»
 * (фича выключена, нет ключа или модель не ответила). Это не «0 упоминаний»,
 * поэтому пустой блок не показывает ни нулей, ни красного — только заголовок и
 * объяснение, что оценка выше собрана по техническим проверкам сайта.
 *
 * Компонент бесхуковый (кроме `useId` для aria-labelledby) и без
 * `'use client'`: его импортируют клиентские модалка, PDF-документ и PNG-карточка.
 * Поэтому же он не рисует кнопок и не решает, куда его ставить: раскладку —
 * `panel` (модалка) или `report` (документ) — задаёт потребитель.
 *
 * Стили — только токены `agentos.*`, чтобы светлая и тёмная темы работали без
 * ветвления. Текст — `AUDIT_UI[lang].visibility`, дата — `formatReportDate`.
 */

import { useId } from 'react';
import { Check, Minus, X } from 'lucide-react';

import { AUDIT_UI, type AuditLang, type AuditVisibilityCopy } from '@/data/ai-audit';
import type { AuditVisibility as AuditVisibilityData } from '@/lib/aeo-audit/types';
import { formatReportDate } from '@/lib/audit-report-format';
import { cn } from '@/lib/utils';

export interface AuditVisibilityProps {
  lang: AuditLang;
  /** Проба видимости из ответа API; `null`/`undefined` — не запускали. */
  visibility: AuditVisibilityData | null | undefined;
  /** `panel` — карточка в модалке, `report` — компактный блок в документе. */
  variant?: 'panel' | 'report';
}

/** Статус одного запроса: иконка, подпись и цвет — из одной точки. */
function queryStatus(mentioned: boolean | null, copy: AuditVisibilityCopy) {
  if (mentioned === true) {
    return {
      Icon: Check,
      label: copy.mentioned,
      iconClass: 'text-agentos-upText',
    } as const;
  }
  if (mentioned === false) {
    return {
      Icon: X,
      label: copy.notMentioned,
      iconClass: 'text-agentos-down',
    } as const;
  }
  return {
    Icon: Minus,
    label: copy.noAnswer,
    iconClass: 'text-agentos-subtle',
  } as const;
}

/** Число из API: не число или отрицательное значение — 0. */
function count(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

export default function AuditVisibility({
  lang,
  visibility,
  variant = 'panel',
}: AuditVisibilityProps) {
  const copy = AUDIT_UI[lang].visibility;
  const headingId = useId();

  const isReport = variant === 'report';
  const data = visibility;
  const asked = count(data?.asked);
  /**
   * `displayed` отделяет «проба не запускалась» от «запускалась и дала 0%»:
   * пустое состояние — это отсутствие объекта или ноль заданных вопросов.
   * Проценты считаем от `asked`, как в контракте: «2 из 5» остаётся «2 из 5»,
   * даже если два ответа упали.
   */
  const displayed = data !== null && data !== undefined && asked > 0;
  const answered = Math.min(asked, count(data?.answered));
  const mentioned = Math.min(answered, count(data?.mentioned));
  const apiPercent = data ? data.percent : null;
  const percent =
    typeof apiPercent === 'number' && Number.isFinite(apiPercent)
      ? Math.max(0, Math.min(100, Math.round(apiPercent)))
      : asked > 0
        ? Math.round((mentioned / asked) * 100)
        : null;

  const rootClass = cn(
    'border border-agentos-line bg-agentos-bg text-agentos-ink',
    isReport ? 'break-inside-avoid rounded-control px-3 py-3' : 'rounded-agentos px-3.5 py-3.5',
  );

  // Пустое состояние: ни цифр, ни прогресса, ни красного. Заголовок — обычный
  // регистр: «ДОЛЯ ГОЛОСА В AI НЕ ИЗМЕРЕНА» капсом звучало бы как приговор.
  if (!data || !displayed) {
    return (
      <section aria-labelledby={headingId} className={rootClass}>
        <h3
          id={headingId}
          className={cn('font-medium text-agentos-ink', isReport ? 'text-small' : 'text-ui')}
        >
          {copy.emptyTitle}
        </h3>
        <p className="mt-1 text-caption leading-snug text-agentos-muted">{copy.emptyHint}</p>
      </section>
    );
  }

  const measuredAt = formatReportDate(data.measuredAt, lang);
  const metaLine = data.cached ? copy.cached(measuredAt) : copy.measured(measuredAt);
  const summary = copy.summary(mentioned, asked, percent ?? 0);
  const isPartial = answered < asked;

  return (
    <section aria-labelledby={headingId} className={rootClass}>
      <h3 id={headingId} className="text-eyebrow uppercase text-agentos-subtle">
        {copy.title}
      </h3>

      <p
        className={cn(
          'mt-1.5 font-semibold tabular-nums text-agentos-ink',
          isReport ? 'text-ui' : 'text-h3',
        )}
      >
        {summary}
      </p>

      <p className="mt-1 text-caption leading-snug text-agentos-muted">{copy.subtitle}</p>

      {/* Прогресс — визуальное дублирование цифры: скринридер получает её из
          summary, поэтому шкала целиком aria-hidden. Ширина — процент от
          заданных запросов, то есть честная доля, а не доля ответов. */}
      <div
        className={cn(
          'mt-2.5 w-full overflow-hidden rounded-full border border-agentos-line bg-agentos-soft',
          isReport ? 'h-1' : 'h-1.5',
        )}
        aria-hidden="true"
      >
        <div
          className="audit-visibility-bar h-full rounded-full bg-agentos-ink"
          style={{ width: `${percent ?? 0}%` }}
        />
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.queriesLabel}</p>
        <span className="whitespace-nowrap font-mono text-meta tabular-nums text-agentos-subtle">
          {copy.askedLabel(asked)}
        </span>
      </div>

      <ul className="mt-1.5 space-y-1.5">
        {data.queries.map((item, index) => {
          const { Icon, label, iconClass } = queryStatus(item.mentioned, copy);

          return (
            <li key={`${index}-${item.query}`} className="flex items-start gap-2">
              <Icon
                size={isReport ? 12 : 14}
                strokeWidth={2}
                aria-hidden="true"
                className={cn('mt-0.5 shrink-0', iconClass)}
              />
              <span className="min-w-0 flex-1 break-words text-caption leading-snug text-agentos-ink">
                {item.query}
              </span>
              <span className="whitespace-nowrap text-meta text-agentos-muted">{label}</span>
            </li>
          );
        })}
      </ul>

      <p className="mt-2.5 font-mono text-meta tabular-nums text-agentos-subtle">{metaLine}</p>

      {/* Резервная бесплатная модель отвечает «по памяти». Это не ошибка
          отчёта, но и не измерение AI-выдачи — предупреждаем явно. */}
      {data.fallback ? (
        <p className="mt-1 text-caption leading-snug text-agentos-muted">
          {copy.fallbackNote}
        </p>
      ) : null}

      {/* Частичный прогон: знаменатель — заданные запросы, поэтому «2 из 5» не
          должно читаться как «0 упоминаний» при двух упавших ответах. */}
      {isPartial ? (
        <p className="mt-1 text-meta leading-snug text-agentos-muted">
          {copy.partial(answered, asked)}
        </p>
      ) : null}
    </section>
  );
}
