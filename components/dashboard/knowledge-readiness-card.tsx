'use client';

import { Check, CircleAlert } from 'lucide-react';
import type { KnowledgeHealth, KnowledgeSectionId } from '@/lib/knowledge-health';
import { cn } from '@/lib/utils';
import { Card, Eyebrow } from './ui';
import { useDashboardI18n } from './i18n';

interface KnowledgeReadinessCardProps {
  health: KnowledgeHealth;
  /** Клик по «не хватает» ведёт в то поле, где это правится. */
  onFocusSection: (id: KnowledgeSectionId) => void;
}

/**
 * Карточка готовности базы знаний.
 *
 * Отвечает на единственный вопрос клиента: «чего не хватает, чтобы агент мог
 * отвечать?». Оценка считается по черновику, поэтому растёт прямо во время
 * набора — сохранять текст ради проверки не нужно.
 *
 * Статусы показываются текстовым бейджем, а не только цветом: цвет — носитель
 * смысла через `text-*`/`border-*`, а не единственный сигнал (WCAG 1.4.1).
 * Оценка не объявляется через `aria-live`: она меняется на каждое нажатие
 * клавиши, и скринридер замолчал бы внятную подсказку. Значение доступно через
 * `aria-valuenow` полосы прогресса.
 */
export function KnowledgeReadinessCard({ health, onFocusSection }: KnowledgeReadinessCardProps) {
  const { t } = useDashboardI18n();
  const total = health.sections.length;
  const done = health.filled;

  const badgeOf = (status: KnowledgeHealth['sections'][number]['status']) =>
    status === 'filled'
      ? t.knowledge.statusFilled
      : status === 'detected'
        ? t.knowledge.statusDetected
        : t.knowledge.statusMissing;

  return (
    <Card className="h-fit lg:sticky lg:top-6">
      <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
        <Eyebrow>{t.knowledge.checkEyebrow}</Eyebrow>
        <div className="mt-2 flex items-end justify-between gap-3">
          <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {t.knowledge.checkTitle}
          </h2>
          <p className="shrink-0 text-[26px] font-semibold leading-none tracking-[-0.8px] tabular-nums text-agentos-ink">
            {health.score}
            <span className="ml-0.5 text-[14px] font-medium text-agentos-muted" aria-hidden="true">
              %
            </span>
          </p>
        </div>
        <p className="mt-1 text-[11px] leading-[1.5] text-agentos-muted">
          {t.knowledge.healthProgress(done, total)}
        </p>
      </div>

      <div className="border-b border-agentos-line px-5 py-4 sm:px-6">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={health.score}
          aria-label={t.knowledge.healthAria}
          className="h-1.5 w-full overflow-hidden rounded-full bg-agentos-soft"
        >
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-500',
              health.score >= 70 ? 'bg-agentos-up' : 'bg-agentos-ink',
            )}
            style={{ width: `${health.score}%` }}
          />
        </div>

        {health.capped && (
          <p className="mt-3 flex items-start gap-1.5 rounded-[8px] border border-agentos-downLine bg-agentos-downSoft px-2.5 py-2 text-[11px] leading-[1.5] text-agentos-down">
            <CircleAlert size={12} strokeWidth={1.9} className="mt-[2px] shrink-0" aria-hidden="true" />
            {t.knowledge.capNote}
          </p>
        )}

        <ul className="mt-3 space-y-2">
          {health.sections.map((section) => {
            const label = t.knowledge.sectionLabels[section.id];
            const hint =
              section.status === 'detected'
                ? t.knowledge.detectedHint
                : section.status === 'missing'
                  ? t.knowledge.sectionHints[section.id]
                  : '';

            const body = (
              <>
                <span
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                    section.status === 'filled'
                      ? 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText'
                      : 'border-agentos-line bg-agentos-card text-agentos-subtle',
                  )}
                  aria-hidden="true"
                >
                  {section.status === 'filled' ? (
                    <Check size={11} strokeWidth={3} />
                  ) : section.status === 'detected' ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-agentos-warn" />
                  ) : (
                    <CircleAlert size={11} strokeWidth={2.1} className="text-agentos-down" />
                  )}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium leading-[1.4] text-agentos-ink">
                    {label}
                  </span>
                  {hint && (
                    <span className="mt-0.5 block text-[11px] leading-[1.5] text-agentos-muted">
                      {hint}
                    </span>
                  )}
                </span>

                <span
                  className={cn(
                    'mt-0.5 shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium',
                    section.status === 'filled'
                      ? 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText'
                      : section.status === 'detected'
                        ? 'border-agentos-line bg-agentos-soft text-agentos-warn'
                        : 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
                  )}
                >
                  {badgeOf(section.status)}
                </span>
              </>
            );

            return (
              <li key={section.id}>
                {section.status === 'missing' ? (
                  <button
                    type="button"
                    onClick={() => onFocusSection(section.id)}
                    aria-label={`${t.knowledge.fillAction}: ${label}`}
                    className="flex w-full items-start gap-2.5 rounded-[8px] border border-transparent px-1.5 py-1.5 text-left transition-colors hover:border-agentos-line hover:bg-agentos-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {body}
                  </button>
                ) : (
                  <div className="flex items-start gap-2.5 px-1.5 py-1.5">{body}</div>
                )}
              </li>
            );
          })}
        </ul>

        {health.missing > 0 && (
          <div className="mt-4 border-t border-agentos-line pt-3">
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">
              {t.knowledge.checkEyebrow}
            </p>
            <ul className="mt-2 space-y-2">
              {t.knowledge.tips.map((tip) => (
                <li
                  key={tip}
                  className="flex items-start gap-2 text-[12px] leading-[1.55] text-agentos-graphite"
                >
                  <Check size={12} strokeWidth={2} className="mt-[3px] shrink-0 text-agentos-ink" aria-hidden="true" />
                  {tip}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <p className="px-5 py-3.5 text-[12px] leading-[1.6] text-agentos-muted sm:px-6">
        {t.knowledge.noAnswer}
      </p>
    </Card>
  );
}
