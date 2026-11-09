// Шапка сайта: единая реализация, логотип → «/», CTA без битых якорей,
// контекстные ссылки разделов существуют на своих страницах.
//
// Эти проверки — стражи от регрессий, которые уже случались:
//  - /developer называл себя «/ web» и получал светлую шапку на тёмной странице;
//  - /demo и /developer вели кнопку на #contact, которого на странице нет;
//  - /stack показывал якоря агентов (#chatbot, #work…), которых там нет;
//  - логотип в портфолио вёл на /design, а не на главную с консьержем.
import { existsSync, readFileSync } from 'node:fs';
import { DEV_PAGES } from '../lib/dev-pages.ts';
import { sectionMeta, normalizePath, SECTION_ROUTES } from '../lib/sections.ts';
import { barNav, ctaFor, navGroups, sectionLinks, topLinks } from '../lib/header-nav.ts';
import { segmentCopy } from '../components/segment-hub/copy.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));
/** Сайт-путь → файл страницы: '/mid-market/x' → 'app/mid-market/x/page.tsx'. */
const pageFileFor = (href: string) => {
  const clean = href.split(/[?#]/)[0].replace(/\/+$/, '').replace(/^\/+/, '');
  return clean ? `app/${clean}/page.tsx` : 'app/page.tsx';
};

/* --------------------------- справочник разделов -------------------------- */

check('home has no section suffix', sectionMeta('/').label === null);
check('home is light', sectionMeta('/').tone === 'light');
check(
  'agent os follows the site theme',
  sectionMeta('/agent-os').tone === 'light' && sectionMeta('/en/agent-os').tone === 'light',
);
check(
  'enterprise os is its own light section',
  sectionMeta('/enterprise-os').label === 'enterprise-os' &&
    sectionMeta('/en/enterprise-os').label === 'enterprise-os' &&
    sectionMeta('/enterprise-os').tone === 'light',
);
check('trailing slash is ignored', normalizePath('/ai-agents/') === '/ai-agents');
check('nested route inherits section', sectionMeta('/ai-agents/work/support-furniture/').label === 'ai-agents');
check('en agents is the same section', sectionMeta('/en/ai-agents/').label === 'ai-agents');
check('ka pages are labelled ka', sectionMeta('/ka/ai-agents/').label === 'ka');
check('developer is not web', sectionMeta('/developer').label === 'developer');
check('developer is a dark page', sectionMeta('/developer').tone === 'dark');
check('contacts page is dark', sectionMeta('/contact').tone === 'dark');
check('pricing is light', sectionMeta('/pricing').tone === 'light');
check(
  'concierge is its own light section',
  sectionMeta('/concierge').label === 'concierge' && sectionMeta('/concierge').tone === 'light',
);
check('home stays the studio, not the product', sectionMeta('/').label === null && sectionMeta('/concierge').label !== null);
check('voice is its own light section', sectionMeta('/voice').label === 'voice' && sectionMeta('/voice').tone === 'light');
check('cases is its own light section', sectionMeta('/cases').label === 'cases' && sectionMeta('/cases').tone === 'light');
// Заглушки «В разработке»: раздел у них всё равно должен быть, иначе в логотипе
// на пункте из меню останется один бренд и страница выглядит «чужой».
check(
  'mid-market products are their own light sections',
  // Снятая заглушка «Агентная система» осталась под /mid-market, а два живых
  // продукта сегмента переехали на плоские адреса 2026-11-05: у каждого своя
  // подпись в логотипе, иначе «mono. / revenue-engine» превращался бы в
  // «mono. / mid-market» и страницы выглядели бы одной.
  sectionMeta('/mid-market/agentic-system').label === 'mid-market' &&
    sectionMeta('/revenue-engine').label === 'revenue-engine' &&
    sectionMeta('/omnichannel-ai').label === 'omnichannel-ai' &&
    sectionMeta('/omnichannel-ai').tone === 'light',
);
check(
  'argus is its own light section under enterprise',
  sectionMeta('/enterprise/argus').label === 'argus' &&
    sectionMeta('/en/enterprise/argus').label === 'argus' &&
    sectionMeta('/enterprise/argus').tone === 'light',
);
check(
  'lead-gen is its own light section',
  sectionMeta('/ai-search').label === 'ai-search' &&
    sectionMeta('/en/ai-search').label === 'ai-search' &&
    sectionMeta('/ai-search').tone === 'light',
);
check(
  'ai-audience is its own light section',
  sectionMeta('/ai-audience').label === 'ai-audience' &&
    sectionMeta('/en/ai-audience').label === 'ai-audience' &&
    sectionMeta('/ai-audience').tone === 'light',
);

/* -------------------- EN-копии в справочнике разделов --------------------- */

// Английские страницы подписаны тем же разделом, что и русские двойники:
// locale не должен подменять раздел («mono. / en» вместо «mono. / concierge»).
check('en home is the studio home', sectionMeta('/en').label === null);
check('en home is light', sectionMeta('/en').tone === 'light');
const EN_SECTIONS: Array<[string, string, string]> = [
  ['/en/concierge', 'concierge', 'light'],
  ['/en/pricing', 'pricing', 'light'],
  ['/en/voice', 'voice', 'light'],
  ['/en/contact', 'contact', 'dark'],
  ['/en/about', 'about', 'dark'],
  ['/en/privacy', 'privacy', 'dark'],
  ['/en/web', 'web', 'dark'],
  ['/en/blog', 'blog', 'light'],
  ['/en/ai-agents', 'ai-agents', 'auto'],
  // EN-двойники заглушек «В разработке»: подпись та же, что у RU-страниц.
  ['/en/mid-market/agentic-system', 'mid-market', 'light'],
  ['/en/enterprise/argus', 'argus', 'light'],
  // Enterprise OS — новая пара RU ↔ EN: подпись раздела одинаковая, иначе на
  // английской копии в логотипе пропадал бы раздел.
  ['/en/enterprise-os', 'enterprise-os', 'light'],
  ['/en/ai-search', 'ai-search', 'light'],
  // AI Audience: EN-двойник подписан так же, как RU-оригинал.
  ['/en/ai-audience', 'ai-audience', 'light'],
];
for (const [path, label, tone] of EN_SECTIONS) {
  const meta = sectionMeta(path);
  check(`en section ${path} → ${label}/${tone}`, meta.label === label && meta.tone === tone, `${meta.label}/${meta.tone}`);
}
check(
  'en nested page inherits its own EN section',
  sectionMeta('/en/ai-agents/work/support-furniture/').label === 'ai-agents',
);
// E-commerce (/en/mono) и Brand (/en/brand) удалены из проекта: их URL теперь
// редиректят, а справочник разделов не должен узнавать удалённые страницы.
check(
  'removed EN sections are no longer in the registry',
  sectionMeta('/en/mono').label !== 'e-commerce' && sectionMeta('/en/brand').label !== 'brand',
);
check(
  'every registry prefix is a real path',
  SECTION_ROUTES.every(([prefix]) => prefix.startsWith('/') && !prefix.endsWith('/')),
);

/* ---------------------------------- меню --------------------------------- */

const ru = navGroups('ru');
const en = navGroups('en');
check('menu has four groups', ru.length === 4, String(ru.length));
// 21 = 7+4+4+6. 2026-11-01: колонки по размеру бизнеса плюс «Компания».
// 2026-11-05 (пивот): средний и крупный сегменты открываются «ИИ-консалтингом»
// на свой хаб, поэтому строки «Все решения» в этих двух колонках больше нет —
// первую строку занимает та же страница. SMB сохраняет «ИИ-аудит» (лид-магнит)
// и «Все решения» → /for-small-business.
check('menu covers 21 sections', ru.flatMap((g) => g.links).length === 21);
check(
  'columns are ordered by business size',
  ru.map((g) => g.title).join('|') === 'Малый бизнес|Средний бизнес|Крупный бизнес|Компания',
  ru.map((g) => g.title).join('|'),
);
// SMB продаёт готовое: AI Audience, консьерж, голосовой AI, AI-поиск (AEO) и
// агенты. Бейджи — статус страницы: «Бета» у голосового AI (продукт работает,
// но ещё незрелый), магазин открыт и идёт без бейджа. AI Search бейджа не имеет:
// /ai-search — настоящий индексируемый лендинг, а не заглушка. «ИИ-аудит»
// открывает только SMB: с 2026-11-05 это лид-магнит малого бизнеса, а средний
// и крупный входят через «ИИ-консалтинг».
check(
  'small business column leads with AI Audience then the four SMB products and the agent store',
  ru[0].links.map((l) => l.href).join() ===
    '/ai-audience,/concierge,/voice,/ai-search,/ai-agents,/agents,/for-small-business',
  ru[0].links.map((l) => l.href).join(),
);
check(
  'mid-market column opens with AI consulting, then Agent OS and the two products',
  ru[1].links.map((l) => l.href).join() ===
    '/for-mid-market,/agent-os,/omnichannel-ai,/revenue-engine',
  ru[1].links.map((l) => l.href).join(),
);
// 2026-11-03: Agent OS переехал в «Средний бизнес» — так меню совпадает с
// офферной лестницей (data/offers.ts). 2026-11-09 подпись в меню приведена к
// имени продукта «Agent OS» (как в лаконичном баре), а бейдж размера бизнеса
// убран из шапки. Бывший пункт «Агентная система» снят, а не переименован на
// месте: его адрес ушёл в 301, поэтому проверяем и подпись, и href.
check(
  'mid-market labels Agent OS, not the retired Agentic System',
  ru[1].links.some((l) => l.label === 'Agent OS' && l.href === '/agent-os') &&
    !ru[1].links.some((l) => l.label === 'Агентная система'),
);
check(
  'enterprise column opens with AI consulting then Enterprise OS and custom architecture',
  ru[2].links.map((l) => l.href).join() ===
    '/for-enterprise,/enterprise-os,/enterprise,/enterprise/argus',
  ru[2].links.map((l) => l.href).join(),
);
// Agent OS больше не дублируется в двух колонках: крупный сегмент продаёт
// Enterprise OS, средний — Agent OS.
check(
  'enterprise labels Enterprise OS and does not duplicate Agent OS',
  ru[2].links.some((l) => l.label === 'Корпоративная ОС' && l.href === '/enterprise-os') &&
    !ru[2].links.some((l) => l.href === '/agent-os'),
);
// Статус — единственный смысл бейджа; отсутствие бейджа значит «готово».
// Матрица фиксирует его по строкам, чтобы «Скоро» случайно не переехало на
// живой оффер, а «Бета» — на готовый. «ИИ-консалтинг» статуса не имеет: это
// вход в хаб, а не продукт со стадией (см. lib/header-nav.ts, правило 5).
const rowStatus = (link: { badge?: string }) => link.badge ?? 'ready';
check(
  'SMB statuses: Beta on voice, store ready, AI Search ready',
  ru[0].links.map(rowStatus).join('|') === 'ready|ready|Бета|ready|ready|ready|ready',
  ru[0].links.map(rowStatus).join('|'),
);
check(
  'mid-market statuses: consulting ready, three products Beta',
  ru[1].links.map(rowStatus).join('|') === 'ready|Бета|Бета|Бета',
  ru[1].links.map(rowStatus).join('|'),
);
check(
  'enterprise statuses: consulting ready, Beta on all three enterprise products',
  ru[2].links.map(rowStatus).join('|') === 'ready|Бета|Бета|Бета',
  ru[2].links.map(rowStatus).join('|'),
);
check('company rows carry no product status', ru[3].links.every((l) => !l.badge));
check(
  'menu no longer uses size badges',
  !ru.flatMap((g) => g.links).some((l) => ['SMB', 'MID', 'ENT'].includes(l.badge ?? '')),
);
check(
  'menu labels the AEO landing AI Search',
  ru[0].links.some((l) => l.label === 'AI-поиск' && l.href === '/ai-search' && !l.badge),
);
// 2026-11-01: блок «Работы» снят с меню. Сами страницы остаются живыми и в
// sitemap — это осознанное решение, а не удаление разделов.
check(
  'menu no longer links the work tracks',
  !ru.flatMap((g) => g.links).some((l) => ['/audit', '/design', '/web'].includes(l.href)),
);
check(
  'work pages stay live outside the menu',
  ['app/audit/page.tsx', 'app/design/page.tsx', 'app/web/page.tsx'].every(exists),
);
check(
  'AI Audience is a SMB-column product only',
  ru[0].links.some((l) => l.href === '/ai-audience') &&
    !ru[1].links.some((l) => l.href === '/ai-audience') &&
    !ru[2].links.some((l) => l.href === '/ai-audience') &&
    !ru[3].links.some((l) => l.href === '/ai-audience'),
);
// Порядок внутри колонки — часть контракта: сегмент открывается своим входным
// предложением, чтобы правка не вернула прежнюю строку на первое место.
// 2026-11-05: SMB — «ИИ-аудит» (лид-магнит), средний и крупный — «ИИ-консалтинг»
// на свой хаб. Проверяем позицию, а не только наличие.
check(
  'each business-size column leads with its entry offer',
  ru[0].links[0].href === '/ai-audience' &&
    en[0].links[0].href === '/en/ai-audience' &&
    ru[1].links[0].href === '/for-mid-market' &&
    en[1].links[0].href === '/en/for-mid-market' &&
    ru[2].links[0].href === '/for-enterprise' &&
    en[2].links[0].href === '/en/for-enterprise',
  [ru[0], ru[1], ru[2]].map((group) => group.links[0].href).join(' '),
);
// Пивот 2026-11-05: «ИИ-аудит» больше не открывает средний и крупный сегменты.
check(
  'audit stays the SMB lead magnet, consulting opens mid-market and enterprise',
  ru[0].links[0].label === 'ИИ-аудит' &&
    ru[1].links[0].label === 'ИИ-консалтинг' &&
    ru[2].links[0].label === 'ИИ-консалтинг' &&
    en[0].links[0].label === 'AI Audit' &&
    en[1].links[0].label === 'AI Consulting' &&
    en[2].links[0].label === 'AI Consulting',
);
// Правило UI (§1): подпись действия — не больше двух слов. Строки меню — не
// кнопки, но пивот меняет именно подписи, поэтому лимит держим и здесь.
check(
  'every RU menu label is at most two words',
  ru.flatMap((g) => g.links).every((l) => l.label.split(/\s+/).length <= 2),
  ru.flatMap((g) => g.links).filter((l) => l.label.split(/\s+/).length > 2).map((l) => l.label).join(' '),
);
check(
  'every EN menu label is at most two words',
  en.flatMap((g) => g.links).every((l) => l.label.split(/\s+/).length <= 2),
  en.flatMap((g) => g.links).filter((l) => l.label.split(/\s+/).length > 2).map((l) => l.label).join(' '),
);
check('menu keeps blog in the company column', ru[3].links.some((l) => l.label === 'Блог' && l.href === '/blog'));
check(
  'company column keeps the studio links',
  ['/about', '/cases', '/blog', '/contact', '/partners', '/privacy'].every((href) =>
    ru[3].links.some((l) => l.href === href),
  ),
);
// Место «Партнёрам» в колонке — контракт, а не вкусовщина: после «Контактов»
// (сначала связь) и до «Политики» (юридический документ замыкает список).
check(
  'RU company column places the partner programme between contact and privacy',
  ru[3].links.map((l) => l.href).join() === '/about,/cases,/blog,/contact,/partners,/privacy',
  ru[3].links.map((l) => l.href).join(),
);
check(
  'menu has no removed directions',
  !ru.flatMap((g) => g.links).some((l) => ['/mono', '/brand', '/stack', '/e-commerce'].includes(l.href)),
);
check('every menu href is a site path', ru.every((g) => g.links.every((l) => l.href.startsWith('/'))));
check('inline slot shows seven commercial links', topLinks('ru').length === 7);
check(
  'inline slot includes the agentic landing',
  topLinks('ru').some((l) => l.href === '/ai-agents/clinics-hotels'),
);
check(
  'inline slot includes pricing and cases',
  topLinks('ru').some((l) => l.href === '/pricing') && topLinks('ru').some((l) => l.href === '/cases'),
);
check(
  'inline slot includes AI Audience',
  topLinks('ru').some((l) => l.href === '/ai-audience'),
);

/* ---------------------- лаконичный бар (Vercel Dark) ---------------------- */

// 2026-11-09: бар перестал быть набором «тегов» (ОС Агентов + СРЕДНИЙ БИЗНЕС)
// и стал четырьмя текстовыми пунктами. Полный набор ссылок по размеру бизнеса
// остаётся в мега-меню, поэтому проверяем и то, что бар не разросся.
const headerSrc = read('components/site-header.tsx');
const barRu = barNav('ru');
const barEn = barNav('en');
check(
  'bar has exactly four lean items',
  barRu.map((item) => item.id).join('|') === 'store|agentOs|industries|company' &&
    barEn.map((item) => item.id).join('|') === 'store|agentOs|industries|company',
  barRu.map((item) => item.id).join('|'),
);
check(
  'bar drops the old product tabs and the size badge',
  !headerSrc.includes('ProductTab') &&
    !headerSrc.includes('agentOsBadge') &&
    !headerSrc.includes('Средний бизнес') &&
    !headerSrc.includes('СРЕДНИЙ БИЗНЕС'),
);
check(
  'bar labels Agent OS as the product, without a badge',
  barRu[1].label === 'Agent OS' && barRu[1].href === '/agent-os' && !barRu[1].links,
);
check(
  'bar store opens the catalogue page in both locales',
  barRu[0].href === '/agents' && barEn[0].href === '/en/agents',
);
// Магазин больше не ведёт на главную с якорем #catalog, поэтому активное
// состояние пункта бара считается по обычному совпадению маршрута: особая
// ветка «store активен на /» вернула бы подсветку главной вместо каталога.
check(
  'bar store active state follows its href, not the home page',
  !headerSrc.includes("current === '/' || current === '/en'"),
);
check(
  'bar industries and company keep their real links',
  barRu[2].links?.length === 5 &&
    barRu[3].links?.length === 6 &&
    barEn[2].links?.length === 5 &&
    barEn[3].links?.length === 6,
);

/* ------------------------- английское меню и CTA -------------------------- */

const enLinks = en.flatMap((g) => g.links);
check('en menu has four groups', en.length === 4, String(en.length));
// 21 = 7+4+4+6: EN-зеркало колонок. «Small business» держит английские
// продуктовые страницы (включая AI Search, AI Audience и Agent Marketplace),
// «Company» — шесть строк, как и в RU: партнёрская программа стоит между
// Contact и Privacy. Блок Work в «Company» отсутствует. В средней и крупной
// колонках строки "All solutions" больше нет: их открывает "AI Consulting".
check('en menu covers 21 sections', enLinks.length === 21, String(enLinks.length));
check(
  'EN columns mirror the RU business sizes',
  en.map((g) => g.title).join('|') === 'Small business|Mid-market|Enterprise|Company',
  en.map((g) => g.title).join('|'),
);
check(
  'EN small business column leads with AI Audience then the four SMB products and the agent store',
  en[0].links.map((l) => l.href).join() ===
    '/en/ai-audience,/en/concierge,/en/voice,/en/ai-search,/en/ai-agents,/en/agents,/en/for-small-business',
  en[0].links.map((l) => l.href).join(),
);
check(
  'EN mid-market column opens with AI consulting, then Agent OS and the two products',
  en[1].links.map((l) => l.href).join() ===
    '/en/for-mid-market,/en/agent-os,/en/omnichannel-ai,/en/revenue-engine',
  en[1].links.map((l) => l.href).join(),
);
check(
  'EN enterprise column opens with AI consulting then Enterprise OS and custom architecture',
  en[2].links.map((l) => l.href).join() ===
    '/en/for-enterprise,/en/enterprise-os,/en/enterprise,/en/enterprise/argus',
  en[2].links.map((l) => l.href).join(),
);
check(
  'EN columns sell Agent OS and Enterprise OS by name',
  en[1].links.some((l) => l.label === 'Agent OS' && l.href === '/en/agent-os') &&
    en[2].links.some((l) => l.label === 'Enterprise OS' && l.href === '/en/enterprise-os') &&
    !en[2].links.some((l) => l.href === '/en/agent-os'),
);
check(
  'EN SMB statuses: Beta on voice, store ready, AI Search ready',
  en[0].links.map(rowStatus).join('|') === 'ready|ready|Beta|ready|ready|ready|ready',
  en[0].links.map(rowStatus).join('|'),
);
check(
  'EN mid-market statuses: consulting ready, three products Beta',
  en[1].links.map(rowStatus).join('|') === 'ready|Beta|Beta|Beta',
  en[1].links.map(rowStatus).join('|'),
);
check(
  'EN enterprise statuses: consulting ready, Beta on all three enterprise products',
  en[2].links.map(rowStatus).join('|') === 'ready|Beta|Beta|Beta',
  en[2].links.map(rowStatus).join('|'),
);
check(
  'EN menu no longer links the work track',
  !enLinks.some((l) => l.href === '/en/web'),
);
check('EN company rows carry no product status', en[3].links.every((l) => !l.badge));
// EN-зеркало RU-порядка: «Partners» между Contact и Privacy, чтобы колонка
// читалась одинаково в обеих локалях, а не как перевод на месте.
check(
  'EN company column places the partner programme between contact and privacy',
  en[3].links.map((l) => l.href).join() ===
    '/en/about,/en/cases,/en/blog,/en/contact,/en/partners,/en/privacy',
  en[3].links.map((l) => l.href).join(),
);
check(
  'EN menu labels the AEO landing AI Search',
  en[0].links.some((l) => l.label === 'AI Search' && l.href === '/en/ai-search' && !l.badge),
);
// Главное правило английской шапки: ни одной ссылки на русскую страницу.
// Раньше EN-меню вело на /concierge, /ai-agents, /stack, /design, /product — и
// клиент с запада попадал в русский текст. /ai-agents/clinics-hotels и /enterprise — тоже
// пары RU/EN, поэтому EN-меню держит только префикс /en/.
//
// Исключение ровно одно и узкое: /demo/*. Демо-сайты (content/demos) пока
// только русские, английских двойников нет, а подвал уже ведёт на них с
// переведёнными ярлыками — это та же оговорка, только колонка «Industries»
// теперь живёт в подвале. Это allowlist, а не ослабление правила: любой
// другой русский путь по-прежнему падает здесь.
const EN_DEMO_EXCEPTION = /^\/demo\//;
check(
  'every EN menu href is English content (demo pages excepted)',
  enLinks.every((l) => l.href.startsWith('/en/') || EN_DEMO_EXCEPTION.test(l.href)),
  enLinks.map((l) => l.href).join(' '),
);
check(
  'EN menu inline slot is EN too',
  topLinks('en').length === 7 && topLinks('en').every((l) => l.href.startsWith('/en/')),
);
check(
  'EN menu links the EN product pages',
  ['/en/concierge', '/en/ai-agents', '/en/voice', '/en/enterprise', '/en/enterprise-os', '/en/agent-os', '/en/ai-audience', '/en/agents'].every(
    (href) => enLinks.some((l) => l.href === href),
  ),
);
check(
  'EN menu links the EN studio pages',
  ['/en/about', '/en/contact', '/en/partners', '/en/privacy'].every((href) =>
    enLinks.some((l) => l.href === href),
  ),
);
check('EN menu has no Home', !enLinks.some((l) => l.label === 'Home' && l.href === '/en/'));
check(
  'EN menu keeps blog in the company column',
  en[3].links.some((l) => l.label === 'Blog' && l.href === '/en/blog'),
);
check(
  'EN menu points cases at the EN cases page',
  enLinks.some((l) => l.href === '/en/cases'),
);
check(
  'EN menu has no RU-only routes',
  !enLinks.some((l) =>
    [
      '/stack',
      '/design',
      '/product',
      '/audit',
      '/web',
      '/ai-audience',
      '/blog',
      '/concierge',
      '/ai-agents',
      '/pricing',
      '/ai-agents/clinics-hotels',
      '/for-small-business',
      // Сегментные хабы консалтинга — тоже пары RU/EN: EN-меню держит
      // только /en/for-mid-market и /en/for-enterprise.
      '/for-mid-market',
      '/for-enterprise',
    ].includes(l.href),
  ),
);
check(
  'EN menu has no removed directions',
  !enLinks.some((l) => ['/en/mono', '/en/brand', '/mono', '/brand'].includes(l.href)),
);

/* ---------------------- ссылки меню открывают страницы -------------------- */

// Регрессия, которую сторожит этот блок: пункт есть в меню, а файла нет — и
// клиент получает 404. Раньше такая рассинхронизация ловилась только глазами.
// Демо-страницы живут в динамическом app/demo/[niche] плюс JSON в content/demos,
// поэтому для них проверяется контент, а не файл маршрута.
const DEMO_LINK = /^\/demo\/([a-z0-9][a-z0-9-]*)\/?$/i;
const menuHrefs = [...new Set([...ru, ...en].flatMap((g) => g.links).map((l) => l.href))];
const unresolved = menuHrefs.filter((href) => {
  const demo = href.match(DEMO_LINK);
  if (demo) return !(exists(`app/demo/${demo[1]}/page.tsx`) || exists(`content/demos/${demo[1]}.json`));
  return !exists(pageFileFor(href));
});
check('every menu href opens a page', unresolved.length === 0, unresolved.join(' '));

/* --------------------- реестр заглушек (lib/dev-pages) -------------------- */

// 2026-11-04: последняя заглушка, «Омниканальный ИИ», получила настоящий
// лендинг /omnichannel-ai, поэтому реестр опустел. Пока в нём нет
// записей, проверяем само «пусто» и то, что меню больше не обещает «Скоро»:
// бейдж — единственная подсказка, что пункт ведёт на плашку, и он не должен
// пережить страницу. Шаблон и реестр остаются на случай следующего продукта
// без лендинга; CTA шаблона проверяется ниже отдельным блоком.
const devHrefs = DEV_PAGES.flatMap((page) => [page.ru.path, page.en.path]);
const sitemapSrc = read('app/sitemap.ts');
check('the in-development registry is empty', DEV_PAGES.length === 0, String(DEV_PAGES.length));
check(
  'no menu badge promises a page that does not exist',
  !ru.flatMap((group) => group.links).some((link) => link.badge === 'Скоро') &&
    !en.flatMap((group) => group.links).some((link) => link.badge === 'Coming soon'),
);
// Обратная сторона пустого реестра: живой лендинг обязан быть в карте сайта,
// иначе он существует только для тех, кто уже знает адрес.
for (const path of ['/omnichannel-ai', '/en/omnichannel-ai']) {
  check(`${path} is in the sitemap`, sitemapSrc.includes(`'${path}'`));
}
// 2026-11-03: «Агентная система» вышла из реестра — продукт стал Agent OS
// (/agent-os), а старый адрес отдаёт 301 (lib/agents-redirects.mjs).
// Файл при этом не удалён: на статическом экспорте redirects() не собирается,
// и без meta-refresh заглушки GitHub Pages отдавал бы 404. Проверяем ровно это.
const RETIRED_PLACEHOLDERS: Array<[string, string]> = [
  ['app/mid-market/agentic-system/page.tsx', '/agent-os/'],
  ['app/en/mid-market/agentic-system/page.tsx', '/en/agent-os/'],
];
check(
  'the retired Agentic System is out of the in-development registry',
  !DEV_PAGES.some((page) => page.ru.path === '/mid-market/agentic-system'),
);
for (const [file, target] of RETIRED_PLACEHOLDERS) {
  const src = read(file);
  check(
    `${file} is a meta-refresh redirect stub`,
    src.includes('httpEquiv="refresh"') && src.includes(`content="0;url=${target}"`),
  );
  check(
    `${file} stays noindex`,
    src.includes('index: false') && src.includes('follow: false'),
  );
}
// CTA заглушки обязан вести в форму, а не в Telegram шапки: на странице без
// лендинга нужна заявка с контекстом «какой продукт интересует».
const inDevSrc = read('components/in-development.tsx');
check(
  'in-development template points its CTA at contact',
  inDevSrc.includes("'/contact'") && inDevSrc.includes("'/en/contact'"),
);
// /ai-search больше не заглушка: это индексируемый AEO-лендинг, поэтому записи в
// DEV_PAGES нет (реестр — только noindex-плашки), а в меню нет бейджа. Текст
// лендинга обязан держать новый оффер и цену пакетов, иначе страница врёт о
// продукте. Точные строки проверяет tests/lead-gen.test.mts, здесь — контракт
// меню и реестра.
check(
  'AI Search is out of the in-development registry',
  !DEV_PAGES.some((page) => (page.id as string) === 'lead-gen') &&
    !devHrefs.includes('/ai-search') &&
    !devHrefs.includes('/en/ai-search'),
);
check(
  'AI Search carries no status badge in both menus',
  ru[0].links.some((l) => l.href === '/ai-search' && l.label === 'AI-поиск' && !l.badge) &&
    en[0].links.some((l) => l.href === '/en/ai-search' && l.label === 'AI Search' && !l.badge),
);
const leadGenCopySrc = read('data/lead-gen.ts');
check(
  'AI Search landing keeps the approved hero and the subscription prices',
  leadGenCopySrc.includes('How many customers are you losing in ChatGPT?') &&
    leadGenCopySrc.includes('$29/мес') &&
    leadGenCopySrc.includes('$49/мес') &&
    !leadGenCopySrc.includes('$199') &&
    !leadGenCopySrc.includes('$499') &&
    !leadGenCopySrc.includes('$999'),
);

/* ------------------- размер бизнеса = офферная лестница ------------------- */

// Меню и офферную лестницу (data/offers.ts) больше нельзя сверять построчно:
// Agent OS по решению заказчика стоит в колонке «Крупный бизнес», а в прайсе
// пока остаётся средним уровнем за $5,000. Расхождение осознанное — лестницу
// чиним отдельно, вместе с позиционированием, поэтому тест держит только то,
// что не должно вернуться случайно.
// /system — редирект-заглушка на /for-small-business/: SMB не должен попадать туда
// кликом из меню, иначе «не знаю, какой продукт мой» лечится редиректом.
check(
  'SMB never points at the /system stub',
  !ru.flatMap((g) => g.links).some((l) => l.href === '/system' || l.href.startsWith('/system/')),
);

/* -------------------------------- CTA-ссылки ------------------------------ */

// Dedicated support account: every inquiry CTA in the header opens Telegram in a
// new tab, while the product landing keeps its free-trial signup.
const SUPPORT_TELEGRAM = 'https://t.me/mono_supporty';
const INQUIRY_PAGES = [
  '/',
  '/blog',
  '/demo',
  '/developer',
  '/ai-agents/',
  '/ai-agents/work/support-furniture/',
  '/web',
  '/audit/',
  '/contact',
  '/voice',
  '/design',
];
for (const path of INQUIRY_PAGES) {
  const cta = ctaFor(path, 'ru');
  check(
    `CTA on ${path} opens Telegram support`,
    cta.href === SUPPORT_TELEGRAM && cta.external === true && cta.label === 'Обсудить проект',
    `${cta.href} external=${cta.external}`,
  );
}
check('CTA on /en/voice opens Telegram support', ctaFor('/en/voice', 'en').href === SUPPORT_TELEGRAM);
check('CTA on /en/voice keeps the project label', ctaFor('/en/voice', 'en').label === 'Discuss project');
check('CTA on /en/ai-agents opens Telegram support', ctaFor('/en/ai-agents/', 'en').href === SUPPORT_TELEGRAM);
check('CTA on the EN home opens Telegram support', ctaFor('/en/', 'en').href === SUPPORT_TELEGRAM);
check(
  'EN CTA opens Telegram in a new tab',
  ['/en/', '/en/ai-agents/', '/en/blog/', '/en/web', '/en/about', '/en/contact', '/en/pricing'].every(
    (path) => ctaFor(path, 'en').external === true,
  ),
);
// Продуктовый лендинг продаёт подписку, а не заявку студии: его CTA — тот же
// вход, что и hero-кнопка «Попробовать бесплатно».
check('CTA on /concierge starts the free trial', ctaFor('/concierge', 'ru').href === '/register');
check('CTA label on /concierge is the product one', ctaFor('/concierge/', 'ru').label === 'Попробовать бесплатно');
check(
  'EN CTA on /en/concierge starts the free trial',
  ctaFor('/en/concierge', 'en').label === 'Start free' && ctaFor('/en/concierge', 'en').href === '/register',
);
// AI Audience — второй продуктовый лендинг с бесплатным стартом SMB.
check(
  'CTA on /ai-audience starts free',
  ctaFor('/ai-audience', 'ru').href === '/register' &&
    ctaFor('/ai-audience', 'ru').label === 'Попробовать бесплатно',
);
check(
  'EN CTA on /en/ai-audience starts free',
  ctaFor('/en/ai-audience', 'en').href === '/register' &&
    ctaFor('/en/ai-audience', 'en').label === 'Start free',
);
check('ka CTA opens Telegram support', ctaFor('/ka/ai-agents/', 'ka').href === SUPPORT_TELEGRAM);

/* ---------------------- якоря разделов существуют ------------------------- */

/**
 * Где искать id у якорей раздела. Файлов может быть несколько: на /ai-agents
 * блок тарифов живёт в отдельном компоненте.
 */
const ANCHOR_HOSTS: Record<string, string[]> = {
  'ai-agents': ['app/ai-agents/page.tsx', 'components/agents/agent-packages-section.tsx'],
  design: ['app/design/page.tsx'],
  audit: ['app/audit/page.tsx'],
  concierge: ['app/concierge/page.tsx'],
  // AI Audience рендерит секции из общего компонента, а не из page.tsx.
  'ai-audience': ['components/ai-audience/landing.tsx'],
};
for (const [section, files] of Object.entries(ANCHOR_HOSTS)) {
  const sources = files.map(read).join('\n');
  const links = sectionLinks(`/${section}`, 'ru').filter((l) => l.href.startsWith('#'));
  const missing = links.filter((l) => !sources.includes(`id="${l.href.slice(1)}"`));
  check(
    `anchor links of /${section} exist on the page`,
    links.length > 0 && missing.length === 0,
    missing.map((l) => l.href).join(' '),
  );
}

check(
  '/stack uses real sections, not agents anchors',
  sectionLinks('/stack', 'ru').every((l) => !l.href.startsWith('#')) &&
    sectionLinks('/stack', 'ru').length === 7,
);

/* ------------------------ контекстные ссылки EN-страниц -------------------- */

// /en/concierge — двойник /concierge: те же три якоря, что и на русском
// лендинге, но с английскими подписями. Если бы ветка не распознавала /en/…,
// в шапке оказались бы ссылки меню на чужие разделы.
check(
  'EN concierge keeps its own how/pricing/audit anchors',
  sectionLinks('/en/concierge', 'en').map((l) => l.href).join() === '#how,#pricing,#audit',
  sectionLinks('/en/concierge', 'en').map((l) => l.href).join(),
);
check(
  'EN concierge anchors are labelled in English',
  sectionLinks('/en/concierge', 'en').map((l) => l.label).join() === 'How it works,Pricing,Site audit',
  sectionLinks('/en/concierge', 'en').map((l) => l.label).join(),
);
check(
  'RU concierge stays Russian',
  sectionLinks('/concierge', 'ru').map((l) => l.label).join() === 'Как это работает,Тарифы,Аудит сайта',
  sectionLinks('/concierge', 'ru').map((l) => l.label).join(),
);
// /en/pricing — витрина тарифов без якорей: общий EN-набор ссылок.
check(
  'EN pricing falls back to the EN menu links',
  sectionLinks('/en/pricing', 'en').length === 7 &&
    sectionLinks('/en/pricing', 'en').every((l) => l.href.startsWith('/en/')),
  sectionLinks('/en/pricing', 'en').map((l) => l.href).join(),
);
check(
  'EN agents case anchors live on the EN agents home',
  sectionLinks('/en/ai-agents/work/foo/', 'en').every((l) => l.href.startsWith('/en/ai-agents/')),
  sectionLinks('/en/ai-agents/work/foo/', 'en').map((l) => l.href).join(),
);

/* --------------------- логотип ведёт на главную своего языка --------------- */

// Логотип остаётся «на главную», но язык учитывается: с /en/* он ведёт на /en/,
// иначе клиент с запада по клику на бренд терял английскую версию.
check(
  'header logo links to the language home',
  headerSrc.includes('homeHref') && headerSrc.includes('href={homeHref}') && headerSrc.includes("'/en/'"),
);
check(
  'logo href does not depend on the section',
  !headerSrc.includes('agentsHomePath') && !headerSrc.includes('href={logoHref}'),
);

/* ----------------------- мобильная подпись CTA ---------------------------- */

// На 375px полная фраза не влезает в шапку и переносится на две строки.
// Поэтому у CTA есть короткая мобильная подпись: она не длиннее 9 символов
// (иначе снова начнёт переноситься) и короче полной. Действие при этом одно
// и то же — сокращается текст, а не смысл и не ссылка.
const CTA_SAMPLES: Array<[string, 'ru' | 'en' | 'ka']> = [
  ['/', 'ru'],
  ['/concierge', 'ru'],
  ['/ai-agents/', 'ru'],
  ['/en/', 'en'],
  ['/en/concierge', 'en'],
  ['/ka/ai-agents/', 'ka'],
];check(
  'every CTA has a short mobile label',
  CTA_SAMPLES.every(([path, lang]) => {
    const { label, shortLabel } = ctaFor(path, lang);
    return shortLabel.length > 0 && shortLabel !== label && [...shortLabel].length <= 9;
  }),
  CTA_SAMPLES.map(([path, lang]) => `${path}:${ctaFor(path, lang).shortLabel}`).join(' '),
);
check(
  'product CTA on mobile keeps the hero promise',
  ctaFor('/concierge', 'ru').shortLabel === 'Начать' &&
    ctaFor('/en/concierge', 'en').shortLabel === 'Start',
);
// Без whitespace-nowrap короткая подпись всё ещё может переноситься на узких
// экранах, а без пары md-hidden/md-inline на мобилке останется полная фраза.
check(
  'header switches the CTA label at md and keeps it on one line',
  headerSrc.includes('md:hidden') &&
    headerSrc.includes('hidden md:inline') &&
    headerSrc.includes('whitespace-nowrap bg-[var(--hdr-accent-bg)]'),
);
const menuSrc = read('components/site-menu.tsx');
check(
  'menu logo links to the language home',
  menuSrc.includes('homeHref') && menuSrc.includes('href={homeHref}') && menuSrc.includes("'/en/'"),
);
// P0: меню должно быть в SSR-разметке, а не монтироваться только после клика.
// Поэтому никаких AnimatePresence/open && и скрытие через CSS.
check(
  'menu links are always rendered server-side',
  !menuSrc.includes('AnimatePresence') &&
    !menuSrc.includes('{open && (') &&
    menuSrc.includes('aria-hidden={!open}'),
);
check(
  'closed menu is hidden with CSS, not unmounted',
  menuSrc.includes("open ? 'visible opacity-100'") &&
    menuSrc.includes('invisible pointer-events-none opacity-0'),
);
// 2026-11-09: шапка — сплошной чёрный хром (Vercel Dark), без стекла. Это
// заодно снимает риск регрессии 05.11.2026: `backdrop-filter` делал <header>
// containing block'ом для `position: fixed` меню, и оно сжималось до высоты
// бара. Теперь фильтра нет, а меню обязано оставаться `fixed inset-0`.
check(
  'header is solid black chrome, without glass or backdrop-filter',
  headerSrc.includes('bg-[var(--hdr-bg)]') &&
    !headerSrc.includes('glass-chrome') &&
    !headerSrc.includes('backdrop-blur') &&
    menuSrc.includes('fixed inset-0'),
);
// Статус — тихая плашка: только токены `--hdr-*`, без цветов статуса; в строке
// с бейджем стрелка не рендерится, иначе длинная подпись + статус не влезают
// в колонку ~218 px. Размер задаётся шкалой (`text-meta`), а не произвольным
// `text-[9px]`: дизайн-рефакторинг перевёл бейдж на токен, поэтому проверяем
// масштаб, а не конкретный литерал.
check(
  'menu renders status badges as quiet chips',
  menuSrc.includes('bg-[var(--hdr-soft)]') &&
    (menuSrc.includes('text-meta uppercase') || menuSrc.includes('text-[9px] uppercase')) &&
    menuSrc.includes('whitespace-nowrap'),
);
// Подвал теперь языко-зависимый: с EN-страницы логотип ведёт на /en/, а не на
// русскую главную, иначе переход по логотипу выглядел бы как потеря языка.
// Поэтому литерала href="/" в файле больше нет — проверяем вычисленный homeHref.
const footerSrc = read('components/site-footer.tsx');
check(
  'footer logo links to the language home',
  footerSrc.includes('homeHref') && footerSrc.includes('href={homeHref}') && footerSrc.includes("'/en/'"),
);
check(
  'footer accepts a lang prop',
  /lang\?: Lang/.test(footerSrc) && footerSrc.includes("lang = 'ru'"),
);
check(
  'footer links pricing and cases',
  footerSrc.includes("href: '/pricing'") && footerSrc.includes("href: '/cases'"),
);
// Agentic AI с 2026-11-07 живёт в полосе «Отрасли» меню, а не в подвале:
// подвал больше не единственный общий вход к кампанийному лендингу.
check(
  'footer no longer links the agentic landing',
  !footerSrc.includes("href: '/ai-agents/clinics-hotels'") &&
    !footerSrc.includes("label: 'Agentic AI'"),
);
// Подвал держит четыре плоские колонки одного веса: маркетплейс, решения,
// платформа и компания. Это самостоятельная карта подвала, а не копия меню по
// размеру бизнеса: с 2026-11-01 вложенных подгрупп в нём нет.
check(
  'footer columns are marketplace, solutions, platform and company',
  ['Маркетплейс', 'Решения', 'Платформа', 'Компания'].every((title) =>
    footerSrc.includes(`title: '${title}'`),
  ) &&
    ['Marketplace', 'Solutions', 'Platform', 'Company'].every((title) =>
      footerSrc.includes(`title: '${title}'`),
    ),
);
/** Текст одной колонки: от её title до title следующей колонки. */
const footerColumn = (title: string) => {
  const start = footerSrc.indexOf(`title: '${title}'`);
  if (start === -1) return '';
  const next = footerSrc.indexOf("title: '", start + 1);
  return footerSrc.slice(start, next === -1 ? undefined : next);
};
// «Цены» остаются в «Компании», а Marketplace — в «Маркетплейсе». Проверяем
// именно колонку, а не наличие href в файле, иначе переезд можно откатить
// незаметно.
check(
  'footer puts pricing in the company column',
  footerColumn('Компания').includes("href: '/pricing'") &&
    footerColumn('Company').includes("href: '/en/pricing'"),
);
// Agent store — SMB-продукт: в шапке без бейджа (магазин открыт), в подвале —
// обычная ссылка в «Маркетплейсе» (подвал статусы не печатает).
check(
  'menu links the agent store without a status badge',
  ru[0].links.some((l) => l.href === '/agents' && !l.badge) &&
    en[0].links.some((l) => l.href === '/en/agents' && !l.badge),
);
check(
  'footer puts Marketplace in the marketplace column',
  footerColumn('Маркетплейс').includes("href: '/agents'") &&
    footerColumn('Marketplace').includes("href: '/en/agents'"),
);
// Юридические документы вынесены в нижнюю панель: отдельной колонки «Ресурсы»
// больше нет, но ссылки обязаны остаться.
check(
  'footer legal links live in the bottom bar',
  footerSrc.includes('privacyHref') &&
    footerSrc.includes('termsHref') &&
    !footerSrc.includes("title: 'Ресурсы'") &&
    !footerSrc.includes("title: 'Resources'"),
);
check(
  'footer links the products and flagship pages',
  [
    '/concierge',
    '/voice',
    '/ai-search',
    '/agent-os',
    '/enterprise-os',
    '/enterprise',
    '/agents',
  ].every((href) => footerSrc.includes(`href: '${href}'`)),
);
// Снятая заглушка не должна вернуться в подвал: продукт теперь Agent OS, и
// ссылка на /mid-market/agentic-system уводила бы через 301 на соседнюю строку.
check(
  'footer no longer links the retired Agentic System placeholder',
  !footerSrc.includes("'/mid-market/agentic-system'") &&
    !footerSrc.includes("'/en/mid-market/agentic-system'"),
);
check(
  'footer keeps EN twins of the product links',
  [
    '/en/concierge',
    '/en/voice',
    '/en/ai-search',
    '/en/agent-os',
    '/en/enterprise-os',
    '/en/enterprise',
    '/en/ai-audience',
    '/en/agents',
  ].every((href) => footerSrc.includes(`href: '${href}'`)),
);
// AI Audience — один продукт, один вход: раньше он стоял в трёх колонках и
// читался как три разных продукта. Теперь он в «Продуктах» один раз.
check(
  'footer lists AI Audience once',
  (footerSrc.match(/href: '\/ai-audience'/g) ?? []).length === 1,
  String((footerSrc.match(/href: '\/ai-audience'/g) ?? []).length),
);
// Подгрупп в подвале больше нет: «Отрасли» и «Ресурсы» стали полноценными
// колонками, поэтому механизм вложенных блоков из компонента удалён, а ссылки
// печатаются одним плоским списком.
check(
  'footer columns are flat, without nested blocks',
  !footerSrc.includes('subgroup') &&
    !footerSrc.includes('linkBlocks') &&
    footerSrc.includes('column.links.map'),
);
// Контракт нового подвала: статус-ссылка на healthcheck, обязательные
// юридические страницы, RU/EN-переключатель и брендовые иконки соцсетей.
check(
  'footer status links to the healthcheck',
  footerSrc.includes("publicPath('/api/health')") && footerSrc.includes('bg-agentos-up'),
);
check(
  'footer keeps legal pages',
  footerSrc.includes("'/privacy'") &&
    footerSrc.includes("'/terms'") &&
    footerSrc.includes('privacyHref') &&
    footerSrc.includes('termsHref'),
);
check(
  'footer renders RU/EN switch and social icons',
  footerSrc.includes('FooterLocaleSwitch') &&
    footerSrc.includes('TelegramIcon') &&
    footerSrc.includes('WhatsAppIcon') &&
    footerSrc.includes('EmailIcon'),
);
// Колонки — семантический nav + аккордеон на details: ссылки остаются в SSR,
// а на десктопе раскрыты всегда (дублирующего DOM нет).
check(
  'footer columns are semantic and SSR-friendly',
  footerSrc.includes('<nav') && footerSrc.includes('<details') && footerSrc.includes('<ul'),
);
// Старый «мягкий градиент» нарушал docs/ui/RULES.md §2 (glow в UI запрещён).
check('footer has no gradient glow', !footerSrc.includes('radial-gradient'));
check('design footer links to the site home', read('components/design/design-footer.tsx').includes('href="/"'));

/* ------------------- консалтинг: подвал и сегментные хабы ----------------- */

// Пивот 2026-11-05 доводится до подвала и хабов: шапка сменила лид-магнит на
// «ИИ-консалтинг», поэтому подвал обязан вести в те же два хаба, а хабы —
// расписывать услуги (AX-внедрение, CRO-оптимизация, Agent OS). Иначе клиент из
// меню попадает на страницу, которая всё ещё продаёт «AI-агентов».
check(
  'footer links both consulting hubs',
  footerColumn('Решения').includes("href: '/for-mid-market'") &&
    footerColumn('Решения').includes("href: '/for-enterprise'") &&
    footerColumn('Solutions').includes("href: '/en/for-mid-market'") &&
    footerColumn('Solutions').includes("href: '/en/for-enterprise'"),
);
const midRu = segmentCopy('mid-market', 'ru');
const midEn = segmentCopy('mid-market', 'en');
const entRu = segmentCopy('enterprise', 'ru');
const entEn = segmentCopy('enterprise', 'en');
check(
  'mid-market hub sells AI consulting and names the three services',
  midRu.meta.title.includes('ИИ-консалтинг') &&
    midRu.meta.title.includes('AX') &&
    midRu.meta.title.includes('CRO') &&
    midEn.title.includes('AI consulting') &&
    ['AX-внедрение', 'CRO-оптимизация', 'Agent OS'].every((service) =>
      midRu.products.items.some((item) => item.title === service),
    ) &&
    ['AX implementation', 'CRO optimisation', 'Agent OS'].every((service) =>
      midEn.products.items.some((item) => item.title === service),
    ),
);
check(
  'enterprise hub sells AI consulting and names strategy and AX implementation',
  entRu.meta.title.includes('ИИ-консалтинг') &&
    entEn.title.includes('AI consulting') &&
    ['ИИ-стратегия', 'AX-внедрение'].every((service) =>
      entRu.products.items.some((item) => item.title === service),
    ) &&
    ['AI strategy', 'AX implementation'].every((service) =>
      entEn.products.items.some((item) => item.title === service),
    ),
);
// Карточки услуг ведут на форму заявки, продукты — на свои лендинги. Мёртвых
// href на хабах быть не должно: это тот же контракт, что и у меню.
const hubItems = [midRu, midEn, entRu, entEn].flatMap((hub) => hub.products.items);
check(
  'every hub card opens a real page',
  hubItems.every((item) => exists(pageFileFor(item.href))),
  hubItems.filter((item) => !exists(pageFileFor(item.href))).map((item) => item.href).join(' '),
);
// Правило UI §1: подпись действия — не больше двух слов.
check(
  'every hub CTA is at most two words',
  [midRu, midEn, entRu, entEn].every((hub) =>
    [...hub.products.items, hub.finalCta].every((item) => item.cta.split(/\s+/).length <= 2),
  ),
  hubItems
    .filter((item) => item.cta.split(/\s+/).length > 2)
    .map((item) => item.cta)
    .join(' '),
);
// Две услуги консалтинга ведут на одну форму заявки (/contact), поэтому
// key=href давал бы дубли ключей в React-сетке. Ключ — название, и названия
// внутри хаба обязаны быть уникальными.
check(
  'hub card titles are unique',
  [midRu, midEn, entRu, entEn].every(
    (hub) => new Set(hub.products.items.map((item) => item.title)).size === hub.products.items.length,
  ),
);
check(
  'hub grid keys cards by title, not by href',
  read('components/segment-hub/segment-hub.tsx').includes('key={item.title}'),
);

/* ------------------------- тарифы: Agent OS ------------------------------- */

// /pricing больше не продаёт студийную лестницу: основной продукт — Agent OS
// $29/мес. Страницы тонкие, общий контент — components/pricing/agent-os-pricing.
const ruPricing = read('app/pricing/page.tsx');
const enPricing = read('app/en/pricing/page.tsx');
const pricingContent = read('components/pricing/agent-os-pricing.tsx');
check(
  'pricing pages render the shared Agent OS pricing',
  ruPricing.includes('<AgentOsPricing lang="ru" />') &&
    enPricing.includes('<AgentOsPricing lang="en" />'),
);
check(
  'pricing keeps the OS price and credit pool',
  pricingContent.includes('$29') && pricingContent.includes('1000'),
);
check(
  'pricing keeps a catalog CTA',
  pricingContent.includes("catalogHref: '/agents'") &&
    pricingContent.includes("catalogHref: '/en/agents'"),
);
check(
  'pricing drops the high-ticket studio ladder',
  !ruPricing.includes('OFFER_LADDER') &&
    !enPricing.includes('OFFER_LADDER') &&
    !/\$5,000|\$100,000/.test(ruPricing) &&
    !/\$5,000|\$100,000/.test(enPricing),
);
check(
  'pricing title sells Agent OS',
  ruPricing.includes('Agent OS') && enPricing.includes('Agent OS'),
);
check(
  'pricing keeps the invoice/contact block',
  pricingContent.includes('Нужно внедрение под ключ?') &&
    pricingContent.includes('Need a turnkey implementation?'),
);

/* ------------------- главная: маркетплейс, а не студия ------------------- */

const homeSrc = read('app/page.tsx');
check(
  'home sells the agent marketplace, not the studio services',
  homeSrc.includes('Наймите команду AI-агентов') &&
    homeSrc.includes('<AgentSearch lang="ru" />') &&
    homeSrc.includes('<FeaturedAgents') &&
    !homeSrc.includes('AuditWidget') &&
    !homeSrc.includes('Что берём на себя') &&
    !homeSrc.includes('Что берем на себя') &&
    !homeSrc.includes('Один сценарий') &&
    !homeSrc.includes('/demo/dental-house/'),
);

/* --------------------------- SEO: titles и заглушки ------------------------ */

check(
  'web title has no manual brand suffix',
  !read('app/web/page.tsx').includes("| mono'"),
);
check(
  'demo title has no manual brand suffix',
  !read('app/demo/page.tsx').includes("| mono'"),
);
check('about has its own metadata', read('app/about/page.tsx').includes('buildMetadata'));
check('developer has its own metadata', read('app/developer/page.tsx').includes('buildMetadata'));

/* ------------------------- одна шапка на всех страницах ------------------- */

const PUBLIC_PAGES = [
  'app/agent-os/page.tsx',
  'app/en/agent-os/page.tsx',
  // /enterprise — RU-версия high-ticket лендинга: раньше у него была своя
  // изолированная шапка без бургера и переключателя языка. Теперь это общий
  // SiteHeader, как у /agent-os, и контракт сторожит тот же список.
  'app/enterprise/page.tsx',
  // EN-двойник /enterprise: та же страница под /en/enterprise.
  'app/en/enterprise/page.tsx',
  'app/page.tsx',
  'app/about/page.tsx',
  'app/audit/page.tsx',
  'app/blog/page.tsx',
  'app/blog/[slug]/page.tsx',
  // /cases — витрина живых демо и продуктовых сценариев.
  'app/cases/page.tsx',
  // /brand удалён: страница айдентики снята вместе с пунктом меню, URL → /.
  // Лендинг продукта: своя шапка нужна так же, как главной студии.
  'app/concierge/page.tsx',
  'app/contact/page.tsx',
  'app/demo/page.tsx',
  'app/demo/[niche]/page.tsx',
  'app/developer/page.tsx',
  // /mono (E-commerce) удалён: URL → / (см. lib/agents-redirects.mjs).
  'app/not-found.tsx',
  'app/pricing/page.tsx',
  'app/privacy/page.tsx',
  // /product больше не самостоятельный лендинг: это 301/meta-refresh заглушка
  // на /for-small-business/, общей шапки у неё нет намеренно — как у /robots ниже.
  // 'app/product/page.tsx',
  // /for-small-business — единый хаб решений (RU): рендерит общую шапку, как /agent-os.
  'app/for-small-business/page.tsx',
  // /robots — внутренний редирект в /admin/agents, а не публичная страница:
  // общей шапки у него нет намеренно.
  // 'app/robots/page.tsx',
  'app/voice/page.tsx',
  'app/web/page.tsx',
  // AI Audience — полноценный продуктовый лендинг с общей шапкой и подвалом.
  'app/ai-audience/page.tsx',
  // Заглушки «В разработке»: шапка и подвал у них те же, что у остальных
  // публичных страниц (components/in-development.tsx — только контент).
  // /ai-search — AI-поиск (AEO): настоящий индексируемый лендинг, а не заглушка,
  // но общий хром у него тот же, поэтому файл остаётся в контракте.
  'app/ai-search/page.tsx',
  // Сегментные хабы (2026-11-05): каждый рендерит общую шапку и подвал.
  'app/for-mid-market/page.tsx',
  'app/for-enterprise/page.tsx',
  // /mid-market/agentic-system снят 2026-11-03: продукт стал Agent OS, а адрес —
  // meta-refresh заглушкой на /agent-os (как /product и /system), поэтому общей
  // шапки у него нет намеренно. Наличие заглушки сторожит блок выше.
  'app/omnichannel-ai/page.tsx',
  'app/revenue-engine/page.tsx',
  'app/enterprise/argus/page.tsx',
  // /enterprise-os — лендинг крупного сегмента (мульти-агентные сети, HITL и
  // безопасность, выделенный SLA). Рендерит общую шапку и подвал, как /agent-os.
  'app/enterprise-os/page.tsx',
  'components/auth/auth-screen.tsx',
  'components/design/design-shell.tsx',
  // У /en нет общего layout, поэтому шапку рендерит сама страница-заглушка.
  'app/en/under-construction/page.tsx',
  // Английские страницы: у /en тоже нет общего layout, шапку и подвал рендерит
  // каждая страница сама (как и на русской главной). Их наличие и метаданные
  // сторожит отдельный tests/en-pages.test.mts.
  'app/en/page.tsx',
  'app/en/about/page.tsx',
  'app/en/cases/page.tsx',
  'app/en/concierge/page.tsx',
  'app/en/contact/page.tsx',
  'app/en/pricing/page.tsx',
  'app/en/voice/page.tsx',
  'app/en/privacy/page.tsx',
  'app/en/web/page.tsx',
  // EN-двойник AI Audience: у /en нет общего layout, поэтому страница сама
  // рендерит общую шапку и подвал.
  'app/en/ai-audience/page.tsx',
  // EN-двойники заглушек «В разработке»: у /en нет общего layout, поэтому
  // каждая страница рендерит шапку и подвал сама.
  'app/en/ai-search/page.tsx',
  'app/en/for-mid-market/page.tsx',
  'app/en/for-enterprise/page.tsx',
  // EN-двойник снятой заглушки — тоже meta-refresh на /en/agent-os и без общей
  // шапки; его контракт сторожит блок «заглушки „В разработке“» выше.
  'app/en/omnichannel-ai/page.tsx',
  'app/en/revenue-engine/page.tsx',
  'app/en/enterprise/argus/page.tsx',
  // EN-двойник Enterprise OS: у /en нет общего layout, шапку рендерит страница.
  'app/en/enterprise-os/page.tsx',
  // Грузинским страницам шапку даёт layout, а не каждая страница.
  'app/ka/layout.tsx',
];
// Страницы блога не рендерят шапку сами, а отдают контент своему shell-компоненту
// (BlogIndex/BlogArticle), который и вставляет SiteHeader. Проверяем цепочку,
// а не только верхний файл: иначе контракт «есть страница — есть шапка» ложно
// краснел на страницах с общим layout-компонентом.
const PAGE_SHELLS: Record<string, string> = {
  'app/blog/page.tsx': 'components/blog/blog-index.tsx',
  'app/blog/[slug]/page.tsx': 'components/blog/blog-article.tsx',
};
const rendersSharedHeader = (file: string) => {
  if (!exists(file)) return true; // отсутствие сторожит tests/en-pages.test.mts
  if (read(file).includes('SiteHeader')) return true;
  const shell = PAGE_SHELLS[file];
  return Boolean(shell && exists(shell) && read(shell).includes('SiteHeader'));
};
// Файлов, которых ещё нет на диске (страницы пишутся параллельно), не валим:
// их существование сторожит tests/en-pages.test.mts, а здесь важен контракт
// «есть страница — есть общая шапка».
const missingPublicPages = PUBLIC_PAGES.filter((file) => !exists(file));
const withoutHeader = PUBLIC_PAGES.filter((file) => !rendersSharedHeader(file));
check('every public page renders the shared header', withoutHeader.length === 0, withoutHeader.join(' '));
check(
  'no EN page disappears from the header contract',
  missingPublicPages.every((file) => file.startsWith('app/en/')),
  missingPublicPages.join(' '),
);
// /enterprise больше не несёт собственный header: меню, язык и тема живут в
// одной шапке сайта. Возврат локального EnterpriseHeader снова спрятал бы
// бургер с enterprise-лендинга, поэтому это сторожится отдельно.
check(
  'enterprise page has no isolated header',
  read('app/enterprise/page.tsx').includes('SiteHeader') &&
    read('app/en/enterprise/page.tsx').includes('SiteHeader') &&
    !read('components/enterprise/ui.tsx').includes('EnterpriseHeader'),
);

const OLD_HEADERS = [
  'components/navigation/unified-header.tsx',
  'components/agents/agents-header.tsx',
  'components/design/design-header.tsx',
  'components/shop/shop-header.tsx',
];
const lingering = OLD_HEADERS.filter(exists);
check('old header components are deleted', lingering.length === 0, lingering.join(' '));

/* --------------------------- сквозные требования -------------------------- */

const legacyPages = ['app/web/page.tsx', 'app/about/page.tsx', 'app/developer/page.tsx'];
check(
  'legacy pages keep the skip-link target',
  legacyPages.every((file) => read(file).includes('id="main-content"')),
);
check(
  'header is not nested into a padded container',
  !read('app/web/page.tsx').includes('<main id="main-content" className="mx-auto max-w-[1100px] px-5 sm:px-8">\n      <SiteHeader') &&
    !read('app/privacy/page.tsx').includes('<main id="main-content" className="mx-auto max-w-[1100px] px-5 sm:px-8"><SiteHeader'),
);
check('tokens define the header colour layer', read('components/ui/tokens.css').includes('--hdr-muted'));
const tokensCss = read('components/ui/tokens.css');
const monoBgValues = [...tokensCss.matchAll(/--mono-bg:\s*([^;]+);/g)].map((m) => m[1].trim());
check(
  'tokens keep one base palette for both themes',
  // `--mono-*` — базовый слой (см. комментарий в tokens.css): две базовые
  // палитры (light/dark) плюс две палитры Vercel, но только в скоупе админки.
  // Публичный слой по-прежнему один на обе темы и не растёт.
  monoBgValues.length === 4 &&
    monoBgValues[0] === '#fafafa' &&
    monoBgValues[1] === '#09090b' &&
    monoBgValues[2] === '#fcfcfc' &&
    monoBgValues[3] === '#000000',
  monoBgValues.join(' '),
);
check(
  'agentos tokens alias the base palette',
  read('components/ui/tokens.css').includes('--agentos-bg: var(--mono-bg)'),
);
check('widget is hidden while the menu is open', read('components/site-menu.tsx').includes("querySelector<HTMLElement>('[data-mono-widget]')"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
