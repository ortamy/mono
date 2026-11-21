// Клиентская консоль AgentOps (/agentops): квота, план и первый проект.
//
// Проверяем границы: без сессии — редирект, ключ не рендерится на сервере,
// Free-план без доступа не показывает форму, проценты квоты не врут.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { quotaPercent } from '../lib/agentops/plans.ts';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* ------------------------------- Квота ------------------------------------ */

check('zero usage is zero', quotaPercent(0, 100) === 0);
check('half usage is 50', quotaPercent(50, 100) === 50);
check('full usage is 100', quotaPercent(100, 100) === 100);
check('over usage is capped at 100', quotaPercent(150, 100) === 100);
check('no limit gives null', quotaPercent(10, null) === null);
check('zero limit is 100', quotaPercent(0, 0) === 100);
check('negative usage is treated as zero', quotaPercent(-5, 100) === 0);

/* -------------------------------- Страница -------------------------------- */

const page = read('app/agentops/page.tsx');
check('console requires a session', page.includes("redirect('/login?next=/agentops')"));
check('console reads the plan', page.includes('agentOpsPlanForAccount'));
check('console reads the monthly usage', page.includes('monthlyEventUsage'));
check('console is noindex', page.includes('index: false'));
check('console hides the form for users without access', page.includes('canUseConsole'));
check(
  'console does not render a key on the server',
  !page.includes('payload.key') && !page.includes('key.value') && !page.includes('secret'),
);
check('console uses the public site chrome', page.includes('<SiteHeader />') && page.includes('<SiteFooter'));

/* ------------------------------- Компонент -------------------------------- */

const create = read('components/agentops/create-project.tsx');
check('form posts to the tenant API', create.includes("fetch('/api/agentops/projects/'") && create.includes("credentials: 'same-origin'"));
check('key is shown once', create.includes('второй раз он не покажется'));
check('key is copied from state', create.includes('navigator.clipboard.writeText(secret)'));
check('list refreshes after creation', create.includes('router.refresh()'));
check('key is not persisted to storage', !create.includes('localStorage') && !create.includes('sessionStorage'));

/* ----------------------------- Управление ключами -------------------------- */

const keysPage = read('app/agentops/page.tsx');
check('console renders the key manager', keysPage.includes('<ProjectKeys projectId={project.id} />'));

const keysComponent = read('components/agentops/project-keys.tsx');
check('key list is loaded without secrets', keysComponent.includes('/keys/') && keysComponent.includes('cache: \'no-store\''));
check('new key is issued through the tenant API', keysComponent.includes('method: \'POST\''));
check('revoke calls DELETE', keysComponent.includes('method: \'DELETE\'') && keysComponent.includes('/keys/${id}/'));
check('revoke asks for confirmation', keysComponent.includes('window.confirm'));
check('key secret is shown once', keysComponent.includes('второй раз он не покажется'));
check('key secret is not stored', !keysComponent.includes('localStorage'));

const keysRoute = read('app/api/agentops/projects/[id]/keys/route.ts');
check('keys route lists without a secret', keysRoute.includes('listAgentOpsIngestKeys') && !keysRoute.includes('key_hash'));
check('keys route is tenant-guarded', keysRoute.includes('withAgentOpsTenantParams'));
check('keys route keeps foreign projects at 404', keysRoute.includes('agentOpsNotFound'));

const store = read('lib/agentops/store.ts');
check(
  'key listing selects only public fields',
  store.includes("select('id, label, key_prefix, created_at, last_used_at, revoked_at')"),
);
check('key listing never returns the hash', !store.slice(store.indexOf('listAgentOpsIngestKeys'), store.indexOf('issueAgentOpsIngestKey')).includes('key_hash'));

/* -------------------------------- Витрина --------------------------------- */

const pricing = read('components/pricing/agentops-plans.tsx');
check('pricing links to the console', pricing.includes('href="/agentops"'));
const openConsole = /openConsole:\s*'([^']+)'/.exec(pricing)?.[1] ?? '';
check('console link is at most two words', openConsole.split(/\s+/).filter(Boolean).length <= 2, openConsole);

const docs = read('docs/03-development/AGENTOPS.md');
check('docs describe the console', docs.includes('/agentops') && docs.includes('консоль'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
