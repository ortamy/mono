/**
 * Сторож JWT-авторизации CDP-фасилитатора.
 *
 * Ключи генерируются прямо здесь: реальные секреты и сеть не нужны. Проверяем
 * три вещи, которые ломаются тихо: форма заголовков по путям (SDK отвергает
 * плоский объект), claim-набор CDP (`iss: cdp`, `aud: [cdp_service]`, `uri`) и
 * оба формата ключа (PEM → ES256, base64 64 байта → EdDSA).
 */
import { generateKeyPairSync } from 'node:crypto';

import { decodeJwt, decodeProtectedHeader, importSPKI, jwtVerify } from 'jose';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const { cdpCreateAuthHeaders, isCdpFacilitator, resetCdpSignerCache } = await import(
  '../lib/x402/cdp-auth.ts'
);

const CDP_URL = 'https://api.cdp.coinbase.com/platform/v2/x402';
const KEY_ID = 'test-key-id';

/** ES256-ключ в нужном PEM-формате. */
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const ecPkcs8 = ec.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const ecSec1 = ec.privateKey.export({ format: 'pem', type: 'sec1' }).toString();
const ecSpki = ec.publicKey.export({ format: 'pem', type: 'spki' }).toString();

/** Ed25519 в виде base64(seed32 + public32) — второй формат ключей CDP. */
const ed = generateKeyPairSync('ed25519');
const edJwk = ed.privateKey.export({ format: 'jwk' }) as { d: string; x: string };
const edSecret = Buffer.concat([
  Buffer.from(edJwk.d, 'base64url'),
  Buffer.from(edJwk.x, 'base64url'),
]).toString('base64');
const edSpki = ed.publicKey.export({ format: 'pem', type: 'spki' }).toString();

/* ------------------------------ распознание ------------------------------ */

check('detects CDP facilitator by host', isCdpFacilitator(CDP_URL) === true);
check('rejects PayAI facilitator', isCdpFacilitator('https://facilitator.payai.network') === false);
check('ignores malformed URL', isCdpFacilitator('not-a-url') === false);

check(
  'no auth factory for non-CDP facilitator',
  cdpCreateAuthHeaders('https://facilitator.payai.network', { CDP_API_KEY_ID: KEY_ID, CDP_API_KEY_SECRET: ecPkcs8 }) === null,
);
check(
  'no auth factory without keys',
  cdpCreateAuthHeaders(CDP_URL, {}) === null,
);
check(
  'no auth factory with only key id',
  cdpCreateAuthHeaders(CDP_URL, { CDP_API_KEY_ID: KEY_ID }) === null,
);

/* --------------------------------- ES256 --------------------------------- */

resetCdpSignerCache();
const ecFactory = cdpCreateAuthHeaders(CDP_URL, { CDP_API_KEY_ID: KEY_ID, CDP_API_KEY_SECRET: ecPkcs8 });
check('ES256 factory created', typeof ecFactory === 'function');

const headers = await ecFactory!();
check(
  'headers are keyed by facilitator path',
  Boolean(headers.verify && headers.settle && headers.supported) &&
    !('Authorization' in (headers as Record<string, unknown>)),
);
check(
  'each path carries a Bearer JWT',
  ['verify', 'settle', 'supported'].every((key) => {
    const value = (headers as Record<string, Record<string, string>>)[key]?.Authorization ?? '';
    return value.startsWith('Bearer ') && value.length > 40;
  }),
);

const verifyJwt = (headers.verify?.Authorization ?? '').replace('Bearer ', '');
const claims = decodeJwt(verifyJwt);
const header = decodeProtectedHeader(verifyJwt);

check('header alg/kid', header.alg === 'ES256' && header.kid === KEY_ID, String(header.alg));
check('claim sub is key id', claims.sub === KEY_ID);
check('claim iss is cdp', claims.iss === 'cdp', String(claims.iss));
check(
  'claim aud is cdp_service',
  Array.isArray(claims.aud) && claims.aud.length === 1 && claims.aud[0] === 'cdp_service',
  JSON.stringify(claims.aud),
);
check(
  'verify uri is POST + host + path',
  claims.uri === 'POST api.cdp.coinbase.com/platform/v2/x402/verify',
  String(claims.uri),
);
check(
  'supported uri uses GET',
  decodeJwt((headers.supported?.Authorization ?? '').replace('Bearer ', '')).uri ===
    'GET api.cdp.coinbase.com/platform/v2/x402/supported',
);
check(
  'ttl is bounded (60–300s)',
  typeof claims.exp === 'number' && typeof claims.nbf === 'number' && claims.exp - claims.nbf >= 60 && claims.exp - claims.nbf <= 300,
  String(claims.exp - claims.nbf),
);

const ecKey = await importSPKI(ecSpki, 'ES256');
const verified = await jwtVerify(verifyJwt, ecKey);
check('signature verifies with public key', verified.payload.uri === claims.uri);

/* --------------------------- SEC1 и экранирование -------------------------- */

resetCdpSignerCache();
const sec1Factory = cdpCreateAuthHeaders(CDP_URL, { CDP_API_KEY_ID: KEY_ID, CDP_API_KEY_SECRET: ecSec1 });
const sec1Headers = await sec1Factory!();
check('SEC1 PEM (BEGIN EC PRIVATE KEY) also works', decodeProtectedHeader((sec1Headers.verify?.Authorization ?? '').replace('Bearer ', '')).alg === 'ES256');

resetCdpSignerCache();
const escaped = ecPkcs8.replace(/\n/g, '\\n');
const escapedFactory = cdpCreateAuthHeaders(CDP_URL, { CDP_API_KEY_ID: KEY_ID, CDP_API_KEY_SECRET: escaped });
const escapedHeaders = await escapedFactory!();
check('escaped \\n in PEM is normalised', (escapedHeaders.verify?.Authorization ?? '').startsWith('Bearer '));

/* --------------------------------- EdDSA --------------------------------- */

resetCdpSignerCache();
const edFactory = cdpCreateAuthHeaders(CDP_URL, { CDP_API_KEY_ID: KEY_ID, CDP_API_KEY_SECRET: edSecret });
const edHeaders = await edFactory!();
const edJwt = (edHeaders.verify?.Authorization ?? '').replace('Bearer ', '');
check('Ed25519 base64 key detected', decodeProtectedHeader(edJwt).alg === 'EdDSA', String(decodeProtectedHeader(edJwt).alg));
const edKey = await importSPKI(edSpki, 'EdDSA');
check('EdDSA signature verifies', (await jwtVerify(edJwt, edKey)).payload.sub === KEY_ID);

/* --------------------------------- ошибки -------------------------------- */

resetCdpSignerCache();
const brokenFactory = cdpCreateAuthHeaders(CDP_URL, { CDP_API_KEY_ID: KEY_ID, CDP_API_KEY_SECRET: 'not-a-key' });
let brokenMessage = '';
try {
  await brokenFactory!();
} catch (error) {
  brokenMessage = error instanceof Error ? error.message : '';
}
check('malformed secret fails loudly', brokenMessage.includes('CDP_API_KEY_SECRET'), brokenMessage);
check('error does not echo the secret', !brokenMessage.includes('not-a-key'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
