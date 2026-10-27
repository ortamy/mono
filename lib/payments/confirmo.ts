import { createHash, timingSafeEqual } from 'node:crypto';

import { parseCryptoPlanId, type CryptoPlanId } from './plans';

/**
 * Клиент Confirmo (приём криптоплатежей за тарифы): только серверная сторона.
 *
 * Модуль тянет `node:crypto` и читает секреты из окружения, поэтому его нельзя
 * импортировать в клиентские компоненты — они ходят в /api/payments/confirmo/*.
 *
 * Секреты:
 *  - CONFIRMO_API_KEY — Bearer-ключ для API (read+write);
 *  - CONFIRMO_WEBHOOK_SECRET — «callback password»: им подписан bp-signature.
 *    Это разные секреты, и подменять один другим нельзя.
 *
 * Retry-политика провайдера определяет коды ответов наших роутов: non-2xx →
 * Confirmo повторяет уведомление (до ~20 раз за 24 ч), 2xx → перестаёт. Поэтому
 * транзиентные сбои обязаны быть 5xx, а «повторять бессмысленно» — 2xx.
 */

const DEFAULT_API_BASE_URL = 'https://confirmo.net';

/** Дедлайн запроса к Confirmo. Вебхук Confirmo ждёт ответ ~25 с, так что 10 с — с запасом. */
const REQUEST_TIMEOUT_MS = 10_000;

/** Предел длины reference по документации провайдера. */
export const INVOICE_REFERENCE_MAX_LENGTH = 512;

const REFERENCE_NAMESPACE = 'mono';
const REFERENCE_VERSION = 'v1';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Формат id счёта. id приходит из вебхука, а из него собирается путь запроса,
 * поэтому допускаем только безопасный алфавит: без слэшей, точек-переходов и
 * процентов. Полное экранирование всё равно есть — это вторая линия обороны.
 */
const INVOICE_ID_PATTERN = /^[A-Za-z0-9._:-]{1,100}$/;

const SETTLEMENT_CURRENCIES = ['USDT', 'USDC'] as const;
export type SettlementCurrency = (typeof SETTLEMENT_CURRENCIES)[number];

/**
 * Ошибка обращения к Confirmo.
 *
 * `status` — HTTP-статус ответа провайдера; 0 — ответа не было (сеть, таймаут,
 * конфигурация). `transient` отвечает на единственный нужный вебхуку вопрос:
 * повторять ли попытку. Считать это по `status` в каждом роуте пришлось бы
 * одинаково, а разойтись такие копии могут в самый неудобный момент.
 */
export class ConfirmoError extends Error {
  status: number;

  transient: boolean;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ConfirmoError';
    this.status = status;
    this.transient = status === 0 || status === 408 || status === 429 || status >= 500;
  }
}

/** Сумма в DTO счёта. `amount: null` — провайдер не прислал число. */
export interface ConfirmoAmount {
  amount: number | null;
  currency: string;
}

/**
 * Поля счёта, которые нам действительно нужны, в нормализованном виде.
 *
 * Ответ провайдера разбирается один раз и здесь же приводится к предсказуемым
 * типам: вебхук и GET отдают один и тот же DTO, и если бы каждый роут читал
 * `unknown` сам, проверки разъехались бы.
 */
export interface ConfirmoInvoice {
  id: string;
  status: string;
  url: string;
  reference: string | null;
  paid: boolean;
  paidSince: string | null;
  merchantAmount: ConfirmoAmount;
  settlementAmount: ConfirmoAmount;
}

/** Что зашито в reference счёта: кто платит и какой тариф активировать. */
export interface InvoiceReference {
  accountId: string;
  plan: CryptoPlanId;
}

export interface CreateInvoiceInput {
  /** Сумма в фиатной валюте счёта (USD), не в крипте. */
  amount: number;
  /** Наш reference: им вебхук свяжет оплату с аккаунтом. */
  reference: string;
  returnUrl: string;
  notifyUrl: string;
  /** Что клиент видит на hosted checkout. */
  product: { name: string; description?: string };
  customerEmail?: string;
}

/** Минимум, который нужен роуту создания, чтобы отдать ссылку клиенту. */
export interface CreatedInvoice {
  id: string;
  url: string;
  status: string;
  reference: string | null;
}

/* -------------------------------------------------------------------------- */
/* Конфигурация                                                               */
/* -------------------------------------------------------------------------- */

function apiKey(): string {
  return (process.env.CONFIRMO_API_KEY || '').trim();
}

/** Есть ли ключ API: без него счёт не выставить. */
export function confirmoConfigured(): boolean {
  return apiKey().length > 0;
}

function webhookSecret(): string {
  return (process.env.CONFIRMO_WEBHOOK_SECRET || '').trim();
}

/** Есть ли пароль вебхука: без него подпись проверять нечем. */
export function confirmoWebhookConfigured(): boolean {
  return webhookSecret().length > 0;
}

/**
 * База API. В проде — confirmo.net, но подменяется через
 * CONFIRMO_API_BASE_URL: тесты поднимают локальный mock, и настоящий Confirmo
 * в них дёргать нельзя.
 *
 * Мусор в переменной — ошибка, а не повод молча пойти в прод-хост: иначе тест с
 * опечаткой в URL отправил бы реальные (пусть и тестовые) счета в Confirmo.
 * http разрешён только потому, что mock локальный; выбор https:// и
 * предупреждения — забота деплоя.
 */
function apiBaseUrl(): string {
  const raw = (process.env.CONFIRMO_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return DEFAULT_API_BASE_URL;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return raw;
  } catch {
    // Ниже — общая ошибка конфигурации: текст не должен содержать значение
    // переменной целиком, если в неё случайно положили ключ.
  }

  throw new ConfirmoError('CONFIRMO_API_BASE_URL задан некорректно', 0);
}

/**
 * Валюта зачисления на баланс Confirmo: USDT или USDC, по умолчанию USDT.
 * Неизвестное значение не пробрасывается в провайдера — иначе счёт не создастся
 * из-за опечатки в env.
 *
 * Экспортируется ещё и наружу: роут создания отдаёт её клиенту как валюту
 * счёта, чтобы кабинет не обещал «USDT», пока провайдер зачисляет другое.
 */
export function settlementCurrency(): SettlementCurrency {
  const raw = (process.env.CONFIRMO_SETTLEMENT_CURRENCY || '').trim().toUpperCase();
  return raw === 'USDC' ? 'USDC' : 'USDT';
}

/**
 * Локальный mock — единственный случай, когда ссылка на оплату может быть
 * http: поднимать TLS на 127.0.0.1 ради теста бессмысленно.
 */
function allowsInsecureInvoiceUrl(): boolean {
  try {
    const base = new URL(apiBaseUrl());
    if (base.protocol !== 'http:') return false;
    return base.hostname === '127.0.0.1' || base.hostname === 'localhost' || base.hostname === '[::1]';
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Разбор ответов провайдера                                                  */
/* -------------------------------------------------------------------------- */

function amountOf(value: unknown): ConfirmoAmount {
  if (!value || typeof value !== 'object') return { amount: null, currency: '' };

  const record = value as Record<string, unknown>;
  const raw = record.amount;
  let amount: number | null = null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    amount = raw;
  } else if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) {
    amount = Number(raw);
  }

  return {
    amount,
    currency: typeof record.currency === 'string' ? record.currency.trim().toUpperCase() : '',
  };
}

/**
 * Приводит DTO счёта (ответ API или тело вебхука) к безопасной форме.
 * Неизвестные и лишние поля не сохраняются — нам они не нужны, а тащить их
 * через полсистемы означало бы зависеть от чужой схемы.
 */
export function parseConfirmoInvoice(value: unknown): ConfirmoInvoice {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

  return {
    id: typeof record.id === 'string' ? record.id.trim() : '',
    // Статусы у провайдера в нижнем регистре, но приводим сами: сравнение
    // `status === 'paid'` не должно зависеть от регистра ответа.
    status: typeof record.status === 'string' ? record.status.trim().toLowerCase() : '',
    url: typeof record.url === 'string' ? record.url : '',
    reference:
      typeof record.reference === 'string' && record.reference.trim() !== ''
        ? record.reference.trim()
        : null,
    paid: record.paid === true,
    paidSince: typeof record.paidSince === 'string' ? record.paidSince : null,
    merchantAmount: amountOf(record.merchantAmount),
    settlementAmount: amountOf(record.settlementAmount),
  };
}

/**
 * Ссылка на hosted checkout уходит клиенту редиректом, поэтому проверяем схему:
 * `javascript:`/`data:` из ответа провайдера — это XSS, а http — утечка
 * платёжной сессии по дороге. Послабление ровно одно — локальный mock
 * (см. allowsInsecureInvoiceUrl), иначе happy path в тестах не проверить.
 */
function paymentUrl(raw: string): string {
  if (!raw) throw new ConfirmoError('Confirmo не вернул ссылку на оплату', 502);

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfirmoError('Confirmo вернул некорректную ссылку на оплату', 502);
  }

  const https = url.protocol === 'https:';
  const localHttp = url.protocol === 'http:' && allowsInsecureInvoiceUrl();
  if (!https && !localHttp) {
    throw new ConfirmoError('Confirmo вернул небезопасную ссылку на оплату', 502);
  }

  return url.toString();
}

/**
 * Текст ошибки провайдера. Ключ вырезаем принудительно: если Confirmo когда-то
 * отразит Authorization в сообщении, ключ не должен попасть ни в ответ клиенту,
 * ни в лог. Остальное обрезаем — тело ошибки не для человека.
 */
function providerErrorMessage(payload: unknown, status: number): string {
  let message = '';

  if (payload && typeof payload === 'object') {
    const errors = (payload as Record<string, unknown>).errors;
    if (Array.isArray(errors) && errors.length > 0) {
      const first = errors[0];
      if (typeof first === 'string') {
        message = first;
      } else if (first && typeof first === 'object') {
        const candidate = (first as Record<string, unknown>).message;
        if (typeof candidate === 'string') message = candidate;
      }
    }
  }

  const safe = (message || `Confirmo ответил ${status}`).slice(0, 300);
  const key = apiKey();
  return key ? safe.split(key).join('***') : safe;
}

/* -------------------------------------------------------------------------- */
/* HTTP                                                                       */
/* -------------------------------------------------------------------------- */

interface ConfirmoRequestInput {
  method: 'GET' | 'POST';
  /** Путь от базы API. Собирается только из констант и проверенных id. */
  path: string;
  body?: unknown;
}

interface ConfirmoResponse {
  status: number;
  payload: unknown;
}

async function confirmoRequest({ method, path, body }: ConfirmoRequestInput): Promise<ConfirmoResponse> {
  const key = apiKey();
  if (!key) throw new ConfirmoError('CONFIRMO_API_KEY не задан', 0);

  const base = apiBaseUrl();

  // AbortController, а не «повиснуть навсегда»: у вебхука есть дедлайн ответа,
  // а у роута создания — живой клиент, который ждёт ссылку.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch {
    // Таймаут и сетевой сбой для вызывающей стороны равнозначны: ответа нет,
    // повтор имеет смысл. Status 0 — «запроса не было».
    throw new ConfirmoError(
      controller.signal.aborted
        ? `Confirmo не ответил за ${REQUEST_TIMEOUT_MS / 1000} с`
        : 'Не удалось связаться с Confirmo',
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  // Тело читаем текстом: на 5xx провайдер может отдать HTML, и `response.json()`
  // упал бы, спрятав настоящий статус за ошибкой парсинга.
  const text = await response.text().catch(() => '');
  let payload: unknown = null;
  if (text.trim() !== '') {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    throw new ConfirmoError(providerErrorMessage(payload, response.status), response.status);
  }

  return { status: response.status, payload };
}

/* -------------------------------------------------------------------------- */
/* Публичный API                                                              */
/* -------------------------------------------------------------------------- */

/**
 * POST /api/v3/invoices — счёт на оплату.
 *
 * `invoice.currencyTo` не задаём намеренно: null оставляет клиенту выбор актива
 * на hosted checkout. Валюта зачисления задаётся отдельно в `settlement` и не
 * зависит от того, чем заплатит клиент.
 */
export async function createConfirmoInvoice(input: CreateInvoiceInput): Promise<CreatedInvoice> {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new ConfirmoError('Некорректная сумма счёта', 0);
  }

  const body = {
    invoice: {
      amount: Math.round(input.amount * 100) / 100,
      currencyFrom: 'USD',
    },
    settlement: { currency: settlementCurrency() },
    reference: input.reference.slice(0, INVOICE_REFERENCE_MAX_LENGTH),
    returnUrl: input.returnUrl.slice(0, 512),
    notifyUrl: input.notifyUrl.slice(0, 512),
    product: {
      name: input.product.name.slice(0, 120),
      ...(input.product.description
        ? { description: input.product.description.slice(0, 300) }
        : {}),
    },
    ...(input.customerEmail ? { customerEmail: input.customerEmail.slice(0, 190) } : {}),
  };

  const { payload } = await confirmoRequest({ method: 'POST', path: '/api/v3/invoices', body });
  const invoice = parseConfirmoInvoice(payload);

  if (!invoice.id) throw new ConfirmoError('Confirmo не вернул id счёта', 502);

  return {
    id: invoice.id,
    url: paymentUrl(invoice.url),
    status: invoice.status,
    reference: invoice.reference,
  };
}

/**
 * GET /api/v3/invoices/{id} — источник истины о состоянии счёта.
 *
 * Документация прямо просит перепроверять счёт после вебхука: само уведомление
 * лишь повод сходить за актуальным статусом.
 */
export async function fetchConfirmoInvoice(invoiceId: string): Promise<ConfirmoInvoice> {
  if (!INVOICE_ID_PATTERN.test(invoiceId)) {
    throw new ConfirmoError('Некорректный id счёта Confirmo', 400);
  }

  const { payload } = await confirmoRequest({
    method: 'GET',
    path: `/api/v3/invoices/${encodeURIComponent(invoiceId)}`,
  });
  const invoice = parseConfirmoInvoice(payload);

  // Пустой id означает, что вернулось не то, что мы ждали: считать такой ответ
  // подтверждением оплаты нельзя.
  if (!invoice.id) throw new ConfirmoError('Confirmo вернул счёт без id', 502);

  return invoice;
}

/**
 * Проверка подписи вебхука: hex sha256(сырое тело + callback password).
 *
 * Fail-closed на любом сомнении: без пароля и без подписи проверить нечего, а
 * пропустить запрос без проверки — значит разрешить любому, кто знает URL,
 * активировать себе тариф.
 *
 * Сравниваем sha256-дайджесты, а не строки: `timingSafeEqual` требует одинаковой
 * длины, а хеши её гарантируют. Формат подписи проверяем до сравнения — он не
 * секрет, поэтому ранний выход по нему ничего не выдаёт.
 */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  const secret = webhookSecret();
  if (!secret) return false;

  const provided = (signature || '').trim();
  if (!/^[0-9a-f]{64}$/i.test(provided)) return false;

  const expected = createHash('sha256').update(`${rawBody}${secret}`, 'utf8').digest();
  const actual = Buffer.from(provided, 'hex');
  if (expected.length !== actual.length) return false;

  return timingSafeEqual(expected, actual);
}

/**
 * Reference счёта: `mono:<accountId>:<plan>:v1`.
 *
 * Свой формат нужен потому, что вебхук присылает DTO счёта, а не наш контекст:
 * связь «платёж → аккаунт» иначе пришлось бы хранить в отдельной таблице и
 * восстанавливать её догадками при потерянном уведомлении.
 */
export function encodeInvoiceReference(accountId: string, plan: CryptoPlanId): string {
  if (!UUID_PATTERN.test(accountId)) {
    throw new ConfirmoError('Некорректный id аккаунта для reference', 0);
  }

  const reference = `${REFERENCE_NAMESPACE}:${accountId.toLowerCase()}:${plan}:${REFERENCE_VERSION}`;
  if (reference.length > INVOICE_REFERENCE_MAX_LENGTH) {
    throw new ConfirmoError('Слишком длинный reference счёта', 0);
  }

  return reference;
}

/**
 * Строгий разбор reference из вебхука.
 *
 * Именно строгий: значение приходит от провайдера, но подделать его может любой
 * владелец счёта (reference задаётся при создании). «Похожие» строки, лишние
 * части и чужие namespace не принимаем — иначе платёж смог бы активировать
 * тариф чужому аккаунту.
 */
export function parseInvoiceReference(reference: string | null | undefined): InvoiceReference | null {
  if (typeof reference !== 'string') return null;

  const trimmed = reference.trim();
  if (!trimmed || trimmed.length > INVOICE_REFERENCE_MAX_LENGTH) return null;

  const parts = trimmed.split(':');
  if (parts.length !== 4) return null;

  const [namespace, accountId, planValue, version] = parts;
  if (namespace !== REFERENCE_NAMESPACE || version !== REFERENCE_VERSION) return null;
  if (!UUID_PATTERN.test(accountId)) return null;

  const plan = parseCryptoPlanId(planValue);
  if (!plan) return null;

  return { accountId: accountId.toLowerCase(), plan };
}
