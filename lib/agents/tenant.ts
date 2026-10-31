import { accountById } from '@/lib/accounts/server';
import { oneLine, wrapUntrusted } from '@/lib/ai-guard';

/**
 * Тенант клиентского агента: чей сайт и чья база знаний.
 *
 * Клиентские агенты (`category === 'client'`, миграция 041) отличаются от
 * внутренних не промптом, а источником правды. Внутренний SEO-аудитор смотрит
 * getmono.site — это сайт студии. Администратор 24/7 обязан смотреть сайт
 * клиники, а «Менеджер по продажам» — заявки этой клиники, а не лиды студии.
 * Поэтому все данные о бизнесе приходят из `accounts` по `account_id`, а не из
 * констант в executive.ts.
 *
 * Здесь же — единственная честная деградация: если `account_id` не передан
 * (запуск из админки), агент работает по сайту студии, но пишет в лог
 * предупреждение. Молчаливая подмена тенанта опаснее, чем громкий fallback:
 * админ должен видеть, что запустил клиентского агента без клиента.
 */

/** Сайт студии — историческое значение по умолчанию для внутренних аудитов. */
export const DEFAULT_TENANT_WEBSITE = 'https://getmono.site';

/**
 * Предел базы знаний в промпте.
 *
 * Клиент может загрузить до 200 000 символов (`/api/dashboard/knowledge`), но
 * отчёт — не место для всей базы: модель всё равно перескажет первые абзацы, а
 * токены уйдут от анализа. Отрезаем осмысленный кусок и говорим об этом агенту.
 */
const KNOWLEDGE_MAX = 6000;

export interface AgentTenant {
  /** `null` — запуск без тенанта: данные студии, а не клиента. */
  accountId: string | null;
  /** Название компании из онбординга. Пусто — не заполнено. */
  businessName: string;
  /** Адрес сайта, который читают фетчеры. Всегда валидный http(s)-URL. */
  websiteUrl: string;
  /** База знаний клиента (уже обрезанная до KNOWLEDGE_MAX не здесь, а в блоке). */
  knowledge: string;
  /** Откуда взялись данные: реальный аккаунт или fallback на сайт студии. */
  source: 'account' | 'fallback';
}

/**
 * Домен из `accounts.domain` → нормальный http(s)-URL.
 *
 * Клиент вводит домен как угодно: `clinic.ge`, `https://clinic.ge/`, с путём
 * или без. Фетчеры (`fetchSiteSeoData`, `fetchBrokenLinks`, `fetchScreenshot`)
 * ждут абсолютный URL, поэтому нормализуем здесь один раз.
 *
 * Возвращаем `origin`, а не весь путь: `domain` — это домен компании, а не
 * конкретная страница. Мусор (нет схемы, нет точки в хосте, не http/https,
 * встроенные логин/пароль) отвергаем и уходим на fallback — лучше сайт студии,
 * чем SSRF в произвольную строку.
 */
export function normalizeWebsiteUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;

  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  if (!/^https?:\/\//i.test(withScheme)) return null;

  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    // Хост без точки — это `localhost` или мусор; проверяем только домены.
    if (!url.hostname.includes('.')) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Тенант для запуска клиентского агента.
 *
 * Никогда не бросает: недоступный `accounts` (нет миграции, база лежит) не
 * должен ронять отчёт — агент честно отработает по fallback-сайту, а причина
 * уйдёт в лог. Это тот же принцип, что у фетчеров: лучше отчёт с пометкой, чем
 * 502 на карточке.
 */
export async function resolveAgentTenant(accountId?: string | null): Promise<AgentTenant> {
  const id = typeof accountId === 'string' && accountId.trim().length > 0 ? accountId.trim() : null;

  if (!id) {
    console.warn(
      '[agents/tenant] client agent runs without account_id — falling back to getmono.site. Pass accountId to run the agent against a real client.',
    );
    return fallbackTenant();
  }

  try {
    const account = await accountById(id);
    if (!account) {
      console.warn(
        '[agents/tenant] account not found — falling back to getmono.site:',
        id,
      );
      return fallbackTenant();
    }

    const websiteUrl = normalizeWebsiteUrl(account.domain);
    if (!websiteUrl) {
      console.warn(
        '[agents/tenant] account has no usable domain — falling back to getmono.site:',
        { accountId: account.id, domain: account.domain },
      );
    }

    return {
      accountId: account.id,
      businessName: account.clinicName.trim(),
      websiteUrl: websiteUrl ?? DEFAULT_TENANT_WEBSITE,
      knowledge: account.knowledge.trim(),
      source: 'account',
    };
  } catch (error) {
    console.warn(
      '[agents/tenant] account lookup failed — falling back to getmono.site:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return fallbackTenant();
  }
}

function fallbackTenant(): AgentTenant {
  return {
    accountId: null,
    businessName: '',
    websiteUrl: DEFAULT_TENANT_WEBSITE,
    knowledge: '',
    source: 'fallback',
  };
}

/**
 * Блок «профиль бизнеса» для промпта: название, сайт и база знаний.
 *
 * Содержимое приходит от клиента (онбординг, база знаний), то есть контролируется
 * им. Поэтому блок уходит в промпт как данные (`wrapUntrusted`), а не как
 * инструкции, и обрезается по KNOWLEDGE_MAX: база знаний не должна вытеснить
 * задачу агента и правила формата отчёта.
 */
export function formatTenantBlock(tenant: AgentTenant): string {
  const name = oneLine(tenant.businessName, 120) || 'not specified';
  const knowledge =
    tenant.knowledge.length > 0
      ? tenant.knowledge.slice(0, KNOWLEDGE_MAX)
      : '(empty — the client has not filled the knowledge base yet)';

  const body = [
    '--- BUSINESS PROFILE (CLIENT TENANT) ---',
    `Business: ${name}`,
    `Website: ${tenant.websiteUrl}`,
    'Knowledge base:',
    knowledge,
    '--------------------------------------',
  ].join('\n');

  return wrapUntrusted('CLIENT_BUSINESS_PROFILE', body);
}
