/**
 * Реферальный трекинг: код партнёра, cookie и правило комиссии.
 *
 * Модуль изоморфный: его импортируют proxy.ts (сервер), клиентские формы и
 * серверные роуты. Поэтому здесь нет ни `node:crypto`, ни `next/server`, ни
 * обращений к базе — только чистые функции и константы, которые легко покрыть
 * тестом (tests/affiliate.test.mts).
 *
 * Как работает трекинг:
 *   1. Партнёр получает код вида `AB12CD34` и ссылку `/?ref=AB12CD34`.
 *   2. proxy.ts видит `?ref=` и ставит HttpOnly-cookie `mono_ref` на 30 дней.
 *   3. Регистрация клиента (/api/account/register) читает cookie и создаёт
 *      запись в `referrals`. Дальше с каждого платежа начисляется 20%.
 *
 * Cookie хранит только код, а не partner_id: клиент не должен знать внутренние
 * id, а код и так публичен — он в ссылке.
 */

/** Query-параметр реферальной ссылки: `/?ref=CODE`. */
export const REFERRAL_PARAM = 'ref';

/** Cookie, в которой 30 дней живёт код партнёра. */
export const REFERRAL_COOKIE = 'mono_ref';

/** Срок жизни cookie — 30 дней (в секундах, как ждёт NextResponse.cookies). */
export const REFERRAL_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

/** Комиссия партнёра по умолчанию, проценты. */
// TODO: Implement dynamic rate calculation based on product_type and plan_tier (currently hardcoded to 0.20).
// В affiliate.ts ставка хранится в процентах: COMMISSION_RATE = 20 (0.20 в долях).
export const COMMISSION_RATE = 20;

/**
 * Алфавит кода без похожих символов: без 0/O, 1/I/L. Код диктуют по телефону и
 * копируют из мессенджера, поэтому «0 или O» — не теоретическая проблема.
 */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Длина кода: 8 символов из 31-буквенного алфавита — ~39 бит. */
export const REFERRAL_CODE_LENGTH = 8;

/**
 * Допустимый код во внешнем вводе. Минимум 6 — чтобы старые/короткие коды не
 * отбрасывались, максимум 16 — чтобы нельзя было прислать километровую строку.
 */
const REFERRAL_CODE_PATTERN = /^[A-Z0-9]{6,16}$/;

/**
 * Код к сравнимому виду: верхний регистр, только A-Z0-9.
 *
 * Возвращает пустую строку, если после очистки ничего не осталось. Такое
 * значение нельзя использовать как код — проверяйте `isReferralCode`.
 */
export function normalizeReferralCode(raw: string | null | undefined): string {
  return (raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16);
}

/** Похоже ли значение на код партнёра. Не проверяет, существует ли партнёр. */
export function isReferralCode(value: string): boolean {
  return REFERRAL_CODE_PATTERN.test(value);
}

/**
 * Код из query/cookie или null. Единая точка для proxy и регистрации: и там, и
 * там невалидный `ref` должен тихо игнорироваться, а не ломать запрос.
 */
export function normalizeReferralCodeOrNull(raw: string | null | undefined): string | null {
  const code = normalizeReferralCode(raw);
  return isReferralCode(code) ? code : null;
}

/**
 * Новый код партнёра.
 *
 * `crypto.getRandomValues` есть в браузере и Node 18+, но в небезопасном
 * контексте (http на локальной сети) может отсутствовать — тогда падаем на
 * Math.random. Код не является секретом: он лишь должен быть неугадываемым,
 * чтобы чужой человек не приписал себе клиента.
 */
export function generateReferralCode(): string {
  const bytes = new Uint8Array(REFERRAL_CODE_LENGTH);
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  let code = '';
  for (let index = 0; index < bytes.length; index += 1) {
    code += CODE_ALPHABET[bytes[index] % CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Реферальная ссылка партнёра.
 *
 * `base` — публичный корень сборки (`siteUrl` из lib/site.ts), без слэша на
 * конце. Формат совпадает с тем, что партнёр копирует из кабинета:
 * `https://mono-79im.onrender.com/?ref=AB12CD34`.
 */
export function referralLink(code: string, base: string): string {
  const root = base.replace(/\/+$/, '');
  return `${root}/?${REFERRAL_PARAM}=${encodeURIComponent(normalizeReferralCode(code))}`;
}

/**
 * Комиссия с платежа. Округление до копеек — как numeric(10,2) в Supabase,
 * иначе 20% от 33.33 USD дали бы 6.666 и расхождение с балансом.
 */
export function commissionAmount(amount: number, rate: number = COMMISSION_RATE): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (!Number.isFinite(rate) || rate <= 0) return 0;
  return Math.round(((amount * rate) / 100) * 100) / 100;
}

/** Человеческая подпись ставки: `20%`. */
export function commissionRateLabel(rate: number = COMMISSION_RATE): string {
  return `${Number.isInteger(rate) ? rate : rate.toFixed(2)}%`;
}
