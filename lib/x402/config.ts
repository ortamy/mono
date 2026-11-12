/**
 * Конфиг x402-платежей (Phase 2 B2A).
 *
 * Деньги принимаются некастодиально: USDC идёт сразу на `payTo`, сервер лишь
 * просит фасилитатор проверить подпись и сделать settle. Приватных ключей на
 * сервере нет.
 *
 * Fail-closed: без валидного `X402_PAY_TO` платный эндпоинт отвечает 503, а
 * B2A-сканер не видит живого 402-челленджа. Никаких «платёж включён по
 * умолчанию» и никаких захардкоженных адресов.
 *
 * Модуль чистый: env передаётся параметром, поэтому тесты не трогают процесс.
 */

export type X402Network = 'eip155:8453' | 'eip155:84532';

export interface X402Settings {
  payTo: `0x${string}`;
  network: X402Network;
  /** Цена в формате x402: «$1.00». */
  price: string;
  facilitatorUrl: string;
}

const BASE_MAINNET: X402Network = 'eip155:8453';
const BASE_SEPOLIA: X402Network = 'eip155:84532';
const DEFAULT_FACILITATOR_MAINNET = 'https://facilitator.payai.network';
const DEFAULT_FACILITATOR_TESTNET = 'https://x402.org/facilitator';
const PAY_TO_RE = /^0x[a-fA-F0-9]{40}$/;
const PRICE_RE = /^\$\d+(?:\.\d{1,6})?$/;
const NETWORKS: readonly X402Network[] = [BASE_MAINNET, BASE_SEPOLIA];

function isNetwork(value: string): value is X402Network {
  return (NETWORKS as readonly string[]).includes(value);
}

function isFacilitatorUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return true;
    // http допустим только для локального мока фасилитатора.
    return (
      url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1')
    );
  } catch {
    return false;
  }
}

/**
 * Читает настройки x402 из окружения. `null` — платёж выключен или настроен
 * неверно: вызывающий обязан отдать 503, а не «попробовать без адреса».
 */
export function x402Settings(
  env: Record<string, string | undefined> = process.env,
): X402Settings | null {
  if (env.X402_ENABLED === '0' || env.X402_ENABLED === 'false') return null;

  const payTo = (env.X402_PAY_TO ?? '').trim();
  if (!PAY_TO_RE.test(payTo)) return null;

  const networkRaw = (env.X402_NETWORK ?? '').trim() || BASE_MAINNET;
  if (!isNetwork(networkRaw)) return null;

  const price = (env.X402_PRICE ?? '').trim() || '$1.00';
  if (!PRICE_RE.test(price)) return null;

  const facilitatorUrl =
    (env.X402_FACILITATOR_URL ?? '').trim() ||
    (networkRaw === BASE_SEPOLIA ? DEFAULT_FACILITATOR_TESTNET : DEFAULT_FACILITATOR_MAINNET);
  if (!isFacilitatorUrl(facilitatorUrl)) return null;

  return { payTo: payTo as `0x${string}`, network: networkRaw, price, facilitatorUrl };
}

/** Только для тестов/доков: какие сети и цена разрешены по умолчанию. */
export const X402_DEFAULTS = {
  network: BASE_MAINNET,
  price: '$1.00',
  facilitatorUrl: DEFAULT_FACILITATOR_MAINNET,
  testnetFacilitatorUrl: DEFAULT_FACILITATOR_TESTNET,
} as const;
