/**
 * «Сигналы доверия» — блок профиля Web3 Trust Audit.
 *
 * Показывает те же 24 проверки, но с акцентом профиля: Organization, sameAs,
 * FAQPage, llms.txt, официальные каналы, контакты и отзывы. Балл не
 * пересчитывается: рядом честно написано, что это акцент отчёта, а не второй
 * скор (единственный источник балла — `lib/aeo-audit/rubric.ts`).
 *
 * Компонент без хуков и без `'use client'`: его рендерят и серверный печатный
 * PDF студии (`/admin/print/aeo/[id]`), и клиентский отчёт кабинета
 * (`components/dashboard/aeo-report.tsx`). Тексты — `data/ai-audit.ts` +
 * `lib/admin/aeo/profiles.ts`, поэтому RU/EN не расходятся.
 */

import { AUDIT_CHECK_META, type AuditLang } from '@/data/ai-audit';
import type { AuditStatus } from '@/lib/aeo-audit/types';
import type { AeoClientReport } from '@/lib/admin/aeo/types';
import { profileById, trustSignalSummary } from '@/lib/admin/aeo/profiles';
import { cn } from '@/lib/utils';

export interface AeoTrustSignalsProps {
  client: AeoClientReport;
  lang?: AuditLang;
  /** Отступ/рамка вокруг блока: в PDF и на экране они разные. */
  className?: string;
}

const STATUS_LABEL: Record<AuditLang, Record<AuditStatus, string>> = {
  ru: {
    pass: 'Есть',
    partial: 'Частично',
    fail: 'Нет',
    unavailable: 'Недоступно',
  },
  en: {
    pass: 'Present',
    partial: 'Partial',
    fail: 'Missing',
    unavailable: 'Unavailable',
  },
};

function statusClass(status: AuditStatus): string {
  if (status === 'pass') return 'text-agentos-upText';
  if (status === 'partial') return 'text-agentos-warn';
  if (status === 'fail') return 'text-agentos-downText';
  return 'text-agentos-subtle';
}

export default function AeoTrustSignals({
  client,
  lang = 'ru',
  className,
}: AeoTrustSignalsProps) {
  const profile = profileById(client.profile);
  // У AEO-профиля акцента нет: блок не рисуется, старые PDF не меняются.
  if (!profile.rerank || profile.trustChecks.length === 0) return null;

  const checks = client.checks ?? [];
  if (checks.length === 0) return null;

  const summary = trustSignalSummary(checks, profile);
  if (summary.rows.length === 0) return null;

  return (
    <section
      className={cn(
        'rounded-agentos border border-agentos-line bg-agentos-card p-5 break-inside-avoid',
        className,
      )}
      aria-label={profile.trustTitle[lang]}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-eyebrow uppercase text-agentos-subtle">
            {profile.trustTitle[lang]}
          </h2>
          <p className="mt-1 text-meta text-agentos-muted">{profile.trustLead[lang]}</p>
        </div>
        <div className="text-right">
          <p className="text-eyebrow uppercase text-agentos-subtle">
            {profile.trustScoreLabel[lang]}
          </p>
          <p className="mt-1 font-mono text-h3 tabular-nums text-agentos-ink">
            {summary.percent ?? '—'}
            <span className="text-small text-agentos-subtle">/100</span>
          </p>
          <p className="text-meta tabular-nums text-agentos-subtle">
            {summary.passed}/{summary.total}
          </p>
        </div>
      </div>

      <ul className="mt-4 space-y-2">
        {summary.rows.map((check) => {
          const meta = AUDIT_CHECK_META[check.id];
          const why = profile.trustWhy[check.id]?.[lang] ?? meta.why[lang];
          return (
            <li
              key={check.id}
              className="rounded-control border border-agentos-line bg-agentos-bg p-3 break-inside-avoid"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 text-small font-medium text-agentos-ink">
                  {meta.label[lang]}
                </p>
                <span
                  className={cn(
                    'shrink-0 whitespace-nowrap text-meta',
                    statusClass(check.status),
                  )}
                >
                  {STATUS_LABEL[lang][check.status]}
                </span>
              </div>
              <p className="mt-1 font-mono text-caption text-agentos-subtle">{check.evidence}</p>
              <p className="mt-1 text-caption leading-snug text-agentos-muted">{why}</p>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 text-meta leading-snug text-agentos-subtle">{profile.trustNote[lang]}</p>
    </section>
  );
}
