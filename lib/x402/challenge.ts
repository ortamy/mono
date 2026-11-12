/**
 * Разбор x402-челленджа из заголовка `PAYMENT-REQUIRED`.
 *
 * Нужен B2A-сканеру: мало увидеть 402, надо убедиться, что это настоящий
 * x402 v2-конверт (`x402Version: 2`, непустой `accepts[]` с scheme/network/
 * asset/payTo), а не заглушка и не битый base64. Модуль чистый, без сети.
 */

export interface X402ChallengeAccept {
  scheme: string;
  network: string;
  amount: string;
  asset: string;
  payTo: string;
}

export interface X402Challenge {
  version: number;
  accepts: X402ChallengeAccept[];
}

const MAX_HEADER_CHARS = 4_000;
const MAX_ACCEPTS = 10;

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * `null` — заголовок не является валидным PaymentRequired. Сканер не должен
 * считать «просто 402» доказательством x402.
 */
export function parseX402Challenge(
  headerValue: string | null | undefined,
): X402Challenge | null {
  if (!headerValue) return null;
  const value = headerValue.trim();
  if (!value || value.length > MAX_HEADER_CHARS) return null;

  let decoded: string;
  try {
    decoded = Buffer.from(value, 'base64').toString('utf8');
  } catch {
    return null;
  }
  if (!decoded.trim()) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(decoded);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const record = parsed as Record<string, unknown>;
  if (record.x402Version !== 2) return null;

  const rawAccepts = Array.isArray(record.accepts) ? record.accepts.slice(0, MAX_ACCEPTS) : [];
  const accepts: X402ChallengeAccept[] = [];
  for (const item of rawAccepts) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const accept = item as Record<string, unknown>;
    const scheme = str(accept.scheme);
    const network = str(accept.network);
    const amount = str(accept.amount);
    const asset = str(accept.asset);
    const payTo = str(accept.payTo);
    if (!scheme || !network || !amount || !asset || !payTo) continue;
    accepts.push({ scheme, network, amount, asset, payTo });
  }

  if (accepts.length === 0) return null;
  return { version: 2, accepts };
}

/** Короткое evidence для B2A-отчёта: не тащим в отчёт адрес и сумму. */
export function describeX402Challenge(challenge: X402Challenge): string {
  const first = challenge.accepts[0];
  return `x402 402 challenge: ${first.scheme}/${first.network}`;
}
