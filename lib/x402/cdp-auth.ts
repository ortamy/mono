/**
 * JWT-авторизация CDP-фасилитатора (`api.cdp.coinbase.com/platform/v2/x402`).
 *
 * Зачем. `verify` и `settle` у CDP требуют `Authorization: Bearer <jwt>`, а JWT
 * подписывается ключом CDP и содержит `uri` = «МЕТОД хост/путь». Без этого
 * фасилитатор отвечает 401, и платный роут честно уходит в 503 (fail-closed).
 * `supported` — тоже под авторизацией, поэтому discovery (`GET` челленджа) без
 * корректного JWT не соберётся вовсе.
 *
 * Как это встроено. `HTTPFacilitatorClient` из `@x402/core` принимает
 * `createAuthHeaders: () => Promise<{ verify, settle, supported }>` — объект,
 * ключеванный по пути, а не плоские заголовки (плоский объект SDK отвергает).
 * Фабрика вызывается без аргументов на каждый запрос к фасилитатору, поэтому
 * внутри мы собираем три независимых JWT — у каждого свой `uri`.
 *
 * Ключ. CDP выдаёт либо PEM (PKCS#8 `PRIVATE KEY` или SEC1 `EC PRIVATE KEY`) —
 * это ES256, — либо base64 из 64 байт (32 seed + 32 public) — это Ed25519.
 * Формат определяем по содержимому: промахнуться алгоритмом хуже, чем упасть
 * с понятной ошибкой. `\n` в секрете Fly может прийти экранированным — чиним.
 *
 * Безопасность: ключ и подписанный JWT никогда не логируются. В сообщениях
 * ошибок — только тип проблемы.
 */

import { createPrivateKey } from 'node:crypto';

import { importJWK, importPKCS8, SignJWT } from 'jose';
import type { JWK, KeyLike } from 'jose';

/** Сколько живёт JWT. CDP-примеры используют 60–120 секунд. */
const JWT_TTL_SECONDS = 120;

/** Хост CDP-фасилитатора; по нему включаем авторизацию. */
const CDP_HOST = 'api.cdp.coinbase.com';

export type CdpFacilitatorHeaders = {
  verify?: Record<string, string>;
  settle?: Record<string, string>;
  supported?: Record<string, string>;
};

export type CdpAuthFactory = () => Promise<CdpFacilitatorHeaders>;

type Env = Record<string, string | undefined>;

interface Signer {
  alg: 'ES256' | 'EdDSA';
  /** Ключ в формате jose: `CryptoKey`/`KeyObject`/сырой Ed25519; `sign` принимает все. */
  key: KeyLike | Uint8Array;
  keyId: string;
}

export function isCdpFacilitator(facilitatorUrl: string): boolean {
  try {
    return new URL(facilitatorUrl).host === CDP_HOST;
  } catch {
    return false;
  }
}

/** Секрет из env: PEM, base64(PEM) или base64(64 байта Ed25519). */
type SecretShape =
  | { kind: 'pem'; pem: string }
  | { kind: 'ed25519'; seedB64url: string; publicB64url: string };

function decodeSecret(raw: string): SecretShape | null {
  // Fly может отдать переносы как литеральные `\n`.
  const text = raw.replace(/\\n/g, '\n').trim().replace(/^["']|["']$/g, '');
  if (!text) return null;

  if (text.includes('-----BEGIN')) return { kind: 'pem', pem: text };

  let bytes: Buffer;
  try {
    bytes = Buffer.from(text, 'base64');
  } catch {
    return null;
  }

  const asText = bytes.toString('utf8');
  if (asText.includes('-----BEGIN')) return { kind: 'pem', pem: asText };

  if (bytes.length === 64) {
    return {
      kind: 'ed25519',
      seedB64url: bytes.subarray(0, 32).toString('base64url'),
      publicB64url: bytes.subarray(32).toString('base64url'),
    };
  }

  return null;
}

let cachedSigner: { keyId: string; raw: string; signer: Signer } | null = null;

async function signerFor(keyId: string, rawSecret: string): Promise<Signer> {
  if (cachedSigner && cachedSigner.keyId === keyId && cachedSigner.raw === rawSecret) {
    return cachedSigner.signer;
  }

  const shape = decodeSecret(rawSecret);
  if (!shape) {
    throw new Error('CDP_API_KEY_SECRET: ожидается PEM или base64 из 64 байт (Ed25519)');
  }

  let signer: Signer;

  if (shape.kind === 'pem') {
    let keyObject;
    try {
      keyObject = createPrivateKey({ key: shape.pem, format: 'pem' });
    } catch {
      throw new Error('CDP_API_KEY_SECRET: PEM не читается как приватный ключ');
    }

    if (keyObject.asymmetricKeyType === 'ed25519') {
      const jwk = keyObject.export({ format: 'jwk' });
      signer = { alg: 'EdDSA', key: await importJWK(jwk as JWK, 'EdDSA'), keyId };
    } else if (keyObject.asymmetricKeyType === 'ec') {
      // jose ждёт PKCS#8; у SEC1 (`BEGIN EC PRIVATE KEY`) конвертируем.
      const pkcs8 = keyObject.export({ format: 'pem', type: 'pkcs8' }).toString();
      signer = { alg: 'ES256', key: await importPKCS8(pkcs8, 'ES256'), keyId };
    } else {
      throw new Error(`CDP_API_KEY_SECRET: неподдерживаемый тип ключа (${keyObject.asymmetricKeyType ?? 'unknown'})`);
    }
  } else {
    const jwk = {
      kty: 'OKP',
      crv: 'Ed25519',
      d: shape.seedB64url,
      x: shape.publicB64url,
    };
    signer = { alg: 'EdDSA', key: await importJWK(jwk as JWK, 'EdDSA'), keyId };
  }

  cachedSigner = { keyId, raw: rawSecret, signer };
  return signer;
}

/**
 * Собирает JWT для одного пути фасилитатора.
 *
 * Claim-набор повторяет официальные SDK Coinbase (Ruby/Go): `sub` — id ключа,
 * `iss: "cdp"`, `aud: ["cdp_service"]`, `uri` — «МЕТОД хост/путь», плюс `nbf`/`exp`
 * и случайный `nonce` (он же в protected header, вместе с `kid`).
 */
async function jwtFor(
  signer: Signer,
  method: 'GET' | 'POST',
  host: string,
  path: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex');

  return new SignJWT({
    sub: signer.keyId,
    iss: 'cdp',
    aud: ['cdp_service'],
    nbf: now,
    exp: now + JWT_TTL_SECONDS,
    uri: `${method} ${host}${path}`,
    nonce,
  })
    .setProtectedHeader({ alg: signer.alg, typ: 'JWT', kid: signer.keyId, nonce })
    .sign(signer.key);
}

/**
 * Фабрика для `HTTPFacilitatorClient`. `null` — фасилитатор не CDP или ключей
 * нет: тогда заголовки не нужны (PayAI) либо платёж должен честно упасть в 503.
 */
export function cdpCreateAuthHeaders(
  facilitatorUrl: string,
  env: Env = process.env,
): CdpAuthFactory | null {
  if (!isCdpFacilitator(facilitatorUrl)) return null;

  const keyId = (env.CDP_API_KEY_ID ?? '').trim();
  const rawSecret = (env.CDP_API_KEY_SECRET ?? '').trim();
  if (!keyId || !rawSecret) return null;

  const url = new URL(facilitatorUrl);
  const basePath = url.pathname.replace(/\/+$/, '') || '/platform/v2/x402';

  return async () => {
    const signer = await signerFor(keyId, rawSecret);
    const [verify, settle, supported] = await Promise.all([
      jwtFor(signer, 'POST', url.host, `${basePath}/verify`),
      jwtFor(signer, 'POST', url.host, `${basePath}/settle`),
      jwtFor(signer, 'GET', url.host, `${basePath}/supported`),
    ]);

    const auth = (jwt: string): Record<string, string> => ({ Authorization: `Bearer ${jwt}` });

    return { verify: auth(verify), settle: auth(settle), supported: auth(supported) };
  };
}

/** Только для тестов: сбросить кэш подписанта. */
export function resetCdpSignerCache(): void {
  cachedSigner = null;
}
