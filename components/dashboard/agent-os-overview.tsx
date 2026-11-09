'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, CreditCard, Play, TriangleAlert } from 'lucide-react';

import { useLanguage } from '@/components/i18n/language-provider';
import ProductIcon from '@/components/marketplace/product-icon';
import type { AccessResponse, EntitlementDto, EntitlementsResponse } from '@/lib/marketplace/api-types';
import { formatDate } from '@/lib/marketplace/catalog-ui';
import { cn } from '@/lib/utils';
import { LoadingState } from '@/components/ui/loading-state';

/**
 * Обзор Agent OS в кабинете.
 *
 * Источник — два серверных контракта:
 *   • `GET /api/marketplace/access` — подписка, состояние (trial/active/past_due),
 *     конец периода/grace и общий пул 1000 кредитов;
 *   • `GET /api/marketplace/entitlements` — купленные агенты и связки.
 *
 * Оба берут accountId из сессии и читают `subscriptions`/`entitlements`, а не
 * `accounts.plan`. Кнопка «Запустить» ведёт в `/dashboard/agents`: там живёт
 * модалка запуска с выбором режима и прогрессом (одна точка входа, без дубля).
 */

type Copy = {
  title: string;
  lead: string;
  subscriptionTitle: string;
  periodUntil: (date: string) => string;
  graceUntil: (date: string) => string;
  noSubscription: string;
  noSubscriptionText: string;
  connectOs: string;
  osPrice: string;
  creditsTitle: string;
  creditsUsed: (used: number, limit: number) => string;
  creditsLeft: (left: number) => string;
  agentsTitle: string;
  agentsLead: string;
  emptyAgents: string;
  emptyAgentsCta: string;
  launch: string;
  allAgents: string;
  buyAgent: string;
  loading: string;
  errorTitle: string;
  errorText: string;
  retry: string;
  states: Record<'trial' | 'active' | 'past_due' | 'expired' | 'revoked' | 'none', string>;
  tier: (tier: string) => string;
  until: (date: string) => string;
  forever: string;
  blocked: string;
};

const COPY: Record<'ru' | 'en', Copy> = {
  ru: {
    title: 'Agent OS',
    lead: 'Подписка, купленные агенты и кредиты — в одном кабинете.',
    subscriptionTitle: 'Подписка',
    periodUntil: (date) => `Оплачено до ${date}`,
    graceUntil: (date) => `Льготный период до ${date}`,
    noSubscription: 'Подписка не активна',
    noSubscriptionText:
      'Agent OS открывает кабинет и покупку агентов. Подключите подписку — доступ появится сразу после оплаты.',
    connectOs: 'Подключить ОС',
    osPrice: 'Agent OS · $29/мес',
    creditsTitle: 'Кредиты',
    creditsUsed: (used, limit) => `${used} из ${limit}`,
    creditsLeft: (left) => `Осталось ${left}`,
    agentsTitle: 'Мои агенты',
    agentsLead: 'Купленные агенты и связки. Запуск — из карточки.',
    emptyAgents: 'Пока ни одного агента. Выберите первого в каталоге.',
    emptyAgentsCta: 'В каталог',
    launch: 'Запустить',
    allAgents: 'Все агенты',
    buyAgent: 'Купить агента',
    loading: 'Загружаем кабинет…',
    errorTitle: 'Кабинет не ответил',
    errorText: 'Проверьте соединение и попробуйте ещё раз.',
    retry: 'Повторить',
    states: {
      trial: 'Пробный период',
      active: 'Активна',
      past_due: 'Ожидает оплаты',
      expired: 'Истекла',
      revoked: 'Отозвана',
      none: 'Не подключена',
    },
    tier: (tier) => `Тариф ${tier}`,
    until: (date) => `до ${date}`,
    forever: 'Бессрочно',
    blocked: 'Аккаунт заблокирован администратором',
  },
  en: {
    title: 'Agent OS',
    lead: 'Subscription, purchased agents and credits in one dashboard.',
    subscriptionTitle: 'Subscription',
    periodUntil: (date) => `Paid until ${date}`,
    graceUntil: (date) => `Grace until ${date}`,
    noSubscription: 'Subscription is not active',
    noSubscriptionText:
      'Agent OS unlocks the dashboard and agent purchases. Subscribe — access appears right after payment.',
    connectOs: 'Connect OS',
    osPrice: 'Agent OS · $29/mo',
    creditsTitle: 'Credits',
    creditsUsed: (used, limit) => `${used} of ${limit}`,
    creditsLeft: (left) => `${left} left`,
    agentsTitle: 'My agents',
    agentsLead: 'Purchased agents and bundles. Launch from the card.',
    emptyAgents: 'No agents yet. Pick your first one in the catalog.',
    emptyAgentsCta: 'Open catalog',
    launch: 'Launch',
    allAgents: 'All agents',
    buyAgent: 'Buy an agent',
    loading: 'Loading dashboard…',
    errorTitle: 'Dashboard did not respond',
    errorText: 'Check the connection and try again.',
    retry: 'Retry',
    states: {
      trial: 'Trial',
      active: 'Active',
      past_due: 'Payment due',
      expired: 'Expired',
      revoked: 'Revoked',
      none: 'Not connected',
    },
    tier: (tier) => `${tier} tier`,
    until: (date) => `until ${date}`,
    forever: 'Perpetual',
    blocked: 'Account is blocked by an administrator',
  },
};

function statusTone(state: keyof Copy['states']): string {
  if (state === 'active' || state === 'trial') return 'border-agentos-ink text-agentos-ink';
  if (state === 'past_due') return 'border-agentos-line text-agentos-ink';
  return 'border-agentos-line text-agentos-muted';
}

export default function AgentOsOverview() {
  const { lang } = useLanguage();
  const locale = lang === 'en' ? 'en' : 'ru';
  const copy = COPY[locale];

  const [access, setAccess] = useState<AccessResponse | null>(null);
  const [agents, setAgents] = useState<EntitlementDto[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const [accessResponse, agentsResponse] = await Promise.all([
          fetch('/api/marketplace/access/', {
            signal: controller.signal,
            headers: { accept: 'application/json' },
          }),
          fetch('/api/marketplace/entitlements/', {
            signal: controller.signal,
            headers: { accept: 'application/json' },
          }),
        ]);

        if (accessResponse.status === 401 || agentsResponse.status === 401) {
          setStatus('error');
          return;
        }

        const accessPayload = (await accessResponse.json()) as AccessResponse;
        const agentsPayload = (await agentsResponse.json()) as EntitlementsResponse;

        if (!accessResponse.ok || !accessPayload.ok || !accessPayload.access) {
          setStatus('error');
          return;
        }

        setAccess(accessPayload);
        setAgents(agentsResponse.ok && agentsPayload.ok && Array.isArray(agentsPayload.agents)
          ? agentsPayload.agents
          : []);
        setStatus('ready');
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      }
    }

    void load();
    return () => controller.abort();
  }, [reloadKey]);

  if (status === 'loading') {
    return (
      <div className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:px-8">
        <p role="status" className="text-small text-agentos-muted"><LoadingState label={copy.loading} /></p>
      </div>
    );
  }

  if (status === 'error' || !access?.access) {
    return (
      <div className="mx-auto w-full max-w-[1100px] px-5 py-16 sm:px-8">
        <div role="alert" className="rounded-agentos border border-agentos-line bg-agentos-card p-8 text-center">
          <h1 className="text-h3 text-agentos-ink">{copy.errorTitle}</h1>
          <p className="mx-auto mt-2 max-w-[440px] text-small text-agentos-muted">{copy.errorText}</p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="mt-5 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {copy.retry}
          </button>
        </div>
      </div>
    );
  }

  const snapshot = access.access;
  const credits = access.credits ?? null;
  const subscription = access.subscription ?? null;
  const live = snapshot.state === 'trial' || snapshot.state === 'active' || snapshot.state === 'past_due';
  const periodEnd = subscription?.periodEnd ?? snapshot.periodEnd;
  const graceEnd = snapshot.graceEndsAt;
  const ratio = credits && credits.limit > 0 ? Math.min(1, credits.used / credits.limit) : 0;

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <div className="mx-auto w-full max-w-[1100px] px-5 py-10 sm:px-8 sm:py-14">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-h2 text-agentos-ink">{copy.title}</h1>
            <p className="mt-3 max-w-[620px] text-body text-agentos-muted">{copy.lead}</p>
          </div>
          <Link
            href="/dashboard/agents"
            className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-4 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {copy.allAgents}
            <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
          </Link>
        </header>

        {snapshot.blocked ? (
          <p role="alert" className="mt-6 flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-card p-4 text-small text-agentos-ink">
            <TriangleAlert size={16} strokeWidth={1.8} aria-hidden="true" className="mt-0.5 shrink-0" />
            {copy.blocked}
          </p>
        ) : null}

        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          {/* Подписка */}
          <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-eyebrow uppercase text-agentos-subtle">{copy.subscriptionTitle}</h2>
              <span className={cn('rounded-full border px-2 py-0.5 text-meta', statusTone(snapshot.state))}>
                {copy.states[snapshot.state]}
              </span>
            </div>

            {live ? (
              <div className="mt-4 space-y-1.5">
                {periodEnd ? (
                  <p className="text-small text-agentos-muted">{copy.periodUntil(formatDate(periodEnd, locale) ?? '')}</p>
                ) : null}
                {snapshot.state === 'past_due' && graceEnd ? (
                  <p className="text-small text-agentos-muted">{copy.graceUntil(formatDate(graceEnd, locale) ?? '')}</p>
                ) : null}
                {subscription ? (
                  <p className="text-meta text-agentos-subtle">{copy.tier(subscription.planId)}</p>
                ) : null}
              </div>
            ) : (
              <div className="mt-4">
                <p className="text-small text-agentos-ink">{copy.noSubscription}</p>
                <p className="mt-2 max-w-[420px] text-small text-agentos-muted">{copy.noSubscriptionText}</p>
                <Link
                  href="/pricing"
                  className="mt-4 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  {copy.connectOs}
                </Link>
                <p className="mt-2 text-meta text-agentos-subtle">{copy.osPrice}</p>
              </div>
            )}
          </section>

          {/* Кредиты */}
          <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
            <div className="flex items-center gap-2">
              <CreditCard size={15} strokeWidth={1.7} aria-hidden="true" className="text-agentos-muted" />
              <h2 className="text-eyebrow uppercase text-agentos-subtle">{copy.creditsTitle}</h2>
            </div>

            {credits ? (
              <>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <p className="text-h2 tabular-nums text-agentos-ink">
                    {credits.used}
                    <span className="text-h3 text-agentos-muted"> / {credits.limit}</span>
                  </p>
                  <p className="text-small text-agentos-muted">{copy.creditsLeft(credits.remaining)}</p>
                </div>
                <div
                  className="mt-4 h-2 w-full overflow-hidden rounded-full bg-agentos-soft"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={credits.limit}
                  aria-valuenow={Math.min(credits.used, credits.limit)}
                  aria-label={copy.creditsUsed(credits.used, credits.limit)}
                >
                  <div
                    className="h-full rounded-full bg-agentos-ink"
                    style={{ width: `${Math.round(ratio * 100)}%` }}
                  />
                </div>
                <p className="mt-3 text-meta text-agentos-subtle">
                  {copy.creditsUsed(credits.used, credits.limit)}
                </p>
              </>
            ) : (
              <p className="mt-4 text-small text-agentos-muted">—</p>
            )}
          </section>
        </div>

        {/* Агенты */}
        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-h3 text-agentos-ink">{copy.agentsTitle}</h2>
              <p className="mt-1 text-small text-agentos-muted">{copy.agentsLead}</p>
            </div>
            <Link
              href="/marketplace"
              className="text-small text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink"
            >
              {copy.buyAgent}
            </Link>
          </div>

          {agents.length === 0 ? (
            <div className="mt-5 rounded-agentos border border-agentos-line bg-agentos-card p-8 text-center">
              <p className="text-small text-agentos-muted">{copy.emptyAgents}</p>
              <Link
                href="/marketplace"
                className="mt-5 inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
              >
                {copy.emptyAgentsCta}
              </Link>
            </div>
          ) : (
            <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {agents.map((agent) => {
                const text = agent.product.copy[locale] ?? agent.product.copy.ru;
                return (
                  <li
                    key={agent.product.id}
                    className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                        <ProductIcon
                          icon={agent.product.icon}
                          category={agent.product.category}
                          size={17}
                        />
                      </span>
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-meta',
                          agent.usable
                            ? 'border-agentos-line text-agentos-ink'
                            : 'border-agentos-line text-agentos-muted',
                        )}
                      >
                        {copy.tier(agent.tier.tier)}
                      </span>
                    </div>

                    <h3 className="mt-4 text-h3 text-agentos-ink">{text.name}</h3>
                    <p className="mt-1 line-clamp-2 text-small text-agentos-muted">{text.summary}</p>
                    <p className="mt-3 text-meta text-agentos-subtle">
                      {agent.expiresAt
                        ? copy.until(formatDate(agent.expiresAt, locale) ?? '')
                        : copy.forever}
                    </p>

                    <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                      {agent.usable ? (
                        <Link
                          href="/dashboard/agents"
                          className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-meta font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                        >
                          <Play size={13} strokeWidth={1.8} aria-hidden="true" />
                          {copy.launch}
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-meta text-agentos-muted">
                          <TriangleAlert size={13} strokeWidth={1.8} aria-hidden="true" />
                          {copy.states.expired}
                        </span>
                      )}
                      <CheckCircle2
                        size={14}
                        strokeWidth={1.8}
                        aria-hidden="true"
                        className={agent.usable ? 'text-agentos-ink' : 'text-agentos-faint'}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
