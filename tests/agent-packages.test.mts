// Пакеты внедрения /agents: четыре карточки, цены только «от», RU и EN.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AGENT_PACKAGES, AGENT_PRICING_FAQ, getAgentPackages } from '../data/agent-packages.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const ru = getAgentPackages('ru');
const en = getAgentPackages('en');

check('4 RU packages', ru.length === 4, String(ru.length));
check('4 EN packages', en.length === 4, String(en.length));
check('shared package ids', ru.map((p) => p.id).join(',') === 'pilot,standard,enterprise,support');
check('EN ids match RU', en.map((p) => p.id).join(',') === ru.map((p) => p.id).join(','));

check('RU titles', ru.map((p) => p.title).join('|') === 'Пилот|Стандарт|Enterprise|Поддержка');
check('EN titles', en.map((p) => p.title).join('|') === 'Pilot|Standard|Enterprise|Support');

check('RU prices from', ru.every((p) => p.price.startsWith('от ')));
check('EN prices from', en.every((p) => p.price.toLowerCase().startsWith('from ')));
check('no exact RU prices', ru.every((p) => !/^\d/.test(p.price)));
check('RU pilot 50k', ru[0].price === 'от 50 000 ₽');
check('RU standard 150k', ru[1].price === 'от 150 000 ₽');
check('RU enterprise 350k', ru[2].price === 'от 350 000 ₽');
check('RU support 30k/mo', ru[3].price === 'от 30 000 ₽/мес');
check('EN pilot $600', en[0].price === 'from $600');
check('EN standard $1,800', en[1].price === 'from $1,800');
check('EN enterprise $4,000', en[2].price === 'from $4,000');
check('EN support $400/mo', en[3].price === 'from $400/mo');

check('standard featured RU', ru[1].featured === true && ru.filter((p) => p.featured).length === 1);
check('standard featured EN', en[1].featured === true);
check('RU badge', ru[1].badge === 'Популярный');
check('EN badge', en[1].badge === 'Popular');

check('each package has CTA', ru.every((p) => p.cta.length > 0) && en.every((p) => p.cta.length > 0));
check('each package has points', ru.every((p) => p.points.length >= 4) && en.every((p) => p.points.length >= 4));
check('pilot/standard/enterprise have term', ru.slice(0, 3).every((p) => Boolean(p.term)));

check('FAQ RU question', AGENT_PRICING_FAQ.ru.q === 'Сколько стоит внедрение?');
check(
  'FAQ RU answer has from-prices',
  AGENT_PRICING_FAQ.ru.a.includes('от 50 000 ₽')
    && AGENT_PRICING_FAQ.ru.a.includes('от 150 000 ₽')
    && AGENT_PRICING_FAQ.ru.a.includes('от 350 000 ₽'),
);
check('FAQ EN question', AGENT_PRICING_FAQ.en.q === 'How much does implementation cost?');
check(
  'FAQ EN answer has from-prices',
  AGENT_PRICING_FAQ.en.a.includes('from $600')
    && AGENT_PRICING_FAQ.en.a.includes('from $1,800')
    && AGENT_PRICING_FAQ.en.a.includes('from $4,000'),
);

const pageRu = readFileSync(new URL('../app/agents/page.tsx', import.meta.url), 'utf8');
check('RU page imports packages', pageRu.includes("from '@/data/agent-packages'"));
check('RU page uses AgentPackagesSection', pageRu.includes('<AgentPackagesSection'));
check('RU FAQ uses pricing copy', pageRu.includes('AGENT_PRICING_FAQ.ru'));
check('old exact diagnostic price gone from FAQ', !pageRu.includes('Диагностика — 15 000 ₽'));

const pageEn = readFileSync(new URL('../app/en/agents/page.tsx', import.meta.url), 'utf8');
check('EN page exists', pageEn.includes("lang=\"en\"") || pageEn.includes("lang='en'"));
check('EN page uses packages', pageEn.includes('<AgentPackagesSection'));

const catalog = AGENT_PACKAGES;
check('catalog has ru and en', Boolean(catalog.ru && catalog.en));

try {
  assert.equal(ru.length, 4);
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
