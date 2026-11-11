'use client';

import {
  AUDIT_BAND_META,
  AUDIT_CATEGORY_META,
  AUDIT_CATEGORY_ORDER,
  AUDIT_CHECK_META,
} from '@/data/ai-audit';
import type { AuditCategoryId, AuditStatus } from '@/lib/aeo-audit/types';
import type { AeoAxisId, AeoClientReport } from '@/lib/admin/aeo/types';
import { digits, usd } from '@/lib/admin/aeo/format';
import { cn } from '@/lib/utils';

import AeoArtifactsBlock from '@/components/admin/agents/aeo/artifacts-block';
import AeoBarCompare from '@/components/admin/agents/aeo/bar-compare';
import AeoBusinessSummary from '@/components/admin/agents/aeo/business-summary';
import AeoRadarChart from '@/components/admin/agents/aeo/radar-chart';
import AeoTrustSignals from '@/components/admin/agents/aeo/trust-signals';
import AeoVisibilityBlock from '@/components/admin/agents/aeo/visibility-block';
import AeoChecksActions from '@/components/dashboard/aeo-checks-actions';
import { profileById } from '@/lib/admin/aeo/profiles';

/**
 * Клиентский отчёт по оплаченному AEO-аудиту.
 *
 * Это не админский дашборд: здесь нет Tech Ops, FinOps и готовых файлов
 * (`actionPlan[].fix.content`). Клиент получает описание проблем, деньги,
 * конкурентов, план и полный чек-лист 24 проверок; PDF печатается из этой же
 * страницы через `window.print()`.
 */

type Lang = 'ru' | 'en';

const COPY: Record<Lang, {
  score: string;
  of: string;
  snapshot: string;
  axes: string;
  axesHint: string;
  competitors: string;
  competitorsHint: string;
  impact: string;
  impactEmpty: string;
  target: string;
  assumptions: string;
  plan: string;
  planEmpty: string;
  checks: string;
  checksHint: string;
  points: string;
  evidence: string;
}> = {
  ru: {
    score: 'Общий балл',
    of: 'из 100',
    snapshot: 'Снято',
    axes: 'Профиль по пяти осям',
    axesHint: 'Чем выше, тем лучше сайт готов к ответам AI',
    competitors: 'Вы и конкуренты',
    competitorsHint: 'Те же 24 проверки у каждого сайта',
    impact: 'Бизнес-влияние',
    impactEmpty:
      'Денежную оценку не считаем: нет базы сравнения — ни нашей выборки, ни прочитанных конкурентов.',
    target: 'Оценка разрыва с',
    assumptions: 'Допущения',
    plan: 'План действий',
    planEmpty: 'Все 24 проверки пройдены.',
    checks: 'Чек-лист · 24 проверки',
    checksHint: 'Что именно проверяли и что получилось',
    points: 'баллов',
    evidence: 'Факт',
  },
  en: {
    score: 'Overall score',
    of: 'out of 100',
    snapshot: 'Captured',
    axes: 'Five-axis profile',
    axesHint: 'Higher means the site is more ready for AI answers',
    competitors: 'You and competitors',
    competitorsHint: 'The same 24 checks for every site',
    impact: 'Business impact',
    impactEmpty:
      'No money estimate: there is no comparison base — neither our sample nor readable competitors.',
    target: 'Gap to',
    assumptions: 'Assumptions',
    plan: 'Action plan',
    planEmpty: 'All 24 checks passed.',
    checks: 'Checklist · 24 checks',
    checksHint: 'What was checked and what came back',
    points: 'pts',
    evidence: 'Evidence',
  },
};

const AXIS_LABELS: Record<Lang, Record<AeoAxisId, string>> = {
  ru: {
    readability: 'Читаемость',
    trust: 'Доверие',
    depth: 'Глубина',
    technical: 'Техника',
    mentions: 'Упоминания',
  },
  en: {
    readability: 'Readability',
    trust: 'Trust',
    depth: 'Depth',
    technical: 'Technical',
    mentions: 'Mentions',
  },
};

const CHECK_STATUS: Record<Lang, Record<AuditStatus, string>> = {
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

const EFFORT: Record<Lang, Record<'1' | '2' | '3', string>> = {
  ru: { '1': 'быстро', '2': 'средне', '3': 'долго' },
  en: { '1': 'fast', '2': 'medium', '3': 'slow' },
};

function dateLabel(iso: string, lang: Lang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ru-RU', {
    dateStyle: 'medium',
  }).format(date);
}

function statusClass(status: AuditStatus): string {
  if (status === 'pass') return 'text-agentos-upText';
  if (status === 'partial') return 'text-agentos-warn';
  if (status === 'fail') return 'text-agentos-downText';
  return 'text-agentos-subtle';
}

export interface AeoReportViewProps {
  client: AeoClientReport;
  lang: Lang;
  /** Домен/URL из отчёта: в clientReport есть только meta.finalUrl. */
  siteOrigin: string;
}

export default function AeoReportView({ client, lang, siteOrigin }: AeoReportViewProps) {
  const copy = COPY[lang];
  const band = client.band ? AUDIT_BAND_META[client.band] : null;
  const profile = profileById(client.profile);
  const checks = client.checks ?? [];
  const grouped = AUDIT_CATEGORY_ORDER.map((category) => ({
    category,
    rows: checks.filter((check) => check.category === category),
  })).filter((group) => group.rows.length > 0);

  return (
    <article id="printable-aeo-report" className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-agentos-line pb-4">
        <div className="min-w-0">
          <p className="text-eyebrow uppercase text-agentos-subtle">{profile.kickerUi[lang]}</p>
          <h1 className="mt-1 text-h2 text-agentos-ink">{client.meta.finalUrl || siteOrigin}</h1>
          <p className="mt-1 text-small text-agentos-muted">
            {copy.snapshot} {dateLabel(client.meta.checkedAt, lang)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-eyebrow uppercase text-agentos-subtle">{copy.score}</p>
          <p className="mt-1 flex items-baseline justify-end gap-1 text-metric tabular-nums text-agentos-ink">
            {client.score ?? '—'}
            <span className="text-small text-agentos-subtle">{copy.of}</span>
          </p>
          {band ? <p className="mt-1 text-small text-agentos-muted">{band.label[lang]}</p> : null}
        </div>
      </header>

      <AeoTrustSignals client={client} lang={lang} />

      {/* Измеренный Share of Voice — до радара и денег. У старых отчётов поля
          нет, и блок не появляется; у новых с выключенной пробой он честно
          говорит «не измерена». */}
      <AeoVisibilityBlock visibility={client.visibility} lang={lang} variant="report" />
      <AeoBusinessSummary client={client} lang={lang} />

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-4 break-inside-avoid">
          <h2 className="text-eyebrow uppercase text-agentos-subtle">{copy.axes}</h2>
          <p className="mt-1 text-meta text-agentos-muted">{copy.axesHint}</p>
          <div className="mt-2 flex justify-center">
            <AeoRadarChart axes={client.axes} labels={AXIS_LABELS[lang]} />
          </div>
        </section>

        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-4 break-inside-avoid">
          <h2 className="text-eyebrow uppercase text-agentos-subtle">{copy.competitors}</h2>
          <p className="mt-1 text-meta text-agentos-muted">{copy.competitorsHint}</p>
          <AeoBarCompare
            competitors={client.competitors}
            slots={Math.max(0, client.competitors.length - 1)}
            missingLabel={lang === 'en' ? 'No competitor' : 'Конкурент не задан'}
            leaderLabel={lang === 'en' ? 'leader' : 'лидер'}
            className="mt-3"
          />
        </section>
      </div>

      <section className="rounded-agentos border border-agentos-line bg-agentos-card p-4 break-inside-avoid">
        <h2 className="text-eyebrow uppercase text-agentos-subtle">{copy.impact}</h2>

        {client.impact.insufficientData || client.impact.headlineUsd === null ? (
          <p className="mt-2 text-small leading-[1.6] text-agentos-muted">{copy.impactEmpty}</p>
        ) : (
          <>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-metric tabular-nums text-agentos-ink">
              {usd(client.impact.headlineUsd.low)}
              <span className="text-h3 text-agentos-subtle">—</span>
              <span className="text-h3">{usd(client.impact.headlineUsd.high)}</span>
              <span className="text-small text-agentos-subtle">
                {lang === 'en' ? '/ mo' : '/ мес'}
              </span>
            </p>
            {client.impact.target ? (
              <p className="mt-1 text-small text-agentos-muted">
                {copy.target}{' '}
                {client.impact.target.source === 'absolute'
                  ? lang === 'en'
                    ? 'the potential with all issues fixed'
                    : 'потенциалом при исправлении всех провалов'
                  : client.impact.target.source === 'benchmark'
                    ? lang === 'en'
                      ? 'the top quartile'
                      : 'верхним квартилем базы'
                    : lang === 'en'
                      ? 'the best competitor'
                      : 'лучшим конкурентом'}{' '}
                ({client.impact.target.score}/100).
              </p>
            ) : null}

            <ul className="mt-3 space-y-2">
              {client.impact.items.map((item) => (
                <li
                  key={item.checkId}
                  className="flex items-start justify-between gap-3 rounded-control border border-agentos-line bg-agentos-bg p-2.5"
                >
                  <p className="min-w-0 text-small text-agentos-muted">
                    {AUDIT_CHECK_META[item.checkId].pain[lang]}
                  </p>
                  <p className="shrink-0 whitespace-nowrap font-mono text-caption tabular-nums text-agentos-ink">
                    {item.usdMonth
                      ? `${usd(item.usdMonth.low)}–${usd(item.usdMonth.high)}`
                      : '—'}
                  </p>
                </li>
              ))}
            </ul>

            <p className="mt-3 text-meta text-agentos-subtle">
              {copy.assumptions}: {digits(client.impact.assumptions.aiReferredVisits)}{' '}
              {lang === 'en' ? 'AI visits/mo' : 'визитов из ИИ/мес'} ·{' '}
              {(client.impact.assumptions.conversion * 100).toFixed(1)}% ·{' '}
              {usd(client.impact.assumptions.avgDealUsd)}
            </p>
          </>
        )}
      </section>

      <section className="rounded-agentos border border-agentos-line bg-agentos-card p-4 break-inside-avoid">
        <h2 className="text-eyebrow uppercase text-agentos-subtle">{copy.plan}</h2>

        {client.actionPlan.length === 0 ? (
          <p className="mt-2 text-small text-agentos-muted">{copy.planEmpty}</p>
        ) : (
          <ol className="mt-3 space-y-2">
            {client.actionPlan.map((item, index) => (
              <li
                key={item.checkId}
                className="flex items-start gap-2.5 rounded-control border border-agentos-line bg-agentos-bg p-2.5 break-inside-avoid"
              >
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-card font-mono text-meta tabular-nums text-agentos-muted">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-small text-agentos-ink">
                    {AUDIT_CHECK_META[item.checkId].fix[lang]}
                  </p>
                  <p className="mt-1 text-meta text-agentos-subtle">
                    +{item.points} {copy.points} · {EFFORT[lang][String(item.effort) as '1' | '2' | '3']}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <AeoArtifactsBlock artifacts={client.artifacts} lang={lang} />

      {checks.length > 0 ? (
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-4 print:break-before-page">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-eyebrow uppercase text-agentos-subtle">{copy.checks}</h2>
              <p className="mt-1 text-meta text-agentos-muted">{copy.checksHint}</p>
            </div>
            <AeoChecksActions client={client} lang={lang} siteOrigin={siteOrigin} />
          </div>

          <div className="mt-3 space-y-4">
            {grouped.map((group) => (
              <div key={group.category}>
                <h3 className="text-small font-medium text-agentos-ink">
                  {AUDIT_CATEGORY_META[group.category as AuditCategoryId].label[lang]}
                </h3>
                <div className="mt-1.5 overflow-x-auto">
                  <table className="w-full border-collapse text-meta">
                    <thead>
                      <tr className="border-b border-agentos-line text-left text-agentos-subtle">
                        <th className="py-1.5 pr-3 font-medium">{lang === 'en' ? 'Check' : 'Проверка'}</th>
                        <th className="py-1.5 pr-3 font-medium">{lang === 'en' ? 'Status' : 'Статус'}</th>
                        <th className="py-1.5 pr-3 font-medium">{copy.evidence}</th>
                        <th className="py-1.5 text-right font-medium">{lang === 'en' ? 'Points' : 'Баллы'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.rows.map((check) => (
                        <tr key={check.id} className="border-b border-agentos-line/60 break-inside-avoid">
                          <td className="py-1.5 pr-3 align-top text-agentos-ink">
                            {AUDIT_CHECK_META[check.id].label[lang]}
                          </td>
                          <td className={cn('py-1.5 pr-3 align-top', statusClass(check.status))}>
                            {CHECK_STATUS[lang][check.status]}
                          </td>
                          <td className="py-1.5 pr-3 align-top text-agentos-muted">{check.evidence}</td>
                          <td className="py-1.5 text-right align-top font-mono tabular-nums text-agentos-muted">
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
        </section>
      ) : null}

      <footer className="border-t border-agentos-line pt-3 text-meta text-agentos-subtle">
        mono. · {profile.name[lang]} · {client.meta.rubricVersion} ·{' '}
        {dateLabel(client.meta.checkedAt, lang)}
      </footer>
    </article>
  );
}
