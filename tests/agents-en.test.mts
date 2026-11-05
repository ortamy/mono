// Английский раздел /en/ai-agents: страницы, хром, sitemap, hreflang.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { getAgentCase, getAgentCases } from '../data/agent-cases.ts';
import { agentsHomePath, agentsWorkPath } from '../lib/locale.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  check('EN landing file exists', existsSync(new URL('../app/en/ai-agents/page.tsx', import.meta.url)));
  check('EN layout file exists', existsSync(new URL('../app/en/ai-agents/layout.tsx', import.meta.url)));
  check('EN case page exists', existsSync(new URL('../app/en/ai-agents/work/[slug]/page.tsx', import.meta.url)));

  const enPage = read('app/en/ai-agents/page.tsx');
  check('EN page uses packages', enPage.includes('<AgentPackagesSection'));
  check('EN page lang en', enPage.includes('lang="en"') || enPage.includes("lang='en'"));

  const header = read('components/site-header.tsx');
  check('header uses shared locale switch', header.includes('LocaleSwitch'));
  const headerNav = read('lib/header-nav.ts');
  check(
    'header copy and CTA are language-aware',
    headerNav.includes("label: 'Discuss project'") && headerNav.includes("label: 'Capabilities'"),
  );

  const footer = read('components/design/design-footer.tsx');
  check('footer is lang-aware', footer.includes('AgentsLang') || footer.includes("lang === 'en'") || footer.includes('lang?:'));

  const sitemap = read('app/sitemap.ts');
  check('sitemap includes /en/ai-agents', sitemap.includes('/en/ai-agents'));

  const meta = read('lib/meta.ts');
  check('buildMetadata supports hreflang languages', meta.includes('languages'));

  const ruCases = getAgentCases('ru');
  const enCases = getAgentCases('en');
  check('5 RU cases', ruCases.length === 5, String(ruCases.length));
  check('5 EN cases', enCases.length === 5, String(enCases.length));
  check('EN slugs match RU', enCases.map((c) => c.slug).join(',') === ruCases.map((c) => c.slug).join(','));
  check('EN titles are English', enCases.every((c) => /[A-Za-z]/.test(c.title) && !/агент/i.test(c.title)));
  check('getAgentCase en', getAgentCase('support-furniture', 'en')?.title !== getAgentCase('support-furniture', 'ru')?.title);
  check('EN work path', agentsWorkPath('support-furniture', 'en') === '/en/ai-agents/work/support-furniture/');
  check('EN home path', agentsHomePath('en') === '/en/ai-agents/');

  const arch = read('components/agents/agent-architecture.tsx');
  check('architecture layers understand English labels', arch.includes('source') && arch.includes('channel'));

  const form = read('components/agents/agent-contact-form.tsx');
  check('form accepts lang', form.includes('AgentsLang') || form.includes("lang = 'ru'"));

  const roi = read('components/agents/agent-roi-calculator.tsx');
  check('ROI accepts lang', roi.includes('AgentsLang') || roi.includes("lang = 'ru'"));
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

try {
  assert.equal(agentsHomePath('en'), '/en/ai-agents/');
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
