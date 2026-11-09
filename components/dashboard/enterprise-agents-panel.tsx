'use client';

import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

import type { Account } from '@/lib/accounts/types';
import type { Agent } from '@/lib/agents/types';
import { HR_HUNTER_SLUG } from '@/lib/dashboard-scope';
import { cn } from '@/lib/utils';
import { LoadingState } from '@/components/ui/loading-state';
import { IntelligenceBadge } from '@/components/ui/intelligence-badge';
import { Card } from './ui';
import { useDashboardI18n } from './i18n';

/**
 * «Агенты» — реальный ростер клиента из `GET /api/dashboard/agents`.
 *
 * Сервер отдаёт только агентов с `category === 'client'`, поэтому внутренние
 * агенты студии (meta-agent, seo-auditor, link-checker и т. п.) сюда не
 * попадают. Локальный фильтр по категории ниже — страховка на случай
 * рассинхрона сервера, а не альтернативный источник данных: своих агентов
 * панель не придумывает.
 *
 * Мок-метрики (нагрузка, задачи сегодня, успех, последний запуск) убраны:
 * таких цифр у настоящих агентов пока нет, а выдуманные проценты в кабинете
 * клиента хуже пустого места.
 */

/**
 * Поля ответа, которые рисует панель.
 *
 * Полный `AgentDto` — это `Agent` из `lib/agents/types.ts` без `createdAt`;
 * панели не нужны ни `priority`, ни `agentType`, ни `createdAt`, поэтому тип
 * сужен через `Pick`, а не скопирован в компонент.
 */
type ClientAgent = Pick<
  Agent,
  'id' | 'slug' | 'name' | 'description' | 'status' | 'frequency' | 'category'
>;

type AgentsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; agents: ClientAgent[] };

/** Ошибка из тела ответа: на 401/500 сервер присылает `{ ok: false, error }`. */
function serverError(payload: unknown): string {
  if (
    payload &&
    typeof payload === 'object' &&
    typeof (payload as { error?: unknown }).error === 'string'
  ) {
    return (payload as { error: string }).error.trim();
  }

  return '';
}

/** Один агент из ответа; `null` — формат не тот, что в контракте. */
function toClientAgent(value: unknown): ClientAgent | null {
  if (!value || typeof value !== 'object') return null;

  const agent = value as Partial<ClientAgent>;
  const valid =
    typeof agent.id === 'string' &&
    typeof agent.slug === 'string' &&
    typeof agent.name === 'string' &&
    typeof agent.description === 'string' &&
    typeof agent.frequency === 'string' &&
    (agent.status === 'idle' || agent.status === 'running') &&
    agent.category === 'client';

  return valid ? (agent as ClientAgent) : null;
}

/**
 * Список агентов из тела ответа; `null` — форма ответа не совпала с контрактом.
 *
 * Фильтр `category === 'client'` уже сделан на сервере, но список рисуется в
 * кабинете клиента: лишняя проверка здесь стоит один `===` и убирает целый
 * класс утечек, если серверная выборка однажды изменится.
 */
function readAgents(payload: unknown): ClientAgent[] | null {
  if (!payload || typeof payload !== 'object') return null;

  const { agents } = payload as { agents?: unknown };
  if (!Array.isArray(agents)) return null;

  return agents
    .map(toClientAgent)
    .filter((agent): agent is ClientAgent => agent !== null);
}

export function EnterpriseAgentsPanel({ account }: { account: Account | null }) {
  const { t } = useDashboardI18n();
  const copy = t.enterprise.agents;
  const company = account?.clinicName?.trim() || t.nav.accountFallback;
  const [state, setState] = useState<AgentsState>({ status: 'loading' });
  /** Id агента, который запускается прямо сейчас: кнопка занята до ответа. */
  const [runningId, setRunningId] = useState<string | null>(null);
  /** Результат последнего запуска: подпись показывается под карточкой агента. */
  const [notice, setNotice] = useState<{
    agentId: string;
    status: 'ok' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    // Сессия кабинета — HttpOnly-cookie: токен вручную не передаём, а
    // credentials: 'same-origin' оставляет это поведение явным. AbortController
    // снимает запрос при размонтировании, чтобы не было setState после unmount.
    const controller = new AbortController();

    const load = async () => {
      try {
        const response = await fetch('/api/dashboard/agents', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload: unknown = await response.json().catch(() => null);

        if (!response.ok) {
          setState({ status: 'error', message: serverError(payload) });
          return;
        }

        const agents = readAgents(payload);
        setState(agents ? { status: 'ready', agents } : { status: 'error', message: '' });
      } catch (fetchError) {
        // AbortError — это размонтирование, а не сбой загрузки.
        if (fetchError instanceof DOMException && fetchError.name === 'AbortError') return;

        setState({ status: 'error', message: '' });
      }
    };

    void load();

    return () => controller.abort();
  }, []);

  /**
   * Демо-запуск HR-агента. Настоящей модели здесь нет: сервер кладёт в
   * «Одобрения» подготовленный черновик с меткой `seed: 'demo'`, поэтому клик
   * безопасен и повторяем. Пока ждём ответ, кнопка занята и не даёт создать
   * вторую карточку случайным двойным кликом.
   */
  async function runAgent(agentId: string) {
    setRunningId(agentId);
    setNotice(null);

    try {
      const response = await fetch('/api/dashboard/agents/run', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agentId }),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        setNotice({
          agentId,
          status: 'error',
          text: serverError(payload) || copy.run.error,
        });
        return;
      }

      setNotice({ agentId, status: 'ok', text: copy.run.done });
    } catch {
      setNotice({ agentId, status: 'error', text: copy.run.error });
    } finally {
      setRunningId(null);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-[12px] leading-[1.6] text-agentos-muted">{company}</p>

      {state.status === 'loading' ? (
        <p role="status" className="text-[12px] leading-[1.6] text-agentos-muted"><LoadingState label={copy.loading} /></p>
      ) : state.status === 'error' ? (
        <p role="alert" className="text-[12px] leading-[1.6] text-agentos-muted">
          {state.message || copy.error}
        </p>
      ) : state.agents.length === 0 ? (
        <p className="text-[12px] leading-[1.6] text-agentos-muted">{copy.empty}</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {state.agents.map((agent) => (
            <Card key={agent.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        agent.status === 'running' ? 'bg-agentos-up' : 'bg-agentos-faint',
                      )}
                      aria-hidden="true"
                    />
                    {/* tracking/leading явно: глобальное правило h1,h2 в
                        globals.css задаёт витринную посадку, на 14px имя
                        агента слипалось в одно слово. */}
                    <h2 className="truncate text-[14px] font-semibold leading-tight tracking-[-0.2px] text-agentos-ink">
                      {agent.name}
                    </h2>
                    {/* Уровень аккаунта, а не потолок роли: в кабинете клиент
                        видит, что он купил. Реальную доступность данных всё
                        равно решает серверная проекция по этому же уровню. */}
                    <IntelligenceBadge level={account?.intelligenceLevel ?? 'standard'} size="xs" />
                  </div>
                  <p className="mt-1 text-[12px] leading-[1.6] text-agentos-muted">{agent.description}</p>
                </div>
                <span className="shrink-0 rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-agentos-muted">
                  {copy.status[agent.status === 'running' ? 'active' : 'idle']}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line pt-3">
                <p className="text-[11px] text-agentos-subtle">{agent.frequency}</p>
                {/* Кнопка — только у HR-охотника: остальные клиентские роли
                    пока не поддерживают запуск из кабинета, и рисовать им
                    неактивную кнопку значило бы обещать действие, которого нет. */}
                {agent.slug === HR_HUNTER_SLUG && (
                  <button
                    type="button"
                    onClick={() => void runAgent(agent.id)}
                    disabled={runningId !== null}
                    aria-busy={runningId === agent.id}
                    className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-2.5 text-[11px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {runningId === agent.id ? (
                      <ThinkingOrb state="working" size={20} label="Загрузка" />
                    ) : (
                      <Play size={12} strokeWidth={2.2} aria-hidden="true" />
                    )}
                    {runningId === agent.id ? copy.run.running : copy.run.button}
                  </button>
                )}
              </div>

              {notice?.agentId === agent.id && (
                <p
                  role={notice.status === 'error' ? 'alert' : 'status'}
                  className={cn(
                    'mt-2 text-[11px] leading-[1.5]',
                    notice.status === 'error' ? 'text-agentos-down' : 'text-agentos-upText',
                  )}
                >
                  {notice.text}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      <p className="text-[11px] leading-[1.6] text-agentos-subtle">{copy.realNote}</p>
    </div>
  );
}
