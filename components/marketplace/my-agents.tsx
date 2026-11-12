'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, FileText, Files, History, Play, Send } from 'lucide-react';

import AeoRequestDialog from '@/components/marketplace/aeo-request-dialog';
import AxPackageDialog from '@/components/marketplace/ax-package-dialog';
import AxRunDialog from '@/components/marketplace/ax-run-dialog';
import { axCopy } from '@/components/marketplace/ax-copy';
import { useDashboardSession } from '@/components/dashboard/dashboard-session';
import ProductIcon from '@/components/marketplace/product-icon';
import { marketplaceCopy, type MarketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import { useLanguage } from '@/components/i18n/language-provider';
import { profileForProductSlug } from '@/lib/admin/aeo/profiles';
import type { EntitlementDto, EntitlementsResponse } from '@/lib/marketplace/api-types';
import { daysLeft, formatDate, usageRatio } from '@/lib/marketplace/catalog-ui';
import { isOneTimeProduct } from '@/lib/marketplace/purchase-mode';
import { TELEGRAM } from '@/lib/header-nav';
import { cn } from '@/lib/utils';

/** Последний готовый отчёт аккаунта: id + лицо, чтобы не открыть чужой отчёт. */
interface LatestAeoReport {
  id: string;
  profile: string;
}

/**
 * «Мои агенты»: купленные и подключённые агенты клиента.
 *
 * Данные — `GET /api/marketplace/entitlements` (только свой аккаунт: сервер
 * берёт accountId из сессии). Карточка отвечает на три вопроса клиента:
 * что подключено, до какого числа и сколько квоты осталось.
 *
 * Расход квоты приходит не всегда (счётчик читается из `agent_runs` и молча
 * отсутствует без базы). Тогда печатаем лимит без прогресс-бара — это честнее
 * нуля, который выглядел бы как «ничего не использовано».
 *
 * «Запустить» ведёт в кабинет: маршрут запуска пока живёт там (Agent OS
 * Control Plane / Dev Mode). Ссылка не «мёртвая» — просто точка входа одна.
 */
export default function MyAgentsPage() {
  const { lang } = useLanguage();
  const locale: MarketplaceLang = lang === 'en' ? 'en' : 'ru';
  const copy = marketplaceCopy(locale);
  // Домен аккаунта — самый вероятный сайт аудита; подставляем в бриф AEO.
  const session = useDashboardSession();

  const [agents, setAgents] = useState<EntitlementDto[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reloadKey, setReloadKey] = useState(0);
  /** Открытый запуск: null — модалки нет. */
  const [runAgent, setRunAgent] = useState<EntitlementDto | null>(null);
  /** Открытый пакет: null — модалки нет. */
  const [packageAgent, setPackageAgent] = useState<EntitlementDto | null>(null);
  /** Открытый бриф assisted-товара (AEO/Web3/B2A): null — модалки нет. */
  const [requestAgent, setRequestAgent] = useState<EntitlementDto | null>(null);
  /** Последний готовый отчёт аккаунта: заменяет «Оставить заявку» на «Открыть». */
  const [lastAeoReport, setLastAeoReport] = useState<LatestAeoReport | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      // `setStatus` внутри async-функции, а не в теле эффекта: правило
      // react-hooks/set-state-in-effect запрещает синхронный setState в эффекте,
      // а начальное состояние и так `loading`.
      setStatus('loading');
      try {
        /*
         * Отчёты — необязательное украшение карточки: если endpoint не ответил,
         * список агентов всё равно показываем, а AEO остаётся с «Оставить заявку».
         */
        const reportsPromise = fetch('/api/dashboard/aeo/last/', {
          signal: controller.signal,
          headers: { accept: 'application/json' },
        }).catch(() => null);

        const [response, reportsResponse] = await Promise.all([
          fetch('/api/marketplace/entitlements/', {
            signal: controller.signal,
            headers: { accept: 'application/json' },
          }),
          reportsPromise,
        ]);

        if (response.status === 401) {
          setStatus('error');
          return;
        }
        const payload = (await response.json()) as EntitlementsResponse;
        if (!response.ok || !payload.ok || !Array.isArray(payload.agents)) {
          setStatus('error');
          return;
        }
        setAgents(payload.agents);

        if (reportsResponse?.ok) {
          const reportPayload = (await reportsResponse.json().catch(() => null)) as
            | { ok?: boolean; lastReport?: { id?: string; profile?: string } | null }
            | null;
          setLastAeoReport(
            reportPayload?.ok && reportPayload.lastReport?.id
              ? {
                  id: reportPayload.lastReport.id,
                  // Старый ответ без профиля читаем как AEO — безопасный дефолт.
                  profile: reportPayload.lastReport.profile ?? 'aeo',
                }
              : null,
          );
        } else {
          setLastAeoReport(null);
        }

        setStatus('ready');
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      }
    }

    load();
    return () => controller.abort();
  }, [reloadKey]);

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <div className="mx-auto w-full max-w-[1100px] px-5 py-10 sm:px-8 sm:py-14">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-small text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            {copy.myAgents.back}
          </Link>
          <Link
            href="/dashboard/history"
            className="inline-flex items-center gap-1.5 text-small text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <History size={14} strokeWidth={1.8} aria-hidden="true" />
            {copy.myAgents.history}
          </Link>
        </div>

        <header className="mt-6">
          <h1 className="text-h2 text-agentos-ink">{copy.myAgents.title}</h1>
          <p className="mt-3 max-w-[620px] text-body text-agentos-muted">{copy.myAgents.lead}</p>
        </header>

        <div className="mt-8">
          {status === 'loading' ? <AgentsSkeleton label={copy.myAgents.loading} /> : null}

          {status === 'error' ? (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-agentos border border-agentos-line bg-agentos-card p-8 text-center"
            >
              <h2 className="text-h3 text-agentos-ink">{copy.myAgents.errorTitle}</h2>
              <p className="mx-auto mt-2 max-w-[440px] text-small text-agentos-muted">
                {copy.myAgents.errorText}
              </p>
              <button
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
                className="mt-5 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {copy.myAgents.retry}
              </button>
            </div>
          ) : null}

          {status === 'ready' && agents.length === 0 ? (
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-8 text-center">
              <h2 className="text-h3 text-agentos-ink">{copy.myAgents.emptyTitle}</h2>
              <p className="mx-auto mt-2 max-w-[440px] text-small text-agentos-muted">
                {copy.myAgents.emptyText}
              </p>
              <Link
                href={locale === 'en' ? '/en/marketplace' : '/marketplace'}
                className="mt-5 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {copy.myAgents.emptyCta}
              </Link>
            </div>
          ) : null}

          {status === 'ready' && agents.length > 0 ? (
            <ul className="grid gap-4 lg:grid-cols-2">
              {agents.map((agent) => (
                <AgentCard
                  key={agent.product.id}
                  agent={agent}
                  copy={copy}
                  locale={locale}
                  onRun={setRunAgent}
                  onOpenPackage={setPackageAgent}
                  onRequest={setRequestAgent}
                  lastReport={lastAeoReport}
                />
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      {/* Запуск и пакет живут отдельными слоями: диалог разрешён каноном стекла,
          карточки списка остаются матовыми (бюджет 90/9/1, GLASS.md §6). */}
      {runAgent ? (
        <AxRunDialog
          agent={runAgent}
          lang={locale}
          open
          onOpenChange={(next) => {
            if (!next) setRunAgent(null);
          }}
          onCompleted={() => setReloadKey((key) => key + 1)}
          onOpenPackage={() => {
            setPackageAgent(runAgent);
            setRunAgent(null);
          }}
        />
      ) : null}

      {packageAgent ? (
        <AxPackageDialog
          agent={packageAgent}
          lang={locale}
          open
          onOpenChange={(next) => {
            if (!next) setPackageAgent(null);
          }}
        />
      ) : null}

      {/* AEO — assisted: клиент оставляет бриф, прогон и PDF делает студия. */}
      {requestAgent ? (
        <AeoRequestDialog
          agent={requestAgent}
          lang={locale}
          open
          defaultUrl={session?.account?.domain ?? ''}
          onOpenChange={(next) => {
            if (!next) setRequestAgent(null);
          }}
        />
      ) : null}
    </div>
  );
}

type AgentStatusKey = 'active' | 'suspended' | 'expired' | 'revoked';

function statusKey(status: string): AgentStatusKey {
  if (status === 'suspended' || status === 'expired' || status === 'revoked') return status;
  return 'active';
}

function AgentCard({
  agent,
  copy,
  locale,
  onRun,
  onOpenPackage,
  onRequest,
  lastReport,
}: {
  agent: EntitlementDto;
  copy: MarketplaceCopy;
  locale: MarketplaceLang;
  onRun: (agent: EntitlementDto) => void;
  onOpenPackage: (agent: EntitlementDto) => void;
  onRequest: (agent: EntitlementDto) => void;
  /** Последний completed-отчёт аккаунта: id + профиль товара. */
  lastReport?: LatestAeoReport | null;
}) {
  const text = agent.product.copy[locale] ?? agent.product.copy.ru;
  const ax = axCopy(locale);
  const expires = formatDate(agent.expiresAt, locale);
  const left = daysLeft(agent.expiresAt);
  const ratio = agent.usage ? usageRatio(agent.usage.usedRuns, agent.usage.limitRuns) : null;
  const expired = !agent.usable;
  const status = expired ? 'expired' : statusKey(agent.status);
  /*
   * Разовые аудиты (AEO, Web3 Trust, B2A Readiness) переведены в assisted:
   * self-serve запуска нет. Источник — общий список `isOneTimeProduct`, а не
   * сравнение слага: каждый следующий товар не должен остаться без брифа.
   */
  const isOneTimeAudit = isOneTimeProduct(agent.product.slug);
  const isAssisted = agent.product.deliveryMode === 'assisted' || isOneTimeAudit;
  /*
   * «Открыть отчёт» — только если последний отчёт аккаунта принадлежит ЭТОМУ
   * товару. Иначе у клиента с AEO-отчётом карточка B2A открывала бы чужой отчёт
   * и не давала отправить бриф (потеря продажи).
   */
  const openReportId =
    isOneTimeAudit &&
    lastReport &&
    lastReport.profile === profileForProductSlug(agent.product.slug).id
      ? lastReport.id
      : null;
  /** У связки/подписки нет собственного runtime — кнопки запуска быть не должно. */
  const isPackaging =
    agent.product.kind === 'bundle' || agent.product.kind === 'subscription';
  /** Пакет файлов есть только у AX-дизайнера: остальным он показывал бы пустоту. */
  const showPackage = !isAssisted && !isPackaging && agent.product.slug === 'ax-designer';

  // «Использовано 2 из 5» показываем, только если сервер прислал расход И
  // у тарифа есть числовой лимит. Иначе печатаем сам лимит.
  const usedLabel =
    agent.usage && agent.usage.limitRuns !== null
      ? copy.myAgents.usedOf(agent.usage.usedRuns, agent.usage.limitRuns)
      : null;

  return (
    <li
      className={cn(
        'flex flex-col rounded-agentos border bg-agentos-card p-5',
        expired ? 'border-agentos-line opacity-80' : 'border-agentos-line',
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
          <ProductIcon icon={agent.product.icon} category={agent.product.category} size={18} />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="truncate text-h3 text-agentos-ink">{text.name}</h2>
          <p className="mt-0.5 text-meta text-agentos-muted">
            {copy.myAgents.tierLabel}: {agent.tier.title}
          </p>
        </div>

        <span
          className={cn(
            'inline-flex flex-none items-center gap-1.5 rounded-full border px-2.5 py-1 text-meta',
            expired
              ? 'border-agentos-line bg-agentos-bg text-agentos-muted'
              : 'border-agentos-line bg-agentos-bg text-agentos-graphite',
          )}
        >
          <span
            className={cn('h-1.5 w-1.5 rounded-full', expired ? 'bg-agentos-faint' : 'bg-agentos-up')}
            aria-hidden="true"
          />
          {copy.myAgents.statuses[status]}
        </span>
      </div>

      <dl className="mt-4 grid gap-2 border-t border-agentos-line pt-3 text-small">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-agentos-muted">{copy.myAgents.tierLabel}</dt>
          <dd className="tabular-nums text-agentos-ink">
            {expires
              ? copy.myAgents.expiresOn(expires)
              : copy.myAgents.forever}
            {typeof left === 'number' && left <= 0 ? ` · ${copy.myAgents.expired}` : ''}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3">
          <dt className="text-agentos-muted">{copy.myAgents.usedLabel}</dt>
          <dd className="tabular-nums text-agentos-ink">
            {usedLabel ?? copy.myAgents.unlimitedLabel}
          </dd>
        </div>
      </dl>

      {ratio !== null ? (
        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-agentos-soft"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio * 100)}
        >
          <div className="h-full rounded-full bg-agentos-ink" style={{ width: `${Math.round(ratio * 100)}%` }} />
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
        <span className="inline-flex items-center gap-1.5 text-meta text-agentos-subtle">
          <Check size={12} strokeWidth={2} aria-hidden="true" />
          {copy.myAgents.capabilities(agent.capabilities.length)}
        </span>

        <div className="flex items-center gap-2">
          {showPackage ? (
            <button
              type="button"
              onClick={() => onOpenPackage(agent)}
              className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-3.5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              <Files size={14} strokeWidth={1.8} aria-hidden="true" />
              {ax.package}
            </button>
          ) : null}

          {isPackaging ? null : isAssisted ? (
            isOneTimeAudit ? (
              openReportId ? (
                <Link
                  href={`/dashboard/aeo/${openReportId}`}
                  className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  <FileText size={14} strokeWidth={1.8} aria-hidden="true" />
                  {copy.myAgents.openReport}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => onRequest(agent)}
                  disabled={expired}
                  className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Send size={14} strokeWidth={1.8} aria-hidden="true" />
                  {copy.myAgents.request}
                </button>
              )
            ) : (
              <a
                href={TELEGRAM}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                <Send size={14} strokeWidth={1.8} aria-hidden="true" />
                {copy.myAgents.request}
              </a>
            )
          ) : (
            <button
              type="button"
              onClick={() => onRun(agent)}
              disabled={expired}
              className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Play size={14} strokeWidth={1.8} aria-hidden="true" />
              {ax.run}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function AgentsSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            className="animate-pulse rounded-agentos border border-agentos-line bg-agentos-card p-5"
            aria-hidden="true"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-control bg-agentos-soft" />
              <div className="h-4 w-40 rounded-control bg-agentos-soft" />
            </div>
            <div className="mt-4 h-3 w-full rounded-control bg-agentos-soft" />
            <div className="mt-2 h-3 w-2/3 rounded-control bg-agentos-soft" />
            <div className="mt-6 h-10 w-32 rounded-control bg-agentos-soft" />
          </div>
        ))}
      </div>
    </div>
  );
}
