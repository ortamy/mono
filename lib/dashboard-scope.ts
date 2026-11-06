import type { DashboardTier } from './accounts/types';
import { isHrDemoAccount, type DemoAccountIdentity } from './accounts/demo';
import type { DashboardViewId } from './dashboard-mock';
import { tabIdsForTier } from './dashboard-tabs';

/**
 * Скоуп кабинета: что именно видит конкретный аккаунт.
 *
 * Модуль изоморфный и без React намеренно: одно и то же правило читают сервер
 * (роут агентов, сводка кабинета) и клиент (сайдбар и вкладки). Если бы оно
 * жило в двух местах, сервер мог бы отдать в JSON агента, которого панель уже
 * не рисует, — а это маскировка, а не изоляция.
 *
 * Почему вертикаль, а не флаг в аккаунте: сегмент кабинета (`mid`/`smb`/
 * `enterprise`) отвечает на вопрос «какой продукт куплен», а вертикаль — «чей
 * это бизнес». Демо Дианы покупает тот же Mid-Market, что и клиника, но роли
 * у него другие. Отдельная колонка в базе для демо не нужна: аккаунт уже
 * содержит email и название компании, по ним и считается вертикаль.
 *
 * Правило зеркальное — allowlist с обеих сторон:
 *   clinic → три клинические роли и общая роль Маркетплейса, HR-роли не видит
 *            никто, кроме HR;
 *   hr     → три HR-роли (`client-hr-hunter`, `client-aeo-auditor`,
 *            `client-concierge`), клинические и маркетплейс-роль скрыты;
 *   null   → сужения нет (админский запрос или кабинет ещё без снимка).
 * Флаг `null` именно «нет сужения», а не «вертикаль по умолчанию»: у админа в
 * этом роуте нет аккаунта, и урезать ему ростер нечем.
 */

/**
 * Клиентский агент HR-вертикали.
 *
 * Отдельной константой, а не строкой в трёх местах: по слагу скоуп решает, что
 * кабинет видит (`CLIENT_AGENT_SLUGS.hr`), панель рисует кнопку «Запустить», а
 * роут запуска проверяет, что роль вообще поддерживает демо-запуск. Разъехавшись,
 * эти три места дали бы кнопку без обработчика или запуск роли, которой нет.
 */
export const HR_HUNTER_SLUG = 'client-hr-hunter';

/**
 * «AEO-аудитор» — вторая клиентская роль HR-вертикали (миграция `070`).
 *
 * Константа нужна тестам и миграции, чтобы слаги в SQL, сиде и скоупе не
 * расходились: роль без записи в `CLIENT_AGENT_SLUGS` молча исчезла бы из
 * кабинета, а с записью в скоупе и без сида — дала бы пустую карточку.
 */
export const AEO_AUDITOR_SLUG = 'client-aeo-auditor';

/** «Консьерж» — третья клиентская роль HR-вертикали (миграция `070`). */
export const CONCIERGE_SLUG = 'client-concierge';

/**
 * «AI Financial Analyst» — клиентская роль Маркетплейса (миграция `098`).
 *
 * Вертикальной она не является: это продаваемый агент, который может купить
 * любой клиент, поэтому живёт в общем (не-HR) наборе рядом с клиническими
 * ролями. Слаг совпадает с `FINANCIAL_ANALYST_SLUG` из `lib/agents/types.ts`;
 * тест `dashboard-scope` сверяет карту с сидом и ловит расхождение.
 */
export const MARKETPLACE_ANALYST_SLUG = 'ai-financial-analyst';

export const CLIENT_AGENT_SLUGS = {
  clinic: ['client-reception', 'client-sales', 'client-insights', MARKETPLACE_ANALYST_SLUG],
  hr: [HR_HUNTER_SLUG, AEO_AUDITOR_SLUG, CONCIERGE_SLUG],
} as const satisfies Record<string, readonly string[]>;

export type ClientVertical = keyof typeof CLIENT_AGENT_SLUGS;

/**
 * Вкладки, которые сегмент включает, но аккаунту они не про его продукт.
 *
 * `outcomes` — «Результаты» клиники: записи, заявки и спасённые диалоги
 * консьержа. У HR-демо их не будет никогда, а заголовок и метрики говорят на
 * языке клиники, поэтому вкладка скрыта целиком. Её карточка на «Обзоре»
 * убирается там же, где рисуется, — иначе кнопка вела бы в скрытую вкладку и
 * молча возвращала на «Обзор».
 */
const HR_HIDDEN_TABS: readonly DashboardViewId[] = ['outcomes'];

/** Те же поля, что у демо-идентичности: scope не заводит второй формы аккаунта. */
export type DashboardIdentity = DemoAccountIdentity;

export interface DashboardScope {
  /** Вертикаль кабинета. null — аккаунт не определён, сужать нечем. */
  vertical: ClientVertical | null;
  /** Слаги клиентских агентов, видимых кабинету. null — без сужения. */
  agentSlugs: readonly string[] | null;
  /** Вкладки, которые не показываем, даже если сегмент их включает. */
  hiddenTabs: readonly DashboardViewId[];
}

const UNSCOPED: DashboardScope = { vertical: null, agentSlugs: null, hiddenTabs: [] };

/** Скоуп по аккаунту. `null` — админский запрос или кабинет без снимка. */
export function dashboardScopeOf(identity: DashboardIdentity | null | undefined): DashboardScope {
  if (!identity) return UNSCOPED;

  if (isHrDemoAccount(identity)) {
    return { vertical: 'hr', agentSlugs: CLIENT_AGENT_SLUGS.hr, hiddenTabs: HR_HIDDEN_TABS };
  }

  return { vertical: 'clinic', agentSlugs: CLIENT_AGENT_SLUGS.clinic, hiddenTabs: [] };
}

/**
 * Отфильтровать клиентский ростер под аккаунт.
 *
 * Работает по слагам, а не по категории: категорию уже отфильтровал стор, а
 * здесь решается, чья это вертикаль. Незнакомый слаг не появится ни у кого —
 * поэтому тест проверяет, что каждый клиентский агент из сида вписан в одну из
 * вертикалей: новый агент без записи в `CLIENT_AGENT_SLUGS` не должен тихо
 * исчезнуть из кабинетов.
 */
export function filterClientAgents<T extends { slug: string }>(
  agents: readonly T[],
  identity: DashboardIdentity | null | undefined,
): T[] {
  const { agentSlugs } = dashboardScopeOf(identity);
  if (!agentSlugs) return [...agents];

  const allowed = new Set(agentSlugs);
  return agents.filter((agent) => allowed.has(agent.slug));
}

/**
 * Набор вкладок сегмента минус скрытые скоупом.
 *
 * Чистая функция от сегмента и скоупа: набор по сегменту остаётся в
 * `lib/dashboard-tabs.ts` (его проверяет отдельный тест), а здесь только
 * вычитание. Скоуп применяется после имитации сегмента, поэтому демо-переключатель
 * вида продолжает работать на том же аккаунте.
 */
export function tabIdsForScope(
  tier: DashboardTier,
  scope: DashboardScope,
): readonly DashboardViewId[] {
  const ids = tabIdsForTier(tier);
  if (scope.hiddenTabs.length === 0) return ids;

  return ids.filter((id) => !scope.hiddenTabs.includes(id));
}

/** Удобная обёртка для мест, где есть только аккаунт. */
export function tabIdsForAccount(
  tier: DashboardTier,
  identity: DashboardIdentity | null | undefined,
): readonly DashboardViewId[] {
  return tabIdsForScope(tier, dashboardScopeOf(identity));
}
