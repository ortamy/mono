import { createHmac, createVerify, timingSafeEqual } from 'node:crypto';

import { isMarketplaceTier, type MarketplaceTier } from '@/lib/marketplace/types';

import { AGENT_SKU, parsePaymentSku, type PaymentSku } from './sku';

/**
 * Клиент BlockBee: некастодиальный приём USDT/USDC.
 *
 * Почему так, а не проще:
 *
 * - **Адрес на каждый счёт.** BlockBee выдаёт новый `address_in` на инвойс, а
 *   платёж привязывается к заказу по адресу, а не по сумме. Поэтому клиент,
 *   заплативший с биржи с удержанной комиссией, всё равно опознаётся — в отличие
 *   от шлюзов, которые различают заказы «хвостом» суммы.
 * - **Подпись вебхука проверяется до разбора тела.** BlockBee подписывает
 *   RSA-SHA256 (PKCS1v15) и кладёт base64 в `x-ca-signature`: для GET — полный URL
 *   со всеми параметрами, для POST — сырое тело. Ключ публичный, поэтому проверка
 *   не требует встречных запросов.
 * - **Ключ провайдера не утекает.** `BLOCKBEE_API_KEY` вырезается из текстов
 *   ошибок перед логом и никогда не попадает в ответ клиенту.
 * - **Никаких произвольных URL.** База API — только из env, тикер — только из
 *   белого списка, адрес — только по шаблону TRON-адреса.
 */

const DEFAULT_API_BASE = 'https://api.blockbee.io';

/**
 * Публичный ключ BlockBee из документации (1024-bit RSA, телу верим только при
 * успешной проверке подписи). Пин в коде, а не запрос за ключом на каждый
 * вебхук: иначе компрометация одного эндпоинта провайдера отключала бы проверку
 * подписей целиком. `BLOCKBEE_PUBLIC_KEY` перекрывает значение, если провайдер
 * ротирует ключ.
 */
export const DEFAULT_BLOCKBEE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC3FT0Ym8b3myVxhQW7ESuuu6lo
dGAsUJs4fq+Ey//jm27jQ7HHHDmP1YJO7XE7Jf/0DTEJgcw4EZhJFVwsk6d3+4fy
Bsn0tKeyGMiaE6cVkX0cy6Y85o8zgc/CwZKc0uw6d5siAo++xl2zl+RGMXCELQVE
ox7pp208zTvown577wIDAQAB
-----END PUBLIC KEY-----`;

/** USDT в сети TRON — основной актив. USDC на TRON — второй допустимый тикер. */
export const TRC20_USDT = 'trc20_usdt';
export const TRC20_USDC = 'trc20_usdc';

/** Белый список на нашей стороне: тикер приходит из env и из вебхука. */
export const ACCEPTED_TICKERS = [TRC20_USDT, TRC20_USDC] as const;

export type BlockbeeTicker = (typeof ACCEPTED_TICKERS)[number];

/** Человекочитаемая сеть для экрана оплаты. */
export const TICKER_LABELS: Record<BlockbeeTicker, { network: string; asset: string }> = {
  [TRC20_USDT]: { network: 'TRON · TRC20', asset: 'USDT' },
  [TRC20_USDC]: { network: 'TRON · TRC20', asset: 'USDC' },
};

export class BlockBeeError extends Error {
  /** HTTP-статус ответа провайдера, если он был. */
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'BlockBeeError';
    this.status = status;
  }
}

/* -------------------------------------------------------------------------- */
/* Конфигурация                                                               */
/* -------------------------------------------------------------------------- */

export function blockbeeApiBase(): string {
  const raw = (process.env.BLOCKBEE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return DEFAULT_API_BASE;
  // Только https: http оставляем для mock-сервера в тестах и запрещаем в бою.
  if (raw.startsWith('http://127.0.0.1') || raw.startsWith('http://localhost')) return raw;
  return raw.startsWith('https://') ? raw : DEFAULT_API_BASE;
}

export function blockbeeApiKey(): string {
  return (process.env.BLOCKBEE_API_KEY || '').trim();
}

/** Адрес выплаты: forwarder пересылает сюда. Пустая строка — адрес берётся из дашборда. */
export function blockbeeAddressOut(): string {
  return (process.env.BLOCKBEE_ADDRESS_OUT || '').trim();
}

/** Секрет для токена счёта: подпись параметра `t` в callback-URL. */
export function paymentTokenSecret(): string {
  return (process.env.PAYMENTS_WEBHOOK_NONCE_SECRET || '').trim() || blockbeeApiKey();
}

export function blockbeePublicKey(): string {
  const pinned = (process.env.BLOCKBEE_PUBLIC_KEY || '').trim();
  return pinned || DEFAULT_BLOCKBEE_PUBLIC_KEY;
}

/**
 * Сколько подтверждений ждём до `confirmed`-вебхука. TRC20 необратим и
 * подтверждается быстро, но одно подтверждение слишком часто бывает
 * реорганизацией — 3 даёт секунды ожидания и нормальную уверенность.
 */
export function blockbeeConfirmations(): number {
  const raw = Number(process.env.BLOCKBEE_CONFIRMATIONS);
  if (!Number.isFinite(raw) || raw < 1) return 3;
  return Math.min(Math.round(raw), 30);
}

/** Тикер по умолчанию — USDT TRC20. Невалидное значение в env не должно ронять оплату. */
export function blockbeeTicker(): BlockbeeTicker {
  const raw = (process.env.BLOCKBEE_TICKER || '').trim().toLowerCase();
  return isAcceptedTicker(raw) ? raw : TRC20_USDT;
}

export function isAcceptedTicker(value: unknown): value is BlockbeeTicker {
  return typeof value === 'string' && (ACCEPTED_TICKERS as readonly string[]).includes(value);
}

/**
 * TRON-адрес: base58, ровно 34 символа, начинается с `T`.
 *
 * Контрольную сумму не проверяем — это делает провайдер при создании адреса;
 * наша задача — не пустить в callback-URL и в конфиг очевидно чужой формат
 * (например, 0x-адрес EVM в настройках TRC20).
 */
export function isTronAddress(value: unknown): boolean {
  return typeof value === 'string' && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value.trim());
}

/**
 * Готов ли приём платежей.
 *
 * Без API-ключа счёт выставить нельзя; без адреса выплаты провайдер возьмёт
 * адрес из дашборда (это законный режим), но в лог уходит предупреждение.
 */
export function blockbeeConfigured(): boolean {
  return Boolean(blockbeeApiKey() && paymentTokenSecret());
}

export function blockbeeAddressConfigured(): boolean {
  const address = blockbeeAddressOut();
  return isTronAddress(address);
}

/* -------------------------------------------------------------------------- */
/* Токен счёта                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Токен счёта — то, что едет в callback-URL параметром `t`.
 *
 * Зачем он нужен, если вебхук уже подписан BlockBee: подпись доказывает, что
 * запрос от провайдера, но ничего не говорит о том, *какому* аккаунту и тарифу
 * принадлежит платёж. BlockBee возвращает параметры callback-URL как есть,
 * поэтому связку «аккаунт + тариф» надо привезти с собой и защитить от подмены —
 * иначе злоумышленник с валидным (своим) платежом на $1 попробует подставить
 * чужой ref. HMAC по полезной нагрузке это и закрывает.
 *
 * Срок жизни ограничен: старый callback с оплаченным счётом не должен
 * активировать тариф через месяц.
 */
export const PAYMENT_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

interface PaymentTokenPayload {
  /**
   * accountId. Отсутствует у гостевого AEO-счёта: там плательщик ещё не
   * аккаунт, а заявка в `aeo_checkout_sessions`.
   */
  a?: string;
  /** planId: тариф, уровень аддона, AEO-услуга или сентинел `agent` */
  p: PaymentSku;
  /** issuedAt, epoch ms */
  t: number;
  /** checkoutId гостевой AEO-сессии. Может соседствовать с `a`, но у гостя `a` нет. */
  c?: string;
  /** productId для агентского счёта (p === 'agent'). */
  s?: string;
  /** tier для агентского счёта. */
  g?: MarketplaceTier;
  /** orderId маркетплейса: по нему вебхук находит заказ без строки SKU. */
  o?: string;
  /** Сумма счёта в USD: страховка, если строка интента не записалась. */
  m?: number;
}

function tokenSignature(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload, 'utf8').digest('hex').slice(0, 32);
}

export function createPaymentToken(
  input: {
    /**
     * Аккаунт плательщика. null — гостевой счёт: тогда обязателен
     * `checkoutId`, иначе после оплаты некого активировать.
     */
    accountId: string | null;
    planId: PaymentSku;
    issuedAt?: number;
    /** Гостевая AEO-сессия (`aeo_checkout_sessions.id`). */
    checkoutId?: string | null;
    productId?: string | null;
    tier?: MarketplaceTier | null;
    orderId?: string | null;
    amountUsd?: number | null;
  },
  secret: string = paymentTokenSecret(),
): string {
  if (!secret) throw new BlockBeeError('Секрет для токена не задан', 0);
  if (!input.accountId && !input.checkoutId) {
    throw new BlockBeeError('Токен счёта требует accountId или checkoutId', 0);
  }
  // AEO-услуга без заявки невыполнима: вебхук не найдёт, что активировать.
  // Ловим это на создании, а не только при разборе, — так ошибка видна сразу.
  if (
    (input.planId === 'aeo_starter' || input.planId === 'aeo_pro') &&
    !input.checkoutId
  ) {
    throw new BlockBeeError('AEO-токен требует checkoutId', 0);
  }

  const payload: PaymentTokenPayload = {
    p: input.planId,
    t: input.issuedAt ?? Date.now(),
  };
  if (input.accountId) payload.a = input.accountId;
  if (input.checkoutId) payload.c = input.checkoutId;
  if (input.productId) payload.s = input.productId;
  if (input.tier) payload.g = input.tier;
  if (input.orderId) payload.o = input.orderId;
  if (typeof input.amountUsd === 'number' && Number.isFinite(input.amountUsd) && input.amountUsd > 0) {
    payload.m = Math.round(input.amountUsd * 100) / 100;
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${encoded}.${tokenSignature(encoded, secret)}`;
}

export interface ParsedPaymentToken {
  /** null — гостевой AEO-счёт; аккаунта ещё нет. */
  accountId: string | null;
  planId: PaymentSku;
  issuedAt: number;
  /** Гостевая AEO-сессия; null у подписочных/аддон/агентских счетов. */
  checkoutId: string | null;
  /** Только для planId === 'agent'. */
  productId: string | null;
  tier: MarketplaceTier | null;
  orderId: string | null;
  amountUsd: number | null;
}

/**
 * Разбор токена. null — токен битый, чужой или просроченный.
 *
 * `now` и `ttlMs` параметрами, а не из Date.now() внутри: тест со сроком жизни
 * не должен зависеть от часов машины.
 */
export function parsePaymentToken(
  token: unknown,
  secret: string = paymentTokenSecret(),
  now: number = Date.now(),
  ttlMs: number = PAYMENT_TOKEN_TTL_MS,
): ParsedPaymentToken | null {
  if (typeof token !== 'string' || !secret) return null;

  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;

  const encoded = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = tokenSignature(encoded, secret);

  // timingSafeEqual по hex-строкам одинаковой длины: сравнение подписи не должно
  // зависеть от времени.
  if (signature.length !== expected.length) return null;
  const provided = Buffer.from(signature, 'utf8');
  const wanted = Buffer.from(expected, 'utf8');
  if (provided.length !== wanted.length || !timingSafeEqual(provided, wanted)) return null;

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (!payload || typeof payload !== 'object') return null;
  const { a, p, t, c, s, g, o, m } = payload as Partial<PaymentTokenPayload>;

  const accountId = typeof a === 'string' && a ? a : null;
  const checkoutId = typeof c === 'string' && c ? c : null;

  // Токен без владельца бессмыслен: после оплаты некому активировать.
  if (!accountId && !checkoutId) return null;
  if (typeof p !== 'string' || typeof t !== 'number') return null;
  const planId = parsePaymentSku(p);
  if (!planId) return null;
  if (!Number.isFinite(t)) return null;
  if (t > now + 60_000) return null; // токен из будущего — подпись не та
  if (now - t > ttlMs) return null;

  /*
   * Агентский счёт обязан нести productId и tier: без них вебхук не знает, что
   * активировать, и деньги пришли бы «в никуда». Старые токены (тариф/аддон)
   * полей не имеют — это нормально, обратная совместимость сохраняется.
   */
  if (planId === AGENT_SKU) {
    // Агентский счёт всегда привязан к аккаунту: гостевой checkout его не продаёт.
    if (!accountId) return null;
    if (typeof s !== 'string' || !s) return null;
    if (!isMarketplaceTier(g)) return null;
    return {
      accountId,
      planId,
      issuedAt: t,
      checkoutId: null,
      productId: s,
      tier: g,
      orderId: typeof o === 'string' && o ? o : null,
      amountUsd:
        typeof m === 'number' && Number.isFinite(m) && m > 0 ? Math.round(m * 100) / 100 : null,
    };
  }

  /*
   * AEO-услуга без checkoutId невыполнима: вебхук не найдёт заявку, а
   * `activatePlan` для неё запрещён. Такой токен считаем битым, даже если
   * подпись сошлась (например, его собрали в обход нового create).
   */
  if ((planId === 'aeo_starter' || planId === 'aeo_pro') && !checkoutId) return null;

  return {
    accountId,
    planId,
    issuedAt: t,
    checkoutId,
    productId: null,
    tier: null,
    orderId: null,
    amountUsd:
      typeof m === 'number' && Number.isFinite(m) && m > 0 ? Math.round(m * 100) / 100 : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Подпись вебхука                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Проверка `x-ca-signature`.
 *
 * `payload` — ровно то, что подписано: для GET это полный URL запроса (со
 * схемой, хостом и всеми query-параметрами), для POST — сырое тело.
 */
export function verifyBlockbeeSignature(input: {
  payload: string;
  signatureBase64: string | null | undefined;
  publicKeyPem?: string;
}): boolean {
  const signature = (input.signatureBase64 || '').trim();
  if (!signature || !input.payload) return false;

  let bytes: Buffer;
  try {
    bytes = Buffer.from(signature, 'base64');
  } catch {
    return false;
  }
  if (bytes.length === 0) return false;

  try {
    const verifier = createVerify('RSA-SHA256');
    verifier.update(input.payload, 'utf8');
    verifier.end();
    return verifier.verify(input.publicKeyPem || blockbeePublicKey(), bytes);
  } catch (error) {
    // Битый PEM или неподдерживаемый ключ — это провал проверки, а не 500.
    console.warn('[payments/blockbee] signature check failed:', error instanceof Error ? error.message : error);
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Разбор вебхука                                                             */
/* -------------------------------------------------------------------------- */

export interface BlockbeeNotification {
  /** Уникальный id платежа: ключ идемпотентности. */
  uuid: string;
  addressIn: string;
  addressOut: string;
  txidIn: string;
  coin: string;
  /** Цена монеты в USD на момент отправки вебхука. */
  price: number;
  /** true — транзакция в мемпуле, ещё не подтверждена. */
  pending: boolean;
  confirmations: number;
  /** Сколько отправил клиент — до комиссии провайдера. */
  valueCoin: number;
  /** Сколько реально придёт на кошелёк — после комиссии. */
  valueForwardedCoin: number;
  feeCoin: number;
}

function numberField(params: URLSearchParams, key: string): number {
  const raw = params.get(key);
  if (raw === null) return Number.NaN;
  const value = Number(raw);
  return Number.isFinite(value) ? value : Number.NaN;
}

/**
 * Разбор уведомления из query (GET) или form-urlencoded тела (POST).
 *
 * null — если нет обязательных полей: такое уведомление не даёт ни идентичности,
 * ни суммы, и повтор от провайдера его не исправит.
 */
export function parseBlockbeeNotification(params: URLSearchParams): BlockbeeNotification | null {
  const uuid = (params.get('uuid') || '').trim();
  const addressIn = (params.get('address_in') || '').trim();
  const txidIn = (params.get('txid_in') || '').trim();

  if (!uuid || !addressIn || !txidIn) return null;

  const pendingRaw = (params.get('pending') || '').trim();
  const pending = pendingRaw === '1' || pendingRaw === 'true';

  return {
    uuid: uuid.slice(0, 120),
    addressIn,
    addressOut: (params.get('address_out') || '').trim(),
    txidIn,
    coin: (params.get('coin') || '').trim().toLowerCase(),
    price: numberField(params, 'price'),
    pending,
    confirmations: numberField(params, 'confirmations'),
    valueCoin: numberField(params, 'value_coin'),
    valueForwardedCoin: numberField(params, 'value_forwarded_coin'),
    feeCoin: numberField(params, 'fee_coin'),
  };
}

/* -------------------------------------------------------------------------- */
/* API                                                                        */
/* -------------------------------------------------------------------------- */

function scrub(message: string): string {
  const key = blockbeeApiKey();
  return key ? message.split(key).join('[ключ скрыт]') : message;
}

function apiUrl(path: string, params: Record<string, string>): string {
  const search = new URLSearchParams({ apikey: blockbeeApiKey(), ...params });
  return `${blockbeeApiBase()}${path}?${search.toString()}`;
}

async function getJson(url: string): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new BlockBeeError(
      `BlockBee недоступен: ${scrub(error instanceof Error ? error.message : String(error))}`,
      0,
    );
  }

  const text = await response.text().catch(() => '');
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    throw new BlockBeeError(`BlockBee ${response.status}: ${scrub(text.slice(0, 200))}`, response.status);
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new BlockBeeError('BlockBee вернул не JSON', response.status);
  }

  return assertProviderSuccess(parsed as Record<string, unknown>, response.status);
}

/**
 * BlockBee умеет отвечать «мягкой» ошибкой: HTTP 200 и тело
 * `{"status":"error","error":"..."}`.
 *
 * Так приходит, например, отказ по неподтверждённому домену:
 * `Domain 'host' is not verified for this profile`. Если считать такой ответ
 * успехом, вызывающая сторона упадёт на отсутствующем `address_in` и вернёт
 * клиенту бессмысленное «провайдер не ответил» — именно это и случилось на
 * первом живом запуске. Поэтому `status: "error"` превращается в блокирующую
 * ошибку с текстом провайдера (ключ из текста вырезается).
 */
export function assertProviderSuccess(
  payload: Record<string, unknown>,
  status = 200,
): Record<string, unknown> {
  const flag = payload.status;
  if (typeof flag === 'string' && flag.toLowerCase() === 'error') {
    const message = typeof payload.error === 'string' && payload.error.trim()
      ? payload.error.trim()
      : 'BlockBee вернул ошибку без описания';
    throw new BlockBeeError(scrub(message.slice(0, 300)), status);
  }

  return payload;
}

/**
 * Отказ из-за неподтверждённого домена.
 *
 * Отдельная проверка нужна, чтобы превратить техническое сообщение провайдера в
 * понятную причину: клиенту — «приём платежей не настроен», админу — что именно
 * подтвердить. Домен на общем хостинге (onrender.com, vercel.app и т.п.)
 * подтверждается только HTTPS-файлом, TXT-запись там недоступна.
 */
export function isDomainVerificationError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const text = error.message.toLowerCase();
  return (
    text.includes('is not verified') ||
    text.includes('ip address urls are not allowed') ||
    text.includes('domain verification is temporarily unavailable')
  );
}

export interface CreateAddressInput {
  /** Callback-URL со токеном счёта внутри. */
  callbackUrl: string;
  ticker?: BlockbeeTicker;
  confirmations?: number;
}

export interface CreatedAddress {
  addressIn: string;
  addressOut: string;
  minimumTransactionCoin: number;
  ticker: BlockbeeTicker;
}

/**
 * Новый адрес на счёт. BlockBee выводит его из своих forwarder-ключей и
 * пересылает деньги на `address_out` после подтверждения.
 *
 * `callbackUrl` должен быть уникальным на каждый счёт: по документации
 * повторный запрос с тем же callback возвращает тот же адрес. Для нас это
 * защита от двойного клика клиента — отдельного числа счетов не появится.
 */
export async function createBlockbeeAddress(input: CreateAddressInput): Promise<CreatedAddress> {
  const ticker = input.ticker && isAcceptedTicker(input.ticker) ? input.ticker : blockbeeTicker();
  const confirmations = input.confirmations ?? blockbeeConfirmations();

  const params: Record<string, string> = {
    callback: input.callbackUrl,
    pending: '1',
    confirmations: String(confirmations),
  };

  // Адрес выплаты передаём, только если он задан и валиден. В дашборде BlockBee
  // он тоже есть; приоритет у нашего env, чтобы не менять настройки в чужой
  // панели при переезде кошелька.
  const addressOut = blockbeeAddressOut();
  if (addressOut && isTronAddress(addressOut)) params.address = addressOut;

  const payload = await getJson(apiUrl(`/${ticker.replace('_', '/')}/create/`, params));
  const addressIn = typeof payload.address_in === 'string' ? payload.address_in.trim() : '';
  if (!addressIn) {
    throw new BlockBeeError('BlockBee не вернул адрес для оплаты', 0);
  }

  const minimum = Number(payload.minimum_transaction_coin);

  return {
    addressIn,
    addressOut: typeof payload.address_out === 'string' ? payload.address_out : '',
    minimumTransactionCoin: Number.isFinite(minimum) ? minimum : 0,
    ticker,
  };
}

/**
 * Перепроверка статуса счёта на стороне провайдера.
 *
 * Нужна и в вебхуке (не верить телу), и в cron-сверке (вебхук мог потеряться).
 * Любая ошибка сети — не повод активировать тариф: вызывающий решает сам, а
 * `null` означает «провайдер ничего не сказал».
 */
export async function fetchBlockbeePaymentInfo(input: {
  addressIn: string;
  ticker?: BlockbeeTicker;
}): Promise<Record<string, unknown> | null> {
  if (!input.addressIn) return null;
  const ticker = input.ticker && isAcceptedTicker(input.ticker) ? input.ticker : blockbeeTicker();

  try {
    return await getJson(
      apiUrl(`/${ticker.replace('_', '/')}/info/`, { address_in: input.addressIn }),
    );
  } catch (error) {
    console.warn(
      '[payments/blockbee] info check failed:',
      scrub(error instanceof Error ? error.message : String(error)),
    );
    return null;
  }
}

function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim()) return Number(value);
  return Number.NaN;
}

/**
 * Считает ли сам провайдер счёт оплаченным — по ответу `/info/`.
 *
 * Поля у BlockBee приходят и строками, и числами, поэтому разбор терпимый, но
 * консервативный: всё непонятное трактуется как «не знаю», а не как «оплачено».
 */
export function blockbeeInfoSettled(info: Record<string, unknown> | null): {
  settled: boolean;
  valueCoin: number;
} {
  if (!info) return { settled: false, valueCoin: Number.NaN };

  const pending = info.pending;
  const isPending = pending === 1 || pending === '1' || pending === true;
  if (isPending) return { settled: false, valueCoin: Number.NaN };

  const txid = info.txid_in;
  const hasTx = typeof txid === 'string' && txid.trim().length > 0;

  const valueCoin = toNumber(info.value_coin);
  if (!hasTx && !Number.isFinite(valueCoin)) return { settled: false, valueCoin: Number.NaN };

  return { settled: hasTx || Number.isFinite(valueCoin), valueCoin };
}
