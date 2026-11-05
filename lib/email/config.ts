/**
 * Настройки транзакционной почты (Resend).
 *
 * Отдельный модуль, а не чтение env по месту: у доставки, cron-свипа и тестов
 * должен быть один ответ на вопрос «почта включена?». Конфиг читается на каждом
 * вызове, а не на импорте: тесты и скрипты меняют env после загрузки модуля.
 *
 * Fail-closed: без `EMAIL_ENABLED=1`, ключа и валидного `EMAIL_FROM` доставка
 * выключена. Письмо — побочный канал, оплата и статус сессии от него не зависят.
 */

/** Публичный Telegram поддержки: тот же адрес, что в футере сайта. */
export const SUPPORT_TELEGRAM_URL = 'https://t.me/mono_supporty';

/** Сколько раз пробуем доставку, прежде чем звать человека. */
export const EMAIL_MAX_ATTEMPTS = 5;

/** Письма старше этого окна не отправляем: после включения флага не бомбим старые заказы. */
export const EMAIL_MAX_AGE_HOURS = 72;

/** Lease воркера. Внутри окна второй воркер (вебхук/свип) письмо не возьмёт. */
export const EMAIL_LEASE_MINUTES = 2;

/** Свежие письма не трогаем: их уже отправляет `after()` из вебхука. */
export const EMAIL_MIN_AGE_SECONDS = 60;

/** Таймаут запроса к Resend. Дольше держать воркер незачем. */
export const EMAIL_REQUEST_TIMEOUT_MS = 5_000;

export interface EmailSender {
  /** Отображаемое имя, может быть пустым. */
  name: string;
  /** Адрес в нижнем регистре. */
  address: string;
  /** Готовое значение для поля `from` API Resend: `Имя <адрес>`. */
  formatted: string;
}

const ADDRESS_PATTERN = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;

/**
 * Разбор `EMAIL_FROM`: принимает и `hello@mail.getmono.site`, и
 * `mono. <hello@mail.getmono.site>`.
 *
 * Переводы строк вырезаются: значение уходит в HTTP-заголовок, а CR/LF там —
 * это инъекция. Мусор возвращает null, а не «отправим как есть»: Resend на
 * кривой адрес ответит 422, и каждое письмо станет неудачной попыткой.
 */
export function parseEmailFrom(raw: string | undefined | null): EmailSender | null {
  const value = (raw ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (!value) return null;

  const bracketed = value.match(/^(.*?)\s*<([^<>]+)>$/);
  const rawName = bracketed ? bracketed[1] : '';
  const rawAddress = (bracketed ? bracketed[2] : value).trim().toLowerCase();

  if (!ADDRESS_PATTERN.test(rawAddress) || rawAddress.length > 190) return null;

  const name = rawName.replace(/^"|"$/g, '').trim().slice(0, 80);
  return {
    name,
    address: rawAddress,
    formatted: name ? `${name} <${rawAddress}>` : rawAddress,
  };
}

/** `EMAIL_REPLY_TO`: только адрес. Пусто или мусор — null, тогда Resend возьмёт `from`. */
export function parseReplyTo(raw: string | undefined | null): string | null {
  const value = (raw ?? '').replace(/[\r\n]+/g, ' ').trim().toLowerCase();
  if (!value || !ADDRESS_PATTERN.test(value) || value.length > 190) return null;
  return value;
}

/** Kill switch: `EMAIL_ENABLED=1` включает доставку, всё остальное — выключено. */
export function emailEnabled(): boolean {
  return (process.env.EMAIL_ENABLED || '').trim() === '1';
}

export function emailApiKey(): string | null {
  const key = (process.env.RESEND_API_KEY || '').trim();
  return key || null;
}

export function emailFrom(): EmailSender | null {
  return parseEmailFrom(process.env.EMAIL_FROM);
}

export function emailReplyTo(): string | null {
  return parseReplyTo(process.env.EMAIL_REPLY_TO);
}

/**
 * Всё, без чего доставка бессмысленна. Cron-свип проверяет это до чтения БД,
 * а `deliverPaidEmail` — до claim: выключенная почта не должна тратить попытки
 * и не должна выглядеть как сбой.
 */
export function emailConfigured(): boolean {
  return emailEnabled() && emailApiKey() !== null && emailFrom() !== null;
}
