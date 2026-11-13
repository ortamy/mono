// Воронка и SEO: канон на Render, цены из пакетов, форма на /contact, 152-ФЗ, цели Метрики.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contactFormSchema } from '../lib/validation.ts';
import { AGENT_PACKAGES } from '../data/agent-packages.ts';
import { markdownToHtml, ARTICLE_MARKDOWN_STYLES, tableOfContents } from '../lib/markdown.ts';
import { getPostBySlug } from '../lib/blog.ts';
import {
  getPublicDoc,
  getPublicDocDefinition,
  getPublicDocs,
  isPublicDocSlug,
  PUBLIC_DOC_CATEGORIES,
  PUBLIC_DOCS,
  PUBLIC_DOC_SLUGS,
  publicDocHref,
} from '../lib/public-docs.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const siteSrc = read('../lib/site.ts');
const metaSrc = read('../lib/meta.ts');
const robotsSrc = read('../app/robots.ts');
const sitemapSrc = read('../app/sitemap.ts');
const layoutSrc = read('../app/layout.tsx');
const ogSrc = read('../app/api/og/route.tsx');
const packagesSrc = read('../data/agent-packages.ts');
const contactPageSrc = read('../app/contact/page.tsx');
const contactFormSrc = read('../components/shop/contact-form.tsx');
const configSrc = read('../next.config.mjs');
const proxySrc = read('../proxy.ts');
const agentsSrc = read('../app/ai-agents/page.tsx');
const siteJson = JSON.parse(read('../data/site.json')) as { meta: { site_url: string } };
const envExample = read('../.env.example');
const redirectsSrc = read('../lib/agents-redirects.mjs');
const webFormSrc = read('../components/web/web-form.tsx');
const homeSrc = read('../app/page.tsx');
const aiSearchSrc = read('../app/ai-search/page.tsx');

check(
  'default host in site.ts is getmono.site',
  siteSrc.includes('https://getmono.site'),
);
check('site.ts exports CANONICAL_HOST', siteSrc.includes('CANONICAL_HOST'));
check('site.ts exports canonicalPageUrl', siteSrc.includes('canonicalPageUrl'));

check('buildMetadata uses canonicalPageUrl', metaSrc.includes('canonicalPageUrl'));
check('robots points at the canonical host', robotsSrc.includes('CANONICAL_HOST'));
// Публичная документация /docs индексируется: закрыта от обхода только админка
// (внутренняя документация команды живёт в /admin/docs).
check(
  'robots disallows /admin and /api but not public docs',
  robotsSrc.includes("'/admin'") &&
    robotsSrc.includes("'/api/'") &&
    !robotsSrc.includes("'/docs'"),
);
check(
  'sitemap lists the public docs index and every whitelisted doc',
  sitemapSrc.includes("canonicalPageUrl('/docs')") && sitemapSrc.includes('PUBLIC_DOC_SLUGS'),
);
// Старого 301 /docs → /admin/docs больше нет: публичный раздел доходит до
// приложения. Админ-вход с next=/docs ведёт на публичную страницу.
check(
  'proxy no longer redirects public docs to the admin panel',
  !proxySrc.includes("adminRedirectUrl(request, '/admin/docs/'") &&
    !proxySrc.includes('if (isDocsPath(pathname))'),
);
check(
  'admin login returns to the public docs address',
  proxySrc.includes("if (isDocsPath(path)) return '/docs/';"),
);
check('next config does not mark public docs noindex', !configSrc.includes("source: '/docs/:path*'"));
check('sitemap emits canonical URLs', sitemapSrc.includes('canonicalPageUrl') || sitemapSrc.includes('CANONICAL_HOST'));

/* ---------------------------- ПУБЛИЧНАЯ ДОКУМЕНТАЦИЯ ---------------------- */
// Публичный /docs собирается только из public-docs/ и только по whitelist
// lib/public-docs.ts. Проверяем, что залистан ровно опубликованный набор, что
// «забыл whitelist» ловится сразу и что в публичный контент не протёк
// внутренний контур (пути docs/, имена секретов, ключи).

const publicDocsRoot = join(process.cwd(), 'public-docs');
const publicDocFiles = readdirSync(publicDocsRoot).filter((file) => /\.md$/i.test(file));

const EXPECTED_PUBLIC_DOC_FILES = [
  'QUICKSTART.md',
  'OVERVIEW.md',
  'SCANNER.md',
  'AEO_GUIDE.md',
  'WEB3_TRUST_GUIDE.md',
  'B2A_GUIDE.md',
  'API_REFERENCE.md',
  'X402_GUIDE.md',
  'CONNECT_AGENTS.md',
  'PRICING.md',
  'PAYMENTS.md',
];

const publicFiles = PUBLIC_DOCS.map((doc) => doc.file);
check(
  'public docs whitelist lists all published files in category order',
  publicFiles.join(',') === EXPECTED_PUBLIC_DOC_FILES.join(','),
  publicFiles.join(' '),
);
check('public doc slugs are unique', new Set(PUBLIC_DOC_SLUGS).size === PUBLIC_DOC_SLUGS.length);
check(
  'public doc files are plain markdown basenames',
  PUBLIC_DOCS.every(
    (doc) =>
      doc.file.endsWith('.md') &&
      !doc.file.includes('/') &&
      !doc.file.includes('\\') &&
      !doc.file.includes('..'),
  ),
);
check(
  'public docs whitelist and folder match exactly',
  publicDocFiles.length === PUBLIC_DOCS.length &&
    publicDocFiles.every((file) => PUBLIC_DOCS.some((doc) => doc.file === file)),
  publicDocFiles.filter((file) => !PUBLIC_DOCS.some((doc) => doc.file === file)).join(' '),
);

check(
  'public docs have four categories in order',
  PUBLIC_DOC_CATEGORIES.map((category) => category.id).join(',') === 'start,agents,api,billing',
  PUBLIC_DOC_CATEGORIES.map((category) => category.id).join(','),
);
check(
  'every public doc belongs to a known category',
  PUBLIC_DOCS.every((doc) => PUBLIC_DOC_CATEGORIES.some((category) => category.id === doc.category)),
);
check(
  'every public category has at least one doc',
  PUBLIC_DOC_CATEGORIES.every((category) =>
    PUBLIC_DOCS.some((doc) => doc.category === category.id),
  ),
);
check(
  'every public doc has an icon',
  PUBLIC_DOCS.every((doc) => typeof doc.icon === 'string' && doc.icon.length > 0) &&
    PUBLIC_DOC_CATEGORIES.every(
      (category) => typeof category.icon === 'string' && category.icon.length > 0,
    ),
);
check(
  'quickstart is the first public doc',
  PUBLIC_DOCS[0]?.slug === 'quickstart' && PUBLIC_DOCS[0]?.file === 'QUICKSTART.md',
  PUBLIC_DOCS[0]?.slug,
);

const publicGroups = getPublicDocs();
const publicDocs = publicGroups.flatMap((group) => group.docs);
check(
  'getPublicDocs returns all published docs with html',
  publicDocs.length === PUBLIC_DOCS.length && publicDocs.every((doc) => doc.html.trim().length > 0),
  String(publicDocs.length),
);
check(
  'public docs are grouped into four categories',
  publicGroups.map((group) => group.id).join(',') === 'start,agents,api,billing',
  publicGroups.map((group) => group.id).join(','),
);
check(
  'getPublicDoc serves every whitelisted slug',
  PUBLIC_DOC_SLUGS.every((slug) => getPublicDoc(slug)?.slug === slug),
);
check(
  'getPublicDoc rejects non-whitelisted slugs',
  getPublicDoc('SECURITY_AUDIT.md') === null && getPublicDoc('01-product/BACKLOG.md') === null,
);
check(
  'getPublicDocDefinition serves metadata without reading the file',
  getPublicDocDefinition('quickstart')?.title === 'Быстрый старт' &&
    getPublicDocDefinition('missing') === null,
);
check('public doc href has a trailing slash', publicDocHref('aeo-guide') === '/docs/aeo-guide/');
check(
  'isPublicDocSlug rejects paths and non-whitelisted files',
  !['01-product/BACKLOG.md', '../.env', 'admin/SECRET.md', 'SECURITY_AUDIT.md'].some((value) =>
    isPublicDocSlug(value),
  ) && isPublicDocSlug('api-reference'),
);

const LEAK_STRINGS = [
  'api/admin',
  'ADMIN_PASSWORD',
  'ADMIN_LOGIN',
  'SUPABASE_SERVICE',
  'SERVICE_ROLE',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'X402_PAY_TO',
  'BEGIN PRIVATE KEY',
  '01-product/',
  '02-architecture/',
  'STRATEGIC_REPORT',
  'BACKLOG',
  'SECURITY_AUDIT',
  'mono-79im.onrender.com',
];
const LEAK_PATTERNS = [/sk_live_[A-Za-z0-9]{8,}/, /sk-or-v1-/, /0x[a-fA-F0-9]{40}/];
const leakedFiles = publicDocFiles.filter((file) => {
  const source = readFileSync(join(publicDocsRoot, file), 'utf8');
  return (
    LEAK_STRINGS.some((needle) => source.includes(needle)) ||
    LEAK_PATTERNS.some((pattern) => pattern.test(source))
  );
});
check(
  'public docs leak no internal paths, env names or keys',
  leakedFiles.length === 0,
  leakedFiles.join(' '),
);

const PUBLIC_DOC_UI_FILES = [
  'app/docs/page.tsx',
  'app/docs/[slug]/page.tsx',
  'components/docs/PublicDocsLayout.tsx',
  'components/docs/DocIcon.tsx',
];
/**
 * Внутренний сборщик (`lib/docs.ts`, читает docs/) публичному разделу запрещён.
 * `lib/docs-types.ts` — чистый модуль типов без fs, общий для обоих сайдбаров,
 * поэтому разрешён: регэксп требует кавычку сразу после `docs`, и `docs-types'`
 * под него не попадает.
 */
const internalCollectorRe = /\/lib\/docs(?:\.ts)?['"]/;
const publicDocsUiViolations = PUBLIC_DOC_UI_FILES.filter((file) => {
  const source = readFileSync(join(process.cwd(), file), 'utf8');
  return (
    internalCollectorRe.test(source) ||
    source.includes('AdminDashboard') ||
    source.includes('DocsReader') ||
    source.includes('Редактировать') ||
    source.includes('admin/')
  );
});
check(
  'public docs UI has no internal docs or admin coupling',
  publicDocsUiViolations.length === 0,
  publicDocsUiViolations.join(' '),
);

// UX хаба /docs: один H1, четыре категории, карточки с иконками, hover и
// связка «Читать также» на страницах документов.
const publicDocsHubSrc = read('../app/docs/page.tsx');
const publicDocsArticleSrc = read('../app/docs/[slug]/page.tsx');
const publicDocsLayoutSrc = read('../components/docs/PublicDocsLayout.tsx');
const publicDocsIconsSrc = read('../components/docs/DocIcon.tsx');
check(
  'public docs hub keeps a single H1 and no duplicate eyebrow',
  (publicDocsHubSrc.match(/<h1\b/g) ?? []).length === 1 &&
    !publicDocsHubSrc.includes('text-eyebrow uppercase text-agentos-subtle">Документация'),
);
check(
  'public docs hub uses the friendly intro copy',
  publicDocsHubSrc.includes(
    'Публичные API, AEO и B2A/x402. Руководства и справочники для клиентов и разработчиков.',
  ),
);
check(
  'public docs hub renders four category sections from the whitelist',
  publicDocsHubSrc.includes('PUBLIC_DOC_CATEGORIES.map') &&
    publicDocsHubSrc.includes('id={category.id}') &&
    publicDocsHubSrc.includes('aria-labelledby={`docs-${category.id}`}') &&
    PUBLIC_DOC_CATEGORIES.length === 4,
);
check(
  'public docs cards share one look, hover highlight and equal height',
  publicDocsHubSrc.includes('auto-rows-fr') &&
    publicDocsHubSrc.includes('h-full') &&
    publicDocsHubSrc.includes('bg-agentos-card') &&
    publicDocsHubSrc.includes('border-agentos-line') &&
    publicDocsHubSrc.includes('hover:border-agentos-graphite') &&
    publicDocsHubSrc.includes('hover:bg-agentos-soft/40') &&
    publicDocsHubSrc.includes('hover:shadow-lift'),
);
check(
  'public docs cards and categories use doc icons',
  publicDocsHubSrc.includes('<DocIcon') &&
    PUBLIC_DOCS.every((doc) => publicDocsIconsSrc.includes(doc.icon)) &&
    PUBLIC_DOC_CATEGORIES.every((category) => publicDocsIconsSrc.includes(category.icon)),
);
check(
  'public docs hub and article use the light nav helper',
  publicDocsHubSrc.includes('getPublicDocsNav') &&
    publicDocsArticleSrc.includes('getPublicDocsNav') &&
    !publicDocsHubSrc.includes('groups={getPublicDocs()}'),
);
check(
  'public docs article shows related docs from the same category',
  publicDocsArticleSrc.includes('getPublicDocDefinition') &&
    publicDocsArticleSrc.includes('Читать также') &&
    publicDocsArticleSrc.includes('item.category === definition.category'),
);
check(
  'public docs article builds a page table of contents',
  publicDocsArticleSrc.includes('tableOfContents(doc.html)') &&
    publicDocsArticleSrc.includes('toc={toc}') &&
    publicDocsArticleSrc.includes('[&_h2]:scroll-mt-24'),
);
check(
  'public docs index hides the breadcrumb duplicate',
  publicDocsLayoutSrc.includes('{activeDoc ? (') &&
    !publicDocsLayoutSrc.includes("aria-current={activeDoc ? undefined : 'page'}"),
);

check('packages export AGENT_PRICE_RANGE', packagesSrc.includes('export const AGENT_PRICE_RANGE'));
const ru = AGENT_PACKAGES.ru;
const low = ru.find((p) => p.id === 'pilot')?.price;
const high = ru.find((p) => p.id === 'enterprise')?.price;
check('pilot is the low offer', low === 'от $600', String(low));
check('enterprise is the high offer', high === 'от $4,000', String(high));

check('JSON-LD uses AGENT_PRICE_RANGE', layoutSrc.includes('AGENT_PRICE_RANGE'));
check('JSON-LD no longer hardcodes 15000/150000', !layoutSrc.includes("lowPrice: '15000'") && !layoutSrc.includes("highPrice: '150000'"));
// OG-карточка — тёмная карточка маркетплейса, а не белый лист с ценами
// пакетов: превью в Telegram/WhatsApp продаёт каталог агентов и проверку
// видимости в ChatGPT, а не «Пилот от 50 000 ₽».
check(
  'OG image sells the agent catalog',
  ogSrc.includes('Каталог') && ogSrc.includes('AI-агентов'),
);
check(
  'OG image subtitle offers a specialist or a ChatGPT visibility check',
  ogSrc.includes('Наймите специалиста или проверьте видимость в ChatGPT'),
);
check('OG image keeps the mono. wordmark', ogSrc.includes('mono.'));
check(
  'OG image has the neon accent',
  ogSrc.includes('#8B5CF6') && ogSrc.includes('#22D3EE'),
);
check(
  'OG image is a dark card',
  ogSrc.includes("const BG = '#0A0A0A'") && ogSrc.includes('background: BG'),
);
check('OG image is 1200x630', ogSrc.includes('width: 1200, height: 630'));
check(
  'OG image no longer prices the studio packages',
  !ogSrc.includes('AGENT_PRICE_RANGE') &&
    !ogSrc.includes('Пилот') &&
    !ogSrc.includes('50 000') &&
    !ogSrc.includes('Диагностика 15 000') &&
    !ogSrc.includes('пилот 60 000'),
);

// Кэш мессенджеров: адрес картинки содержит версию, иначе Telegram продолжает
// показывать старое превью по прежнему URL после редизайна.
check(
  'OG image URL is versioned to bust social caches',
  metaSrc.includes('OG_IMAGE_VERSION') &&
    metaSrc.includes('v=${OG_IMAGE_VERSION}') &&
    metaSrc.includes('const image = ogImageUrl()'),
);
check(
  'root layout declares og:title, og:description and og:url',
  layoutSrc.includes('title: SITE_TITLE_DEFAULT') &&
    layoutSrc.includes('url: canonicalPageUrl') &&
    layoutSrc.includes('ogImageUrl()'),
);
check(
  'home social preview sells the marketplace',
  homeSrc.includes("ogTitle: 'Маркетплейс AI-агентов | mono.'") &&
    homeSrc.includes('Наймите команду AI-агентов для бизнеса'),
);
check(
  'ai-search social preview asks the ChatGPT question',
  aiSearchSrc.includes("ogTitle: 'Узнайте, рекомендует ли ChatGPT ваш бизнес'") &&
    aiSearchSrc.includes("ogDescription: 'Бесплатная проверка видимости сайта в нейросетях за 10 секунд'"),
);

check('contact page renders ContactForm', contactPageSrc.includes('ContactForm'));
check('contact page has metadata', contactPageSrc.includes('buildMetadata'));

const withoutConsent = contactFormSchema.safeParse({
  name: 'Иван',
  contact: '@ivan',
  task: 'Нужен лендинг',
});
check('contact schema rejects missing 152-FZ consent', withoutConsent.success === false);

const withConsent = contactFormSchema.safeParse({
  name: 'Иван',
  contact: '@ivan',
  task: 'Нужен лендинг',
  consent: 'true',
});
check('contact schema accepts consent', withConsent.success === true, withConsent.success ? '' : JSON.stringify(withConsent.error?.issues));

check('home form has 152-FZ checkbox', contactFormSrc.includes('type="checkbox"') || contactFormSrc.includes("type='checkbox'"));
check('home form links to /privacy', contactFormSrc.includes('/privacy'));
check('home form tracks Metrika lead_submit', contactFormSrc.includes('trackGoal') && contactFormSrc.includes('GOALS.leadSubmit'));
check(
  'home form does not send 152-FZ consent to design-lead',
  !/JSON\.stringify\(\s*parsed\.data\s*\)/.test(contactFormSrc) &&
    contactFormSrc.includes('name: parsed.data.name') &&
    contactFormSrc.includes('contact: parsed.data.contact'),
);
check('web form tracks Metrika lead_submit', webFormSrc.includes('trackGoal') && webFormSrc.includes('GOALS.leadSubmit'));

check(
  'next.config does not import redirects at top level',
  !/^(?:import\s+\{?\s*agentsRedirects).*/m.test(configSrc.split('const nextConfig')[0]),
);
check(
  'next.config lazy-imports redirects inside redirects()',
  /async redirects\(\)[\s\S]*import\(\s*['\"]\.\/lib\/agents-redirects\.mjs['\"]\s*\)/.test(configSrc),
);
check(
  'removed directions 301 to the home page',
  ['/wbdesign', '/mono', '/brand', '/e-commerce'].every((path) => redirectsSrc.includes(`'${path}'`)) &&
    redirectsSrc.includes("moved('/wbdesign', '/')") &&
    redirectsSrc.includes("moved('/mono', '/')") &&
    redirectsSrc.includes("moved('/brand', '/')") &&
    redirectsSrc.includes("moved('/e-commerce', '/')"),
);

check(
  'agents CTA is not a free chatbot audit',
  !agentsSrc.includes('Бесплатный разбор вашего чат-бота'),
);
check(
  'home pricing does not sell the free UX audit for 15 000',
  (() => {
    const site = JSON.parse(read('../data/site.json')) as {
      pricing: { plans: { name: string; price: string }[] };
    };
    const audit = site.pricing.plans.find((p) => /аудит/i.test(p.name));
    return Boolean(audit && /бесплатн/i.test(audit.price) && !audit.price.includes('15 000'));
  })(),
);
check(
  'design page does not sell the free UX audit for 15 000',
  (() => {
    const designSrc = read('../app/design/page.tsx');
    return !designSrc.includes('\u20BD') && /price:\s*['\"]Бесплатно['\"]/.test(designSrc);
  })(),
);

check(
  'contact form sends source to design-lead',
  /source(?::\s*source)?,/.test(contactFormSrc) && contactFormSrc.includes('JSON.stringify({'),
);
check(
  'design-lead schema accepts source',
  read('../app/api/design-lead/route.ts').includes("source:"),
);

check('nav includes Blog', read('../lib/header-nav.ts').includes("label: 'Блог'"));
// Блог живёт в shell-компонентах BlogIndex/BlogArticle: страница отдаёт им
// контент, а общую шапку рендерит shell. Проверяем цепочку, а не верхний файл.
check(
  'blog index uses SiteHeader',
  read('../app/blog/page.tsx').includes('BlogIndex') &&
    read('../components/blog/blog-index.tsx').includes('<SiteHeader'),
);
check(
  'blog post uses SiteHeader',
  read('../app/blog/[slug]/page.tsx').includes('BlogArticle') &&
    read('../components/blog/blog-article.tsx').includes('<SiteHeader'),
);
check(
  'blog post uses markdownToHtml',
  read('../components/blog/blog-article.tsx').includes('markdownToHtml'),
);
check(
  'blog post does not import next-mdx-remote',
  !read('../app/blog/[slug]/page.tsx').includes('next-mdx-remote') &&
    !read('../components/blog/blog-article.tsx').includes('next-mdx-remote'),
);
check(
  'markdown skips the first h1 so the page title is not duplicated',
  !markdownToHtml('# Title\n\n## Section\n\nParagraph.').includes('Title') &&
    markdownToHtml('# Title\n\n## Section\n\nParagraph.').includes('Section'),
);
check(
  'markdown renders GFM tables and links',
  markdownToHtml('| A | B |\n|---|---|\n| 1 | 2 |\n\n[аудит](/audit)').includes('<table') &&
    markdownToHtml('| A | B |\n|---|---|\n| 1 | 2 |\n\n[аудит](/audit)').includes('href="/audit"'),
);
check(
  'markdown escapes raw HTML',
  !markdownToHtml('<script>alert(1)</script>').includes('<script>'),
);
// getPostBySlug с миграции блога на Supabase асинхронный: без await в тест
// попадал Promise, и markdownToHtml падал на undefined content.
const realBlogPost = await getPostBySlug('how-much-does-website-cost-tbilisi', 'ru');
check(
  'real blog post renders table and audit CTA',
  (() => {
    if (!realBlogPost) return false;
    const html = markdownToHtml(realBlogPost.content);
    return html.includes('<table') && html.includes('href="/audit"') && html.includes('Три сегмента рынка');
  })(),
);
// Статья рендерится своим набором классов: роль text-article, якоря заголовков и
// оглавление. Дефолтные стили (docs, обучение, админка) при этом не меняются.
const proseHtml = markdownToHtml('## Итог\n\nАбзац.', ARTICLE_MARKDOWN_STYLES);
check(
  'blog prose uses the article role and heading anchors',
  proseHtml.includes('text-h2') &&
    proseHtml.includes('id="itog"') &&
    !markdownToHtml('## Итог').includes('scroll-mt-24'),
);
check(
  'blog toc repeats h2 anchors of the rendered html',
  (() => {
    const toc = tableOfContents(proseHtml);
    return toc.length === 1 && toc[0].id === 'itog' && toc[0].text === 'Итог';
  })(),
);
check(
  'pipeline inherits agents chrome, not a second header',
  !read('../app/ai-agents/pipeline/page.tsx').includes('SiteHeader') &&
    read('../app/ai-agents/layout.tsx').includes('DesignShell'),
);
check(
  'sitemap lists /blog and /ai-agents/pipeline',
  sitemapSrc.includes("canonicalPageUrl('/blog')") && sitemapSrc.includes("canonicalPageUrl('/ai-agents/pipeline')"),
);
// После разделения бренда и продукта /concierge — полноценный вход, а не якорь
// на главной: без записи в карте он выпал бы из индекса.
check(
  'sitemap lists the product landing /concierge',
  sitemapSrc.includes("ru: '/concierge'") && sitemapSrc.includes("en: '/en/concierge'"),
);
check(
  'agents page links to pipeline',
  agentsSrc.includes('/ai-agents/pipeline'),
);


check(
  'site.json points at getmono.site',
  siteJson.meta.site_url === 'https://getmono.site',
  String(siteJson.meta.site_url),
);
check(
  '.env.example default is getmono.site',
  envExample.includes('NEXT_PUBLIC_SITE_URL=https://getmono.site'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
