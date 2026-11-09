// E2E биллинга Agent OS через реальные route handlers и Supabase.
//
// Сценарий (без браузера):
//   1. регистрация → trial 7 дней, 1000 кредитов в общем пуле;
//   2. заказ агента → «вебхук» (grantMarketplaceOrder) → entitlement;
//   3. заказ связки → «вебхук» → 3 доступа компонентов + сама связка;
//   4. у аккаунта с одним агентом связка падает 409 BUNDLE_COMPONENT_ACTIVE.
//
// Тест разрушительный: создаёт реальные аккаунты/заказы и удаляет их в finally.
// Поэтому он НЕ входит в `npm test` и запускается только с
// MARKETPLACE_DB_TESTS=1 против тестовой Supabase.
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';

function loadLocalEnv(): void {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY) return;
  try {
    const raw = readFileSync('.env.local', 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      if (!/^[A-Z0-9_]+=/.test(line)) continue;
      const index = line.indexOf('=');
      const key = line.slice(0, index);
      if (!process.env[key]) process.env[key] = line.slice(index + 1).trim();
    }
  } catch {
    // Нет файла — тест ниже уйдёт в skip.
  }
}

loadLocalEnv();

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

if (process.env.MARKETPLACE_DB_TESTS !== '1') {
  console.log('skip  e2e billing: set MARKETPLACE_DB_TESTS=1 with a test Supabase');
  process.exit(0);
}

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  console.error('FAIL  SUPABASE_URL / SUPABASE_SERVICE_KEY are not set');
  process.exit(1);
}

const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const password = 'e2e-password-123';
const accountIds: string[] = [];

const { POST: register } = await import('../app/api/account/register/route.ts');
const { GET: access } = await import('../app/api/marketplace/access/route.ts');
const { POST: createOrder } = await import('../app/api/marketplace/orders/route.ts');
const { GET: listEntitlements } = await import('../app/api/marketplace/entitlements/route.ts');
const { grantMarketplaceOrder } = await import('../lib/marketplace/activate.ts');
const { serviceClient } = await import('../lib/store/supabase.ts');

function jsonRequest(url: string, body: unknown, token?: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

function getRequest(url: string, token: string): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      'x-forwarded-for': `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
    },
  });
}

async function registerAccount(label: string): Promise<{ id: string; token: string }> {
  const email = `e2e-${label}-${suffix}@example.com`;
  const response = await register(jsonRequest('/api/account/register', { email, password }));
  const payload = (await response.json()) as {
    ok?: boolean;
    token?: string;
    account?: { id?: string };
    trial?: boolean;
    error?: string;
  };
  check(`${label}: registration 201`, response.status === 201, String(response.status));
  check(`${label}: trial started`, payload.trial === true && Boolean(payload.account?.id));
  if (!payload.token || !payload.account?.id) {
    throw new Error(`registration failed: ${JSON.stringify(payload)}`);
  }
  accountIds.push(payload.account.id);
  return { id: payload.account.id, token: payload.token };
}

async function order(
  token: string,
  productSlug: string,
  tier = 'standard',
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await createOrder(
    jsonRequest('/api/marketplace/orders', { productSlug, tier }, token),
  );
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function entitlements(token: string): Promise<Array<{ slug: string; usable: boolean }>> {
  const response = await listEntitlements(getRequest('/api/marketplace/entitlements', token));
  const payload = (await response.json()) as {
    agents?: Array<{ product?: { slug?: string }; usable?: boolean }>;
  };
  return (payload.agents ?? []).map((item) => ({
    slug: item.product?.slug ?? '',
    usable: Boolean(item.usable),
  }));
}

async function grant(orderId: string, actor: string) {
  return grantMarketplaceOrder({
    orderId,
    actor,
    recordPayment: true,
    paidAt: new Date().toISOString(),
    system: true,
  });
}

try {
  /* ------------------------------ 1. Регистрация ---------------------------- */

  const alice = await registerAccount('alice');

  const accessResponse = await access(getRequest('/api/marketplace/access', alice.token));
  const accessPayload = (await accessResponse.json()) as {
    access?: { state?: string; canBuyAgents?: boolean };
    credits?: { limit?: number; used?: number } | null;
    subscription?: { trialEndsAt?: string | null } | null;
  };

  check('access: 200', accessResponse.status === 200);
  check('access: trial state', accessPayload.access?.state === 'trial', accessPayload.access?.state);
  check('access: can buy agents', accessPayload.access?.canBuyAgents === true);
  check('trial: 1000-credit pool', accessPayload.credits?.limit === 1000, String(accessPayload.credits?.limit));
  check('trial: zero used', accessPayload.credits?.used === 0, String(accessPayload.credits?.used));

  const trialEnd = accessPayload.subscription?.trialEndsAt
    ? Date.parse(accessPayload.subscription.trialEndsAt)
    : Number.NaN;
  const daysLeft = (trialEnd - Date.now()) / 86_400_000;
  check('trial: ends in ~7 days', Number.isFinite(daysLeft) && daysLeft > 6.5 && daysLeft <= 7.1, daysLeft.toFixed(2));

  /* --------------------------- 2. Заказ агента ------------------------------ */

  const agentOrder = await order(alice.token, 'ax-designer');
  check('agent: order 200', agentOrder.status === 200, String(agentOrder.status));
  const agentOrderId = String((agentOrder.body.order as { id?: string } | undefined)?.id ?? '');
  check('agent: order id', agentOrderId.length > 0);
  check('agent: order is requested', (agentOrder.body.order as { status?: string } | undefined)?.status === 'requested');

  const grantedAgent = await grant(agentOrderId, 'e2e:blockbee-webhook');
  check('agent: webhook granted', grantedAgent.status === 'granted', grantedAgent.status);
  check('agent: entitlement active', grantedAgent.install.status === 'active' || grantedAgent.install.status === 'suspended');

  const grantedAgain = await grant(agentOrderId, 'e2e:blockbee-webhook');
  check('agent: duplicate webhook is idempotent', grantedAgain.status === 'duplicate', grantedAgain.status);

  const aliceEntitlements = await entitlements(alice.token);
  check(
    'agent: visible in entitlements',
    aliceEntitlements.some((item) => item.slug === 'ax-designer' && item.usable),
    aliceEntitlements.map((item) => item.slug).join(','),
  );

  /* --------------------------- 3. Заказ связки ------------------------------ */

  const bob = await registerAccount('bob');
  const bundleOrder = await order(bob.token, 'bundle-ai-visibility');
  check('bundle: order 200', bundleOrder.status === 200, String(bundleOrder.status));
  const bundleOrderId = String((bundleOrder.body.order as { id?: string } | undefined)?.id ?? '');
  check('bundle: order id', bundleOrderId.length > 0);

  const grantedBundle = await grant(bundleOrderId, 'e2e:blockbee-webhook');
  check('bundle: webhook granted', grantedBundle.status === 'granted', grantedBundle.status);
  check('bundle: 4 installs (3 components + bundle)', grantedBundle.installs?.length === 4, String(grantedBundle.installs?.length));

  const bobEntitlements = await entitlements(bob.token);
  const bobSlugs = bobEntitlements.map((item) => item.slug);
  for (const slug of ['aeo-auditor', 'cro-inspector', 'ax-designer', 'bundle-ai-visibility']) {
    check(`bundle: entitlement ${slug}`, bobSlugs.includes(slug), bobSlugs.join(','));
  }

  /* ------------------- 4. Конфликт компонента связки ------------------------ */

  const conflict = await order(alice.token, 'bundle-ai-visibility');
  check('conflict: 409', conflict.status === 409, String(conflict.status));
  check(
    'conflict: BUNDLE_COMPONENT_ACTIVE',
    conflict.body.code === 'BUNDLE_COMPONENT_ACTIVE',
    String(conflict.body.code),
  );
} catch (error) {
  fail += 1;
  console.error('FAIL  e2e unexpected:', error instanceof Error ? error.message : error);
} finally {
  /* ------------------------------- Cleanup --------------------------------- */

  const client = serviceClient();
  if (client && accountIds.length > 0) {
    const { error } = await client.from('accounts').delete().in('id', accountIds);
    if (error) console.error('cleanup failed:', error.message);
    else console.log(`cleanup: deleted ${accountIds.length} test account(s)`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
