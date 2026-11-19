/**
 * Кто получает доступ в AgentOps.
 *
 * Отдельный чистый модуль (без Next и Supabase), потому что это граница
 * продукта: ошибка здесь открывает чужому аккаунту тенантский контур.
 *
 * Два входа:
 *   • **админка** (`admin_token`, HMAC-кука студии) — основной путь владельца:
 *     он работает в браузере, где уже открыт `/admin`, и не требует ни почты,
 *     ни allowlist. Это «studio»-скоуп: проекты `first_party` (например
 *     `mono-main`) и создание новых собственных.
 *   • **сессия аккаунта** (`mono_account`) — путь клиента: доступ, если у
 *     аккаунта `role='admin'` или почта в `AGENTOPS_ALLOWLIST`. Биллинговый
 *     entitlement появится в Phase 3; точка расширения — `agentOpsAccessReason`.
 *
 * Приоритет у админки: это самый сильный креденшл (пароль из env), и владелец
 * не должен «терять» студийные проекты, случайно оставшись в клиентской сессии.
 */

export type AgentOpsAccessReason = 'admin' | 'allowlist' | 'none';

/** Почты из env: через запятую, без пустых, в нижнем регистре. */
export function parseAgentOpsAllowlist(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

export function agentOpsAccessReason(
  account: { email?: string | null; role?: string | null },
  env: Record<string, string | undefined> = process.env,
): AgentOpsAccessReason {
  if (account.role === 'admin') return 'admin';

  const email = (account.email ?? '').trim().toLowerCase();
  if (!email) return 'none';

  return parseAgentOpsAllowlist(env.AGENTOPS_ALLOWLIST).indexOf(email) >= 0
    ? 'allowlist'
    : 'none';
}

export type AgentOpsSessionDecision =
  | 'studio'
  | 'account'
  | 'forbidden'
  | 'unauthenticated';

export interface AgentOpsSessionPresence {
  /** Есть ли cookie/Bearer сессии аккаунта. */
  hasAccountSession: boolean;
  /** Аккаунт найден и ему разрешён AgentOps (role=admin или allowlist). */
  accountAllowed: boolean;
  /** Валидна ли HMAC-кука админки. */
  hasAdminSession: boolean;
}

/**
 * Что делать с запросом. Чистая функция: решение тестируется без Next, а
 * `tenant.ts` только подставляет реальные проверки.
 *
 * Порядок: админка → разрешённый аккаунт → 403 (сессия есть, доступа нет) →
 * 401 (сессии нет вообще).
 */
export function agentOpsSessionDecision(
  state: AgentOpsSessionPresence,
): AgentOpsSessionDecision {
  if (state.hasAdminSession) return 'studio';
  if (state.accountAllowed) return 'account';
  if (state.hasAccountSession) return 'forbidden';
  return 'unauthenticated';
}

/** Тот же формат, что CHECK в миграции 130: слаг попадает в URL и доки. */
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

export function isValidAgentOpsSlug(value: string | null | undefined): boolean {
  return typeof value === 'string' && SLUG_RE.test(value);
}

/**
 * Слаг из названия. `null` — название не даёт валидного ASCII-слага
 * («Клиент №1» → пусто): тогда API требует slug явно, а не придумывает
 * транслитерацию, которая разойдётся с докой и ссылками.
 */
export function deriveAgentOpsSlug(name: string): string | null {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 63)
    .replace(/-+$/g, '');

  return isValidAgentOpsSlug(slug) ? slug : null;
}

/**
 * Владение проектом. Сравнение строгое: `first_party`-проект (`accountId=null`)
 * не принадлежит ни одному клиенту, даже если аккаунт «админ студии» — у
 * студии для него есть внутренняя админка, а не tenant-API.
 */
export function isAgentOpsProjectOwned(
  project: { accountId: string | null },
  accountId: string,
): boolean {
  return typeof project.accountId === 'string' && project.accountId === accountId;
}
