// Конкуренты: чистые функции и статическая проводка вкладки.
//
// Тест намеренно без сети и БД: проверяем то, что легко сломать и дорого
// отлаживать в бою — нормализацию URL, выбор страниц, проверку цитат,
// сортировку ходов и подключение вкладки к дашборду.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { adminMessages } from '../lib/admin-i18n.ts';
import {
  buildCompetitorPrompt,
  PRODUCT_CONTEXT,
} from '../lib/competitors/prompt.ts';
import {
  extractPageText,
  parseSitemapUrls,
  selectPageUrls,
} from '../lib/competitors/pages.ts';
import {
  normalizeCompetitorReport,
  type NormalizeReportResult,
} from '../lib/competitors/report.ts';
import { isCompetitorRunClaimable } from '../lib/competitors/reports.ts';
import {
  CompetitorRunError,
  competitorOriginKey,
  normalizeCompetitorUrl,
} from '../lib/competitors/types.ts';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* ------------------------------ нормализация URL ---------------------------- */

check(
  'схема и www нормализуются в origin',
  competitorOriginKey('https://www.Competitor.GE/ru') === 'competitor.ge',
);
check('домен без схемы — валиден', competitorOriginKey('competitor.ge') === 'competitor.ge');
check('пустая строка — пустой origin', competitorOriginKey('   ') === '');
check(
  'путь отбрасывается: анализ всегда с главной',
  normalizeCompetitorUrl('competitor.ge/pricing') === 'https://competitor.ge/',
);
check(
  'http апгрейдится до https',
  normalizeCompetitorUrl('http://competitor.ge') === 'https://competitor.ge/',
);
check('javascript: не проходит', normalizeCompetitorUrl('javascript:alert(1)') === null);
check('data: не проходит', normalizeCompetitorUrl('data:text/html,x') === null);

/* ------------------------------ sitemap и страницы -------------------------- */

const sitemap = `<?xml version="1.0"?>
<urlset>
  <url><loc>https://competitor.ge/pricing</loc></url>
  <url><loc>https://competitor.ge/features</loc></url>
  <url><loc>http://competitor.ge/blog</loc></url>
  <url><loc>https://competitor.ge/logo.png</loc></url>
  <url><loc>https://other.ge/pricing</loc></url>
</urlset>`;

const sitemapUrls = parseSitemapUrls(sitemap, 'competitor.ge');
check('sitemap: только same-origin страницы', sitemapUrls.length === 3, sitemapUrls.join(', '));
check('sitemap: http апгрейдится', sitemapUrls.includes('https://competitor.ge/blog'));
check('sitemap: ассеты отброшены', !sitemapUrls.some((url) => url.endsWith('.png')));

const selected = selectPageUrls(sitemapUrls, 'competitor.ge', 3);
check(
  'страницы: pricing и features важнее блога',
  selected[0]?.endsWith('/pricing') && selected[1]?.endsWith('/features'),
  selected.join(', '),
);
check('страницы: не больше лимита', selected.length === 3);
check(
  'страницы: чужой домен не попадает',
  !selected.some((url) => url.includes('other.ge')),
);

/*
 * Регрессия: в проде `facts.origin` — это полный `https://host`, а не bare
 * host, как в тестах выше. Раньше сравнение шло со строкой целиком, и все
 * страницы молча отбрасывались.
 */
const sitemapFullOrigin = parseSitemapUrls(sitemap, 'https://competitor.ge');
check(
  'sitemap: origin вида https://host тоже работает',
  sitemapFullOrigin.length === 3,
  sitemapFullOrigin.join(', '),
);
check(
  'страницы: origin вида https://host тоже работает',
  selectPageUrls(sitemapFullOrigin, 'https://competitor.ge', 3).length === 3,
);

const text = extractPageText(
  '<html><head><script>bad()</script><style>.x{}</style></head><body><h1>Hello</h1><p>World &amp; more</p></body></html>',
);
check('HTML чистится от script/style', !text.includes('bad()') && !text.includes('.x{}'));
check('HTML: заголовок и текст сохранены', text.includes('Hello') && text.includes('World & more'));

/* ------------------------------ промпт -------------------------------------- */

const prompt = buildCompetitorPrompt({
  origin: 'competitor.ge',
  lang: 'ru',
  facts: {
    origin: 'competitor.ge',
    title: 'AI agents',
    description: 'Agents for clinics',
    h1: 'AI agents',
    headings: ['Pricing', 'Features'],
    score: 72,
    band: 'stable',
    topIssues: ['llms_txt', 'jsonld_faq'],
    jsonLdTypes: ['Organization'],
    llmsTxt: false,
    robotsBlocked: ['GPTBot'],
    sitemapUrls: 3,
    wordCount: 900,
    noindex: false,
  },
  pages: [
    { url: 'https://competitor.ge/', text: 'SENTINEL_HOME_TEXT' },
    { url: 'https://competitor.ge/pricing', text: 'SENTINEL_PRICING_TEXT' },
  ],
});

check('промпт: контекст продукта на месте', prompt.user.includes(PRODUCT_CONTEXT.slice(0, 40)));
check(
  'промпт: текст страниц обёрнут как данные',
  prompt.user.includes('<<<COMPETITOR_DATA_START>>>') &&
    prompt.user.indexOf('SENTINEL_PRICING_TEXT') > prompt.user.indexOf('<<<COMPETITOR_DATA_START>>>'),
);
check('промпт: схема JSON в system', prompt.system.includes('"takeaways"'));
check('промпт: язык отчёта русский', prompt.system.includes('русском'));
check(
  'промпт: язык отчёта английский',
  buildCompetitorPrompt({
    origin: 'x.com',
    lang: 'en',
    facts: {
      origin: 'x.com',
      title: '',
      description: '',
      h1: '',
      headings: [],
      score: null,
      band: null,
      topIssues: [],
      jsonLdTypes: [],
      llmsTxt: false,
      robotsBlocked: [],
      sitemapUrls: 0,
      wordCount: 0,
      noindex: false,
    },
    pages: [],
  }).system.includes('английском'),
);
check(
  'промпт: правило цитаты и запрет копирования',
  prompt.system.includes('цитату') && prompt.system.includes('Не копируй'),
);

/* ------------------------------ валидация отчёта ---------------------------- */

const pages = [
  {
    url: 'https://competitor.ge/',
    text: 'Мы продаём AI-агентов для клиник и отелей. Наш тариф стоит 49 долларов в месяц.',
  },
  {
    url: 'https://competitor.ge/pricing',
    text: 'Тариф Pro стоит 99 долларов в месяц и включает трёх агентов.',
  },
];

const baseTakeaway = {
  category: 'pricing',
  title: 'Годовая скидка',
  what: 'Конкурент продаёт годовой тариф дешевле.',
  why: 'Годовая предоплата снижает отток.',
  how: 'Добавить годовой тариф со скидкой 20%.',
  effort: 2,
  impact: 3,
  confidence: 'high',
};

const raw = {
  summary: 'Конкурент продаёт AI-агентов клиникам и отелям, делая ставку на годовые тарифы.',
  positioning: {
    audience: 'Клиники и отели',
    theirEdge: 'Годовые тарифы и понятная упаковка',
    ourAngle: 'Быстрый запуск и детерминированный AEO-балл',
  },
  takeaways: [
    {
      ...baseTakeaway,
      evidence: {
        quote: 'Тариф Pro стоит 99 долларов в месяц',
        url: 'https://competitor.ge/pricing',
      },
    },
    {
      ...baseTakeaway,
      title: 'Выдуманная фича',
      evidence: {
        quote: 'Этой цитаты нет ни на одной прочитанной странице',
        url: 'https://competitor.ge/pricing',
      },
    },
    {
      category: 'content',
      title: 'Кейсы клиентов',
      what: 'Конкурент показывает кейсы.',
      why: 'Кейсы снимают возражения.',
      how: 'Собрать 3 кейса с цифрами.',
      evidence: {
        quote: 'Мы продаём AI-агентов для клиник и отелей',
        url: 'https://competitor.ge/pricing',
      },
      effort: 1,
      impact: 1,
      confidence: 'medium',
    },
  ],
  doNotCopy: [{ what: 'Фирменный стиль', why: 'Чужой бренд' }],
  limitations: ['Не проверяли закрытые страницы'],
};

let normalized: NormalizeReportResult | null = null;
try {
  normalized = normalizeCompetitorReport(raw, {
    origin: 'competitor.ge',
    lang: 'ru',
    pages,
  });
} catch (error) {
  check('валидатор: отчёт собран', false, error instanceof Error ? error.message : String(error));
}

if (normalized) {
  check(
    'валидатор: выдуманная цитата удалена',
    normalized.report.takeaways.length === 2 && normalized.dropped === 1,
    `kept ${normalized.report.takeaways.length}, dropped ${normalized.dropped}`,
  );
  check(
    'валидатор: высокий impact идёт первым',
    normalized.report.takeaways[0]?.title === 'Годовая скидка',
  );
  check(
    'валидатор: цитата перепривязана к реальной странице',
    normalized.report.takeaways.some(
      (item) =>
        item.title === 'Кейсы клиентов' &&
        item.evidence.url === 'https://competitor.ge/',
    ),
    normalized.report.takeaways.map((item) => item.evidence.url).join(', '),
  );
  check(
    'валидатор: id присвоены после сортировки',
    normalized.report.takeaways[0]?.id === 't1' && normalized.report.takeaways[1]?.id === 't2',
  );
  check('валидатор: счётчики по категориям', normalized.report.counts.pricing === 1);
  check('валидатор: ограничения сохранены', normalized.report.limitations.length >= 2);
  check(
    'валидатор: «не копировать» сохранено',
    normalized.report.doNotCopy.length === 1 &&
      normalized.report.doNotCopy[0].what === 'Фирменный стиль',
  );
}

let invalidCode = '';
try {
  normalizeCompetitorReport(
    {
      summary: 'Сводка',
      takeaways: [
        {
          ...baseTakeaway,
          evidence: {
            quote: 'Цитата, которой нет в тексте страниц вообще',
            url: 'https://competitor.ge/pricing',
          },
        },
      ],
    },
    { origin: 'competitor.ge', lang: 'ru', pages },
  );
} catch (error) {
  invalidCode = error instanceof CompetitorRunError ? error.code : 'wrong-error';
}
check('валидатор: пустой отчёт — invalid_report', invalidCode === 'invalid_report', invalidCode);

/* ------------------------------ захват прогона ------------------------------ */

const now = new Date('2026-11-10T12:00:00Z');
check(
  'claim: pending без старта забирается',
  isCompetitorRunClaimable(
    { status: 'pending', attempts: 0, startedAt: null },
    now,
    2,
  ),
);
check(
  'claim: живой running не забирается',
  !isCompetitorRunClaimable(
    { status: 'running', attempts: 1, startedAt: '2026-11-10T11:59:00Z' },
    now,
    2,
  ),
);
check(
  'claim: протухший running забирается',
  isCompetitorRunClaimable(
    { status: 'running', attempts: 1, startedAt: '2026-11-10T11:49:00Z' },
    now,
    2,
  ),
);
check(
  'claim: попытки исчерпаны',
  !isCompetitorRunClaimable(
    { status: 'pending', attempts: 2, startedAt: null },
    now,
    2,
  ),
);
check(
  'claim: backoff после ошибки',
  !isCompetitorRunClaimable(
    { status: 'pending', attempts: 1, startedAt: '2026-11-10T11:59:50Z' },
    now,
    2,
  ),
);
check(
  'claim: backoff истёк',
  isCompetitorRunClaimable(
    { status: 'pending', attempts: 1, startedAt: '2026-11-10T11:59:00Z' },
    now,
    2,
  ),
);

/* ------------------------------ статическая проводка ------------------------ */

const dashboard = read('components/admin/admin-dashboard.tsx');
const gate = read('components/admin/admin-gate.tsx');
const panel = read('components/admin/competitors-panel.tsx');
const reportView = read('components/admin/competitors/competitor-report-view.tsx');
const modal = read('components/admin/competitors/competitor-add-modal.tsx');
const client = read('lib/admin/client.ts');
const pkg = read('package.json');
const migration = read('supabase/migrations/114_competitors.sql');

const tabsStart = dashboard.indexOf('const TABS: TabDefinition[] = [');
const tabsBlock = dashboard.slice(tabsStart, dashboard.indexOf('];', tabsStart));

check('вкладка объявлена в AdminTabId', dashboard.includes("| 'competitors'"));
check('вкладка есть в TABS с иконкой Radar', tabsBlock.includes("{ id: 'competitors', icon: Radar }"));
check(
  'порядок: backlog → competitors → blog',
  tabsBlock.indexOf("id: 'backlog'") < tabsBlock.indexOf("id: 'competitors'") &&
    tabsBlock.indexOf("id: 'competitors'") < tabsBlock.indexOf("id: 'blog'"),
);
check('tabPath ведёт на /admin/competitors/', dashboard.includes("if (tab === 'competitors') return '/admin/competitors/';"));
check('TAB_FROM_PATH знает маршрут', dashboard.includes("'/admin/competitors': 'competitors'"));
check('подстраницы подсвечивают вкладку', dashboard.includes("path.startsWith('/admin/competitors')"));
check('панель вставлена в tabpanel', dashboard.includes('id="admin-panel-competitors"') && dashboard.includes('<CompetitorsPanel active={activeTab === \'competitors\'} />'));
check('AdminGate возвращает на конкурентов', gate.includes("/admin/competitors"));

check('панель грузится через клиентский слой', panel.includes('fetchAdminCompetitors'));
check('панель имеет labelled region', panel.includes('aria-labelledby="admin-heading-competitors"'));
check('отчёт тянется отдельным запросом', reportView.includes('fetchAdminCompetitorReport'));
check('модалка проверяет URL политикой', modal.includes('assertPublicHttpUrl'));
check('клиент знает добавление и запуск', client.includes('addAdminCompetitor') && client.includes('runAdminCompetitor'));

const ru = adminMessages('ru');
const en = adminMessages('en');
check(
  'i18n: вкладка есть в двух языках',
  Boolean(ru.shell.tabs.competitors?.label && en.shell.tabs.competitors?.label),
  `${ru.shell.tabs.competitors?.label}/${en.shell.tabs.competitors?.label}`,
);
check(
  'i18n: секция competitors заполнена в двух языках',
  Boolean(ru.competitors.heading && en.competitors.heading && ru.competitors.report.copy && en.competitors.report.copy),
);
check(
  'i18n: кнопки не длиннее двух слов',
  [ru.competitors.add, ru.competitors.cancel, en.competitors.add, en.competitors.cancel].every(
    (label) => label.trim().split(/\s+/).length <= 2,
  ),
);

check('тест добавлен в npm test', pkg.includes('tests/competitors.test.mts'));
check(
  'миграция создаёт обе таблицы',
  migration.includes('create table if not exists public.competitors') &&
    migration.includes('create table if not exists public.competitor_reports'),
);
check('миграция включает RLS', migration.includes('enable row level security'));
check('миграция пишет журнал', migration.includes("values ('114'"));
check(
  'UI без raw hex и dark:',
  ![panel, reportView, modal].some((source) => /#[0-9a-f]{3,8}\b/i.test(source) || source.includes('dark:')),
);
check(
  'UI использует ThinkingOrb',
  read('components/admin/competitors/status-pill.tsx').includes('ThinkingOrb') &&
    modal.includes('ThinkingOrb'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
