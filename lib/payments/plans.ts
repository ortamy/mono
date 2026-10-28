import { WIDGET_PLANS } from '@/data/agent-packages';

/**
 * Каталог тарифов, которые можно оплатить криптой.
 *
 * Цены здесь не дублируются числом: единственный источник — витрина
 * (data/agent-packages.ts, `WIDGET_PLANS[].price`). Если цену поменять на
 * лендинге, провайдер обязан выставить ровно ту же сумму, иначе клиент увидит на
 * экране оплаты одну цифру, а в кабинете и в отчётах — другую, и каждый платёж
 * придётся сверять руками.
 *
 * Модуль изоморфный (только типы и чистый разбор строк), но используется
 * серверными роутами: клиенту сумма счёта не нужна, её подтверждает вебхук.
 */

/** Тарифы проекта: те же id, что у `WIDGET_PLANS` и у плана аккаунта. */
export type CryptoPlanId = 'start' | 'growth' | 'enterprise';

export interface CryptoPaymentPlan {
  id: CryptoPlanId;
  /** Название для экрана оплаты. */
  title: string;
  /** Сумма в USD — та же, что на витрине. */
  amount: number;
  currency: 'USD';
}

/**
 * Порядок и состав каталога фиксированы: id приходят из ссылок и из токена
 * вебхука, поэтому «свободный» список из WIDGET_PLANS здесь не годится — он
 * может пополниться пакетами внедрения.
 */
const CRYPTO_PLAN_IDS: CryptoPlanId[] = ['start', 'growth', 'enterprise'];

/**
 * Синонимы из брифов и переписки (`starter`, `premium`). В коде и в БД живут
 * канонические id; алиасы принимаем только на входе API, чтобы старая ссылка из
 * письма не превращалась в «Неизвестный тариф».
 */
const PLAN_ALIASES: Record<string, CryptoPlanId> = {
  starter: 'start',
  premium: 'enterprise',
};

/**
 * Разбор витринной цены вида `$49`.
 *
 * Возвращает 0, если формат неожиданный: тариф с нераспознанной ценой выпадает
 * из каталога, и роут отвечает 400. Выставить счёт на ноль хуже, чем отказать —
 * клиент получил бы бесплатный тариф, а платёж не сошёлся бы с прайсом.
 */
function parsePrice(price: string): number {
  const digits = price.replace(/[^\d.]/g, '');
  const amount = Number(digits);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** Каталог собирается при импорте: цена на витрине — константа сборки. */
export const CRYPTO_PAYMENT_PLANS: CryptoPaymentPlan[] = CRYPTO_PLAN_IDS.map((id) => {
  const source = WIDGET_PLANS.find((item) => item.id === id);
  const amount = source ? parsePrice(source.price) : 0;
  if (!source || amount <= 0) return null;

  return { id, title: source.title, amount, currency: 'USD' as const };
}).filter((plan): plan is CryptoPaymentPlan => plan !== null);

/**
 * Канонический id тарифа или null.
 *
 * `unknown` на входе, потому что значение приходит из тела запроса и из токена
 * вебхука: ни тому, ни другому доверять нельзя.
 */
export function parseCryptoPlanId(value: unknown): CryptoPlanId | null {
  if (typeof value !== 'string') return null;

  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;

  if (normalized === 'start' || normalized === 'growth' || normalized === 'enterprise') {
    return normalized;
  }

  return PLAN_ALIASES[normalized] ?? null;
}

/** Тариф каталога по id (с учётом алиасов). null — оплатить такой нельзя. */
export function cryptoPlanById(id: string | null | undefined): CryptoPaymentPlan | null {
  const planId = parseCryptoPlanId(id);
  if (!planId) return null;

  return CRYPTO_PAYMENT_PLANS.find((plan) => plan.id === planId) ?? null;
}

/**
 * Сумма к выставлению в стейблкоине.
 *
 * USDT/USDC считаем 1:1 к USD: курс стейблкоина на секунду платежа не стоит
 * отдельной оракульной зависимости, а отклонение в 0.1% не меняет экономику
 * тарифа. Функция отдельная, чтобы это решение было видно в одном месте.
 */
export function usdToStable(amountUsd: number): number {
  return Math.round(amountUsd * 100) / 100;
}

/**
 * Сколько считаем оплаченным: 95% и выше.
 *
 * Комиссия сети/биржи не должна превращать платёж в «недоплату» и блокировать
 * активацию, но и принимать $5 за тариф $199 нельзя.
 */
export const AMOUNT_TOLERANCE = 0.95;

export function isAmountSufficient(receivedUsd: number, expectedUsd: number): boolean {
  if (!Number.isFinite(receivedUsd) || !Number.isFinite(expectedUsd) || expectedUsd <= 0) return false;
  return receivedUsd >= expectedUsd * AMOUNT_TOLERANCE;
}
