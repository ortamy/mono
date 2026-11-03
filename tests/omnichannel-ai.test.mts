// «Омниканальный ИИ» (Omnichannel AI): лендинг /mid-market/customer-ai-team.
//
// Контракт, который этот тест держит:
//  - заголовок и подзаголовок hero совпадают с брифом (RU и EN);
//  - структура страницы: 3 проблемы, 3 шага, 2 тарифа;
//  - цены пилота и внедрения — $5,000 и от $15,000, как в каноне Agent OS;
//  - мокап показывает один inbox для WhatsApp, Telegram и сайта, ИИ отвечает
//    за секунды, а уведомление передаёт лид в CRM;
//  - страница вышла из реестра заглушек (он теперь пуст), индексируется и
//    попала в sitemap;
//  - в меню стоит «Бета» / "Beta", а не «Скоро» / "Coming soon";
//  - ни в компоненте, ни в словаре нет HEX-цветов (docs/ui/RULES.md §2).
import { existsSync, readFileSync } from 'node:fs';
import { OMNICHANNEL_COPY, omnichannelCopy } from '../components/mid-market/omnichannel-copy.ts';
import { DEV_PAGES } from '../lib/dev-pages.ts';
import { navGroups } from '../lib/header-nav.ts';
import { sectionMeta } from '../lib/sections.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const CYRILLIC = /[\u0400-\u04FF]/;
const HEX = /#[0-9a-fA-F]{3,8}\b/;

const ru = OMNICHANNEL_COPY.ru;
const en = OMNICHANNEL_COPY.en;

/* ------------------------------ словарь и оффер --------------------------- */

check(
  'dictionary lookup returns each language',
  omnichannelCopy('ru') === ru && omnichannelCopy('en') === en,
);
check(
  'RU hero promise is exact',
  `${ru.hero.titleLead} ${ru.hero.titleRest}` === 'Перестаньте терять клиентов в переписках.',
  `${ru.hero.titleLead} ${ru.hero.titleRest}`,
);
check(
  'EN hero promise is exact',
  `${en.hero.titleLead} ${en.hero.titleRest}` === 'Stop losing customers in chats.',
  `${en.hero.titleLead} ${en.hero.titleRest}`,
);
check(
  'RU subhead matches the brief',
  ru.hero.subtext ===
    'Омниканальный ИИ объединяет WhatsApp, Telegram и ваш сайт в единую систему. Отвечает за 3 секунды 24/7, квалифицирует лиды и передаёт менеджерам только готовые к покупке заявки.',
);
check(
  'EN subhead is translated, not copied',
  en.hero.subtext.startsWith('Omnichannel AI unites WhatsApp, Telegram and your website') &&
    !CYRILLIC.test(en.hero.subtext),
);
check(
  'hero badge names the product in both languages',
  ru.hero.badge === 'Омниканальный ИИ' && en.hero.badge === 'Omnichannel AI',
);

check(
  'problem section has three cards in both languages',
  ru.problem.cards.length === 3 && en.problem.cards.length === 3,
);
check(
  'RU problem cards land the brief',
  ru.problem.cards.map((card) => card.title).join('|') ===
    'Медленные ответы|Разрозненные каналы|Высокая стоимость поддержки',
  ru.problem.cards.map((card) => card.title).join('|'),
);
check(
  'EN problem cards are translated',
  en.problem.cards.map((card) => card.title).join('|') ===
    'Slow replies|Scattered channels|High support cost',
  en.problem.cards.map((card) => card.title).join('|'),
);
check(
  'problem cards carry the support-cost pain of the brief',
  ru.problem.cards[2].text.includes('десять операторов вместо двух') &&
    ru.problem.cards[2].metric.includes('2 оператора вместо 10'),
);

check(
  'solution section has three steps in both languages',
  ru.solution.steps.length === 3 && en.solution.steps.length === 3,
);
check(
  'RU solution steps keep the brief order',
  ru.solution.steps.map((step) => step.title).join('|') === 'Подключение|Обучение|Передача',
  ru.solution.steps.map((step) => step.title).join('|'),
);
check(
  'EN solution steps are translated',
  en.solution.steps.map((step) => step.title).join('|') === 'Connect|Train|Hand off',
  en.solution.steps.map((step) => step.title).join('|'),
);
check(
  'solution steps name all three channels, the knowledge base and the handoff',
  ru.solution.steps[0].text.includes('WhatsApp') &&
    ru.solution.steps[0].text.includes('Telegram') &&
    ru.solution.steps[0].text.includes('сайте') &&
    ru.solution.steps[1].text.includes('базе знаний') &&
    ru.solution.steps[2].text.includes('CRM'),
);

/* ---------------------------------- цены ---------------------------------- */

check(
  'pricing keeps the pilot and implementation prices',
  ru.pricing.plans.map((plan) => plan.price).join('|') === '$5,000|от $15,000' &&
    en.pricing.plans.map((plan) => plan.price).join('|') === '$5,000|from $15,000',
  `${ru.pricing.plans.map((plan) => plan.price).join('|')} / ${en.pricing.plans.map((plan) => plan.price).join('|')}`,
);
check(
  'pricing copy names both prices in both languages',
  `${ru.pricing.title} ${ru.pricing.lead}`.includes('$5,000') &&
    `${ru.pricing.title} ${ru.pricing.lead}`.includes('$15,000') &&
    `${en.pricing.title} ${en.pricing.lead}`.includes('$5,000') &&
    `${en.pricing.title} ${en.pricing.lead}`.includes('$15,000'),
);
check(
  'the pilot is the featured purchase',
  ru.pricing.plans[0].featured === true &&
    en.pricing.plans[0].featured === true &&
    ru.pricing.plans.filter((plan) => plan.featured).length === 1,
);
check(
  'the pilot is one month and one channel',
  ru.pricing.plans[0].text.startsWith('1 месяц, 1 канал') &&
    en.pricing.plans[0].text.startsWith('1 month, 1 channel') &&
    ru.hero.note.includes('1 месяц, 1 канал'),
);
check(
  'pilots match the Agent OS price canon (data/offers.ts)',
  ru.pricing.plans[0].price === '$5,000' &&
    en.pricing.plans[0].price === '$5,000' &&
    ru.pricing.plans[1].price.startsWith('от ') &&
    en.pricing.plans[1].price.startsWith('from '),
);
check(
  'full implementation sells every channel',
  ru.pricing.plans[1].features.some((feature) => feature.includes('WhatsApp')) &&
    ru.pricing.plans[1].features.some((feature) => feature.includes('Telegram')) &&
    en.pricing.plans[1].features.some((feature) => feature.includes('WhatsApp')),
);

/* ------------------------- CTA и иллюстративный мокап --------------------- */

check(
  'CTA labels fit the two-word interface rule',
  [
    ru.hero.cta.label,
    en.hero.cta.label,
    ...ru.pricing.plans.map((plan) => plan.cta.label),
    ...en.pricing.plans.map((plan) => plan.cta.label),
    ru.finalCta.cta.label,
    en.finalCta.cta.label,
  ].every((label) => words(label) <= 2),
);
check(
  'the pilot CTA is the hero CTA',
  ru.hero.cta.label === 'Запустить пилот' && en.hero.cta.label === 'Start pilot',
);
check(
  'mockup inbox shows all three channels',
  ru.visual.channels.map((channel) => channel.name).join('|') === 'WhatsApp|Telegram|Сайт' &&
    en.visual.channels.map((channel) => channel.name).join('|') === 'WhatsApp|Telegram|Website',
  `${ru.visual.channels.map((channel) => channel.name).join('|')} / ${en.visual.channels.map((channel) => channel.name).join('|')}`,
);
check(
  'mockup conversation mixes incoming channels and AI replies',
  ru.visual.messages.some((message) => message.from === 'client' && message.channel === 'WhatsApp') &&
    ru.visual.messages.some((message) => message.from === 'client' && message.channel === 'Telegram') &&
    ru.visual.messages.filter((message) => message.from === 'ai').length === 2,
);
check(
  'every AI reply states its speed, client messages do not',
  ru.visual.messages.every((message) => (message.from === 'ai' ? Boolean(message.speed) : !message.speed)) &&
    en.visual.messages.every((message) => (message.from === 'ai' ? Boolean(message.speed) : !message.speed)),
);
check(
  'mockup toast is the CRM handoff notification',
  ru.visual.toast.title === 'Новый лид квалифицирован и передан в CRM' &&
    en.visual.toast.title === 'New lead qualified and handed to the CRM',
  ru.visual.toast.title,
);
check(
  'mockup names CRM and Telegram, not a third-party brand the offer does not list',
  JSON.stringify([ru.visual, en.visual]).includes('CRM') &&
    !JSON.stringify([ru.visual, en.visual]).includes('HubSpot') &&
    !JSON.stringify([ru.visual, en.visual]).includes('Bitrix'),
);
check(
  'mockup is labelled as an illustration, not client telemetry',
  ru.visual.caption.includes('Иллюстрация') && en.visual.caption.includes('illustration'),
);

/* --------------------- реестр заглушек, страницы и меню ------------------- */

check(
  'Omnichannel AI is out of the in-development registry',
  !DEV_PAGES.some((page) => (page.id as string) === 'customer-ai-team') &&
    !DEV_PAGES.some(
      (page) =>
        page.ru.path === '/mid-market/customer-ai-team' || page.en.path === '/en/mid-market/customer-ai-team',
    ),
);
check('the in-development registry is empty', DEV_PAGES.length === 0, String(DEV_PAGES.length));

const PAGES: Array<{ file: string; lang: 'ru' | 'en'; path: string }> = [
  { file: 'app/mid-market/customer-ai-team/page.tsx', lang: 'ru', path: '/mid-market/customer-ai-team' },
  { file: 'app/en/mid-market/customer-ai-team/page.tsx', lang: 'en', path: '/en/mid-market/customer-ai-team' },
];
for (const { file, lang, path } of PAGES) {
  check(`${file} exists`, exists(file));
  const src = exists(file) ? read(file) : '';
  check(`${file} renders the new landing`, src.includes('OmnichannelLanding'));
  check(`${file} keeps the shared header and footer`, src.includes('<SiteHeader') && src.includes('SiteFooter'));
  check(`${file} passes its language down`, src.includes(`lang="${lang}"`));
  check(`${file} uses buildMetadata with ru/en hreflang`, /buildMetadata\s*\(/.test(src) &&
    /languages\s*:\s*\{[^}]*\bru\s*:/.test(src) &&
    /languages\s*:\s*\{[^}]*\ben\s*:/.test(src));
  check(`${file} declares the right canonical path`, src.includes(`path: '${path}'`), path);
  check(
    `${file} no longer imports the placeholder`,
    !/from ['"]@\/components\/in-development['"]/.test(src) && !src.includes('devPage('),
  );
  // Главная регрессия этого перехода: страница стала публичной, но осталась
  // noindex. Тест реестра перестаёт её проверять, как только запись удалена.
  check(`${file} is indexable, not a noindex placeholder`, !src.includes('index: false'));
}

const sitemapSrc = read('app/sitemap.ts');
check(
  'sitemap lists the landing as a RU ↔ EN pair',
  sitemapSrc.includes("ru: '/mid-market/customer-ai-team'") &&
    sitemapSrc.includes("en: '/en/mid-market/customer-ai-team'"),
);

const ruGroups = navGroups('ru');
const enGroups = navGroups('en');
check(
  'RU menu keeps the label and shows the new Beta status',
  ruGroups[1].links.some(
    (link) => link.href === '/mid-market/customer-ai-team' && link.label === 'Омниканальный ИИ' && link.badge === 'Бета',
  ),
  String(ruGroups[1].links.find((link) => link.href === '/mid-market/customer-ai-team')?.badge),
);
check(
  'EN menu keeps the label and shows the new Beta status',
  enGroups[1].links.some(
    (link) => link.href === '/en/mid-market/customer-ai-team' && link.label === 'Omnichannel AI' && link.badge === 'Beta',
  ),
  String(enGroups[1].links.find((link) => link.href === '/en/mid-market/customer-ai-team')?.badge),
);
check(
  'the page keeps the mid-market section in the logo',
  sectionMeta('/mid-market/customer-ai-team').label === 'mid-market' &&
    sectionMeta('/en/mid-market/customer-ai-team').label === 'mid-market' &&
    sectionMeta('/mid-market/customer-ai-team').tone === 'light',
);
check('the EN twin mirrors the RU path', PAGES[1].path === `/en${PAGES[0].path}`);

/* --------------------------- вёрстка и токены ----------------------------- */

const landingSrc = read('components/mid-market/omnichannel-landing.tsx');
check(
  'the mockup is one labelled dark-scope image',
  landingSrc.includes('role="img"') &&
    landingSrc.includes('aria-label={visual.sr}') &&
    landingSrc.includes('data-theme="dark"') &&
    landingSrc.includes('agentos-dark-scope') &&
    landingSrc.includes('agent-os-mockup'),
);
check(
  'the landing ships no HEX colours',
  !HEX.test(landingSrc) && !HEX.test(read('components/mid-market/omnichannel-copy.ts')),
);
check(
  'the landing stays a server component',
  !landingSrc.includes('use client') && !landingSrc.includes('useState') && !landingSrc.includes('useEffect'),
);
check(
  'the landing keeps the layout contract of the mid-market sibling',
  landingSrc.includes('SectionHeading') &&
    landingSrc.includes('PRIMARY_CTA') &&
    landingSrc.includes('gap-px') &&
    landingSrc.includes('border-b border-agentos-line'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
