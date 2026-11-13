// Бэклог: сборка DTO из markdown и индекса.
//
// Тест статический и чистый: не поднимает Next и не требует БД. Он ловит то,
// что не видно в диффе:
//   • пункт в индексе не совпал с H2 — тело пустое, а UI показывает пустоту;
//   • относительные `.md`-ссылки не переписаны и ведут в 404;
//   • исходный HTML не экранирован;
//   • статусы/теги/типы вышли за словарь;
//   • Voice не разведён на запуск и пилот;
//   • AEO потерян при миграции с ROADMAP.
import { readFileSync } from 'node:fs';

import { BACKLOG_ITEMS, BACKLOG_SOURCE } from '../data/backlog.ts';
import { buildBacklog, extractSection, rewriteDocLinks, toSearchText } from '../lib/backlog/parse.ts';
import { BACKLOG_STATUSES, BACKLOG_TAGS, BACKLOG_TYPES } from '../lib/backlog/types.ts';
import type { BacklogItemMeta } from '../lib/backlog/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  const markdown = read(BACKLOG_SOURCE);
  const result = buildBacklog(markdown, { items: BACKLOG_ITEMS, sourceDoc: BACKLOG_SOURCE });
  const byId = new Map(result.items.map((item) => [item.id, item]));

  /* ------------------------------- источник ------------------------------- */

  check('source exists', markdown.length > 1000);
  check('source has the H1 header', markdown.startsWith('# Бэклог'));
  check('source date is parsed', result.meta.updatedAt === '2026-11-13', String(result.meta.updatedAt));
  check('no extraction warnings', result.meta.warnings.length === 0, result.meta.warnings.join(' | '));
  check('item count matches the index', result.items.length === BACKLOG_ITEMS.length);
  check('ids are unique', new Set(result.items.map((item) => item.id)).size === result.items.length);
  check(
    'every body is non-empty',
    result.items.every((item) => item.bodyHtml.trim().length > 0),
  );
  check(
    'every body is a fragment without its own H2',
    result.items.every((item) => !item.bodyHtml.includes('<h2')),
  );
  check(
    'every source heading exists',
    BACKLOG_ITEMS.every((item) => Boolean(extractSection(markdown, item.source.h2).body)),
  );
  check(
    'DTO does not leak the source pointer',
    result.items.every((item) => !('source' in item)),
  );

  /* ------------------------------- словари -------------------------------- */

  check(
    'statuses stay in the vocabulary',
    BACKLOG_ITEMS.every((item) => (BACKLOG_STATUSES as readonly string[]).includes(item.status)),
  );
  check(
    'types stay in the vocabulary',
    BACKLOG_ITEMS.every((item) => (BACKLOG_TYPES as readonly string[]).includes(item.type)),
  );
  check(
    'tags stay in the vocabulary',
    BACKLOG_ITEMS.every((item) => item.tags.every((tag) => (BACKLOG_TAGS as readonly string[]).includes(tag))),
  );
  check(
    'summaries are short and plain',
    BACKLOG_ITEMS.every((item) => item.summary.length <= 160 && !/[*[\]`]/.test(item.summary)),
  );
  check(
    'priority is P0/P1/P2',
    BACKLOG_ITEMS.every((item) => ['P0', 'P1', 'P2'].includes(item.priority)),
  );

  /* -------------------------------- статусы -------------------------------- */

  check(
    'counts are computed',
    JSON.stringify(result.meta.counts) ===
      JSON.stringify({ done: 2, in_progress: 1, todo: 28, icebox: 13 }),
    JSON.stringify(result.meta.counts),
  );
  check('Voice launch is done', byId.get('voice-ai-launch')?.status === 'done');
  check('Voice pilot is in progress', byId.get('voice-ai-pilot')?.status === 'in_progress');
  check('Voice launch and pilot are different items', byId.has('voice-ai-launch') && byId.has('voice-ai-pilot'));
  check('AEO is present and done', byId.get('aeo-agent')?.status === 'done');
  check('AEO carries the aeo tag', byId.get('aeo-agent')?.tags.includes('aeo') === true);
  check(
    'AEO P0 follow-ups are in the backlog',
    byId.get('aeo-order-fulfilled')?.priority === 'P1' &&
      byId.get('aeo-email-retry')?.priority === 'P1' &&
      byId.get('aeo-comp-grant-request')?.priority === 'P1' &&
      byId.get('aeo-multimodel-sov')?.priority === 'P1',
  );
  check(
    'AEO P2 backlog is present',
    byId.get('aeo-zip-package')?.status === 'icebox' &&
      byId.get('aeo-vertical-checks')?.status === 'icebox' &&
      byId.get('aeo-client-history')?.status === 'icebox',
  );
  check('Marketplace is present', Boolean(byId.get('agent-marketplace')));
  check(
    'Phase 13 auto-service station is an icebox concept',
    byId.get('a2a-auto-service-station')?.status === 'icebox' &&
      byId.get('a2a-auto-service-station')?.type === 'research',
  );
  check('HR Hunter Phase 2 is present', Boolean(byId.get('hr-hunter')));
  check('Client analytics Phase 3 is present', Boolean(byId.get('dashboard-analytics')));
  check(
    'competitor analysis is a planned feature',
    byId.get('multi-competitor-analysis')?.status === 'todo' &&
      byId.get('multi-competitor-analysis')?.type === 'feature',
  );
  check('citation sources are a planned feature', byId.get('citation-sources')?.status === 'todo');
  check('fix templates are a planned feature', byId.get('fix-templates')?.status === 'todo');
  check(
    'industry landing redesign is a planned feature',
    byId.get('industry-landing-redesign')?.status === 'todo',
  );
  check('white-label reports are a planned feature', byId.get('white-label-reports')?.status === 'todo');
  check(
    'Web3 Trust rollout is a P0 ops item',
    byId.get('web3-prod-rollout')?.status === 'todo' &&
      byId.get('web3-prod-rollout')?.type === 'ops' &&
      byId.get('web3-prod-rollout')?.priority === 'P0',
  );
  check(
    'Web3 paywall and last-report follow-ups are in the backlog',
    byId.get('web3-paywall-ui')?.priority === 'P1' &&
      byId.get('web3-last-report')?.priority === 'P1' &&
      byId.get('web3-paywall-ui')?.tags.includes('marketplace') === true,
  );
  check(
    'Web3 marketing and admin follow-ups are in the backlog',
    byId.get('web3-marketing-links')?.status === 'todo' &&
      byId.get('web3-admin-labels')?.status === 'todo',
  );
  check(
    'Web3 partner offer and checks are icebox research',
    byId.get('web3-partner-offer')?.status === 'icebox' &&
      byId.get('web3-specific-checks')?.status === 'icebox' &&
      byId.get('web3-specific-checks')?.type === 'research',
  );

  /* --------------------------------- ссылки -------------------------------- */

  const allHtml = result.items.map((item) => item.bodyHtml).join('\n');
  check('relative markdown links are rewritten', !/href="[^"]*\.md/.test(allHtml));
  check(
    'relative links point to the docs reader',
    result.items.every((item) => !/href="\.\.?\//.test(item.bodyHtml)),
  );
  check(
    'integrations link is absolute and rewritten',
    byId.get('integrations-p0')?.bodyHtml.includes('/admin/docs#02-architecture/INTEGRATIONS_ROADMAP') === true,
  );
  check(
    'security link is absolute and rewritten',
    byId.get('security-audit')?.bodyHtml.includes('/admin/docs#SECURITY_AUDIT') === true,
  );
  check('source href is the backlog document', result.items.every((item) => item.sourceHref === '/admin/docs#01-product/BACKLOG'));
  check('source label names the document', result.items.every((item) => item.sourceLabel.startsWith('BACKLOG.md → ')));

  /* ------------------------------- безопасность ---------------------------- */

  check('source HTML is escaped', !/<script/i.test(allHtml));
  check('no raw iframe from source', !/<iframe/i.test(allHtml));
  check('searchText is lowercase', result.items.every((item) => item.searchText === item.searchText.toLowerCase()));
  check(
    'searchText covers the body',
    byId.get('integrations-p0')?.searchText.includes('whatsapp') === true,
  );

  /* --------------------------------- fixture -------------------------------- */

  const fixture = [
    '# Fixture',
    '',
    '## Alpha',
    '',
    'Text with [Roadmap](ROADMAP.md), [API](../02-architecture/API_REFERENCE.md) and [site](https://example.com).',
    '',
    '### Sub',
    '',
    '<script>alert(1)</script>',
    '',
    '## Beta',
    '',
    'Ёлка и интеграция.',
  ].join('\n');
  const fixtureItems: BacklogItemMeta[] = [
    {
      id: 'alpha',
      title: 'Alpha',
      summary: 'Первый пункт.',
      status: 'todo',
      type: 'feature',
      tags: ['agents'],
      priority: 'P1',
      source: { doc: 'docs/01-product/FIXTURE.md', h2: 'Alpha' },
    },
    {
      id: 'beta',
      title: 'Beta',
      summary: 'Второй пункт.',
      status: 'done',
      type: 'ops',
      tags: ['content'],
      priority: 'P2',
      source: { doc: 'docs/01-product/FIXTURE.md', h2: 'Beta' },
    },
    {
      id: 'missing',
      title: 'Missing',
      summary: 'Нет секции.',
      status: 'icebox',
      type: 'research',
      tags: ['docs'],
      priority: 'P2',
      source: { doc: 'docs/01-product/FIXTURE.md', h2: 'Nope' },
    },
  ];
  const fixtureResult = buildBacklog(fixture, {
    items: fixtureItems,
    sourceDoc: 'docs/01-product/FIXTURE.md',
  });
  const alpha = fixtureResult.items.find((item) => item.id === 'alpha');
  check('fixture extracts the section', Boolean(alpha?.bodyHtml.includes('Text with')));
  check(
    'fixture rewrites sibling markdown link',
    alpha?.bodyHtml.includes('/admin/docs#01-product/ROADMAP') === true,
  );
  check(
    'fixture rewrites parent markdown link',
    alpha?.bodyHtml.includes('/admin/docs#02-architecture/API_REFERENCE') === true,
  );
  check('fixture keeps external link', alpha?.bodyHtml.includes('https://example.com') === true);
  check('fixture escapes script tag', alpha?.bodyHtml.includes('&lt;script') === true);
  check('fixture searches ё as е', fixtureResult.items.find((item) => item.id === 'beta')?.searchText.includes('елка') === true);
  check('missing section is a warning, not a crash', fixtureResult.meta.warnings.length >= 2);
  check('missing section has empty body', fixtureResult.items.find((item) => item.id === 'missing')?.bodyHtml === '');
  check('rewriteDocLinks is idempotent for absolute docs links', rewriteDocLinks('<a href="/admin/docs#x">x</a>', 'docs/01-product/BACKLOG.md').includes('/admin/docs#x'));
  check('toSearchText strips markdown', toSearchText('**bold** [link](x.md)').includes('link'));
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
