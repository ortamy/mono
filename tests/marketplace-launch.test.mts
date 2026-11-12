// Инварианты запуска «только AEO + AX».
//
// Сторожит решения, которые легко откатить незаметно:
//   • в публичном сиде live AX, AEO и три анонса вертикалей (Legal, Support,
//     Sales): анонсы видны в каталоге, но не продаются — их слаги в
//     `STUB_AGENT_SLUGS`;
//   • девять товаров скрыты в draft, AI Financial Analyst — тоже;
//   • AEO — assisted, self-serve Run заменён заявкой;
//   • AX Standard отдаёт jsonld;
//   • в кабинете есть экран истории и текст отчёта в модалке;
//   • миграция 116 закрепляет это на проде.
//
// Тест статический: Supabase и сеть не нужны.
import { existsSync, readFileSync } from 'node:fs';

import { MARKETPLACE_SEED } from '../data/marketplace.ts';
import { canProduceArtifact } from '../lib/marketplace/capabilities.ts';
import { REPORT_MARKDOWN_STYLES, markdownToHtml } from '../lib/markdown.ts';
import { decorateReportHtml } from '../lib/markdown-report.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

const bySlug = new Map(MARKETPLACE_SEED.map((product) => [product.slug, product]));

/* ------------------------------ публичный сид ----------------------------- */

const live = MARKETPLACE_SEED.filter((product) => product.status === 'live')
  .map((product) => product.slug)
  .sort();

check(
  'live seed is AX, AEO, Web3 Trust, B2A and the three announced stubs',
  live.join(',') ===
    'aeo-auditor,ax-designer,b2a-readiness-audit,legal-doc-analyzer,omnichannel-support,outbound-sales-hunter,web3-trust-audit',
  live.join(','),
);

const HIDDEN = [
  'cro-inspector',
  'legal-compliance',
  'support-quality',
  'hr-lead-hunter',
  'content-agent',
  'research-agent',
  'sales-outreach',
  'ai-financial-analyst',
] as const;

for (const slug of HIDDEN) {
  check(`seed hides ${slug} in draft`, bySlug.get(slug)?.status === 'draft');
}

check('AEO is assisted', bySlug.get('aeo-auditor')?.deliveryMode === 'assisted');
check('AX stays self-serve', bySlug.get('ax-designer')?.deliveryMode === 'self-serve');

const axStandard = bySlug
  .get('ax-designer')
  ?.tiers.find((tier) => tier.tier === 'standard');
check(
  'AX standard includes jsonld in tier limits',
  Array.isArray(axStandard?.limits.artifacts) && axStandard?.limits.artifacts.includes('jsonld'),
);

/* ------------------------------- capabilities ----------------------------- */

check(
  'standard can produce jsonld, not llms.txt',
  canProduceArtifact('standard', 'jsonld') && !canProduceArtifact('standard', 'llms_txt'),
);

/* -------------------------------- кабинет --------------------------------- */

const dialog = read('components/marketplace/ax-run-dialog.tsx');
check(
  'AX success modal renders the report as Markdown',
  dialog.includes('MarkdownRenderer') && dialog.includes('result.run.outputText'),
);
check(
  'AX copy no longer promises a report that is not shown',
  !read('components/marketplace/ax-copy.ts').includes('отчёт с контрактом остался доступен'),
);

const rendererFile = 'components/marketplace/markdown-renderer.tsx';
check('shared Markdown renderer exists', exists(rendererFile));
const renderer = read(rendererFile);
check(
  'Markdown renderer uses the safe project parser and report styles',
  renderer.includes('markdownToHtml') &&
    renderer.includes('REPORT_MARKDOWN_STYLES') &&
    renderer.includes('dangerouslySetInnerHTML'),
);
check(
  'Markdown renderer decorates headings, lists and tables',
  renderer.includes('decorateReportHtml') &&
    renderer.includes('createPortal') &&
    renderer.includes("from 'lucide-react'"),
);
check(
  'Markdown renderer copies the original Markdown',
  renderer.includes('navigator.clipboard.writeText(content)') && renderer.includes('Copy'),
);
check(
  'history renders reports as Markdown too',
  read('components/marketplace/agent-history.tsx').includes('MarkdownRenderer'),
);

/* ------------------------- markdown safety and styling -------------------- */

const reportTable = markdownToHtml('| A | B |\n|---|---|\n| 1 | 2 |', REPORT_MARKDOWN_STYLES);
check(
  'report table gets thin borders and the requested header/body colors',
  reportTable.includes('<table') &&
    reportTable.includes('border-agentos-line') &&
    reportTable.includes('text-agentos-muted') &&
    reportTable.includes('text-agentos-ink'),
);
check(
  'report bold is font-semibold',
  markdownToHtml('**важно**', REPORT_MARKDOWN_STYLES).includes('font-semibold'),
);
const reportCode = markdownToHtml('```ts\nconst a = 1\n```', REPORT_MARKDOWN_STYLES);
check(
  'report code block fallback is a dark terminal',
  reportCode.includes('bg-agentos-ink') && reportCode.includes('font-mono'),
);
check(
  'raw HTML from the model is escaped',
  !markdownToHtml('<script>alert(1)</script>', REPORT_MARKDOWN_STYLES).includes('<script>'),
);
check(
  'javascript: links are neutralized',
  !markdownToHtml('[x](javascript:alert(1))', REPORT_MARKDOWN_STYLES).includes('javascript:'),
);

const decorated = decorateReportHtml(
  markdownToHtml(
    [
      '## Карта намерений и действий',
      '',
      '| Намерение | Действие | Состояние |',
      '|---|---|---|',
      '| Запись | POST | confirmed |',
      '| Отмена | GET | error |',
      '',
      '## Что проверено',
      '',
      '- **JSON-LD** размечен',
      '',
      '## Три приоритетные правки',
      '',
      '1. Добавить FAQPage.',
      '',
      '```jsonld',
      '{"@context":"https://schema.org"}',
      '```',
      '',
      'Inline `GET` для примера.',
    ].join('\n'),
    REPORT_MARKDOWN_STYLES,
  ),
);

check(
  'report headings get semantic icons',
  decorated.includes('data-report-icon="map"') &&
    decorated.includes('data-report-icon="check"') &&
    decorated.includes('data-report-icon="wrench"') &&
    decorated.includes('report-heading-icon'),
);
check(
  'report list items get a check marker',
  decorated.includes('report-li') && decorated.includes('data-report-icon="check-small"'),
);
check(
  'report status column becomes colored badges',
  decorated.includes('bg-agentos-upSoft') && decorated.includes('bg-agentos-downSoft'),
);
check(
  'report action column becomes a mono chip',
  decorated.includes('bg-agentos-soft') && decorated.includes('font-mono'),
);
check(
  'report tables keep only horizontal separators',
  decorated.includes('border-b border-agentos-line') &&
    !decorated.includes('border border-agentos-line px-3'),
);
check(
  'report code block becomes a terminal',
  decorated.includes('report-terminal') && decorated.includes('Terminal'),
);
check(
  'priority fixes become a callout',
  decorated.includes('report-callout') && decorated.includes('border-l-agentos-warn'),
);

const myAgents = read('components/marketplace/my-agents.tsx');
check(
  'my agents special-cases one-time audits and hides self-serve Run',
  myAgents.includes('isOneTimeProduct') &&
    myAgents.includes('AeoRequestDialog') &&
    myAgents.includes("deliveryMode === 'assisted'") &&
    myAgents.includes('copy.myAgents.request'),
);

const entitlements = read('app/api/marketplace/entitlements/route.ts');
check(
  'entitlements expose deliveryMode and kind',
  entitlements.includes('deliveryMode: product.deliveryMode') &&
    entitlements.includes('kind: product.kind'),
);

/* ------------------------------- история ---------------------------------- */

check('history page exists', exists('app/dashboard/history/page.tsx'));
check('history component exists', exists('components/marketplace/agent-history.tsx'));

const historyRoute = read('app/api/dashboard/agent-runs/route.ts');
check(
  'history route is tenant-scoped through the session',
  historyRoute.includes('accountByToken') &&
    historyRoute.includes('listAgentRuns') &&
    historyRoute.includes('accountId: account.id') &&
    historyRoute.includes("run.accountId === account.id"),
);

/* ------------------------------- AEO заявка -------------------------------- */

check('AEO request dialog exists', exists('components/marketplace/aeo-request-dialog.tsx'));

const aeoRoute = read('app/api/dashboard/marketplace/aeo-request/route.ts');
check(
  'AEO request checks the session and the paid order, not the subscription expiry',
  aeoRoute.includes('accountByToken') &&
    aeoRoute.includes('findOrderById') &&
    aeoRoute.includes('findOldestUnusedOrder') &&
    aeoRoute.includes("'aeo-auditor'") &&
    !aeoRoute.includes('resolveEntitlementBySlug') &&
    aeoRoute.includes('sendTelegram') &&
    aeoRoute.includes('logAdminAction'),
);
check(
  'AEO request validates the public site and caps competitors',
  aeoRoute.includes('publicSite') &&
    aeoRoute.includes('MAX_COMPETITORS') &&
    aeoRoute.includes('IntegrationUrlError'),
);

/* -------------------------------- миграция -------------------------------- */

const migrationFile = 'supabase/migrations/117_launch_aeo_only.sql';
check('launch migration exists', exists(migrationFile));
const migration = read(migrationFile);
for (const slug of [
  'cro-inspector',
  'legal-compliance',
  'support-quality',
  'hr-lead-hunter',
  'content-agent',
  'research-agent',
  'sales-outreach',
  'email-hunter',
  'outreach-agent',
  'bundle-ai-visibility',
  'bundle-sales-team',
  'ai-financial-analyst',
]) {
  check(`migration hides ${slug}`, migration.includes(`'${slug}'`));
}
check(
  'migration makes AEO assisted and keeps AX live',
  migration.includes("delivery_mode = 'assisted'") && migration.includes("'ax-designer'"),
);
check(
  'migration adds jsonld to AX standard',
  migration.includes('jsonld') && migration.includes("tiers.tier = 'standard'"),
);
check(
  'migration registers itself',
  /insert\s+into\s+public\.applied_migrations[\s\S]{0,120}?'117'/.test(migration),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
