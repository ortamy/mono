// Воронка и SEO: канон на Render, цены из пакетов, форма на /contact, 152-ФЗ, цели Метрики.
import { readFileSync } from 'node:fs';
import { contactFormSchema } from '../lib/validation.ts';
import { AGENT_PACKAGES } from '../data/agent-packages.ts';
import { markdownToHtml, ARTICLE_MARKDOWN_STYLES, tableOfContents } from '../lib/markdown.ts';
import { getPostBySlug } from '../lib/blog.ts';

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
  'default host in site.ts is Render',
  siteSrc.includes('https://mono-79im.onrender.com'),
);
check('site.ts exports CANONICAL_HOST', siteSrc.includes('CANONICAL_HOST'));
check('site.ts exports canonicalPageUrl', siteSrc.includes('canonicalPageUrl'));

check('buildMetadata uses canonicalPageUrl', metaSrc.includes('canonicalPageUrl'));
check('robots points at the canonical host', robotsSrc.includes('CANONICAL_HOST'));
check(
  'robots disallows internal routes',
  robotsSrc.includes("'/agentos'") && robotsSrc.includes("'/api/'") && robotsSrc.includes("'/docs'"),
);
check('sitemap excludes internal docs', !sitemapSrc.includes("'/docs'"));
check(
  'proxy permanently redirects the old docs address',
  proxySrc.includes('isDocsPath(pathname)') &&
    proxySrc.includes("adminRedirectUrl(request, '/admin/docs/'") &&
    proxySrc.includes('NextResponse.redirect(url, 301)'),
);
check(
  'the docs redirect runs before the RSC bypass',
  proxySrc.indexOf('if (isDocsPath(pathname))') >= 0 &&
    proxySrc.indexOf('if (isDocsPath(pathname))') < proxySrc.indexOf("has('_rsc')"),
);
check('next config marks docs noindex', configSrc.includes("source: '/docs/:path*'"));
check('sitemap emits canonical URLs', sitemapSrc.includes('canonicalPageUrl') || sitemapSrc.includes('CANONICAL_HOST'));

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
  'site.json points at Render',
  siteJson.meta.site_url === 'https://mono-79im.onrender.com',
  String(siteJson.meta.site_url),
);
check(
  '.env.example default is Render',
  envExample.includes('NEXT_PUBLIC_SITE_URL=https://mono-79im.onrender.com'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
