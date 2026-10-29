/**
 * Жизненный цикл подписки: срок действия и состояние периода.
 *
 * Модуль изоморфный и без сети: его импортируют админка, кабинет клиента и
 * крипто-вебхук, поэтому здесь только чистые функции. Правила нарочно простые —
 * один период = 30 дней:
 *
 * - Цена тарифа в витрине месячная (`$49 / месяц`), а не календарная. 30 дней
 *   дают ровно 12 периодов в году вместо «31 января + 1 месяц = 3 марта», и
 *   админ, продлевающий вручную перевод из TBC, считает ту же арифметику, что
 *   система. Для десяти клиентов этого достаточно; календарные месяцы и
 *   пропорциональные понижения появятся вместе с платёжным провайдером.
 *
 * - Продление идёт от `max(дата_оплаты, текущий срок)`, а не просто от «сейчас».
 *   Клиент, заплативший за неделю до конца периода, не теряет эти дни; клиент,
 *   опоздавший на неделю, не получает бесплатную неделю за счёт просрочки.
 *
 * - Пустой срок = бессрочно. Так же ведёт себя legacy-проверка
 *   `hasActiveSubscription` (lib/widget-guard.ts). Это важно: записи, созданные
 *   до миграции 018, не должны внезапно стать «просроченными» и погасить виджет
 *   у действующих клиентов.
 */

/** Длина оплаченного периода. См. объяснение в шапке модуля. */
export const PLAN_PERIOD_DAYS = 30;

/** Столько дней до конца периода считаем «скоро кончится» в админке. */
export const EXPIRING_SOON_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Состояние подписки для бейджа.
 *
 * `free`     — бесплатный тариф, срока нет;
 * `active`   — оплачено и до конца периода далеко;
 * `expiring` — оплачено, но осталось ≤ EXPIRING_SOON_DAYS;
 * `expired`  — срок прошёл (тариф при этом остаётся — решать человеку);
 * `open`     — платный тариф без срока (запись до миграции 018 или бессрочный
 *              доступ, выданный руками). Отдельно от `active`, чтобы админка не
 *              выдавала отсутствие данных за оплаченный месяц.
 */
export type PlanPhase = 'free' | 'active' | 'expiring' | 'expired' | 'open';

export interface PlanLifecycleInput {
  plan: string;
  /** ISO-время окончания периода или null. */
  expiresAt?: string | null;
}

/** Разбор ISO в миллисекунды; null, если значения нет или оно битое. */
function parseIso(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Фаза подписки на момент `now`.
 *
 * Битый срок трактуем как отсутствующий (`open`), а не как просроченный: иначе
 * опечатка в дате гасила бы оплаченный виджет. Для админки обратное правило —
 * «лучше показать «нет данных», чем соврать про оплату» — но здесь цена ошибки
 * выше: клиент уже заплатил.
 */
export function planPhaseOf(input: PlanLifecycleInput, now = Date.now()): PlanPhase {
  if (input.plan === 'free') return 'free';

  const expiresMs = parseIso(input.expiresAt);
  if (expiresMs === null) return 'open';
  if (expiresMs <= now) return 'expired';

  return expiresMs - now <= EXPIRING_SOON_DAYS * DAY_MS ? 'expiring' : 'active';
}

/** Сколько дней осталось до конца периода: отрицательное — просрочка. */
export function daysUntilExpiry(expiresAt: string | null | undefined, now = Date.now()): number | null {
  const expiresMs = parseIso(expiresAt);
  if (expiresMs === null) return null;
  return Math.ceil((expiresMs - now) / DAY_MS);
}

/** Есть ли у подписки будущий срок. false — срок истёк или его нет. */
export function isPlanExpired(expiresAt: string | null | undefined, now = Date.now()): boolean {
  const expiresMs = parseIso(expiresAt);
  return expiresMs !== null && expiresMs <= now;
}

/**
 * Тариф, который реально действует на `now`: просроченный платный = бесплатный.
 *
 * Раньше срок проверялся только в админке, а `usageOf` для любого платного
 * плана давал `Infinity`: один платёж $49 = бессрочный безлимит (P0-05).
 * Пустой срок по-прежнему означает «бессрочно» — записи до миграции 018 не
 * должны внезапно погаснуть.
 */
export function billingPlanOf<T extends string>(
  plan: T,
  expiresAt: string | null | undefined,
  now = Date.now(),
): T | 'free' {
  if (plan === 'free') return 'free';
  return isPlanExpired(expiresAt, now) ? 'free' : plan;
}

/**
 * Новый срок после оплаты.
 *
 * @param currentExpiresAt текущий срок (может быть null — первый платёж)
 * @param paidAt           дата оплаты (ISO или YYYY-MM-DD)
 * @param periods          сколько периодов оплачено (1 = месяц)
 *
 * Возвращает ISO-строку или null, если дата оплаты не разбирается: молча
 * подставлять «сегодня» нельзя — иначе опечатка в дате продлевает тариф.
 */
export function nextPlanExpiry(
  currentExpiresAt: string | null | undefined,
  paidAt: string,
  periods = 1,
): string | null {
  const paidMs = parseIso(paidAt);
  if (paidMs === null) return null;

  const currentMs = parseIso(currentExpiresAt);
  // Продление от большего из двух: оплата заранее сохраняет остаток, оплата с
  // опозданием не дарит просроченные дни.
  const baseMs = currentMs !== null && currentMs > paidMs ? currentMs : paidMs;

  const count = Number.isFinite(periods) && periods > 0 ? Math.floor(periods) : 1;
  return new Date(baseMs + count * PLAN_PERIOD_DAYS * DAY_MS).toISOString();
}

/**
 * Срок, выведенный из книги платежей: `max(дата оплаты) + период`.
 *
 * Нужен как fallback для записей, созданных до миграции 018, где
 * `plan_expires_at` пустой. Это вывод, а не факт, поэтому админка обязана
 * показывать его как «расчётный» срок (`derived: true`), а не как записанный.
 */
export function deriveExpiryFromPayments(
  paidDates: readonly string[],
  periods = 1,
): string | null {
  let latest = -Infinity;

  for (const value of paidDates) {
    const ms = parseIso(value);
    if (ms !== null && ms > latest) latest = ms;
  }

  if (latest === -Infinity) return null;

  const count = Number.isFinite(periods) && periods > 0 ? Math.floor(periods) : 1;
  return new Date(latest + count * PLAN_PERIOD_DAYS * DAY_MS).toISOString();
}
