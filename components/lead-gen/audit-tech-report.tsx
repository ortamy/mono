'use client';

/**
 * «Технический отчёт» — второй слой результата AEO-аудита.
 *
 * Бизнес-отчёт отвечает владельцу на вопрос «сколько клиентов я теряю», этот —
 * SEO-директору на вопрос «что именно сломано». Поэтому здесь нет пересказов:
 * только машинные ID проверок (`llms_txt`, `jsonld_organization`), бинарный
 * статус (`Pass`/`Fail`), сырая причина (`HTTP 404 Not Found`, `H1 count: 2`) и
 * вклад проверки в оценку. Все 24 проверки приходят в `result.checks` — компонент
 * их только группирует по категориям рубрики (`lib/audit-tech.ts`).
 *
 * Один компонент на три поверхности: вкладка модалки (`heading={false}` — шапка
 * модалки уже сказала «Технический отчёт»), вторая страница PDF и превью отчёта.
 * В PNG та же таблица свёрстана отдельной карточкой (`audit-export-card.tsx`)
 * с фиксированной светлой палитрой: документ должен читаться вне темы сайта.
 *
 * На экране технической вкладки в её шапке есть «Копировать» (Markdown для
 * Linear/Notion/PR) и «Скачать CSV» — оба отдают только 24 проверки, без
 * бизнес-графиков и оффера. В PDF/превью кнопок нет: это действия интерфейса.
 *
 * Стили — только токены `agentos.*` и роль-рампа кеглей. ID и причины набраны
 * моноширинным шрифтом: это технический документ, а не маркетинговый текст.
 */

import { useEffect, useId, useState } from 'react';
import { Check, Copy, FileDown, X } from 'lucide-react';

import {
  AUDIT_TECH_CATEGORY_META,
  AUDIT_TECH_UI,
  type AuditLang,
} from '@/data/ai-audit';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import {
  auditTechCsv,
  auditTechCsvFileName,
  auditTechMarkdown,
  auditTechTotals,
  fillAuditTechCopy,
  groupAuditChecks,
  isAuditTechPass,
} from '@/lib/audit-tech';
import { copyTextToClipboard, saveBlob } from '@/lib/audit-export';
import { formatReportDate, shortDomain } from '@/lib/audit-report-format';
import { cn } from '@/lib/utils';

export interface AuditTechReportProps {
  lang: AuditLang;
  result: AuditResponse;
  /** URL из виджета: запасной источник домена, если `result.url.final` пуст. */
  url?: string;
  /**
   * false — заголовок уже показан шапкой модалки. В PDF/PNG заголовок нужен:
   * документ живёт без интерфейса.
   */
  heading?: boolean;
  /**
   * Кнопки «Копировать» и «Скачать CSV» — только на экране технической вкладки.
   * В PDF и на печати их нет: это действия интерфейса, а не часть документа.
   */
  showActions?: boolean;
}

const CELL = 'border-b border-agentos-line py-1.5 pr-3 align-top last:pr-0';
const HEAD_CELL =
  'border-b border-agentos-line py-1.5 pr-3 text-eyebrow uppercase text-agentos-subtle last:pr-0';

/** Компактные утилиты в шапке вкладки: та же высота, что у «Назад» в отчёте. */
const ACTION_BUTTON =
  'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50';

export default function AuditTechReport({
  lang,
  result,
  url = '',
  heading = true,
  showActions = false,
}: AuditTechReportProps) {
  const copy = AUDIT_TECH_UI[lang];
  const titleId = useId();

  const [busy, setBusy] = useState<'copy' | 'csv' | null>(null);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);

  const groups = groupAuditChecks(result.checks, result.categories);
  const totals = auditTechTotals(result.checks);
  const domain = shortDomain(result.url.final || url);

  const summary = fillAuditTechCopy(copy.summary, {
    total: totals.total,
    pass: totals.pass,
    fail: totals.fail,
  });
  const meta = fillAuditTechCopy(copy.metaLine, {
    status: result.meta.httpStatus,
    version: result.version,
    date: formatReportDate(result.checkedAt, lang),
  });

  /** Статус — подтверждение действия, а не сообщение: живёт недолго. */
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), status.error ? 6000 : 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function handleCopy() {
    if (busy) return;

    setBusy('copy');
    setStatus(null);

    try {
      await copyTextToClipboard(auditTechMarkdown(result, lang));
      setStatus({ text: copy.copied, error: false });
    } catch {
      setStatus({ text: copy.copyFailed, error: true });
    } finally {
      setBusy(null);
    }
  }

  function handleCsv() {
    if (busy) return;

    setBusy('csv');
    setStatus(null);

    try {
      // BOM нужен Excel: без него кириллица в CSV открывается как мусор.
      const blob = new Blob(['\uFEFF', auditTechCsv(result, lang)], {
        type: 'text/csv;charset=utf-8',
      });
      saveBlob(blob, auditTechCsvFileName(domain));
      setStatus({ text: copy.csvSaved, error: false });
    } catch {
      setStatus({ text: copy.csvFailed, error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby={heading ? titleId : undefined}
      aria-label={heading ? undefined : copy.tabTech}
      data-audit-tech-report
      className="min-w-0"
    >
      {heading ? (
        <header>
          <p className="text-eyebrow uppercase text-agentos-subtle">{copy.kicker}</p>
          <h3 id={titleId} className="mt-1 text-h3 font-semibold text-agentos-ink">
            {copy.title}
          </h3>
          <p className="mt-1.5 max-w-[560px] text-small text-agentos-muted">{copy.subtitle}</p>
        </header>
      ) : null}

      {/* Шапка вкладки: только технические действия. PDF/PNG с бизнес-отчётом
          остаются на соседней вкладке; здесь экспорт не смешивается с графиками. */}
      {showActions ? (
        <div className="mb-3 flex flex-wrap items-center justify-end gap-2 print:hidden">
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={busy !== null}
            aria-busy={busy === 'copy'}
            className={ACTION_BUTTON}
          >
            <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
            {copy.copy}
          </button>
          <button
            type="button"
            onClick={handleCsv}
            disabled={busy !== null}
            aria-busy={busy === 'csv'}
            className={ACTION_BUTTON}
          >
            <FileDown size={14} strokeWidth={1.8} aria-hidden="true" />
            {copy.downloadCsv}
          </button>
        </div>
      ) : null}

      {showActions ? (
        <p
          role={status?.error ? 'alert' : 'status'}
          aria-live={status?.error ? 'assertive' : 'polite'}
          className={cn(
            'mb-2 min-h-4 text-right text-meta',
            status?.error ? 'text-agentos-down' : 'text-agentos-muted',
          )}
        >
          {status?.text ?? ''}
        </p>
      ) : null}

      {/* Факты о проверке: домен, HTTP-статус и версия рубрики — первое, что
          сверяет технический читатель, прежде чем смотреть на список. */}
      <p
        className={cn(
          'break-all font-mono text-caption text-agentos-ink',
          // В модалке шапка уже сказала заголовок и подзаголовок: факты
          // начинают панель, без дублирующего отступа.
          heading ? 'mt-3' : 'mt-0',
        )}
      >
        {domain || '—'}
      </p>
      <p className="mt-1 break-words font-mono text-meta text-agentos-subtle">{meta}</p>
      <p className="mt-2 font-mono text-meta tabular-nums text-agentos-subtle">{summary}</p>

      <table className="mt-3 w-full table-fixed border-collapse text-left">
        <colgroup>
          <col className="w-16" />
          <col className="w-1/3" />
          <col />
          <col className="w-12" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={HEAD_CELL}>
              {copy.statusColumn}
            </th>
            <th scope="col" className={HEAD_CELL}>
              {copy.checkColumn}
            </th>
            <th scope="col" className={HEAD_CELL}>
              {copy.evidenceColumn}
            </th>
            <th scope="col" className={cn(HEAD_CELL, 'hidden text-right sm:table-cell')}>
              {copy.pointsColumn}
            </th>
          </tr>
        </thead>

        {groups.map((group) => (
          <tbody key={group.category}>
            {/* Заголовок категории — строка таблицы, поэтому группы не
                разъезжаются при печати и колонки остаются выровненными. */}
            <tr>
              <th scope="colgroup" colSpan={4} className="pt-5 pb-1.5 text-left">
                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-eyebrow uppercase text-agentos-ink">
                    {AUDIT_TECH_CATEGORY_META[group.category].label[lang]}
                  </span>
                  <span className="font-mono text-meta tabular-nums text-agentos-subtle">
                    {group.points}/{group.weight} · {group.pass}/{group.checks.length}
                  </span>
                </span>
              </th>
            </tr>

            {group.checks.map((check) => {
              const pass = isAuditTechPass(check);

              return (
                <tr key={check.id}>
                  <td className={CELL}>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 font-mono text-meta font-medium uppercase',
                        pass ? 'text-agentos-upText' : 'text-agentos-down',
                      )}
                    >
                      {pass ? (
                        <Check size={12} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <X size={12} strokeWidth={2.2} aria-hidden="true" />
                      )}
                      {pass ? copy.pass : copy.fail}
                    </span>
                  </td>
                  <td className={CELL}>
                    <span className="break-all font-mono text-meta text-agentos-ink">
                      {check.id}
                    </span>
                  </td>
                  <td className={CELL}>
                    <span
                      className={cn(
                        'break-words font-mono text-meta',
                        pass ? 'text-agentos-muted' : 'text-agentos-ink',
                      )}
                    >
                      {check.evidence}
                    </span>
                  </td>
                  <td className={cn(CELL, 'hidden text-right sm:table-cell')}>
                    <span className="font-mono text-meta tabular-nums text-agentos-subtle">
                      {check.points}/{check.weight}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>

      <p className="mt-4 border-t border-agentos-line pt-3 text-meta text-agentos-subtle">
        {copy.footnote}
      </p>
    </section>
  );
}
