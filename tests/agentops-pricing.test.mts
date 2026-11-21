// AgentOps на /pricing: самостоятельная покупка без Agent OS + автодоступ по плану.
//
// Проверяем то, что нельзя увидеть на скриншоте: клиент без OS может оформить
// заказ, оплата открывает tenant-контур без allowlist, а секция не рендерится,
// пока миграция 132 не применена.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* ------------------------------ Заказ без OS ------------------------------ */

const orders = read('app/api/marketplace/orders/route.ts');
check('orders detect agentops plans', orders.includes('isAgentOpsPlanSku(product.slug)'));
check('the OS gate exempts agentops plans', orders.includes('!snapshot.canBuyAgents && !oneTime && !standalonePlan'));
check('the exemption is explained', orders.includes('самостоятельная подписка'));

/* --------------------------- Автодоступ по плану -------------------------- */

const tenant = read('lib/agentops/tenant.ts');
check('tenant resolves the plan for a session', tenant.includes('agentOpsPlanForAccount(account.id)'));
check('active entitlement opens the tenant', tenant.includes("plan.source === 'entitlement'"));
check(
  'entitlement check runs only without another reason',
  tenant.indexOf('if (account && !accountAllowed)') > 0 &&
    tenant.indexOf('if (account && !accountAllowed)') < tenant.indexOf("plan.source === 'entitlement'"),
);

/* -------------------------------- Витрина -------------------------------- */

const plans = read('components/pricing/agentops-plans.tsx');
check('storefront filters agentops products', plans.includes("item.slug.indexOf('agentops-') === 0"));
check('storefront uses the plan catalog', plans.includes('AGENTOPS_PLANS'));
check('storefront reuses the marketplace checkout', plans.includes('MarketplaceCheckoutModal'));
check('storefront hides itself without plans', plans.includes('if (!products || products.length === 0) return null'));
check('storefront explains the free pilot', plans.includes('Free plan for pilots'));
check('storefront has no hardcoded prices in copy', !plans.includes('$99') && !plans.includes('$299'));

const buyRu = /buy:\s*'([^']+)'/.exec(plans)?.[1] ?? '';
check('buy button is at most two words', buyRu.split(/\s+/).filter(Boolean).length <= 2, buyRu);

const pricing = read('components/pricing/agent-os-pricing.tsx');
check('pricing imports the AgentOps section', pricing.includes("from '@/components/pricing/agentops-plans'"));
check('pricing renders the AgentOps section', pricing.includes('<AgentOpsPlans lang={lang} />'));
check(
  'AgentOps follows Agent OS',
  pricing.indexOf('<OsPurchaseCard />') < pricing.indexOf('<AgentOpsPlans lang={lang} />'),
);

const docs = read('docs/03-development/AGENTOPS.md');
check('docs describe the storefront', docs.includes('/pricing') && docs.includes('AgentOpsPlans'));
check('docs describe automatic entitlement access', docs.includes('entitlement') && docs.includes('allowlist'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
