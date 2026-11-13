// Бэклог: чистые фильтры, счётчики и URL-состояние.
//
// Без DOM и Next: проверяем то, что пользователь делает каждый день —
// поиск, комбинацию статуса/типа/тегов, счётчики вкладок и восстановление
// deep link из URL.
import { readFileSync } from 'node:fs';

import { BACKLOG_ITEMS, BACKLOG_SOURCE } from '../data/backlog.ts';
import { buildBacklog } from '../lib/backlog/parse.ts';
import {
  EMPTY_FILTERS,
  countByStatus,
  countByTag,
  filterItems,
  formatDate,
  hasFilters,
  parseSearch,
  serializeSearch,
} from '../components/admin/backlog/backlog-ui.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

try {
  const markdown = readFileSync(BACKLOG_SOURCE, 'utf8');
  const items = buildBacklog(markdown, { items: BACKLOG_ITEMS, sourceDoc: BACKLOG_SOURCE }).items;

  /* ------------------------------- поиск ---------------------------------- */

  check('empty filters keep everything', filterItems(items, EMPTY_FILTERS).length === items.length);
  check('hasFilters is false for empty filters', hasFilters(EMPTY_FILTERS) === false);

  const whatsapp = filterItems(items, { ...EMPTY_FILTERS, q: 'whatsapp' });
  check('search finds WhatsApp integration', whatsapp.length === 1 && whatsapp[0].id === 'integrations-p0');
  check(
    'search is case-insensitive',
    filterItems(items, { ...EMPTY_FILTERS, q: 'WHATSAPP' }).length === 1,
  );
  check(
    'search normalizes ё to е',
    filterItems(items, { ...EMPTY_FILTERS, q: 'продаем' }).some((item) => item.id === 'voice-ai-launch') &&
      filterItems(items, { ...EMPTY_FILTERS, q: 'отчет' }).some((item) => item.id === 'aeo-agent'),
  );
  check(
    'search is AND across tokens',
    filterItems(items, { ...EMPTY_FILTERS, q: 'voice запуск' }).some((item) => item.id === 'voice-ai-launch'),
  );
  check(
    'search covers body text, not only title',
    filterItems(items, { ...EMPTY_FILTERS, q: 'задержк' }).length >= 1,
  );

  /* ------------------------------- фильтры -------------------------------- */

  check(
    'status filter keeps only in-progress',
    filterItems(items, { ...EMPTY_FILTERS, status: 'in_progress' }).every((item) => item.status === 'in_progress'),
  );
  check(
    'type filter keeps only debt',
    filterItems(items, { ...EMPTY_FILTERS, type: 'debt' }).every((item) => item.type === 'debt'),
  );
  check(
    'tags are OR within the facet',
    filterItems(items, { ...EMPTY_FILTERS, tags: ['aeo', 'voice'] }).length >= 3,
  );
  check(
    'status and tag combine as AND',
    filterItems(items, { ...EMPTY_FILTERS, status: 'icebox', tags: ['marketplace'] }).every(
      (item) => item.status === 'icebox' && item.tags.includes('marketplace'),
    ),
  );

  /* ------------------------------- счётчики ------------------------------- */

  const counts = countByStatus(items, EMPTY_FILTERS);
  check('status counts sum to total', counts.all === items.length);
  check(
    'status counts match the index',
    counts.in_progress === 1 && counts.todo === 22 && counts.done === 2 && counts.icebox === 11,
    JSON.stringify(counts),
  );

  const aeoCounts = countByStatus(items, { ...EMPTY_FILTERS, tags: ['aeo'] });
  check('faceted status counts respect tags', aeoCounts.all === 13 && aeoCounts.done === 1);

  const tagCounts = countByTag(items, EMPTY_FILTERS);
  check('tag counts are computed', tagCounts.marketplace >= 2 && tagCounts.aeo === 13);
  check(
    'selected tags do not erase tag counts',
    countByTag(items, { ...EMPTY_FILTERS, tags: ['aeo'] }).aeo === 13,
  );

  /* --------------------------------- URL ---------------------------------- */

  const parsed = parseSearch('?status=in_progress&type=feature&tag=voice,agents&item=voice-ai-pilot&q=пилот');
  check('URL parses status', parsed.filters.status === 'in_progress');
  check('URL parses type', parsed.filters.type === 'feature');
  check('URL parses tags', parsed.filters.tags.join(',') === 'voice,agents');
  check('URL parses query and item', parsed.filters.q === 'пилот' && parsed.itemId === 'voice-ai-pilot');
  check(
    'invalid URL values are ignored',
    parseSearch('?status=nope&type=nope&tag=nope&item=').filters.status === 'all' &&
      parseSearch('?status=nope&type=nope&tag=nope&item=').filters.type === 'all' &&
      parseSearch('?status=nope&type=nope&tag=nope&item=').filters.tags.length === 0 &&
      parseSearch('?status=nope&type=nope&tag=nope&item=').itemId === null,
  );

  const query = serializeSearch('?tab=backlog', { ...EMPTY_FILTERS, status: 'done', tags: ['aeo'] }, 'aeo-agent');
  check('serialize keeps foreign params', query.includes('tab=backlog'));
  check('serialize writes status and tag', query.includes('status=done') && query.includes('tag=aeo'));
  check('serialize writes item', query.includes('item=aeo-agent'));
  check('serialize drops empty values', serializeSearch('?tab=backlog', EMPTY_FILTERS, null) === '?tab=backlog');
  check('serialize encodes tag list', serializeSearch('', { ...EMPTY_FILTERS, tags: ['aeo', 'voice'] }, null).includes('tag=aeo%2Cvoice'));

  /* -------------------------------- дата ---------------------------------- */

  check('date formats without timezone', formatDate('2026-11-07') === '07.11.2026');
  check('empty date stays empty', formatDate(undefined) === '');
  check('unknown date passes through', formatDate('2026-11-07T10:00:00Z') === '07.11.2026');
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
