'use client';

import { publicPath } from '@/lib/site';
import type { Account } from '@/lib/accounts/types';
import type { AdminMetrics } from './metrics-types';
import type { CroAlert } from '@/lib/cro/types';
import type { AdminPartnersSnapshot } from '@/lib/partners/types';
// Только тип: ставка продукта нужна админке для подписи, а не для расчёта.
import type { PartnerProduct } from '@/lib/partners/products';
import type { Agent, AgentBrief, AgentLesson, AgentRun, AgentSummary, CrawlerBrief, CreateTaskInput, OrchestratorRunResult, OrchestratorSessionStatus, OrchestratorStatusSnapshot, Task, TaskRun, UpdateTaskInput } from '@/lib/agents/types';
// Только тип: lib/agents/action-types.ts — чистый модуль, но в бандл нужен лишь контракт.
import type { ActionStatus, AgentDraft } from '@/lib/agents/action-types';
// Только тип: контракт Developer Mode — чистые типы, без node:* и без стора.
import type { DevProposal } from './dev-mode';
import type { DevSessionControlSnapshot } from './dev-mode';
// Только тип: lib/agents/audit.ts тянет node:fs/Supabase и в бандл попадать не должен.
import type { AgentAuditEntry } from '@/lib/agents/audit';
// Только тип: lib/agents/store.ts читает node:fs/Supabase — в бандл нельзя.
import type { AgentRunHeader } from '@/lib/agents/store';
// Только тип: lib/agents/pipeline.ts читает сторы (node:fs/Supabase) — в бандл нельзя.
import type { PipelineSnapshot } from '@/lib/agents/pipeline';
// Только типы: контракт бэклога чистый, без node:* и без чтения файла.
import type { BacklogItemView, BacklogMeta } from '@/lib/backlog/types';
// Только тип: lib/admin/chat.ts поднимает Supabase и LLM-лестницу — в бандл нельзя.
import type { AdminChatEntry, AdminChatThread } from './chat';
import type {
  AdminChatMessage,
  AdminDialogRow,
  AdminLeadProductOption,
  AdminLeadRow,
  AdminOrderRow,
  AdminOrderSummary,
  AdminOverview,
  PaidPlan,
  PaymentCurrency,
  PaymentMethod,
} from './types';
// Только типы: журнал x402 (`x402_payments`, миграция 126) — изоморфный контракт.
import type { AdminX402PaymentRow, AdminX402PaymentsSummary } from './types';
// Только тип: агрегаты AgentOps читают Supabase — в клиентский бандл нельзя.
import type {
  AgentOpsAdminOverview,
  AgentOpsAgentResponse,
  AgentOpsRequestsResponse,
} from './agentops';
// Только типы: контракт конкурентной разведки изоморфный, без node:* и Supabase.
import type {
  Competitor,
  CompetitorCard,
  CompetitorDetail,
  CompetitorFacts,
  CompetitorLifecycleStatus,
  CompetitorReport,
  CompetitorRunSummary,
} from '@/lib/competitors/types';
// Только типы: контракт микро-датасетов изоморфный, без Supabase и node:*.
import type {
  AdminDatasetDetail,
  AdminDatasetDetailResult,
  AdminDatasetInputSkip,
  AdminDatasetInputWarning,
  AdminDatasetListResult,
  AdminDatasetSummary,
  CreateAdminDatasetInput,
  CreateAdminDatasetResult,
} from '@/lib/datasets/admin-types';
import type { AdminBlogPost, AdminBlogSaveInput, BlogDraft, BlogNiche, BlogTopicIdea } from '@/lib/blog-types';
// Только тип: lib/admin/content-calendar.ts читает node:fs и в бандл попадать не должен.
import type { ContentCalendarEntry } from './content-calendar';
// Только тип: контракт Контент-центра чистый, без node:* и Supabase.
import type { ContentCenterPayload } from '@/lib/content/types';
// Только тип: lib/admin/watchdog.ts читает стор и журнал аудита — в бандл нельзя.
import type { WatchdogStatus } from './watchdog';
// Только тип: контракт воронок — чистые типы, без node:* и без стора.
import type { FunnelsReport, FunnelWindow } from './funnels/types';
// Только тип: lib/admin/notifications.ts читает стор и журнал — в бандл нельзя.
import type { AdminNotificationsFeed } from './notifications';
import type { MigrationStatus } from '@/lib/agents/tools/migration-checker';
import type {
  ClientCompetitor,
  ClientIntelligenceArtifacts,
  ClientVisualAudit,
} from '@/lib/intelligence/types';
// Только тип: lib/outreach/admin-run.ts тянет LLM/стор и в бандл попадать не должен.
import type { OutreachRunStats } from '@/lib/outreach/admin-run';
// Только тип: lib/outreach/crawl.ts тянет playwright и стор — в бандл нельзя.
import type { CrawlStats } from '@/lib/outreach/crawl';
// Только типы домена: lib/outreach/types.ts изоморфный (один zod) и безопасен.
import type { OutreachProspect, ProspectInput } from '@/lib/outreach/types';
import type { Project, ProjectStatus, ProjectType, Retainer, RetainerStatus } from '@/lib/types';
// Только тип: контракт промптбуков, без импорта zod в клиентский бандл.
import type {
  Promptbook,
  PromptbookDraft,
  PromptbookFile,
  PromptbookStorage,
} from '@/lib/promptbooks/types';

/**
 * Клиентский слой админки: только вызовы /api/admin/*.
 *
 * Никаких логинов и паролей в бандле нет. Проверка кредов и подпись куки —
 * на сервере; здесь мы лишь показываем результат и читаем обзор.
 *
 * `publicPath` добавляет basePath: на GitHub Pages сайт живёт в /mono, и
 * голый `/api/...` ушёл бы мимо сборки. В статическом экспорте сами роуты не
 * публикуются — `available: false` честно сообщает об этом интерфейсу.
 */

const API_BASE = publicPath('/api/admin');

/**
 * URL админского роута с завершающим слэшем (trailingSlash: true).
 *
 * Слэш добавляется к pathname, а не ко всей строке: наивное `path + '/'` для
 * `/blog?includeAll=true` дало бы `?includeAll=true/`, сервер увидел бы
 * значение `true/` вместо `true`, и черновики в списке блога пропали бы.
 * Query остаётся в конце без изменений.
 */
function adminApiUrl(path: string): string {
  const queryIndex = path.indexOf('?');
  const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : path.slice(queryIndex + 1);
  const base = `${API_BASE}${pathname.replace(/\/+$/, '')}/`;
  return query ? `${base}?${query}` : base;
}

export interface AdminSessionState {
  /** Есть ли на этом хосте серверный API админки. */
  available: boolean;
  authenticated: boolean;
  /** Заданы ли ADMIN_LOGIN/ADMIN_PASSWORD на сервере. */
  configured: boolean;
  login?: string;
}

export interface AdminLoginResult {
  ok: boolean;
  error?: string;
  /** true — API админки недоступен (статическая сборка или сервер упал). */
  unavailable?: boolean;
}

export type AdminOverviewResult =
  | { ok: true; overview: AdminOverview }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

type PostResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'offline' }
  | { kind: 'error'; status: number; error: string };

async function post<T>(path: string, body?: unknown): Promise<PostResult<T>> {
  let response: Response;

  try {
    // trailingSlash: true — все роуты Next живут с завершающим слэшем. Без него
    // fetch получает 308 и повторяет POST, тратя лишний round-trip.
    const url = adminApiUrl(path);

    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      cache: 'no-store',
      // Кука admin_token HttpOnly; fetch отправляет её при same-origin.
      credentials: 'same-origin',
    });
  } catch {
    return { kind: 'offline' };
  }

  // 404/405/501 — статический хостинг без API. Это не ошибка ввода.
  if (response.status === 404 || response.status === 405 || response.status === 501) {
    return { kind: 'offline' };
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return { kind: 'offline' };
  }

  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    return { kind: 'error', status: response.status, error: payload.error || 'Не удалось выполнить запрос' };
  }
  return { kind: 'ok', data: payload as T };
}

/**
 * GET-двойник `post`: те же правила offline/error, чтобы polling-эндпоинт
 * оркестратора не изобретал собственный разбор ответов.
 */
async function get<T>(path: string): Promise<PostResult<T>> {
  let response: Response;

  try {
    response = await fetch(adminApiUrl(path), {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch {
    return { kind: 'offline' };
  }

  if (response.status === 404 || response.status === 405 || response.status === 501) {
    return { kind: 'offline' };
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return { kind: 'offline' };
  }

  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    return { kind: 'error', status: response.status, error: payload.error || 'Не удалось выполнить запрос' };
  }
  return { kind: 'ok', data: payload as T };
}

/** Есть ли живая сессия администратора. Не бросает: сеть/статика — не исключение. */
export async function adminSession(): Promise<AdminSessionState> {
  const result = await post<{ authenticated: boolean; configured: boolean; login?: string }>('/session');

  if (result.kind !== 'ok') {
    return { available: false, authenticated: false, configured: false };
  }

  return {
    available: true,
    authenticated: Boolean(result.data.authenticated),
    configured: Boolean(result.data.configured),
    login: result.data.login,
  };
}

/** Вход: сервер сам сверяет env и ставит HttpOnly-куку. */
export async function adminLogin(login: string, password: string): Promise<AdminLoginResult> {
  const result = await post<{ ok: true }>('/login', { login, password });

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error:
        'API админки недоступен. На статической сборке (GitHub Pages) серверных роутов нет — откройте сайт на Render или запустите npm run dev.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, error: result.error };
  }
  return { ok: true };
}

export async function adminLogout(): Promise<void> {
  await post('/logout');
}

/** Текущий срез клиентов и аналитики. */
export async function fetchAdminOverview(): Promise<AdminOverviewResult> {
  const result = await post<{ ok: true; overview: AdminOverview }>('/overview');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, overview: result.data.overview };
}

export type AdminMetricsResult =
  | { ok: true; metrics: AdminMetrics }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Агрегированные метрики для /admin и /admin/analytics. */
export async function fetchAdminMetrics(): Promise<AdminMetricsResult> {
  const result = await post<{ ok: true; metrics: AdminMetrics }>('/metrics');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API метрик недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, metrics: result.data.metrics };
}

export type AdminFunnelsResult =
  | { ok: true; report: FunnelsReport }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Снимок воронок за окно.
 *
 * Только агрегаты: сервер не отдаёт email и телефоны, а список на отметку
 * выполнения состоит из id сессий и сумм. Поэтому ответ можно смело держать в
 * состоянии панели, не думая о PII.
 */
export async function fetchAdminFunnels(windowDays: FunnelWindow): Promise<AdminFunnelsResult> {
  const result = await get<{ ok: true; report: FunnelsReport }>(`/funnels?window=${windowDays}`);

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API воронок недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, report: result.data.report };
}

export interface AdminFulfillResult {
  ok: boolean;
  fulfilledAt?: string | null;
  error?: string;
  reason?: string;
}

/** Отметить гостевой AEO-счёт выполненным. Сервер сам сверяет статус оплаты. */
export async function fulfillAeoSession(sessionId: string): Promise<AdminFulfillResult> {
  const result = await post<{ ok: true; fulfilledAt: string | null }>('/funnels/fulfill', {
    sessionId,
  });

  if (result.kind === 'offline') {
    return { ok: false, error: 'API воронок недоступен.' };
  }
  if (result.kind === 'error') {
    return { ok: false, error: result.error };
  }
  return { ok: true, fulfilledAt: result.data.fulfilledAt };
}

export type AdminCroResult =
  | { ok: true; cro: CroAlert }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * CRO-алерт для баннера на «Обзоре».
 *
 * Отдельный запрос, а не поле `overview`: он читает очередь действий и счета,
 * которых в обзоре нет, и может отдать последний запуск агента. Падение CRO не
 * должно скрывать клиентов, поэтому ошибка здесь локальная.
 */
export async function fetchAdminCro(): Promise<AdminCroResult> {
  const result = await post<{ ok: true; cro: CroAlert }>('/cro');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API CRO недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, cro: result.data.cro };
}

export type AdminWatchdogResult =
  | { ok: true; watchdog: WatchdogStatus }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Состояние Watchdog для баннера на «Обзоре».
 *
 * Сервер считает тот же объект, из которого cron собирает Telegram-сообщение:
 * один расчёт на два канала, поэтому баннер и чат не расходятся. Отдельный
 * запрос, а не поле `overview`, — проверки читают очередь, запуски агентов и
 * журнал аудита, которых в обзоре клиентов нет.
 */
export async function fetchAdminWatchdog(): Promise<AdminWatchdogResult> {
  const result = await post<{ ok: true; watchdog: WatchdogStatus }>('/watchdog');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API Watchdog недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, watchdog: result.data.watchdog };
}

export type AdminNotificationsResult =
  | { ok: true; feed: AdminNotificationsFeed }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Лента уведомлений для вкладки «Уведомления».
 *
 * Отдельный запрос, как у CRO и Watchdog: панель читает журнал аудита, отчёты
 * агентов и имена задач, которых в обзоре нет. Ошибка локальная — вкладка
 * показывает баннер, остальные данные админки остаются.
 */
export async function fetchAdminNotifications(limit = 100): Promise<AdminNotificationsResult> {
  const result = await request<{ ok: true; feed: AdminNotificationsFeed }>(
    `/notifications?limit=${encodeURIComponent(String(limit))}`,
    'GET',
  );

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API уведомлений недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, feed: result.data.feed };
}

export interface ActivatePlanInput {
  accountId: string;
  /** Легаси-поле: продаётся только `os-base`, сервер его игнорирует. */
  plan?: PaidPlan;
  amount: number;
  paidAt: string;
  method: PaymentMethod;
  note?: string;
  /** Легаси-поле: после Big Bang принимается только USD. */
  currency?: PaymentCurrency;
  /** Сколько периодов оплачено (1 = месяц). Продлевает срок подписки. */
  periods?: number;
  /**
   * Продукт партнёрской программы: от него зависит ставка начисления
   * (20/15/10). Без продукта — прежние 20% (`referrals.commission_rate`).
   */
  product?: PartnerProduct;
}

export interface ActivatePlanResult {
  ok: boolean;
  error?: string;
  account?: Account;
  telegram?: { ok: boolean; error?: string };
}

/**
 * Активация тарифа. Сервер сам проверяет админ-сессию, пишет платёж и audit
 * log; клиент только показывает результат. Ошибка Telegram не отменяет
 * активацию — она возвращается отдельным флагом.
 */
export async function activatePlan(input: ActivatePlanInput): Promise<ActivatePlanResult> {
  const result = await post<{
    ok: true;
    account: Account;
    telegram: { ok: boolean; error?: string };
  }>('/accounts/plan', input);

  if (result.kind === 'offline') {
    return { ok: false, error: 'API админки недоступен. Откройте серверную версию сайта.' };
  }
  if (result.kind === 'error') {
    return { ok: false, error: result.error };
  }
  return { ok: true, account: result.data.account, telegram: result.data.telegram };
}

/* -------------------------------------------------------------------------- */
/* Партнёры                                                                   */
/* -------------------------------------------------------------------------- */

export type AdminPartnersResult =
  | { ok: true; snapshot: AdminPartnersSnapshot }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Таблица партнёров и задолженность. Отдельный запрос — не часть overview. */
export async function fetchAdminPartners(): Promise<AdminPartnersResult> {
  const result = await post<{ ok: true; snapshot: AdminPartnersSnapshot }>('/partners');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') {
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, snapshot: result.data.snapshot };
}

export interface PartnerPayoutResult {
  ok: boolean;
  error?: string;
  /** Сколько было выплачено этим действием. */
  paid?: number;
  snapshot?: AdminPartnersSnapshot;
  unavailable?: boolean;
}

/** «Отметить как выплачено»: обнуляет задолженность партнёра. */
export async function payoutPartner(partnerId: string): Promise<PartnerPayoutResult> {
  const result = await post<{ ok: true; paid: number; snapshot: AdminPartnersSnapshot }>(
    '/partners/payout',
    { partnerId },
  );

  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию сайта.' };
  }
  if (result.kind === 'error') {
    return { ok: false, error: result.error };
  }
  return { ok: true, paid: result.data.paid, snapshot: result.data.snapshot };
}

/* -------------------------------------------------------------------------- */
/* Задачи и агенты                                                            */
/* -------------------------------------------------------------------------- */

type RequestResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'offline' }
  | { kind: 'error'; status: number; error: string; code?: string };

async function request<T>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: unknown,
  signal?: AbortSignal,
): Promise<RequestResult<T>> {
  let response: Response;
  try {
    const url = adminApiUrl(path);
    response = await fetch(url, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      credentials: 'same-origin',
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    // Отмена — не «офлайн» и не ошибка модели: вызывающий (Play/Stop) сам решает,
    // что показать. Остальные потребители сигнал не передают.
    if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      return { kind: 'error', status: 0, error: 'Запрос отменён', code: 'aborted' };
    }
    return { kind: 'offline' };
  }

  if (response.status === 404 || response.status === 405 || response.status === 501) {
    return { kind: 'offline' };
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) return { kind: 'offline' };

  const payload = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!response.ok) {
    return {
      kind: 'error',
      status: response.status,
      error: payload.error || 'Не удалось выполнить запрос',
      ...(payload.code ? { code: payload.code } : {}),
    };
  }
  return { kind: 'ok', data: payload as T };
}

export type AdminArtifactsResult =
  | { ok: true; artifacts: ClientIntelligenceArtifacts }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Артефакты интеллекта клиента: аудит и конкурентные заметки. */
export async function fetchAdminIntelligenceArtifacts(
  accountId: string,
): Promise<AdminArtifactsResult> {
  const result = await request<{ ok: true; artifacts: ClientIntelligenceArtifacts }>(
    `/accounts/intelligence/artifacts?accountId=${encodeURIComponent(accountId)}`,
    'GET',
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, artifacts: result.data.artifacts };
}

export type AdminVisualAuditResult =
  | { ok: true; audit: ClientVisualAudit }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function runAdminVisualAudit(accountId: string): Promise<AdminVisualAuditResult> {
  const result = await request<{ ok: true; audit: ClientVisualAudit }>(
    '/accounts/intelligence/artifacts',
    'POST',
    { accountId, action: 'audit' },
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, audit: result.data.audit };
}

export type AdminClientCompetitorsResult =
  | { ok: true; competitors: ClientCompetitor[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function saveAdminCompetitors(
  accountId: string,
  competitors: ClientCompetitor[],
): Promise<AdminClientCompetitorsResult> {
  const result = await request<{ ok: true; competitors: ClientCompetitor[] }>(
    '/accounts/intelligence/artifacts',
    'POST',
    { accountId, action: 'competitors', competitors },
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, competitors: result.data.competitors };
}

export type AdminTasksResult =
  | { ok: true; tasks: Task[]; agents: Agent[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Список задач и агентов (для формы создания). */
export async function fetchAdminTasks(): Promise<AdminTasksResult> {
  const result = await request<{ ok: true; tasks: Task[]; agents: Agent[] }>('/tasks', 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, tasks: result.data.tasks, agents: result.data.agents };
}

export type AdminTaskResult =
  | { ok: true; task: Task }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export type AdminCreateTaskPayload = Omit<CreateTaskInput, 'createdBy'>;

export async function createAdminTask(payload: AdminCreateTaskPayload): Promise<AdminTaskResult> {
  const result = await request<{ ok: true; task: Task }>('/tasks', 'POST', payload);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, task: result.data.task };
}

export async function updateAdminTask(id: string, patch: UpdateTaskInput): Promise<AdminTaskResult> {
  const result = await request<{ ok: true; task: Task }>(`/tasks/${id}`, 'PATCH', patch);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, task: result.data.task };
}

export async function deleteAdminTask(id: string): Promise<{ ok: boolean; error?: string }> {
  const result = await request<{ ok: true }>(`/tasks/${id}`, 'DELETE');
  if (result.kind === 'offline') return { ok: false, error: 'API админки недоступен.' };
  if (result.kind === 'error') return { ok: false, error: result.error };
  return { ok: true };
}

export type AdminRunResult =
  | { ok: true; run: TaskRun }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Ручной запуск задачи. Может занять до двух минут. */
export async function runAdminTask(id: string): Promise<AdminRunResult> {
  const result = await request<{ ok: true; run: TaskRun }>(`/tasks/${id}/run`, 'POST', {});
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, run: result.data.run };
}

export type AdminRunsResult =
  | { ok: true; runs: TaskRun[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminTaskRuns(id: string): Promise<AdminRunsResult> {
  const result = await request<{ ok: true; runs: TaskRun[] }>(`/tasks/${id}/runs`, 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, runs: result.data.runs };
}

export type AdminAgentsResult =
  | { ok: true; agents: AgentSummary[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminAgents(): Promise<AdminAgentsResult> {
  const result = await request<{ ok: true; agents: AgentSummary[] }>('/agents', 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, agents: result.data.agents };
}

/* -------------------------------------------------------------------------- */
/* Конкуренты                                                                 */
/* -------------------------------------------------------------------------- */

export type AdminCompetitorsResult =
  | { ok: true; competitors: CompetitorCard[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminCompetitors(): Promise<AdminCompetitorsResult> {
  const result = await request<{ ok: true; competitors: CompetitorCard[] }>(
    '/competitors',
    'GET',
  );
  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Откройте серверную версию.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, competitors: result.data.competitors };
}

export type AdminCompetitorDetailResult =
  | { ok: true; detail: CompetitorDetail }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminCompetitor(id: string): Promise<AdminCompetitorDetailResult> {
  const result = await request<{ ok: true } & CompetitorDetail>(`/competitors/${id}`, 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  const { ok: _ok, ...detail } = result.data;
  return { ok: true, detail };
}

export interface AdminCompetitorReportMeta {
  score: number | null;
  band: string | null;
  lang: 'ru' | 'en';
  createdAt: string;
  completedAt: string | null;
  tokensTotal: number;
  costUsd: number;
  promptVersion: string;
  reportVersion: string;
  model: string;
  provider: string;
  proposed: number | null;
  dropped: number | null;
}

export type AdminCompetitorReportResult =
  | {
      ok: true;
      runId: string;
      report: CompetitorReport;
      meta: AdminCompetitorReportMeta;
      facts: CompetitorFacts | null;
    }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminCompetitorReport(
  id: string,
  runId?: string,
): Promise<AdminCompetitorReportResult> {
  const query = runId ? `?runId=${encodeURIComponent(runId)}` : '';
  const result = await request<{
    ok: true;
    runId: string;
    report: CompetitorReport;
    meta: AdminCompetitorReportMeta;
    facts: CompetitorFacts | null;
  }>(`/competitors/${id}/report${query}`, 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return {
    ok: true,
    runId: result.data.runId,
    report: result.data.report,
    meta: result.data.meta,
    facts: result.data.facts,
  };
}

export type AdminCompetitorAddResult =
  | { ok: true; competitor: Competitor; runId: string; status: CompetitorRunSummary['status'] }
  | {
      ok: false;
      error: string;
      status?: number;
      unavailable?: boolean;
      code?: string;
      competitorId?: string;
      fields?: Record<string, string>;
    };

export interface AdminCompetitorAddInput {
  url: string;
  name?: string;
  segment?: string;
  tags?: string[];
  notes?: string;
  lang?: 'ru' | 'en';
}

export async function addAdminCompetitor(
  input: AdminCompetitorAddInput,
): Promise<AdminCompetitorAddResult> {
  let response: Response;
  try {
    response = await fetch(adminApiUrl('/competitors'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, unavailable: true, error: 'API админки недоступен.' };
  }

  if (response.status === 404 || response.status === 405 || response.status === 501) {
    return { ok: false, unavailable: true, error: 'API админки недоступен.' };
  }

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
    competitor?: Competitor;
    runId?: string;
    status?: CompetitorRunSummary['status'];
    competitorId?: string;
    field?: string;
    fields?: Record<string, string>;
  };

  if (!response.ok) {
    return {
      ok: false,
      error: payload.error || 'Не удалось добавить конкурента',
      status: response.status,
      code: payload.code,
      competitorId: payload.competitorId,
      fields: payload.fields,
    };
  }

  if (!payload.competitor || !payload.runId) {
    return { ok: false, error: 'Сервер не вернул конкурента', status: response.status };
  }

  return {
    ok: true,
    competitor: payload.competitor,
    runId: payload.runId,
    status: payload.status ?? 'pending',
  };
}

export type AdminCompetitorRunResult =
  | { ok: true; runId: string; status: CompetitorRunSummary['status'] }
  | {
      ok: false;
      error: string;
      status?: number;
      unavailable?: boolean;
      code?: string;
      runId?: string;
    };

export async function runAdminCompetitor(
  id: string,
  lang: 'ru' | 'en' = 'ru',
): Promise<AdminCompetitorRunResult> {
  const result = await request<{
    ok: true;
    runId: string;
    status: CompetitorRunSummary['status'];
  }>(`/competitors/${id}/run`, 'POST', { lang });
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, runId: result.data.runId, status: result.data.status };
}

export interface AdminCompetitorUpdateInput {
  name?: string;
  segment?: string;
  tags?: string[];
  notes?: string;
  status?: CompetitorLifecycleStatus;
}

export type AdminCompetitorResult =
  | { ok: true; competitor: Competitor }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function updateAdminCompetitor(
  id: string,
  patch: AdminCompetitorUpdateInput,
): Promise<AdminCompetitorResult> {
  const result = await request<{ ok: true; competitor: Competitor }>(
    `/competitors/${id}`,
    'PATCH',
    patch,
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, competitor: result.data.competitor };
}

export async function deleteAdminCompetitor(
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  const result = await request<{ ok: true }>(`/competitors/${id}`, 'DELETE');
  if (result.kind === 'offline') return { ok: false, error: 'API админки недоступен.' };
  if (result.kind === 'error') return { ok: false, error: result.error };
  return { ok: true };
}

export type AdminAgentAuditResult =
  | { ok: true; entries: AgentAuditEntry[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Журнал аудита: `agent_runs` с именами агентов, новые сверху.
 *
 * `limit` ограничен сервером (1..200); клиент шлёт значение как есть — лишний
 * клиентский clamp разошёлся бы с контрактом при его изменении.
 */
export async function fetchAdminAgentAudit(limit = 50): Promise<AdminAgentAuditResult> {
  const result = await request<{ ok: true; entries: AgentAuditEntry[] }>(
    `/agents/audit?limit=${encodeURIComponent(String(limit))}`,
    'GET',
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, entries: result.data.entries };
}

export type AdminAgentRunsResult =
  | { ok: true; runs: AgentRunHeader[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * История одного агента: шапки прогонов без текста отчёта, новые сверху.
 *
 * `limit` ограничен сервером (1..50) — вкладка просит 5 и не пытается
 * подставить своё значение вместо контракта. Отчёт по клику читается
 * отдельным `fetchAdminAgentRun`, поэтому здесь нет `outputText`.
 */
export async function fetchAdminAgentRuns(
  agentId: string,
  limit = 5,
): Promise<AdminAgentRunsResult> {
  const result = await request<{ ok: true; runs: AgentRunHeader[] }>(
    `/agents/${encodeURIComponent(agentId)}/runs?limit=${encodeURIComponent(String(limit))}`,
    'GET',
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, runs: result.data.runs };
}

export type AdminAgentReportResult =
  | { ok: true; run: AgentRun }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Полный отчёт по id прогона — для модалки результата из истории паспорта.
 *
 * Путь вложен в агента: сервер сверит `run.agentId`, поэтому открыть отчёт
 * чужой роли по случайному id нельзя.
 */
export async function fetchAdminAgentRun(
  agentId: string,
  runId: string,
): Promise<AdminAgentReportResult> {
  const result = await request<{ ok: true; run: AgentRun }>(
    `/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(runId)}`,
    'GET',
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, run: result.data.run };
}

export type AdminPipelineResult =
  | { ok: true; snapshot: PipelineSnapshot }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Снимок пайплайна Hunter: четыре стадии, медианы по меткам времени и разбор
 * последних записей.
 *
 * 503 здесь — не сбой сети, а неприменённая миграция 044: сервер сам объясняет
 * это в `error`, поэтому текст показываем как пришёл, без своей подмены.
 */
export async function fetchAdminPipeline(): Promise<AdminPipelineResult> {
  const result = await request<{ ok: true; snapshot: PipelineSnapshot }>(
    '/agents/pipeline',
    'GET',
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, snapshot: result.data.snapshot };
}

export type AdminSeedDemoResult =
  | { ok: true; agentRuns: number; leads: number }
  | { ok: false; error: string; status?: number; unavailable?: boolean; disabled?: boolean };

/**
 * Демо-данные для журнала аудита: сервер сам решает, разрешено ли заполнение.
 *
 * 403 — это не сбой, а выключенная витрина: в проде роут отвечает отказом.
 * Отдаём `disabled`, чтобы UI показал «Демо-данные отключены», а не красную
 * ошибку, которую админ побежит чинить.
 */
export async function seedAdminDemoData(): Promise<AdminSeedDemoResult> {
  const result = await request<{ ok: true; agentRuns: number; leads: number }>(
    '/agents/seed-demo',
    'POST',
    {},
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') {
    if (result.status === 403) {
      return { ok: false, status: 403, disabled: true, error: result.error };
    }
    return { ok: false, status: result.status, error: result.error };
  }
  return { ok: true, agentRuns: result.data.agentRuns, leads: result.data.leads };
}

export type AdminAgentRunResult =
  | { ok: true; run: AgentRun; outreach?: OutreachRunStats }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Запуск агента из карточки: модель генерирует отчёт, сервер пишет `agent_runs`
 * и возвращает полный текст. Может занять до двух минут. Для `outreach-hunter`
 * возвращает ещё и счётчики пакета черновиков (`outreach`).
 *
 * `brief` — вход роли, которой он нужен: «Разведчик выручки» получает отрасль и
 * город (плюс необязательный проверенный ICP), «Ведущий разработчик» — запрос
 * фичи и ограничения. Тип `AgentBrief` — объединение, а не общая форма: маршрут
 * валидирует бриф схемой конкретного слага (`lib/agents/briefs.ts`) и отвечает
 * 400, если форма чужая. Остальные роли поле не получают.
 */
export async function runAdminAgent(
  agentId: string,
  brief?: AgentBrief,
  options: { followUp?: boolean; prospectIds?: string[] } = {},
): Promise<AdminAgentRunResult> {
  const result = await request<{
    ok: true;
    run: AgentRun;
    draft?: AgentDraft | null;
    outreach?: OutreachRunStats;
  }>('/agents/run', 'POST', {
    agentId,
    ...(brief ? { brief } : {}),
    ...(options.followUp ? { outreachFollowUp: true } : {}),
    ...(options.prospectIds?.length ? { outreachProspectIds: options.prospectIds } : {}),
  });
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return {
    ok: true,
    run: result.data.run,
    ...(result.data.outreach ? { outreach: result.data.outreach } : {}),
  };
}

/* -------------------------------------------------------------------------- */
/* Лид-менеджер аутрича                                                       */
/* -------------------------------------------------------------------------- */

export type AdminOutreachImportFormat = 'csv' | 'tsv' | 'json';

export interface AdminOutreachImportSummary {
  inserted: number;
  updated: number;
  skipped: number;
  total: number;
  format: AdminOutreachImportFormat;
  /** Файл длиннее 1000 строк: импортирована только первая часть. */
  truncated: boolean;
  errors: Array<{ line: number; message: string }>;
}

export type AdminOutreachImportResult =
  | { ok: true; mode: string; result: AdminOutreachImportSummary }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Загрузка CSV/TSV/JSON в `outreach_prospects`.
 *
 * Multipart: `FormData` нельзя сериализовать в JSON, поэтому путь идёт через
 * `uploadForm` (без ручного `content-type` — boundary добавит браузер).
 */
export async function importAdminProspects(file: File): Promise<AdminOutreachImportResult> {
  const form = new FormData();
  form.append('file', file, file.name || 'prospects.csv');
  const result = await uploadForm<{
    ok: true;
    mode: string;
    result: AdminOutreachImportSummary;
  }>('/outreach/import', form);

  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, mode: result.data.mode, result: result.data.result };
}

export type AdminProspectsResult =
  | { ok: true; prospects: OutreachProspect[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** База проспектов для таблицы. Поиск делает панель по загруженным строкам. */
export async function fetchAdminProspects(): Promise<AdminProspectsResult> {
  const result = await request<{ ok: true; prospects: OutreachProspect[] }>(
    '/outreach/prospects?limit=500',
    'GET',
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, prospects: result.data.prospects };
}

/** Поля, которые правит оператор. Статус — часть жизненного цикла, не импорта. */
export type AdminProspectPatch = Partial<ProspectInput> & {
  status?: OutreachProspect['status'];
};

export type AdminProspectMutationResult =
  | { ok: true; prospect: OutreachProspect }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function updateAdminProspect(
  id: string,
  patch: AdminProspectPatch,
): Promise<AdminProspectMutationResult> {
  const result = await request<{ ok: true; prospect: OutreachProspect }>(
    `/outreach/prospects/${encodeURIComponent(id)}`,
    'PUT',
    patch,
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, prospect: result.data.prospect };
}

export type AdminProspectDeleteResult =
  | { ok: true }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function deleteAdminProspect(id: string): Promise<AdminProspectDeleteResult> {
  const result = await request<{ ok: true }>(
    `/outreach/prospects/${encodeURIComponent(id)}`,
    'DELETE',
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Краулер базы                                                               */
/* -------------------------------------------------------------------------- */

export type AdminCrawlerRunResult =
  | { ok: true; run: AgentRun; crawl: CrawlStats; blocked: string | null }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Запуск краулера из карточки агента.
 *
 * Отдельный роут, а не `/agents/run`: краулер не зовёт модель, а поднимает
 * браузер и пишет строки в `outreach_prospects`. Роут синхронный и может идти
 * до четырёх минут — карточка показывает тот же таймлайн прогресса, что и у
 * остальных ролей, а результат приходит одним JSON в `run.outputText`.
 *
 * `limit` режется на сервере (≤20): это следствие времени, а не вкуса — одна
 * карточка Maps занимает 7–12 секунд.
 */
export async function runAdminCrawler(brief: CrawlerBrief): Promise<AdminCrawlerRunResult> {
  const result = await request<{
    ok: true;
    run: AgentRun;
    crawl: CrawlStats;
    blocked: string | null;
  }>('/agents/crawler', 'POST', { query: brief.query, limit: brief.limit });
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return {
    ok: true,
    run: result.data.run,
    crawl: result.data.crawl,
    blocked: result.data.blocked,
  };
}

/* -------------------------------------------------------------------------- */
/* Очередь действий (Action Layer)                                            */
/* -------------------------------------------------------------------------- */

export type AdminActionQueueResult =
  | { ok: true; actions: AgentDraft[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Черновики агентов; по умолчанию — только ждущие решения. */
export async function fetchAdminActionQueue(
  status: ActionStatus = 'pending',
): Promise<AdminActionQueueResult> {
  const result = await request<{ ok: true; actions: AgentDraft[] }>(
    `/action-queue?status=${encodeURIComponent(status)}`,
    'GET',
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, actions: result.data.actions };
}

export type AdminActionDecisionResult =
  | { ok: true; action: AgentDraft }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Правка черновика финансовой модели до Approve (миграция 098).
 *
 * Отдельный метод, а не `decideAdminAction`: это не решение, а редактирование
 * документа. Сервер принимает только `report` и только у
 * `publish_financial_model`; остальные поля payload (бизнес, валюта, горизонт)
 * меняются новым прогоном, а не правкой в очереди.
 */
export async function saveAdminActionDraft(
  id: string,
  report: string,
): Promise<AdminActionDecisionResult> {
  const result = await request<{ ok: true; action: AgentDraft }>('/action-queue', 'PATCH', {
    id,
    report,
  });
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, action: result.data.action };
}

/**
 * Решение по черновику. `approve` отправляет сообщение (сервер вызывает
 * executeAction), `reject` закрывает черновик без побочных эффектов.
 */
export async function decideAdminAction(
  id: string,
  decision: 'approve' | 'reject',
  reason?: string,
): Promise<AdminActionDecisionResult> {
  const result = await request<{ ok: true; action: AgentDraft }>('/action-queue', 'POST', {
    id,
    decision,
    ...(reason ? { reason } : {}),
  });
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, action: result.data.action };
}

export type AdminAgentFeedbackResult =
  | { ok: true; run: AgentRun; lesson: AgentLesson | null; lessonError?: string | null }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Оценка отчёта: thumbs up/down. При -1 сервер дополнительно запускает
 * рефлексию и присылает созданный урок (или ошибку рефлексии, если она не
 * удалась, — сама оценка при этом уже сохранена).
 */
export async function submitAdminAgentFeedback(input: {
  runId: string;
  rating: 1 | -1;
  text?: string;
}): Promise<AdminAgentFeedbackResult> {
  const result = await request<{
    ok: true;
    run: AgentRun;
    lesson: AgentLesson | null;
    lessonError: string | null;
  }>('/agents/feedback', 'POST', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return {
    ok: true,
    run: result.data.run,
    lesson: result.data.lesson,
    lessonError: result.data.lessonError,
  };
}

/* -------------------------------------------------------------------------- */
/* Meta-Orchestrator                                                          */
/* -------------------------------------------------------------------------- */

export type AdminOrchestrationResult =
  | ({ ok: true } & OrchestratorRunResult)
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * План и прогноз по цели. Может занять несколько минут: два вызова модели.
 * При `requiresApproval` сессия уже сохранена как `awaiting_approval` —
 * исполнения ещё не было; запуск плана идёт отдельным асинхронным вызовом.
 */
export async function orchestrateAdminAgents(goal: string): Promise<AdminOrchestrationResult> {
  const result = await request<{ ok: true } & OrchestratorRunResult>('/agents/orchestrate', 'POST', {
    goal,
  });
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return result.data;
}

/** Одобрить план: сервер только «занимает» сессию и отвечает сразу. */
export type AdminOrchestrationDecisionResult =
  | { ok: true; sessionId: string; status: OrchestratorSessionStatus }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Асинхронный запуск плана.
 *
 * Ответ приходит, как только сессия перешла в `executing`; агенты ещё думают.
 * Прогресс и отчёты забирает `fetchAdminOrchestrationStatus` — модалка делает
 * это раз в две секунды.
 */
export async function approveAdminOrchestration(
  sessionId: string,
): Promise<AdminOrchestrationDecisionResult> {
  const result = await post<{ ok: true; sessionId: string; status: OrchestratorSessionStatus }>(
    '/agents/orchestrate/approve',
    { sessionId },
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, sessionId: result.data.sessionId, status: result.data.status };
}

/** Отклонить план: сессия закрывается, ни один агент не запускается. */
export async function rejectAdminOrchestration(
  sessionId: string,
): Promise<AdminOrchestrationDecisionResult> {
  const result = await post<{ ok: true; sessionId: string; status: OrchestratorSessionStatus }>(
    '/agents/orchestrate/approve',
    { sessionId, action: 'reject' },
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, sessionId: result.data.sessionId, status: result.data.status };
}

export type AdminOrchestrationStatusResult =
  | ({ ok: true } & OrchestratorStatusSnapshot)
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Прогресс исполнения для polling. `currentStep` — число завершённых шагов,
 * `results` — уже готовые отчёты (они дописываются по одному).
 */
export async function fetchAdminOrchestrationStatus(
  sessionId: string,
): Promise<AdminOrchestrationStatusResult> {
  const result = await get<{ ok: true } & OrchestratorStatusSnapshot>(
    `/agents/orchestrate/status?sessionId=${encodeURIComponent(sessionId)}`,
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return result.data;
}

/* -------------------------------------------------------------------------- */
/* Блог                                                                       */
/* -------------------------------------------------------------------------- */

export type AdminBlogPostsResult =
  | { ok: true; posts: AdminBlogPost[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Все посты блога, включая черновики: админке нужен полный список. */
export async function fetchAdminBlogPosts(): Promise<AdminBlogPostsResult> {
  const result = await request<{ ok: true; posts: AdminBlogPost[] }>('/blog?includeAll=true', 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, posts: result.data.posts };
}

export type AdminBlogSaveResult =
  | { ok: true; post: AdminBlogPost }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Создать или обновить пост (upsert по slug). */
export async function saveAdminBlogPost(input: AdminBlogSaveInput): Promise<AdminBlogSaveResult> {
  const result = await request<{ ok: true; post: AdminBlogPost }>('/blog', 'POST', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, post: result.data.post };
}

export type AdminBlogGenerateResult =
  | { ok: true; draft: BlogDraft }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Черновик статьи от LLM. Может занять до полутора минут. */
export async function generateAdminBlogPost(input: {
  topic: string;
  audience?: string;
  keywords?: string[];
  /** Главный запрос из SEO-стратега: по нему модель строит H1, H2 и первый абзац. */
  keyword?: string;
  lang?: 'ru' | 'en';
}): Promise<AdminBlogGenerateResult> {
  const result = await request<{ ok: true; draft: BlogDraft }>('/blog/generate', 'POST', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, draft: result.data.draft };
}

export type AdminBlogTopicsResult =
  | { ok: true; topics: BlogTopicIdea[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Пять SEO-тем под нишу и язык. Ничего не сохраняет — только идеи. */
export async function suggestAdminBlogTopics(input: {
  niche: BlogNiche;
  lang: 'ru' | 'en';
}): Promise<AdminBlogTopicsResult> {
  const result = await request<{ ok: true; topics: BlogTopicIdea[] }>('/blog/suggest-topics', 'POST', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, topics: result.data.topics };
}

/* -------------------------------------------------------------------------- */
/* Контент-календарь                                                          */
/* -------------------------------------------------------------------------- */

export type AdminContentCalendarResult =
  | { ok: true; today: string; published: ContentCalendarEntry[]; scheduled: ContentCalendarEntry[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * График публикаций блога для /admin/content.
 *
 * Читается отдельным запросом, а не в overview: календарь нужен только этой
 * вкладке, и тянуть его на каждой странице админки незачем.
 */
export async function fetchAdminContentCalendar(): Promise<AdminContentCalendarResult> {
  const result = await request<{
    ok: true;
    today: string;
    published: ContentCalendarEntry[];
    scheduled: ContentCalendarEntry[];
  }>('/content-calendar', 'GET');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Откройте серверную версию сайта.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };

  return {
    ok: true,
    today: result.data.today,
    published: result.data.published,
    scheduled: result.data.scheduled,
  };
}

/* -------------------------------------------------------------------------- */
/* Контент-центр                                                              */
/* -------------------------------------------------------------------------- */

export type AdminContentCenterResult =
  | ContentCenterPayload
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Единый payload Контент-центра: правило, инбокс, 4 недели, публикации.
 *
 * Один запрос, а не три параллельных: сервер уже собрал связанные данные, и
 * экран не должен показывать календарь без инбокса. Тела статей не приходят.
 */
export async function fetchAdminContentCenter(): Promise<AdminContentCenterResult> {
  const result = await request<ContentCenterPayload>('/content', 'GET');
  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Откройте серверную версию сайта.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return result.data;
}

/* -------------------------------------------------------------------------- */
/* Бэклог                                                                     */
/* -------------------------------------------------------------------------- */

export type AdminBacklogResult =
  | { ok: true; markdown: string; items: BacklogItemView[]; meta: BacklogMeta }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Данные вкладки «Бэклог»: `docs/01-product/BACKLOG.md` + индекс
 * `data/backlog.ts`.
 *
 * Сервер уже вырезал пункты, отрендерил тела и переписал ссылки, поэтому сюда
 * приходят `items` (HTML + searchText) и `markdown` для старой панели. Отдельный
 * запрос, а не часть overview: документ не должен ехать в payload каждой
 * страницы админки.
 */
export async function fetchAdminBacklog(): Promise<AdminBacklogResult> {
  const result = await request<{
    ok: true;
    markdown: string;
    items: BacklogItemView[];
    meta: BacklogMeta;
  }>('/backlog', 'GET');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Откройте серверную версию сайта.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };

  return {
    ok: true,
    markdown: result.data.markdown,
    items: result.data.items,
    meta: result.data.meta,
  };
}

/* -------------------------------------------------------------------------- */
/* Чат с ИИ: комнаты                                                          */
/* -------------------------------------------------------------------------- */

/** Машинный код отказа (`llm_credits`, `budget`, `duo_not_ready`), который UI переводит. */
type AdminChatFailure = {
  ok: false;
  error: string;
  code?: string;
  status?: number;
  unavailable?: boolean;
};

function chatFailure(
  result: { kind: 'offline' } | { kind: 'error'; status: number; error: string; code?: string },
): AdminChatFailure {
  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Откройте серверную версию сайта.',
    };
  }
  return {
    ok: false,
    status: result.status,
    error: result.error,
    ...(result.code ? { code: result.code } : {}),
  };
}

export type AdminChatThreadsResult = { ok: true; threads: AdminChatThread[] } | AdminChatFailure;

/** Список комнат для рейла: свежие сверху, с превью последней реплики. */
export async function fetchAdminChatThreads(): Promise<AdminChatThreadsResult> {
  const result = await request<{ ok: true; threads: AdminChatThread[] }>('/chat/threads', 'GET');
  if (result.kind !== 'ok') return chatFailure(result);
  return { ok: true, threads: result.data.threads ?? [] };
}

export type AdminChatThreadResult = { ok: true; thread: AdminChatThread } | AdminChatFailure;

/**
 * Создать комнату: `direct` (человек и модель) или `duo` (два агента).
 *
 * Участники duo проверяются сервером по каталогу агентов: неизвестный слаг —
 * 400 `unknown_agent`, а не комната, которая молчит.
 */
export async function createAdminChatThread(
  input: { title?: string; mode?: 'direct' | 'duo'; participants?: string[] } = {},
): Promise<AdminChatThreadResult> {
  const result = await request<{ ok: true; thread: AdminChatThread }>('/chat/threads', 'POST', {
    mode: input.mode ?? 'direct',
    ...(input.title ? { title: input.title } : {}),
    ...(input.participants?.length ? { participants: input.participants } : {}),
  });
  if (result.kind !== 'ok') return chatFailure(result);
  return { ok: true, thread: result.data.thread };
}

export async function updateAdminChatThread(
  id: string,
  patch: { title?: string; archived?: boolean },
): Promise<AdminChatThreadResult> {
  const result = await request<{ ok: true; thread: AdminChatThread }>(
    `/chat/threads/${encodeURIComponent(id)}`,
    'PATCH',
    patch,
  );
  if (result.kind !== 'ok') return chatFailure(result);
  return { ok: true, thread: result.data.thread };
}

export type AdminChatOkResult = { ok: true } | AdminChatFailure;

export async function deleteAdminChatThread(id: string): Promise<AdminChatOkResult> {
  const result = await request<{ ok: true }>(`/chat/threads/${encodeURIComponent(id)}`, 'DELETE');
  if (result.kind !== 'ok') return chatFailure(result);
  return { ok: true };
}

export type AdminChatMessagesResult =
  | { ok: true; thread: AdminChatThread; messages: AdminChatEntry[] }
  | AdminChatFailure;

/** История комнаты. Читается при выборе комнаты и после каждого хода. */
export async function fetchAdminChatMessages(
  threadId: string,
  limit = 80,
): Promise<AdminChatMessagesResult> {
  const result = await request<{
    ok: true;
    thread: AdminChatThread;
    messages: AdminChatEntry[];
  }>(`/chat/threads/${encodeURIComponent(threadId)}/messages?limit=${limit}`, 'GET');
  if (result.kind !== 'ok') return chatFailure(result);
  return {
    ok: true,
    thread: result.data.thread,
    messages: result.data.messages ?? [],
  };
}

export async function clearAdminChatThread(threadId: string): Promise<AdminChatOkResult> {
  const result = await request<{ ok: true }>(
    `/chat/threads/${encodeURIComponent(threadId)}/messages`,
    'DELETE',
  );
  if (result.kind !== 'ok') return chatFailure(result);
  return { ok: true };
}

export type AdminChatSummaryResult =
  | {
      ok: true;
      reply: AdminChatEntry;
      meta: {
        provider: string;
        model: string;
        costUsd: number | null;
        promptTokens: number;
        completionTokens: number;
      };
    }
  | AdminChatFailure;

/**
 * «Итог комнаты»: одна реплика-резюме, сохранённая в тред.
 *
 * Отдельный роут, а не флаг у хода: у итога свой промпт (секретарь), своя
 * температура и свой журнальный action. `lang` задаёт язык префикса и промпта.
 */
export async function summarizeAdminChatThread(input: {
  threadId: string;
  lang: 'ru' | 'en';
}): Promise<AdminChatSummaryResult> {
  const result = await request<{
    ok: true;
    reply: AdminChatEntry;
    meta: {
      provider: string;
      model: string;
      costUsd: number | null;
      promptTokens: number;
      completionTokens: number;
    };
  }>('/chat/summary', 'POST', { threadId: input.threadId, lang: input.lang });
  if (result.kind !== 'ok') return chatFailure(result);
  return { ok: true, reply: result.data.reply, meta: result.data.meta };
}

export type AdminChatTurnResult =
  | {
      ok: true;
      user: AdminChatEntry | null;
      reply: AdminChatEntry;
      meta: {
        provider: string;
        model: string;
        costUsd: number | null;
        speaker: { slug: string; name: string } | null;
        promptTokens: number;
        completionTokens: number;
        /** Сервер распознал «обсудите/спор/дискуссию»: клиент запускает Play. */
        suggestPlay: boolean;
        /** Сколько реплик агентов всего в этом автозапуске (этот ответ — первый). */
        playTurns: number;
      };
    }
  | AdminChatFailure;

/**
 * Один ход комнаты.
 *
 * `text` — твоя реплика; `continue: true` без текста — автоход duo, отвечает
 * второй агент; `targetSlug` — явный адресат. Без стриминга: ждём полный ответ.
 */
export async function sendAdminChatTurn(input: {
  threadId: string;
  text?: string;
  targetSlug?: string;
  continue?: boolean;
  /** Исключённые агенты: сервер выбирает говорящего среди остальных. */
  exclude?: string[];
  /** Stop в Play: прерывает ожидание ответа (серверную генерацию не отменяет). */
  signal?: AbortSignal;
}): Promise<AdminChatTurnResult> {
  const result = await request<{
    ok: true;
    user: AdminChatEntry | null;
    reply: AdminChatEntry;
    meta: {
      provider: string;
      model: string;
      costUsd: number | null;
      speaker: { slug: string; name: string } | null;
      promptTokens: number;
      completionTokens: number;
      suggestPlay: boolean;
      playTurns: number;
    };
  }>('/chat/turn', 'POST', {
    threadId: input.threadId,
    ...(input.text ? { text: input.text } : {}),
    ...(input.targetSlug ? { targetSlug: input.targetSlug } : {}),
    ...(input.continue ? { continue: true } : {}),
    ...(input.exclude?.length ? { exclude: input.exclude } : {}),
  }, input.signal);
  if (result.kind !== 'ok') return chatFailure(result);
  return {
    ok: true,
    user: result.data.user ?? null,
    reply: result.data.reply,
    meta: result.data.meta,
  };
}

/* -------------------------------------------------------------------------- */
/* Миграции                                                                   */
/* -------------------------------------------------------------------------- */

export type AdminMigrationStatusResult =
  | { ok: true; status: MigrationStatus }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Состояние миграций для баннера над вкладками.
 *
 * Отдельный запрос, а не часть overview: баннер стоит на каждой странице
 * админки, но ответ дешёвый (файлы + журнал), а `ok: false` внутри `status` —
 * штатное «проверить не удалось», которое не должно выглядеть как 500.
 */
export async function fetchAdminMigrationStatus(): Promise<AdminMigrationStatusResult> {
  const result = await request<{ ok: true; status: MigrationStatus }>('/migrations-status', 'GET');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API админки недоступен. Откройте серверную версию сайта.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };

  return { ok: true, status: result.data.status };
}

/* -------------------------------------------------------------------------- */
/* Деньги и поддержка (MVP Admin)                                              */
/* -------------------------------------------------------------------------- */

/**
 * Книга заказов из `orders` (миграция 106). Отдельный запрос, а не часть
 * overview: заказов за год может быть несколько сотен, и держать их в общем
 * срезе — значит платить за них на каждой загрузке вкладки «Клиенты».
 */
export type AdminOrdersResult =
  | { ok: true; orders: AdminOrderRow[]; summary: AdminOrderSummary }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminOrders(
  params: { days?: number; accountId?: string; status?: AdminOrderRow['status'] } = {},
): Promise<AdminOrdersResult> {
  const result = await post<{ ok: true; orders: AdminOrderRow[]; summary: AdminOrderSummary }>(
    '/payments',
    params,
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, orders: result.data.orders, summary: result.data.summary };
}

/**
 * Журнал x402-платежей (`x402_payments`, миграция 126) — агентские расчёты в
 * USDC отдельным блоком вкладки «Платежи».
 *
 * `available: false` — не ошибка, а честное «Supabase не настроен»: локальная
 * разработка и статическая сборка не должны показывать красный алерт вместо
 * пустого журнала.
 */
export type AdminX402PaymentsResult =
  | {
      ok: true;
      payments: AdminX402PaymentRow[];
      summary: AdminX402PaymentsSummary;
      available: boolean;
    }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminX402Payments(
  params: { days?: number; limit?: number; status?: AdminX402PaymentRow['status'] } = {},
): Promise<AdminX402PaymentsResult> {
  const result = await post<{
    ok: true;
    payments: AdminX402PaymentRow[];
    summary: AdminX402PaymentsSummary;
    available: boolean;
  }>('/x402-payments', params);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return {
    ok: true,
    payments: result.data.payments,
    summary: result.data.summary,
    available: result.data.available,
  };
}

/**
 * Дашборд AgentOps (вкладка «AgentOps»).
 *
 * Импорт типа — только `import type`: модуль агрегатов читает Supabase и не
 * должен попасть в клиентский бандл. Тот же приём, что у `/api/admin/metrics`.
 */
export type AdminAgentOpsResult =
  | { ok: true; overview: AgentOpsAdminOverview }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminAgentOps(
  params: { days?: number; projectSlug?: string } = {},
): Promise<AdminAgentOpsResult> {
  const result = await post<{ ok: true; overview: AgentOpsAdminOverview }>(
    '/agentops',
    params,
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, overview: result.data.overview };
}

/** Список запросов AgentOps с фильтрами (Phase 2). */
export type AdminAgentOpsRequestsResult =
  | { ok: true; page: AgentOpsRequestsResponse }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminAgentOpsRequests(
  params: {
    days?: number;
    projectSlug?: string;
    agentKey?: string;
    statusClass?: string;
    declineCode?: string;
    route?: string;
    offset?: number;
    limit?: number;
  } = {},
): Promise<AdminAgentOpsRequestsResult> {
  const result = await post<{ ok: true; page: AgentOpsRequestsResponse }>(
    '/agentops/requests',
    params,
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, page: result.data.page };
}

/** Паспорт агента (Phase 2). */
export type AdminAgentOpsAgentResult =
  | { ok: true; agent: AgentOpsAgentResponse }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminAgentOpsAgent(params: {
  days?: number;
  projectSlug?: string;
  agentKey: string;
}): Promise<AdminAgentOpsAgentResult> {
  const result = await post<{ ok: true; agent: AgentOpsAgentResponse }>(
    '/agentops/agent',
    params,
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, agent: result.data.agent };
}

/**
 * Прямая ссылка на CSV. Открывается навигацией браузера: кука админки
 * HttpOnly, поэтому `fetch` + blob не нужен и не ломает скачивание.
 */
export function agentOpsExportHref(params: {
  days: number;
  projectSlug?: string;
  scope: 'summary' | 'events';
  agentKey?: string;
  statusClass?: string;
  declineCode?: string;
  route?: string;
}): string {
  const query = new URLSearchParams();
  query.set('days', String(params.days));
  query.set('scope', params.scope);
  if (params.projectSlug) query.set('project', params.projectSlug);
  if (params.agentKey) query.set('agent', params.agentKey);
  if (params.statusClass) query.set('status', params.statusClass);
  if (params.declineCode) query.set('decline', params.declineCode);
  if (params.route) query.set('route', params.route);
  return `${API_BASE}/agentops/export/?${query.toString()}`;
}

export interface BlockAccountInput {
  accountId: string;
  blocked: boolean;
  reason?: string;
}

export interface BlockAccountResult {
  ok: boolean;
  error?: string;
  account?: Account;
}

/** Блокировка клиента: виджет отвечает 403, кабинет продолжает работать. */
export async function blockAccount(input: BlockAccountInput): Promise<BlockAccountResult> {
  const result = await post<{ ok: true; account: Account }>('/accounts/block', input);
  if (result.kind === 'offline') {
    return { ok: false, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, error: result.error };
  return { ok: true, account: result.data.account };
}

/** Реальные заявки из таблицы `leads`. */
export type AdminLeadsResult =
  | { ok: true; leads: AdminLeadRow[]; products: AdminLeadProductOption[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminLeads(
  params: {
    status?: string;
    segment?: string;
    productId?: string;
    days?: number;
    limit?: number;
    accountId?: string;
  } = {},
): Promise<AdminLeadsResult> {
  const result = await post<{
    ok: true;
    leads: AdminLeadRow[];
    products: AdminLeadProductOption[];
  }>('/leads', params);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, leads: result.data.leads, products: result.data.products ?? [] };
}

export interface UpdateLeadInput {
  id: string;
  status?: string;
  notes?: string;
}

export type UpdateLeadResult =
  | { ok: true; lead: AdminLeadRow }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function updateAdminLead(input: UpdateLeadInput): Promise<UpdateLeadResult> {
  const result = await post<{ ok: true; lead: AdminLeadRow }>('/leads/update', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, lead: result.data.lead };
}

/** Список последних диалогов (self-serve аккаунты). */
export type AdminDialogsResult =
  | { ok: true; dialogs: AdminDialogRow[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminDialogs(
  params: { limit?: number; accountId?: string } = {},
): Promise<AdminDialogsResult> {
  const result = await post<{ ok: true; dialogs: AdminDialogRow[] }>('/dialogs', params);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, dialogs: result.data.dialogs };
}

export type AdminThreadResult =
  | { ok: true; messages: AdminChatMessage[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Расшифровка одного диалога. */
export async function fetchAdminThread(input: {
  accountId: string;
  dialogId: string;
}): Promise<AdminThreadResult> {
  const result = await post<{ ok: true; messages: AdminChatMessage[] }>('/dialogs/thread', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, messages: result.data.messages };
}

/* -------------------------------------------------------------------------- */
/* HITL: очередь менеджера                                                    */
/* -------------------------------------------------------------------------- */

export type AdminHitlResult =
  | { ok: true; status?: string }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Ответ посетителю из админки.
 *
 * Доставляется тем же путём, что ответ из Telegram: сообщение попадает в
 * сессию, виджет забирает его поллингом раз в 3 секунды. Отличие только в
 * источнике (`from: admin:<login>`), чтобы в истории было видно, кто ответил.
 */
export async function replyToHitl(input: { sessionId: string; text: string }): Promise<AdminHitlResult> {
  const result = await post<{ ok: true; status: string }>('/hitl', {
    action: 'reply',
    sessionId: input.sessionId,
    text: input.text,
  });

  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, status: result.data.status };
}

/** Закрыть обращение: оно уходит из очереди, история остаётся в сессии. */
export async function closeHitlSession(sessionId: string): Promise<AdminHitlResult> {
  const result = await post<{ ok: true; status: string }>('/hitl', { action: 'close', sessionId });

  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, status: result.data.status };
}

/* -------------------------------------------------------------------------- */
/* CRM: проекты и ретейнеры                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Воронка проектов и ежемесячные ретейнеры.
 *
 * Это отдельная от `overview` пара сущностей: пайплайн — не клиенты и не
 * платежи, а сделки, которых в базе клиентов ещё нет. Запросы уходят только
 * когда вкладка открыта, иначе каждая загрузка «Клиентов» тянула бы CRM.
 */

export type AdminProjectsResult =
  | { ok: true; projects: Project[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminProjects(): Promise<AdminProjectsResult> {
  const result = await request<{ ok: true; projects: Project[] }>('/projects', 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, projects: result.data.projects };
}

/** Поля, которые администратор задаёт при создании проекта. */
export interface CreateProjectInput {
  clientName: string;
  company?: string;
  contact?: string;
  projectType: ProjectType;
  totalValueUsd: number;
  status: ProjectStatus;
  notes?: string;
}

export type AdminProjectResult =
  | { ok: true; project: Project }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function createAdminProject(input: CreateProjectInput): Promise<AdminProjectResult> {
  const result = await request<{ ok: true; project: Project }>('/projects', 'POST', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, project: result.data.project };
}

/** Изменение проекта: смена этапа воронки — тот же PATCH, что и правка полей. */
export async function updateAdminProject(
  input: { id: string } & Partial<CreateProjectInput>,
): Promise<AdminProjectResult> {
  const result = await request<{ ok: true; project: Project }>('/projects', 'PATCH', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, project: result.data.project };
}

export async function deleteAdminProject(id: string): Promise<{ ok: boolean; error?: string }> {
  const result = await request<{ ok: true }>(`/projects?id=${encodeURIComponent(id)}`, 'DELETE');
  if (result.kind === 'offline') return { ok: false, error: 'API админки недоступен.' };
  if (result.kind === 'error') return { ok: false, error: result.error };
  return { ok: true };
}

export type AdminRetainersResult =
  | { ok: true; retainers: Retainer[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function fetchAdminRetainers(): Promise<AdminRetainersResult> {
  const result = await request<{ ok: true; retainers: Retainer[] }>('/retainers', 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, retainers: result.data.retainers };
}

/** `projectId` — ссылка на сданный проект; ретейнер можно завести и вручную. */
export interface CreateRetainerInput {
  projectId?: string | null;
  clientName: string;
  monthlyValueUsd: number;
  nextBillingDate: string;
  status?: RetainerStatus;
  notes?: string;
}

export type AdminRetainerResult =
  | { ok: true; retainer: Retainer }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function createAdminRetainer(input: CreateRetainerInput): Promise<AdminRetainerResult> {
  const result = await request<{ ok: true; retainer: Retainer }>('/retainers', 'POST', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, retainer: result.data.retainer };
}

/** Обновление ретейнера: перенос списания на месяц и смена статуса. */
export async function updateAdminRetainer(input: {
  id: string;
  clientName?: string;
  projectId?: string | null;
  monthlyValueUsd?: number;
  nextBillingDate?: string;
  status?: RetainerStatus;
  notes?: string;
}): Promise<AdminRetainerResult> {
  const result = await request<{ ok: true; retainer: Retainer }>('/retainers', 'PATCH', input);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, retainer: result.data.retainer };
}

export async function deleteAdminRetainer(id: string): Promise<{ ok: boolean; error?: string }> {
  const result = await request<{ ok: true }>(`/retainers?id=${encodeURIComponent(id)}`, 'DELETE');
  if (result.kind === 'offline') return { ok: false, error: 'API админки недоступен.' };
  if (result.kind === 'error') return { ok: false, error: result.error };
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* Промптбуки (миграция 050)                                                  */
/* -------------------------------------------------------------------------- */

/**
 * POST multipart: загрузка файла — единственное место, где тело запроса не
 * JSON. Content-Type не ставим руками: браузер обязан сам добавить boundary,
 * иначе сервер не разберёт formData.
 */
async function uploadForm<T>(path: string, form: FormData): Promise<RequestResult<T>> {
  let response: Response;
  try {
    response = await fetch(adminApiUrl(path), {
      method: 'POST',
      body: form,
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch {
    return { kind: 'offline' };
  }

  if (response.status === 404 || response.status === 405 || response.status === 501) {
    return { kind: 'offline' };
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) return { kind: 'offline' };

  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    return { kind: 'error', status: response.status, error: payload.error || 'Не удалось загрузить файл' };
  }
  return { kind: 'ok', data: payload as T };
}

export type AdminPromptbooksResult =
  | {
      ok: true;
      promptbooks: Promptbook[];
      storage: PromptbookStorage;
      /** Файлы контекста без текста (миграция 060). */
      files: PromptbookFile[];
      /** Режим хранения файлов: может отличаться от `storage` до миграции 060. */
      filesStorage: PromptbookStorage;
      /** Не удалось прочитать файлы — библиотека при этом работает. */
      filesError: string | null;
    }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Список промптов, режим хранения и метаданные файлов контекста.
 *
 * `storage: 'file'` означает, что таблицы `promptbooks` ещё нет и панель
 * работает на файловом fallback: UI обязан предупредить, что правки не
 * переживут редеплой, пока не применена миграция 050. `filesStorage` — то же
 * самое для 060: карточки могут жить в базе, а файлы ещё в файле.
 */
export async function fetchAdminPromptbooks(): Promise<AdminPromptbooksResult> {
  const result = await request<{
    ok: true;
    promptbooks: Promptbook[];
    storage: PromptbookStorage;
    files: PromptbookFile[];
    filesStorage: PromptbookStorage;
    filesError?: string | null;
  }>('/promptbooks', 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return {
    ok: true,
    promptbooks: result.data.promptbooks,
    storage: result.data.storage,
    files: result.data.files ?? [],
    filesStorage: result.data.filesStorage ?? result.data.storage,
    filesError: result.data.filesError ?? null,
  };
}

export type AdminPromptbookResult =
  | { ok: true; promptbook: Promptbook }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

export async function createAdminPromptbook(payload: PromptbookDraft): Promise<AdminPromptbookResult> {
  const result = await request<{ ok: true; promptbook: Promptbook }>('/promptbooks', 'POST', payload);
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, promptbook: result.data.promptbook };
}

export async function updateAdminPromptbook(
  id: string,
  patch: Partial<PromptbookDraft>,
): Promise<AdminPromptbookResult> {
  const result = await request<{ ok: true; promptbook: Promptbook }>(
    `/promptbooks/${encodeURIComponent(id)}`,
    'PATCH',
    patch,
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, promptbook: result.data.promptbook };
}

export async function deleteAdminPromptbook(id: string): Promise<{ ok: boolean; error?: string }> {
  const result = await request<{ ok: true }>(`/promptbooks/${encodeURIComponent(id)}`, 'DELETE');
  if (result.kind === 'offline') return { ok: false, error: 'API админки недоступен.' };
  if (result.kind === 'error') return { ok: false, error: result.error };
  return { ok: true };
}

export type AdminPromptbookRunResult =
  | { ok: true; output: string; provider: string }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Выполнение промпта на сервере: один вызов модели, до 90 секунд. */
export async function runAdminPromptbook(
  id: string,
  input: string,
): Promise<AdminPromptbookRunResult> {
  const result = await request<{ ok: true; output: string; provider: string }>(
    `/promptbooks/${encodeURIComponent(id)}/run`,
    'POST',
    { input },
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, output: result.data.output, provider: result.data.provider };
}

/* -------------------------------------------------------------------------- */
/* Файлы контекста промптбуков (миграция 060)                                 */
/* -------------------------------------------------------------------------- */

export type AdminPromptbookFileResult =
  | { ok: true; file: PromptbookFile }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Загрузка документа к карточке. Тело — `FormData` с полем `file`; имя файла
 * браузер отдаёт в `File.name`, сервер его нормализует и проверяет формат.
 */
export async function uploadAdminPromptbookFile(
  promptbookId: string,
  file: File,
): Promise<AdminPromptbookFileResult> {
  const form = new FormData();
  form.append('file', file, file.name);

  const result = await uploadForm<{ ok: true; file: PromptbookFile }>(
    `/promptbooks/${encodeURIComponent(promptbookId)}/files`,
    form,
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, file: result.data.file };
}

export async function deleteAdminPromptbookFile(
  promptbookId: string,
  fileId: string,
): Promise<{ ok: boolean; error?: string }> {
  const result = await request<{ ok: true }>(
    `/promptbooks/${encodeURIComponent(promptbookId)}/files/${encodeURIComponent(fileId)}`,
    'DELETE',
  );
  if (result.kind === 'offline') return { ok: false, error: 'API админки недоступен.' };
  if (result.kind === 'error') return { ok: false, error: result.error };
  return { ok: true };
}

/**
 * Привязка ролей: тот же PATCH, что у текста, но телом `{ agentSlugs }`.
 * `null` при успехе не бывает — возвращается обновлённая карточка.
 */
export async function updateAdminPromptbookAgents(
  id: string,
  agentSlugs: string[],
): Promise<AdminPromptbookResult> {
  const result = await request<{ ok: true; promptbook: Promptbook }>(
    `/promptbooks/${encodeURIComponent(id)}`,
    'PATCH',
    { agentSlugs },
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, promptbook: result.data.promptbook };
}

/* -------------------------------------------------------------------------- */
/* Developer Mode                                                             */
/* -------------------------------------------------------------------------- */

export type AdminDevModeProposalsResult =
  | { ok: true; proposals: DevProposal[] }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/** Снимок предложений: нужен и при открытии листа, и в режиме опроса. */
export async function fetchAdminDevModeProposals(): Promise<AdminDevModeProposalsResult> {
  const result = await request<{ ok: true; proposals: DevProposal[] }>('/dev-mode/proposals', 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, proposals: result.data.proposals };
}

export type AdminDevModeDecisionResult =
  | { ok: true; proposal: DevProposal }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

/**
 * Решение человека по предложению.
 *
 * `expectedVersion` уходит на сервер: он сравнивает версию с текущей и отвечает
 * 409, если дифф успел измениться. Клиент по 409 перечитывает список, а не
 * пытается применить устаревшую правку.
 */
export async function decideAdminDevModeProposal(
  id: string,
  decision: 'approve' | 'reject',
  expectedVersion: number,
): Promise<AdminDevModeDecisionResult> {
  const result = await request<{ ok: true; proposal: DevProposal }>(
    `/dev-mode/proposals/${encodeURIComponent(id)}/decision`,
    'POST',
    { decision, expectedVersion },
  );
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, proposal: result.data.proposal };
}

/* ------------------------- Control plane: пауза/стоп ---------------------- */

export type AdminDevSessionResult =
  | {
      ok: true;
      control: DevSessionControlSnapshot;
      sessionStatus?: string | null;
    }
  | {
      ok: false;
      error: string;
      status?: number;
      unavailable?: boolean;
      control?: DevSessionControlSnapshot;
    };

function sessionFailure(
  result:
    | { kind: 'offline' }
    | { kind: 'error'; status: number; error: string },
): AdminDevSessionResult {
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API админки недоступен. Откройте серверную версию.' };
  }
  return { ok: false, status: result.status, error: result.error };
}

/**
 * Снимок контроля исполнения для капсулы.
 *
 * Один запрос на монтирование даже при `paused = true`: пайплайн мог быть
 * запущен из вкладки «Агенты», и капсула не должна врать про паузу.
 */
export async function fetchAdminDevSessionState(): Promise<AdminDevSessionResult> {
  const result = await request<{ ok: true; control: DevSessionControlSnapshot; sessionStatus: string | null }>(
    '/dev-mode/session/state',
    'GET',
  );
  if (result.kind !== 'ok') return sessionFailure(result);
  return { ok: true, control: result.data.control, sessionStatus: result.data.sessionStatus };
}

async function postDevSession(action: 'pause' | 'resume' | 'stop'): Promise<AdminDevSessionResult> {
  const result = await request<{ ok: true; control: DevSessionControlSnapshot }>(
    `/dev-mode/session/${action}`,
    'POST',
    {},
  );
  if (result.kind !== 'ok') return sessionFailure(result);
  return { ok: true, control: result.data.control };
}

/** Пауза: сервер ставит PAUSING и отвечает фактическим состоянием. */
export function pauseAdminDevSession(): Promise<AdminDevSessionResult> {
  return postDevSession('pause');
}

/** Продолжение: сервер ставит RUNNING и, если нужно, поднимает цикл. */
export function resumeAdminDevSession(): Promise<AdminDevSessionResult> {
  return postDevSession('resume');
}

/** Стоп: терминальное состояние для текущего запуска. */
export function stopAdminDevSession(): Promise<AdminDevSessionResult> {
  return postDevSession('stop');
}

/* -------------------------------------------------------------------------- */
/* FinOps (token-optimizer)                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Снимок FinOps для подтаба «FinOps» на `/admin/observability`.
 *
 * `windowDays` необязателен: сервер нормализует значение до 1..90 и по
 * умолчанию считает 30 дней. Тип ответа берётся из `lib/finops/api-types.ts`
 * inline-импортом, чтобы правка клиентского слоя осталась одним дописанным
 * вызовом, а не ещё одной строкой в шапке файла.
 */
export async function fetchAdminFinops(
  windowDays?: number,
): Promise<import('@/lib/finops/api-types').AdminFinopsResult> {
  const query =
    typeof windowDays === 'number' ? `?windowDays=${encodeURIComponent(String(windowDays))}` : '';
  const result = await request<
    import('@/lib/finops/api-types').AdminFinopsData & { ok: true }
  >(`/finops${query}`, 'GET');
  if (result.kind === 'offline') {
    return { ok: false, unavailable: true, error: 'API FinOps недоступен. Откройте серверную версию.' };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, data: result.data };
}

/* -------------------------------------------------------------------------- */
/* Микро-датасеты (миграция 129)                                              */
/* -------------------------------------------------------------------------- */

/** Последние 50 датасетов для вкладки «Датасеты». */
export async function fetchAdminDatasets(): Promise<AdminDatasetListResult> {
  const result = await get<{ ok: true; datasets: AdminDatasetSummary[] }>('/datasets');

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API датасетов недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, datasets: result.data.datasets };
}

/** Создать датасет: сервер поставит прогон в `after()` и вернёт pending-строку. */
export async function createAdminDataset(
  input: CreateAdminDatasetInput,
): Promise<CreateAdminDatasetResult> {
  const result = await post<{
    ok: true;
    dataset: AdminDatasetSummary;
    warnings: AdminDatasetInputWarning[];
    skipped: AdminDatasetInputSkip[];
  }>('/datasets', input);

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API датасетов недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return {
    ok: true,
    dataset: result.data.dataset,
    warnings: result.data.warnings,
    skipped: result.data.skipped,
  };
}

/** Полный датасет: индекс + строки сайтов. Поллинг детальной страницы. */
export async function fetchAdminDataset(id: string): Promise<AdminDatasetDetailResult> {
  const result = await get<{ ok: true; dataset: AdminDatasetDetail }>(`/datasets/${id}`);

  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API датасетов недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true, dataset: result.data.dataset };
}

export type AdminDatasetActionResult =
  | { ok: true; dataset: AdminDatasetSummary }
  | { ok: false; error: string; status?: number; unavailable?: boolean };

function datasetActionError(
  result: { kind: 'offline' } | { kind: 'error'; status: number; error: string },
): AdminDatasetActionResult {
  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API датасетов недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  return { ok: false, status: result.status, error: result.error };
}

/** Переименовать нишу. Слаг и имя файла не меняются: ссылки остаются живыми. */
export async function renameAdminDataset(
  id: string,
  niche: string,
): Promise<AdminDatasetActionResult> {
  const result = await request<{ ok: true; dataset: AdminDatasetSummary }>(
    `/datasets/${id}`,
    'PATCH',
    { niche },
  );
  if (result.kind !== 'ok') return datasetActionError(result);
  return { ok: true, dataset: result.data.dataset };
}

/** Удалить датасет и строки. Активный сервер не даст удалить — вернёт 409. */
export async function deleteAdminDataset(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string; status?: number; unavailable?: boolean }> {
  const result = await request<{ ok: true }>(`/datasets/${id}`, 'DELETE');
  if (result.kind === 'offline') {
    return {
      ok: false,
      unavailable: true,
      error: 'API датасетов недоступен. Проверьте, что сайт запущен на серверной версии.',
    };
  }
  if (result.kind === 'error') return { ok: false, status: result.status, error: result.error };
  return { ok: true };
}

/** Отменить активный прогон: статус станет failed с кодом canceled. */
export async function cancelAdminDataset(id: string): Promise<AdminDatasetActionResult> {
  const result = await request<{ ok: true; dataset: AdminDatasetSummary }>(
    `/datasets/${id}/cancel`,
    'POST',
  );
  if (result.kind !== 'ok') return datasetActionError(result);
  return { ok: true, dataset: result.data.dataset };
}

/** Новый датасет только из строк Error прошлого прогона. */
export async function retryAdminDataset(id: string): Promise<AdminDatasetActionResult> {
  const result = await request<{ ok: true; dataset: AdminDatasetSummary }>(
    `/datasets/${id}/retry`,
    'POST',
  );
  if (result.kind !== 'ok') return datasetActionError(result);
  return { ok: true, dataset: result.data.dataset };
}