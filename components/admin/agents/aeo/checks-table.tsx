/**
 * Полный чек-лист 24 проверок для админского Tech Ops и PDF.
 *
 * Один компонент на две поверхности, чтобы студия и клиент видели одни и те же
 * статусы/evidence. В отличие от публичного «Pass/Fail», здесь сохраняются
 * `partial` и `unavailable`: это не косметика, а разные сообщения при ручном
 * внедрении.
 *
 * Компонент без хуков и без `'use client'`: его рендерит и клиентский Tech Ops,
 * и серверная печатная страница.
 */

import {
  AUDIT_CHECK_META,
  AUDIT_TECH_CATEGORY_META,
  AUDIT_TECH_UI,
  type AuditLang,
} from '@/data/ai-audit';
import type { AuditCheckResult, AuditStatus } from '@/lib/aeo-audit/types';
import {
  auditTechTotals,
  fillAuditTechCopy,
  groupAuditChecks,
} from '@/lib/audit-tech';
import { cn } from '@/lib/utils';

export interface AeoChecksTableProps {
  checks: readonly AuditCheckResult[];
  lang?: AuditLang;
  /** Заголовок и сводка; в Tech Ops и PDF он нужен, в компактных местах — нет. */
  heading?: boolean;
  className?: string;
}

const STATUS_LABEL: Record<AuditLang, Record<AuditStatus, string>> = {
  ru: {
    pass: 'Пройдено',
    partial: 'Частично',
    fail: 'Не пройдено',
    unavailable: 'Недоступно',
  },
  en: {
    pass: 'Passed',
    partial: 'Partial',
    fail: 'Failed',
    unavailable: 'Unavailable',
  },
};

function statusClass(status: AuditStatus): string {
  if (status === 'pass') return 'text-agentos-upText';
  if (status === 'partial') return 'text-agentos-warn';
  if (status === 'fail') return 'text-agentos-downText';
  return 'text-agentos-subtle';
}

export default function AeoChecksTable({
  checks,
  lang = 'ru',
  heading = true,
  className,
}: AeoChecksTableProps) {
  if (checks.length === 0) return null;

  const copy = AUDIT_TECH_UI[lang];
  const groups = groupAuditChecks(checks);
  const totals = auditTechTotals(checks);
  const summary = fillAuditTechCopy(copy.summary, {
    total: totals.total,
    pass: totals.pass,
    fail: totals.fail,
  });

  return (
    <section
      className={cn(
        'rounded-agentos border border-agentos-line bg-agentos-card p-5',
        className,
      )}
      aria-label={copy.title}
    >
      {heading ? (
        <header>
          <h3 className="text-eyebrow uppercase text-agentos-subtle">{copy.title}</h3>
          <p className="mt-1 text-meta text-agentos-muted">{copy.subtitle}</p>
          <p className="mt-1 font-mono text-meta tabular-nums text-agentos-subtle">{summary}</p>
        </header>
      ) : null}

      <div className={cn('space-y-4', heading ? 'mt-4' : '')}>
        {groups.map((group) => (
          <div key={group.category} className="break-inside-avoid">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-small font-medium text-agentos-ink">
                {AUDIT_TECH_CATEGORY_META[group.category].label[lang]}
              </h4>
              <span className="font-mono text-meta tabular-nums text-agentos-subtle">
                {group.points}/{group.weight} · {group.pass}/{group.checks.length}
              </span>
            </div>

            <div className="mt-1.5 overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left text-meta">
                <thead>
                  <tr className="border-b border-agentos-line text-eyebrow uppercase text-agentos-subtle">
                    <th scope="col" className="py-1.5 pr-3 font-medium">
                      {copy.checkColumn}
                    </th>
                    <th scope="col" className="py-1.5 pr-3 font-medium">
                      {copy.statusColumn}
                    </th>
                    <th scope="col" className="py-1.5 pr-3 font-medium">
                      {copy.evidenceColumn}
                    </th>
                    <th scope="col" className="py-1.5 text-right font-medium">
                      {copy.pointsColumn}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {group.checks.map((check) => (
                    <tr
                      key={check.id}
                      className="border-b border-agentos-line/60 align-top break-inside-avoid"
                    >
                      <td className="py-1.5 pr-3 text-agentos-ink">
                        <span className="block">{AUDIT_CHECK_META[check.id].label[lang]}</span>
                        <span className="block font-mono text-[10px] text-agentos-subtle">
                          {check.id}
                        </span>
                      </td>
                      <td className={cn('py-1.5 pr-3', statusClass(check.status))}>
                        {STATUS_LABEL[lang][check.status]}
                      </td>
                      <td className="py-1.5 pr-3 text-agentos-muted">{check.evidence}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums text-agentos-muted">
                        {check.points}/{check.weight}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      {heading ? <p className="mt-3 text-meta leading-snug text-agentos-subtle">{copy.footnote}</p> : null}
    </section>
  );
}
