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
import { digits, duration, formatDate, pluralPoints, usd, usdPrecise } from '@/lib/admin/aeo/format';
import type {
  AeoActionItem,
  AeoClientReport,
  AeoFinops,
  AeoHistoryPoint,
  AeoReport,
  AeoTechnicalReport,
} from '@/lib/admin/aeo/types';
import { cn } from '@/lib/utils';

import AeoBarCompare from './aeo/bar-compare';
import AeoRadarChart from './aeo/radar-chart';
import AeoScoreTrend from './aeo/score-trend';

type DashboardTab = 'client' | 'tech';

const TAB_ORDER: readonly DashboardTab[] = ['client', 'tech'];

const TAB_COPY: Record<DashboardTab, string> = {
  client: 'Client Report',
  tech: 'Tech Ops',
};

const EFFORT_COPY: Record<1 | 2 | 3, string> = {
  1: 'быстро',
  2: 'средне',
  3: 'долго',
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

function checkPain(checkId: string): string {
  const meta = AUDIT_CHECK_META[checkId as keyof typeof AUDIT_CHECK_META];
  return meta?.pain.ru ?? 'Проверка не пройдена.';
}

function checkFix(checkId: string): string {
  const meta = AUDIT_CHECK_META[checkId as keyof typeof AUDIT_CHECK_META];
  return meta?.fix.ru ?? `Исправьте проверку ${checkId}.`;
}

/* -------------------------------------------------------------------------- */
/* Client Report                                                              */
/* -------------------------------------------------------------------------- */

function ScoreHeader({
  report,
  onDownload,
  history,
  sticky = false,
  onClose,
  closeLabel = 'Закрыть',
}: {
  report: AeoReport;
  onDownload: () => void;
  /** Тренд по сайту: `null` — ещё грузим, `[]` — истории нет. */
  history: AeoHistoryPoint[] | null;
  /** В модалке шапка закрепляется: балл, тренд и PDF не уезжают при скролле. */
  sticky?: boolean;
  /** Кнопка закрытия модалки — рядом с PDF, а не отдельной полосой хрома. */
  onClose?: () => void;
  closeLabel?: string;
}) {
  const client = report.clientReport;
  if (!client) return null;

  const bandLabel = client.band ? AUDIT_BAND_META[client.band].label.ru : null;
  const delta = client.deltaVsBenchmark;
  const deltaText =
    delta === null ? null : delta === 0 ? 'как медиана рынка' : `${Math.abs(delta)} к медиане рынка`;

  return (
    <section
      className={cn(
        'rounded-agentos border border-agentos-line bg-agentos-card p-5',
        sticky && 'sticky top-0 z-20 shadow-lift',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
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

        <div className="flex items-end gap-5">
          <div className="text-right">
            <p className="text-eyebrow uppercase text-agentos-subtle">Общий балл</p>
            <p className="mt-1 flex items-baseline justify-end gap-1 text-metric tabular-nums text-agentos-ink">
              {client.score ?? '—'}
              <span className="text-small text-agentos-subtle">/100</span>
            </p>
            <p className="mt-1 text-meta text-agentos-muted">{bandLabel ?? 'Нет оценки'}</p>
            {delta !== null ? (
              <p
                className={cn(
                  'mt-1 text-meta tabular-nums',
                  delta < 0 ? 'text-agentos-downText' : delta > 0 ? 'text-agentos-upText' : 'text-agentos-subtle',
                )}
              >
                {delta > 0 ? '+' : delta < 0 ? '−' : ''}
                {deltaText}
              </p>
            ) : null}

            {/* Тренд: рисуется только когда API вернул данные; при одной точке
                компонент сам покажет бейдж «Первый аудит». */}
            {history && history.length > 0 ? (
              <div className="mt-3 w-full max-w-[220px] text-left">
                <p className="text-meta text-agentos-subtle">Динамика · 30 дней</p>
                <AeoScoreTrend points={history} className="mt-1" />
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onDownload}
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
      </div>

      {client.meta.cap !== null ? (
        <p className="mt-3 rounded-control border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-small text-agentos-downText">
          Балл ограничен потолком рубрики ({client.meta.cap}): сайт закрыт от AI-краулеров или от
          индексации. Сначала верните доступ, потом исправляйте остальное.
        </p>
      ) : null}
    </section>
  );
}

function ChartsRow({ client }: { client: AeoClientReport }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section
        className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
        aria-labelledby="aeo-radar-title"
      >
        <h3 id="aeo-radar-title" className="text-eyebrow uppercase text-agentos-subtle">
          Профиль по пяти осям
        </h3>
        <p className="mt-1 text-meta text-agentos-muted">
          Пунктир — медиана прочитанных конкурентов
        </p>
        <div className="mt-2 flex justify-center">
          <AeoRadarChart axes={client.axes} />
        </div>
      </section>

      <section
        className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
        aria-labelledby="aeo-bars-title"
      >
        <h3 id="aeo-bars-title" className="text-eyebrow uppercase text-agentos-subtle">
          Вы и конкуренты
        </h3>
        <p className="mt-1 text-meta text-agentos-muted">
          Тот же сайт по тем же 24 проверкам
        </p>
        <AeoBarCompare competitors={client.competitors} className="mt-3" />
      </section>
    </div>
  );
}

function ImpactBlock({ client }: { client: AeoClientReport }) {
  const { impact } = client;
  const targetText =
    impact.target?.source === 'competitor'
      ? 'лучшего конкурента'
      : 'верхнего квартиля нашей базы';

  return (
    <section
      className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
      aria-labelledby="aeo-impact-title"
    >
      <h3 id="aeo-impact-title" className="text-eyebrow uppercase text-agentos-subtle">
        Бизнес-влияние
      </h3>

      {impact.insufficientData || impact.headlineUsd === null ? (
        <p className="mt-2 text-small text-agentos-muted">
          Денежную оценку не считаем: пока нет базы сравнения — ни нашей выборки, ни прочитанных
          конкурентов. Баллы и план правок ниже всё равно рабочие.
        </p>
      ) : (
        <>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-metric tabular-nums text-agentos-ink">
            {usd(impact.headlineUsd.low)}
            <span className="text-h3 text-agentos-subtle">—</span>
            <span className="text-h3">{usd(impact.headlineUsd.high)}</span>
            <span className="text-small text-agentos-subtle">/ мес</span>
          </p>
          <p className="mt-1 text-small text-agentos-muted">
            Оценка разрыва с {targetText} ({impact.target?.score ?? '—'} из 100). Это модель, а не
            измерение — допущения ниже.
          </p>

          <ul className="mt-3 space-y-2">
            {impact.items.map((item) => (
              <li
                key={item.checkId}
                className="flex items-start justify-between gap-3 rounded-control border border-agentos-line bg-agentos-bg p-3"
              >
                <p className="min-w-0 text-small text-agentos-muted">{checkPain(item.checkId)}</p>
                <p className="shrink-0 whitespace-nowrap font-mono text-caption tabular-nums text-agentos-ink">
                  {item.usdMonth
                    ? `${usd(item.usdMonth.low)}–${usd(item.usdMonth.high)}`
                    : '—'}
                </p>
              </li>
            ))}
          </ul>

          <p className="mt-3 text-meta text-agentos-subtle">
            Допущения: {digits(impact.assumptions.aiReferredVisits)} визитов из ИИ в месяц ·
            конверсия {(impact.assumptions.conversion * 100).toFixed(1)}% · средний чек{' '}
            {usd(impact.assumptions.avgDealUsd)}
          </p>
        </>
      )}
    </section>
  );
}

function ActionPlanBlock({ items }: { items: readonly AeoActionItem[] }) {
  return (
    <section
      className="rounded-agentos border border-agentos-line bg-agentos-card p-5"
      aria-labelledby="aeo-plan-title"
    >
      <h3 id="aeo-plan-title" className="text-eyebrow uppercase text-agentos-subtle">
        План действий
      </h3>
      <p className="mt-1 text-meta text-agentos-muted">
        Сверху — правки, которые вернут больше всего баллов
      </p>

      {items.length === 0 ? (
        <p className="mt-2 text-small text-agentos-muted">Все 24 проверки пройдены.</p>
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
                <p className="mt-1 text-meta text-agentos-subtle">
                  {EFFORT_COPY[item.effort]} · +{item.points} {pluralPoints(item.points)}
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

function ClientPanel({ client }: { client: AeoClientReport }) {
  return (
    <div className="space-y-4">
      <ChartsRow client={client} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ImpactBlock client={client} />
        <ActionPlanBlock items={client.actionPlan} />
      </div>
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
      <h3 id="aeo-failed-title" className="text-eyebrow uppercase text-agentos-subtle">
        Failed checks
      </h3>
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
      <h3 id="aeo-probes-title" className="text-eyebrow uppercase text-agentos-subtle">
        Raw prompts
      </h3>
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
}: {
  technical: AeoTechnicalReport;
  finops: AeoFinops;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <FinopsBlock finops={finops} />
        <FailedChecksBlock technical={technical} />
      </div>
      <ProbesBlock technical={technical} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Dashboard                                                                  */
/* -------------------------------------------------------------------------- */

export interface AeoAgentDashboardProps {
  report: AeoReport;
  /** Переопределить печать (тесты, нативная печать). */
  onDownload?: () => void;
  className?: string;
  /**
   * `modal` — шапка с баллом/PDF/закрытием закрепляется сверху, чтобы не
   * уезжать при скролле табов и action plan. `page` — обычный поток страницы.
   */
  variant?: 'page' | 'modal';
  /** Закрытие модалки; рендерит кнопку `X` в шапке. */
  onRequestClose?: () => void;
}

export default function AeoAgentDashboard({
  report,
  onDownload,
  className,
  variant = 'page',
  onRequestClose,
}: AeoAgentDashboardProps) {
  const [tab, setTab] = useState<DashboardTab>('client');
  const [history, setHistory] = useState<AeoHistoryPoint[] | null>(null);
  const router = useRouter();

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

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();

    let next: DashboardTab;
    if (event.key === 'Home') next = TAB_ORDER[0];
    else if (event.key === 'End') next = TAB_ORDER[TAB_ORDER.length - 1];
    else {
      const current = TAB_ORDER.indexOf(tab);
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      next = TAB_ORDER[(current + delta + TAB_ORDER.length) % TAB_ORDER.length];
    }

    setTab(next);
    document.getElementById(`aeo-tab-${next}`)?.focus();
  }

  function handleDownload() {
    if (onDownload) {
      onDownload();
      return;
    }
    if (typeof window === 'undefined') return;

    // Печать живёт на отдельной странице: у дашборда своя вёрстка с табами и
    // кнопками, и «скрывать её на бумаге» — это всегда компромисс. Новая
    // вкладка печатает себя сама (`AeoPrintAuto`).
    const url = `/admin/print/aeo/${report.id}`;
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    // Попап заблокирован — открываем в текущей вкладке, чтобы PDF всё же открылся.
    if (!opened) router.push(url);
  }

  if (!report.clientReport || !report.techReport) {
    return (
      <div className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
        <p className="text-small text-agentos-muted">Отчёт ещё не собран.</p>
      </div>
    );
  }

  return (
    <div className={cn('space-y-4', className)}>
      <div className="space-y-4">
        <ScoreHeader
          report={report}
          onDownload={handleDownload}
          history={history}
          sticky={variant === 'modal'}
          onClose={variant === 'modal' ? onRequestClose : undefined}
        />

        <div
          role="tablist"
          aria-label="Разделы отчёта AEO-агента"
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-agentos-line bg-agentos-card p-1 print:hidden"
          onKeyDown={handleTabKeyDown}
        >
          {TAB_ORDER.map((id) => {
            const isActive = tab === id;
            return (
              <button
                key={id}
                id={`aeo-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`aeo-panel-${id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setTab(id)}
                className={cn(
                  'inline-flex h-7 items-center whitespace-nowrap rounded-full px-3 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                  isActive
                    ? 'bg-agentos-ink text-agentos-inverseInk'
                    : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
                )}
              >
                {TAB_COPY[id]}
              </button>
            );
          })}
        </div>

        <div
          id="aeo-panel-client"
          role="tabpanel"
          aria-labelledby="aeo-tab-client"
          hidden={tab !== 'client'}
        >
          <ClientPanel client={report.clientReport} />
        </div>

        <div
          id="aeo-panel-tech"
          role="tabpanel"
          aria-labelledby="aeo-tab-tech"
          hidden={tab !== 'tech'}
        >
          <TechPanel technical={report.techReport} finops={report.finops} />
        </div>
      </div>
    </div>
  );
}
