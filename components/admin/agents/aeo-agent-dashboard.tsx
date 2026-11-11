'use client';

/**
 * Дашборд AEO-Агента: две аудитории одного JSON.
 *
 *   • Client Report — для бизнеса: балл, профиль по осям, конкуренты, деньги и
 *     план правок. Никаких `robots.txt` и `JSON-LD` в текстах: копия берётся из
 *     `data/ai-audit.ts` (`pain`/`fix`), где сленг запрещён правилом файла.
 *   • Tech Ops — для нас: FinOps, что не удалось прочитать, сырые ответы моделей
 *     с цитатами. Сюда же уходит HTTP-код и код ошибки, поэтому блок живёт в
 *     той же строке отчёта, а не в логах.
 *
 * Табы — ARIA-tablist, как в `observability-surface.tsx`: Radix Tabs в проекте
 * нет и заводить пакет ради двух кнопок незачем.
 *
 * Обе панели остаются смонтированными (`hidden`, не `null`), чтобы переключение
 * табов не теряло прокрутку и состояние.
 *
 * Печать вынесена в `/admin/print/aeo/[id]`: дашборд — рабочий экран с табами и
 * кнопками, и «прятать его на бумаге» через скрытые стили было компромиссом.
 * Кнопка открывает отдельную страницу, которая печатает себя сама.
 */

import { useEffect, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Download, X } from 'lucide-react';

import { AUDIT_BAND_META, AUDIT_CHECK_META } from '@/data/ai-audit';
import type { AuditCheckResult } from '@/lib/aeo-audit/types';
import { digits, duration, formatDate, usdPrecise } from '@/lib/admin/aeo/format';
import type {
  AeoActionItem,
  AeoClientReport,
  AeoFinops,
  AeoHistoryPoint,
  AeoReport,
  AeoTechnicalReport,
} from '@/lib/admin/aeo/types';
import { cn } from '@/lib/utils';

import { useAdminI18n } from '../i18n';
import AeoArtifactsBlock from './aeo/artifacts-block';
import AeoBarCompare from './aeo/bar-compare';
import AeoBusinessSummary from './aeo/business-summary';
import AeoChecksTable from './aeo/checks-table';
import AeoImpactBlock from './aeo/impact-block';
import AeoRadarChart from './aeo/radar-chart';
import AeoScoreTrend from './aeo/score-trend';
import AeoVisibilityBlock from './aeo/visibility-block';

export type DashboardTab = 'client' | 'tech';

const TAB_ORDER: readonly DashboardTab[] = ['client', 'tech'];

const TAB_COPY: Record<DashboardTab, string> = {
  client: 'Client Report',
  tech: 'Tech Ops',
};

const PHASE_COPY: Record<string, string> = {
  site: 'Сайт и 24 проверки',
  competitors: 'Конкуренты',
  probes: 'Ответы ИИ',
  build: 'Сборка отчёта',
};

function hostOf(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./, '')}${parsed.pathname}`;
  } catch {
    return url;
  }
}

function checkLabel(checkId: string): string {
  const meta = AUDIT_CHECK_META[checkId as keyof typeof AUDIT_CHECK_META];
  return meta?.label.ru ?? checkId;
}

function checkFix(checkId: string): string {
  const meta = AUDIT_CHECK_META[checkId as keyof typeof AUDIT_CHECK_META];
  return meta?.fix.ru ?? `Исправьте проверку ${checkId}.`;
}

/* -------------------------------------------------------------------------- */
/* Client Report                                                              */
/* -------------------------------------------------------------------------- */

function bandClasses(band: NonNullable<AeoClientReport['band']>): string {
  switch (band) {
    case 'critical':
      return 'border-agentos-downLine bg-agentos-downSoft text-agentos-downText';
    case 'watch':
      return 'border-agentos-warn bg-agentos-bg text-agentos-warn';
    case 'strong':
      return 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText';
    default:
      return 'border-agentos-line bg-agentos-soft text-agentos-ink';
  }
}

/**
 * Шапка отчёта: балл — герой слева, сайт рядом, действия и тренд справа.
 *
 * Вынесена отдельным компонентом: модалка рендерит её ВНЕ скролл-контейнера
 * (`shrink-0`), поэтому шапка физически не уезжает при прокрутке. `sticky` для
 * этого не годился — он остаётся в скроллящемся потоке.
 *
 * История и печать живут здесь же: это действия шапки, и держать их в двух
 * местах (страница и модалка) было бы дублированием.
 */
export function AeoScoreHeader({
  report,
  onClose,
  closeLabel = 'Закрыть',
}: {
  report: AeoReport;
  /** Кнопка закрытия модалки — рядом с PDF, а не отдельной полосой хрома. */
  onClose?: () => void;
  closeLabel?: string;
}) {
  const { t } = useAdminI18n();
  const copy = t.agents.aeo;
  const client = report.clientReport;
  const router = useRouter();
  const [history, setHistory] = useState<AeoHistoryPoint[] | null>(null);

  // Тренд — украшение, а не условие отчёта: ошибка/пустота просто не рисуют
  // график. Поэтому запрос живёт отдельно от данных отчёта и не блокирует UI.
  useEffect(() => {
    const origin = report.siteOrigin;
    if (!origin) return;

    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch(
          `/api/aeo-agent/history?origin=${encodeURIComponent(origin)}`,
          { cache: 'no-store' },
        );
        if (!response.ok) return;

        const payload: unknown = await response.json();
        const points = (payload as { points?: unknown }).points;
        if (cancelled || !Array.isArray(points)) return;
        setHistory(points as AeoHistoryPoint[]);
      } catch {
        // Нет сети — нет графика; балл и рекомендации остаются на экране.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [report.siteOrigin]);

  function handleDownload() {
    if (typeof window === 'undefined') return;

    // Печать живёт на отдельной странице: у дашборда своя вёрстка с табами и
    // кнопками, и «скрывать её на бумаге» — это всегда компромисс. Новая
    // вкладка печатает себя сама (`AeoPrintAuto`).
    const url = `/admin/print/aeo/${report.id}`;
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    // Попап заблокирован — открываем в текущей вкладке, чтобы PDF всё же открылся.
    if (!opened) router.push(url);
  }

  if (!client) return null;

  const bandLabel = client.band ? AUDIT_BAND_META[client.band].label.ru : null;
  const delta = client.deltaVsBenchmark;
  const deltaText =
    delta === null ? null : delta === 0 ? 'как медиана рынка' : `${Math.abs(delta)} к медиане рынка`;

  return (
    <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-6">
        {/* 1. Балл — главный акцент. */}
        <div className="border-r border-agentos-line pr-5">
          <p className="text-eyebrow uppercase text-agentos-subtle">{copy.scoreLabel}</p>
          <p className="mt-1 flex items-baseline gap-1.5 text-h1 font-medium leading-none tabular-nums text-agentos-ink">
            {client.score ?? '—'}
            <span className="text-caption font-normal text-agentos-subtle">/100</span>
          </p>
          {client.band ? (
            <span
              className={cn(
                'mt-2 inline-flex items-center rounded-full border px-2 py-0.5 text-meta',
                bandClasses(client.band),
              )}
            >
              {bandLabel}
            </span>
          ) : null}
          {delta !== null ? (
            <p
              className={cn(
                'mt-1.5 text-meta tabular-nums',
                delta < 0
                  ? 'text-agentos-downText'
                  : delta > 0
                    ? 'text-agentos-upText'
                    : 'text-agentos-subtle',
              )}
            >
              {delta > 0 ? '+' : delta < 0 ? '−' : ''}
              {deltaText}
            </p>
          ) : null}
        </div>

        {/* 2. Что за сайт. */}
        <div className="min-w-0">
          <p className="text-eyebrow uppercase text-agentos-subtle">AEO-отчёт</p>
          <h2 className="mt-1 text-h3 text-agentos-ink">
            {report.clientLabel || report.siteOrigin}
          </h2>
          <p className="mt-1 text-small text-agentos-muted">
            <span className="break-all font-mono text-caption text-agentos-ink">
              {client.meta.finalUrl}
            </span>
            <span aria-hidden="true"> · </span>
            снято {formatDate(client.meta.checkedAt)}
          </p>
        </div>

        {/* 3. Действия и тренд. На мобильном уходят на всю ширину. */}
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-end">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 print:hidden"
            >
              <Download size={16} aria-hidden="true" />
              Скачать PDF
            </button>

            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                title={closeLabel}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {history && history.length > 0 ? (
            <div className="w-full sm:w-[190px]">
              <p className="text-meta text-agentos-subtle">{copy.trendLabel}</p>
              <AeoScoreTrend points={history} className="mt-1" />
            </div>
          ) : null}
        </div>
      </div>

      {client.meta.cap !== null ? (
        <p className="mt-4 rounded-control border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-small text-agentos-downText">
          {copy.capNote(client.meta.cap)}
        </p>
      ) : null}
    </section>
  );
}

function ChartsRow({
  client,
  onRunWithCompetitors,
}: {
  client: AeoClientReport;
  onRunWithCompetitors?: () => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.agents.aeo;
  const readableCompetitors = client.competitors.filter(
    (bar) => !bar.isOwn && bar.score !== null,
  ).length;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
      <section
        className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
        aria-labelledby="aeo-radar-title"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="aeo-radar-title" className="text-eyebrow uppercase text-agentos-subtle">
            Профиль по пяти осям
          </h3>
          <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-meta text-agentos-muted">
            5 осей
          </span>
        </div>
        <p className="mt-1 text-meta text-agentos-muted">
          Пунктир — медиана прочитанных конкурентов
        </p>
        <AeoRadarChart axes={client.axes} showLegend className="mt-3" />
      </section>

      <section
        className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5"
        aria-labelledby="aeo-bars-title"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="aeo-bars-title" className="text-eyebrow uppercase text-agentos-subtle">
            Вы и конкуренты
          </h3>
          <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 font-mono text-meta tabular-nums text-agentos-muted">
            {copy.competitorsCount(readableCompetitors, 3)}
          </span>
        </div>
        <p className="mt-1 text-meta text-agentos-muted">Тот же сайт по тем же 24 проверкам</p>

        <AeoBarCompare
          competitors={client.competitors}
          missingLabel={copy.competitorMissing}
          leaderLabel={copy.leader}
          className="mt-3"
        />

        {readableCompetitors < 3 && onRunWithCompetitors ? (
          <button
            type="button"
            onClick={onRunWithCompetitors}
            className="mt-3 inline-flex h-8 items-center self-start rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {copy.addCompetitors}
          </button>
        ) : null}
      </section>
    </div>
  );
}

function ActionPlanBlock({ items }: { items: readonly AeoActionItem[] }) {
  const { t } = useAdminI18n();
  const copy = t.agents.aeo;

  return (
    <section
      className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5"
      aria-labelledby="aeo-plan-title"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="aeo-plan-title" className="text-eyebrow uppercase text-agentos-subtle">
          План действий
        </h3>
        <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 font-mono text-meta tabular-nums text-agentos-muted">
          {items.length}
        </span>
      </div>
      <p className="mt-1 text-meta text-agentos-muted">
        Сверху — правки, которые вернут больше всего баллов
      </p>

      {items.length === 0 ? (
        <p className="mt-3 rounded-control border border-agentos-upLine bg-agentos-upSoft px-3 py-2 text-small text-agentos-upText">
          {copy.planDone}
        </p>
      ) : (
        <ol className="mt-3 space-y-2">
          {items.map((item, index) => (
            <li
              key={item.checkId}
              className="flex items-start gap-3 rounded-control border border-agentos-line bg-agentos-bg p-3"
            >
              <span
                className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-card font-mono text-meta tabular-nums text-agentos-muted"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-small text-agentos-ink">{checkFix(item.checkId)}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-agentos-line bg-agentos-card px-1.5 py-0.5 text-meta text-agentos-muted">
                    {copy.efforts[item.effort === 1 ? 'fast' : item.effort === 2 ? 'medium' : 'slow']}
                  </span>
                  <span className="rounded-full border border-agentos-upLine bg-agentos-upSoft px-1.5 py-0.5 font-mono text-meta tabular-nums text-agentos-upText">
                    {copy.pointsGain(item.points)}
                  </span>
                </p>
                {item.fix ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-meta text-agentos-muted">
                      Готовый код
                    </summary>
                    <pre className="mt-1.5 max-h-64 overflow-auto whitespace-pre-wrap rounded-control border border-agentos-line bg-agentos-card p-2 font-mono text-caption text-agentos-ink">
                      {item.fix.content}
                    </pre>
                  </details>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function ClientPanel({
  client,
  onRunWithCompetitors,
}: {
  client: AeoClientReport;
  onRunWithCompetitors?: () => void;
}) {
  return (
    <div className="space-y-4">
      {/* SoV — измеренный факт до проекции рубрики: сначала «кого называет
          AI-поиск», потом радар и деньги. У старых отчётов поля нет — обёртка
          его не рисует, поэтому PDF не меняется задним числом. */}
      <AeoVisibilityBlock visibility={client.visibility} />
      <AeoBusinessSummary client={client} />
      <ChartsRow client={client} onRunWithCompetitors={onRunWithCompetitors} />
      <div className="grid gap-4 xl:grid-cols-2">
        <AeoImpactBlock client={client} onAddCompetitors={onRunWithCompetitors} />
        <ActionPlanBlock items={client.actionPlan} />
      </div>
      <AeoArtifactsBlock artifacts={client.artifacts} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Tech Ops                                                                   */
/* -------------------------------------------------------------------------- */

function FinopsBlock({ finops }: { finops: AeoFinops }) {
  const totalMs = finops.steps.reduce((sum, step) => sum + step.durationMs, 0);

  return (
    <section
      className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
      aria-labelledby="aeo-finops-title"
    >
      <h3 id="aeo-finops-title" className="text-eyebrow uppercase text-agentos-subtle">
        FinOps
      </h3>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <dt className="text-meta text-agentos-subtle">Токены</dt>
          <dd className="mt-0.5 font-mono text-h3 tabular-nums text-agentos-ink">
            {digits(finops.totalTokens)}
          </dd>
        </div>
        <div>
          <dt className="text-meta text-agentos-subtle">Prompt / completion</dt>
          <dd className="mt-0.5 font-mono text-small tabular-nums text-agentos-muted">
            {digits(finops.promptTokens)} / {digits(finops.completionTokens)}
          </dd>
        </div>
        <div>
          <dt className="text-meta text-agentos-subtle">Стоимость</dt>
          <dd className="mt-0.5 font-mono text-small tabular-nums text-agentos-ink">
            {finops.costUsd > 0 ? usdPrecise(finops.costUsd) : 'не настроена'}
          </dd>
        </div>
        <div>
          <dt className="text-meta text-agentos-subtle">Время</dt>
          <dd className="mt-0.5 font-mono text-small tabular-nums text-agentos-muted">
            {duration(totalMs)}
          </dd>
        </div>
      </dl>

      {finops.steps.length > 0 ? (
        <ul className="mt-4 space-y-1.5 border-t border-agentos-line pt-3">
          {finops.steps.map((step) => (
            <li key={step.phase} className="flex flex-wrap items-baseline justify-between gap-2 text-small">
              <span className="text-agentos-muted">
                {PHASE_COPY[step.phase] ?? step.phase}
                <span aria-hidden="true"> · </span>
                {digits(step.tokens)} токенов
              </span>
              <span className="font-mono text-meta tabular-nums text-agentos-subtle">
                {step.costUsd > 0 ? usdPrecise(step.costUsd) : '—'} · {duration(step.durationMs)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function FailedChecksBlock({ technical }: { technical: AeoTechnicalReport }) {
  return (
    <section
      className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
      aria-labelledby="aeo-failed-title"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="aeo-failed-title" className="text-eyebrow uppercase text-agentos-subtle">
          Failed checks
        </h3>
        <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 font-mono text-meta tabular-nums text-agentos-muted">
          {technical.failedChecks.length}
        </span>
      </div>
      <p className="mt-1 text-meta text-agentos-muted">
        Это не «плохо на сайте», а «мы не смогли посмотреть» — разные сообщения клиенту
      </p>

      {technical.failedChecks.length === 0 ? (
        <p className="mt-2 text-small text-agentos-muted">Все проверки выполнены.</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {technical.failedChecks.map((item) => (
            <li
              key={item.checkId}
              className="flex flex-wrap items-baseline justify-between gap-2 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-small text-agentos-ink">{checkLabel(item.checkId)}</p>
                <p className="break-all font-mono text-meta text-agentos-subtle">{item.error}</p>
              </div>
              <p className="shrink-0 font-mono text-meta tabular-nums text-agentos-muted">
                {item.httpStatus === null ? '—' : `HTTP ${item.httpStatus}`}
                <span aria-hidden="true"> · </span>
                {item.durationMs === null ? '—' : duration(item.durationMs)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ProbesBlock({ technical }: { technical: AeoTechnicalReport }) {
  return (
    <section
      className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
      aria-labelledby="aeo-probes-title"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="aeo-probes-title" className="text-eyebrow uppercase text-agentos-subtle">
          Raw prompts
        </h3>
        <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 font-mono text-meta tabular-nums text-agentos-muted">
          {technical.probes.length}
        </span>
      </div>
      <p className="mt-1 text-meta text-agentos-muted">
        Сырые ответы моделей. Цитаты — текстом, не ссылками: ответ модели не доверенный источник
      </p>

      {technical.probes.length === 0 ? (
        <p className="mt-2 text-small text-agentos-muted">
          Проба не запускалась — ось Mentions недоступна. Включите AEO_PROBE_ENABLED и проверьте
          OPENROUTER_API_KEY.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b border-agentos-line text-eyebrow uppercase text-agentos-subtle">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Запрос
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Ответ ИИ
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Ссылки
                </th>
                <th scope="col" className="py-2 font-medium">
                  Найден
                </th>
              </tr>
            </thead>
            <tbody>
              {technical.probes.map((probe) => (
                <tr key={`${probe.promptId}-${probe.model}`} className="border-b border-agentos-line align-top">
                  <td className="max-w-[220px] py-3 pr-4">
                    <p className="text-small text-agentos-ink">{probe.prompt}</p>
                    <p className="mt-0.5 font-mono text-meta text-agentos-subtle">{probe.model}</p>
                  </td>
                  <td className="max-w-[360px] py-3 pr-4">
                    {probe.answer ? (
                      <p className="line-clamp-3 text-small text-agentos-muted" title={probe.answer}>
                        {probe.answer}
                      </p>
                    ) : (
                      <p className="text-small text-agentos-subtle">Нет ответа</p>
                    )}
                    {probe.error ? (
                      <p className="mt-1 break-all font-mono text-meta text-agentos-subtle">
                        {probe.httpStatus ? `HTTP ${probe.httpStatus} · ` : ''}
                        {probe.error}
                      </p>
                    ) : null}
                  </td>
                  <td className="max-w-[200px] py-3 pr-4">
                    {probe.citations.length === 0 ? (
                      <p className="text-small text-agentos-subtle">—</p>
                    ) : (
                      <ul className="space-y-0.5">
                        {probe.citations.map((citation) => (
                          <li
                            key={citation}
                            className="break-all font-mono text-meta text-agentos-muted"
                            title={citation}
                          >
                            {hostOf(citation)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="py-3">
                    {probe.found === true ? (
                      <span className="inline-flex items-center gap-1 text-small font-medium text-agentos-upText">
                        Да
                        {probe.rank !== null ? (
                          <span className="font-mono text-meta tabular-nums text-agentos-subtle">
                            #{probe.rank}
                          </span>
                        ) : null}
                      </span>
                    ) : probe.found === false ? (
                      <span className="text-small font-medium text-agentos-downText">Нет</span>
                    ) : (
                      <span className="text-small text-agentos-subtle">Нет ответа</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TechPanel({
  technical,
  finops,
  checks,
}: {
  technical: AeoTechnicalReport;
  finops: AeoFinops;
  checks: readonly AuditCheckResult[];
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <FinopsBlock finops={finops} />
        <FailedChecksBlock technical={technical} />
      </div>
      <AeoChecksTable checks={checks} />
      <ProbesBlock technical={technical} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Tabs и панели                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Таб-бар отчёта — controlled, underline-панель.
 *
 * Controlled нужен, чтобы модалка держала бар вне скролла (фиксированная зона),
 * а панели — внутри скролл-контейнера. Состояние таба живёт у родителя.
 */
export function AeoReportTabBar({
  active,
  onChange,
  className,
}: {
  active: DashboardTab;
  onChange: (tab: DashboardTab) => void;
  className?: string;
}) {
  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();

    let next: DashboardTab;
    if (event.key === 'Home') next = TAB_ORDER[0];
    else if (event.key === 'End') next = TAB_ORDER[TAB_ORDER.length - 1];
    else {
      const current = TAB_ORDER.indexOf(active);
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      next = TAB_ORDER[(current + delta + TAB_ORDER.length) % TAB_ORDER.length];
    }

    onChange(next);
    document.getElementById(`aeo-tab-${next}`)?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="Разделы отчёта AEO-агента"
      className={cn(
        'flex items-center gap-6 border-b border-agentos-line print:hidden',
        className,
      )}
      onKeyDown={handleTabKeyDown}
    >
      {TAB_ORDER.map((id) => {
        const isActive = active === id;
        return (
          <button
            key={id}
            id={`aeo-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={`aeo-panel-${id}`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(id)}
            className={cn(
              '-mb-px inline-flex h-11 items-center whitespace-nowrap border-b-2 px-1 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
              isActive
                ? 'border-agentos-ink text-agentos-ink'
                : 'border-transparent text-agentos-muted hover:text-agentos-ink',
            )}
          >
            {TAB_COPY[id]}
          </button>
        );
      })}
    </div>
  );
}

/** Панели без табов: модалка кладёт их в скролл-контейнер под фиксированный бар. */
export function AeoReportPanels({
  report,
  active,
  onRunWithCompetitors,
}: {
  report: AeoReport;
  active: DashboardTab;
  onRunWithCompetitors?: () => void;
}) {
  const client = report.clientReport;
  const technical = report.techReport;

  if (!client || !technical) return null;

  return (
    <>
      <div
        id="aeo-panel-client"
        role="tabpanel"
        aria-labelledby="aeo-tab-client"
        hidden={active !== 'client'}
      >
        <ClientPanel client={client} onRunWithCompetitors={onRunWithCompetitors} />
      </div>

      <div
        id="aeo-panel-tech"
        role="tabpanel"
        aria-labelledby="aeo-tab-tech"
        hidden={active !== 'tech'}
      >
        <TechPanel
          technical={technical}
          finops={report.finops}
          checks={client.checks ?? []}
        />
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Dashboard (страница)                                                       */
/* -------------------------------------------------------------------------- */

export interface AeoAgentDashboardProps {
  report: AeoReport;
  className?: string;
  /** Открыть форму запуска из пустых состояний (нет конкурентов/базы). */
  onRunWithCompetitors?: () => void;
}

export default function AeoAgentDashboard({
  report,
  className,
  onRunWithCompetitors,
}: AeoAgentDashboardProps) {
  const [tab, setTab] = useState<DashboardTab>('client');

  if (!report.clientReport || !report.techReport) {
    return (
      <div className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
        <p className="text-small text-agentos-muted">Отчёт ещё не собран.</p>
      </div>
    );
  }

  return (
    <div className={cn('space-y-4', className)}>
      <AeoScoreHeader report={report} />
      <AeoReportTabBar active={tab} onChange={setTab} />
      <AeoReportPanels
        report={report}
        active={tab}
        onRunWithCompetitors={onRunWithCompetitors}
      />
    </div>
  );
}
