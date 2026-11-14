// x402 Phase 2: конфиг платежа, разбор челленджа, опубликованная спека.
//
// Границы, которые тест сторожит:
//   1. без валидного X402_PAY_TO платёж выключен (fail-closed), адрес не
//      захардкожен ни в конфиге, ни в роуте;
//   2. 402 считается x402 только при валидном base64 PaymentRequired v2 с
//      непустым accepts[] (scheme/network/asset/payTo);
//   3. public/openapi.json документирует платный путь, 402 и заголовки;
//   4. цена и сеть по умолчанию — $1.00 USDC на Base mainnet.
import { readFileSync } from 'node:fs';

import { X402_DEFAULTS, x402Settings } from '../lib/x402/config.ts';
import { parseX402Challenge } from '../lib/x402/challenge.ts';
import {
  BAZAAR_EXTENSIONS,
  X402_RESOURCE_DESCRIPTION,
  X402_SERVICE_NAME,
  X402_SERVICE_TAGS,
} from '../lib/x402/bazaar.ts';
import {
  isValidServiceName,
  sanitizeTags,
  validateAndExtract,
  validateDiscoveryExtension,
  validateDiscoveryExtensionSpec,
} from '@x402/extensions/bazaar';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const PAY_TO = '0x' + '1'.repeat(40);

/* --------------------------------- конфиг --------------------------------- */

const def = x402Settings({ X402_PAY_TO: PAY_TO });
check(
  'defaults: Base mainnet, $1.00, PayAI facilitator',
  def?.network === 'eip155:8453' &&
    def?.price === '$1.00' &&
    def?.facilitatorUrl === X402_DEFAULTS.facilitatorUrl,
  def ? `${def.network} ${def.price}` : 'null',
);
check(
  'missing or invalid payTo disables payments',
  x402Settings({}) === null &&
    x402Settings({ X402_PAY_TO: '0x123' }) === null &&
    x402Settings({ X402_PAY_TO: 'not-an-address' }) === null,
);
check(
  'X402_ENABLED=0 disables even a valid payTo',
  x402Settings({ X402_PAY_TO: PAY_TO, X402_ENABLED: '0' }) === null,
);
check(
  'invalid network/price/facilitator fail closed',
  x402Settings({ X402_PAY_TO: PAY_TO, X402_NETWORK: 'eip155:1' }) === null &&
    x402Settings({ X402_PAY_TO: PAY_TO, X402_PRICE: 'free' }) === null &&
    x402Settings({ X402_PAY_TO: PAY_TO, X402_FACILITATOR_URL: 'http://evil.example' }) === null,
);
const testnet = x402Settings({
  X402_PAY_TO: PAY_TO,
  X402_NETWORK: 'eip155:84532',
  X402_PRICE: '$0.25',
  X402_FACILITATOR_URL: 'https://x402.org/facilitator',
});
check(
  'testnet override is accepted',
  testnet?.network === 'eip155:84532' &&
    testnet?.price === '$0.25' &&
    testnet?.facilitatorUrl === 'https://x402.org/facilitator',
  testnet ? `${testnet.network} ${testnet.price}` : 'null',
);
check(
  'http facilitator is allowed only for localhost',
  x402Settings({
    X402_PAY_TO: PAY_TO,
    X402_FACILITATOR_URL: 'http://localhost:4021',
  })?.facilitatorUrl === 'http://localhost:4021',
);

/* ------------------------------- челлендж -------------------------------- */

const accept = {
  scheme: 'exact',
  network: 'eip155:8453',
  amount: '1000000',
  asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  payTo: PAY_TO,
};
const encode = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64');

const challengeHeader = encode({ x402Version: 2, accepts: [accept] });
const parsed = parseX402Challenge(challengeHeader);
check(
  'valid PaymentRequired v2 decodes to accepts',
  parsed?.version === 2 &&
    parsed.accepts.length === 1 &&
    parsed.accepts[0]?.scheme === 'exact' &&
    parsed.accepts[0]?.network === 'eip155:8453',
);
check(
  'rejects empty, non-base64, wrong version and empty accepts',
  parseX402Challenge(undefined) === null &&
    parseX402Challenge('') === null &&
    parseX402Challenge('not-base64') === null &&
    parseX402Challenge(encode({ x402Version: 1, accepts: [accept] })) === null &&
    parseX402Challenge(encode({ x402Version: 2, accepts: [] })) === null,
);
check(
  'rejects an accept without payTo/asset/amount',
  parseX402Challenge(
    encode({
      x402Version: 2,
      accepts: [{ scheme: 'exact', network: 'eip155:8453', amount: '1', asset: 'x' }],
    }),
  ) === null,
);
check(
  'oversized header is rejected before JSON.parse',
  parseX402Challenge('A'.repeat(5000)) === null,
);

/* --------------------------------- bazaar -------------------------------- */

// Контракт входа/выхода, который 402index складывает в карточку как
// input_schema/output_schema. Схема не пишется руками — её собирает
// declareDiscoveryExtension, поэтому проверяем и содержимое info, и то, что
// facilitator сможет провалидировать info по этой схеме.
const bazaar = (BAZAAR_EXTENSIONS as { bazaar?: Record<string, any> }).bazaar;
const bazaarInfo = bazaar?.info;
const bazaarInput = bazaarInfo?.input;
check(
  'bazaar extension declares POST json body {url}',
  bazaar?.info !== undefined &&
    bazaar?.schema !== undefined &&
    bazaarInput?.type === 'http' &&
    bazaarInput?.method === 'POST' &&
    bazaarInput?.bodyType === 'json' &&
    bazaarInput?.body?.url === 'https://example.com',
  bazaarInput ? `${bazaarInput.type}/${bazaarInput.method}/${bazaarInput.bodyType}` : 'missing',
);
check(
  'bazaar output is a json example of the audit report',
  bazaarInfo?.output?.type === 'json' &&
    bazaarInfo?.output?.example?.ok === true &&
    typeof bazaarInfo?.output?.example?.score === 'number' &&
    Array.isArray(bazaarInfo?.output?.example?.topIssues),
);
check(
  'bazaar info passes protocol and schema validation',
  bazaar !== undefined &&
    validateDiscoveryExtensionSpec(bazaar).valid &&
    validateDiscoveryExtension(bazaar as any).valid &&
    validateAndExtract(bazaar as any).valid,
);
check(
  'bazaar service metadata is spec-safe',
  isValidServiceName(X402_SERVICE_NAME) &&
    X402_SERVICE_TAGS.length <= 5 &&
    sanitizeTags([...X402_SERVICE_TAGS]).length === X402_SERVICE_TAGS.length &&
    X402_RESOURCE_DESCRIPTION.length > 0 &&
    X402_RESOURCE_DESCRIPTION.length <= 500,
  X402_SERVICE_NAME,
);

/* --------------------------- опубликованная спека -------------------------- */

const spec = JSON.parse(readFileSync(new URL('../public/openapi.json', import.meta.url), 'utf8')) as {
  paths?: Record<string, any>;
};
const paid = spec.paths?.['/api/ai-search/audit/paid'];
check(
  'openapi publishes the paid path with a live 402 challenge',
  Boolean(spec.paths?.['/api/ai-search/audit']) &&
    Boolean(paid?.get?.responses?.['402']?.headers?.['PAYMENT-REQUIRED']) &&
    Boolean(paid?.post?.responses?.['402']?.headers?.['PAYMENT-REQUIRED']),
);
check(
  'openapi declares the USDC/Base price and payment headers',
  paid?.['x-x402']?.network === 'eip155:8453' &&
    paid?.['x-x402']?.asset === '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' &&
    paid?.['x-x402']?.price === '$1.00' &&
    paid?.post?.parameters?.some((item: any) => item.name === 'PAYMENT-SIGNATURE') === true &&
    Boolean(paid?.post?.responses?.['200']?.headers?.['PAYMENT-RESPONSE']),
);

/* --------------------------------- роут ---------------------------------- */

const routeSrc = readFileSync(
  new URL('../app/api/ai-search/audit/paid/route.ts', import.meta.url),
  'utf8',
);
check(
  'paid route is wrapped by x402 and fails closed without env',
  routeSrc.includes("from '@x402/next'") &&
    routeSrc.includes('withX402(') &&
    routeSrc.includes('X402_PAY_TO') &&
    routeSrc.includes('503'),
);
check(
  'discovery builds the same SDK challenge and does not settle on GET',
  routeSrc.includes('buildPaymentRequirementsFromOptions') &&
    routeSrc.includes('createPaymentRequiredResponse') &&
    routeSrc.includes("'payment-required'") &&
    !routeSrc.includes('GET = withX402'),
);
check(
  'paid route advertises bazaar on both GET discovery and POST route config',
  (routeSrc.match(/BAZAAR_EXTENSIONS/g) ?? []).length >= 3 &&
    routeSrc.includes('extensions: BAZAAR_EXTENSIONS') &&
    /createPaymentRequiredResponse\([\s\S]*?BAZAAR_EXTENSIONS\s*,?\s*\)/.test(routeSrc),
);
check(
  'paid route pins the canonical resource URL for Bazaar',
  /resource:\s*`\$\{CANONICAL_HOST\}\/api\/ai-search\/audit\/paid\/`/.test(routeSrc),
);
check(
  'paid route does not hardcode a wallet address',
  !/0x[a-fA-F0-9]{40}/.test(routeSrc),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
