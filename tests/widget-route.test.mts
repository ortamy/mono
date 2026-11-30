// Контекст виджета по URL: ключ клиента выбирает маршрут, а не страница.
//
// Проверяем главное, что легко сломать при правке карты маршрутов:
//   1. /admin/* и /dashboard/* виджета не получают;
//   2. у каждого живого демо свой ключ, и он совпадает с content/*.json
//      и реестром lib/pilot-clients.ts (иначе разъедутся брендинг и база знаний);
//   3. всё остальное, включая шаблоны /demo/guesthouse и /demo/autoservice,
//      получает ключ студии; /en/* — отдельный английский ключ, /ka/* — тот же
//      ключ студии, но язык маршрута ka.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MONO_MAIN_API_KEY, MONO_MAIN_EN_API_KEY, getPilotClient } from '../lib/pilot-clients.ts';
import { isAgenticRoute, isWidgetRouteExcluded, resolveWidgetRoute } from '../lib/widget-route.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

/** Ключ маршрута; null — виджета на странице нет. */
const keyOf = (pathname: string | null) => resolveWidgetRoute(pathname)?.apiKey ?? null;

// ── 1. Внутренние разделы: виджета нет ─────────────────────────────────────

for (const path of [
  '/admin',
  '/admin/',
  '/admin/leads',
  '/admin/leads/',
  '/admin/login',
  '/dashboard',
  '/dashboard/',
  '/dashboard/settings',
  '/dashboard/settings/',
  '/ai-agents/clinics-hotels',
  '/ai-agents/clinics-hotels/',
  '/ai-agents/clinics-hotels/thank-you',
  '/en/ai-agents/clinics-hotels',
  '/en/ai-agents/clinics-hotels/',
  '/agent-os',
  '/agent-os/',
  '/en/agent-os',
  '/en/agent-os/',
  '/enterprise',
  '/enterprise/',
  '/enterprise/security',
  '/en/enterprise',
  '/en/enterprise/',
  // Enterprise OS — отдельный лендинг крупного сегмента с единственным CTA в
  // Telegram: плавающий консьерж студии конкурирует за клик, как на /enterprise.
  '/enterprise-os',
  '/enterprise-os/',
  '/en/enterprise-os',
  '/en/enterprise-os/',
  // /waitlist — кампанийный лендинг пилота с единственным CTA: плавающий
  // консьерж конкурирует за клик и уводит в другой продукт.
  '/waitlist',
  '/waitlist/',
]) {
  check(`${path} is excluded`, isWidgetRouteExcluded(path), JSON.stringify(resolveWidgetRoute(path)));
  check(`${path} resolves to no widget`, keyOf(path) === null);
}

check('/ai-agents/clinics-hotels is a campaign route', isAgenticRoute('/ai-agents/clinics-hotels') && isAgenticRoute('/en/ai-agents/clinics-hotels'));
check('/agentic-foo is not a campaign route', !isAgenticRoute('/agentic-foo'));

// Граница сегмента: «administrator» — публичная страница, а не админка.
check('/administrator is public', keyOf('/administrator') === MONO_MAIN_API_KEY);
check('/administrator/foo is public', keyOf('/administrator/foo') === MONO_MAIN_API_KEY);
check('/dashboard-widget is public', keyOf('/dashboard-widget') === MONO_MAIN_API_KEY);
check('empty pathname has no widget', resolveWidgetRoute(null) === null);
check('partners stays public', keyOf('/partners/dashboard') === MONO_MAIN_API_KEY);

// ── 2. Демо: у каждого свой ключ ───────────────────────────────────────────

/**
 * Живые демо и файл, из которого страница берёт ключ. У dental-house ключа в
 * JSON нет — страница всегда подключала литерал sk_demo_dental, и карта
 * маршрутов повторяет его же.
 */
const LIVE_DEMOS: ReadonlyArray<readonly [slug: string, configPath: string | null, expected: string]> = [
  ['dental-house', null, 'sk_demo_dental'],
  ['kitchen-shop', 'content/clients/kitchen-shop.json', 'sk_demo_kitchen'],
  ['hotel-support', 'content/clients/hotel-support.json', 'sk_demo_hotel_support'],
  ['hotel', 'content/demos/hotel.json', 'sk_demo_hotel'],
  ['restaurant', 'content/demos/restaurant.json', 'sk_demo_restaurant'],
  ['beauty', 'content/demos/beauty.json', 'sk_demo_beauty'],
  ['auto', 'content/demos/auto.json', 'sk_demo_auto'],
  ['winery', 'content/demos/winery.json', 'sk_demo_winery'],
];

for (const [slug, configPath, expected] of LIVE_DEMOS) {
  // Со слэшем и без: next.config канонизирует путь со слэшем, но usePathname
  // во время навигации может отдать и короткий вариант.
  check(`/demo/${slug} uses ${expected}`, keyOf(`/demo/${slug}`) === expected, String(keyOf(`/demo/${slug}`)));
  check(`/demo/${slug}/ uses ${expected}`, keyOf(`/demo/${slug}/`) === expected);
  check(`/demo/${slug} is a registered pilot client`, getPilotClient(expected) !== null);
  check(`/demo/${slug} is a demo client`, getPilotClient(expected)?.demo === true);

  if (configPath) {
    const config = JSON.parse(read(configPath)) as { api_key?: string };
    check(`/demo/${slug} key matches ${configPath}`, config.api_key === expected, String(config.api_key));
  }
}

// ── 2b. /ai-search: виджет есть, тизер выключен ─────────────────────────────
//
// На мобильном тизер «Есть вопросы? Я онлайн!» перекрывал CTA аудита. Поэтому
// маршрут оставляет лаунчер, но получает teaser: false — и в RU, и в EN.
const aeoRu = resolveWidgetRoute('/ai-search');
check('/ai-search keeps the mono widget', aeoRu?.apiKey === MONO_MAIN_API_KEY, JSON.stringify(aeoRu));
check('/ai-search disables the teaser', aeoRu?.teaser === false);
check('/ai-search keeps the Russian launcher label', aeoRu?.lang === 'ru');

const aeoEn = resolveWidgetRoute('/en/ai-search');
check('/en/ai-search keeps the English widget', aeoEn?.apiKey === MONO_MAIN_EN_API_KEY, JSON.stringify(aeoEn));
check('/en/ai-search disables the teaser', aeoEn?.teaser === false);
check('/en/ai-search keeps the English launcher label', aeoEn?.lang === 'en');
check('/pricing keeps the default teaser', resolveWidgetRoute('/pricing')?.teaser !== false);

// ── 3. Публичные страницы студии: ключ mono ────────────────────────────────
// Подмаршрут демо остаётся в контексте клиента: /demo/hotel/<что угодно> —
// всё ещё сайт отеля, а не студия.
check('/demo/hotel/rooms keeps the hotel key', keyOf('/demo/hotel/rooms') === 'sk_demo_hotel');

for (const path of [
  '/',
  '/pricing',
  '/concierge',
  '/about',
  '/contact',
  '/cases',
  '/ai-agents',
  '/voice',
  '/login',
  '/register',
  // Витрина демо и шаблоны без своего клиента — тоже студия.
  '/demo',
  '/demo/guesthouse',
  '/demo/autoservice',
  '/demo/unknown-niche',
  // Грузинские копии студии.
  '/ka',
  '/ka/about',
]) {
  check(`${path} uses the mono key`, keyOf(path) === MONO_MAIN_API_KEY, String(keyOf(path)));
}

// ── 4. Английские копии: отдельный ключ и английская подпись ───────────────

for (const path of ['/en', '/en/', '/en/concierge', '/en/pricing', '/en/no-such-page']) {
  const context = resolveWidgetRoute(path);
  check(`${path} uses the English key`, context?.apiKey === MONO_MAIN_EN_API_KEY, JSON.stringify(context));
  check(`${path} uses the English launcher label`, context?.lang === 'en');
}

check('mono key is not the English key', MONO_MAIN_API_KEY !== MONO_MAIN_EN_API_KEY);

// ── 4b. Грузинские копии: тот же ключ студии, но язык маршрута ka ───────────

// Раньше /ka проваливался в русский хвост resolveWidgetRoute и грузил RU-виджет.
for (const path of ['/ka', '/ka/', '/ka/about', '/ka/no-such-page']) {
  const context = resolveWidgetRoute(path);
  check(
    `${path} uses the mono key with ka lang`,
    context?.apiKey === MONO_MAIN_API_KEY && context?.lang === 'ka',
    JSON.stringify(context),
  );
}

check('/en does not get the Georgian language', resolveWidgetRoute('/en')?.lang !== 'ka');
check('unknown paths fall back to ru', resolveWidgetRoute('/some-page')?.lang === 'ru');

// ── 5. Маунт и изоляция контекста в исходниках ─────────────────────────────

const layout = read('app/layout.tsx');
const globalWidget = read('components/widget/global-widget.tsx');
const launcher = read('components/widget/widget-launcher.tsx');

check('root layout mounts GlobalWidget', layout.includes('<GlobalWidget />'));
check(
  'global widget reads the pathname',
  globalWidget.includes('usePathname') && globalWidget.includes('resolveWidgetRoute(pathname)'),
);
check(
  'global widget keys the launcher by client and language',
  globalWidget.includes('key={`${context.apiKey}:${context.lang}`}'),
);
check('launcher can drop the previous widget instance', launcher.includes('teardownWidget(win)'));
check('launcher reloads the script on context change', launcher.includes('data-mono-widget-loader'));
check(
  'launcher reloads the script when only the language changes',
  launcher.includes('win.__monoWidgetLang === lang') &&
    launcher.includes('[apiKey, lang, scriptSrc, excluded, teaser]'),
);
check(
  'launcher accepts the ka language',
  /lang\?:\s*'ru'\s*\|\s*'ka'\s*\|\s*'en'/.test(launcher),
  'lang?: \'ru\' | \'ka\' | \'en\'',
);
check(
  'launcher passes the route language to widget.js',
  launcher.includes("script.setAttribute('data-lang', lang)"),
);
check(
  'launcher has a Georgian accessible label',
  launcher.includes('ჩატის გახსნა'),
);

// Ни одна страница не должна снова подключать виджет сама: иначе на неё
// вернётся захардкоженный ключ и контекст снова начнёт протекать.
for (const page of [
  'app/page.tsx',
  'app/concierge/page.tsx',
  'app/en/page.tsx',
  'app/en/concierge/page.tsx',
  'app/pricing/page.tsx',
  'app/demo/page.tsx',
  'app/demo/dental-house/page.tsx',
]) {
  check(`${page} does not mount the widget itself`, !read(page).includes('WidgetLauncher'));
}

// ── 6. Язык в public/widget.js и мягкий текст сетевой ошибки ───────────────

const widgetScript = read('public/widget.js');

// data-lang со своих страниц должен перебивать застрявший в localStorage выбор:
// иначе 'ru' с прошлого визита снова сделает /en и /ka русскими. На сторонних
// вставках без атрибута приоритет прежний (localStorage → lang документа → ru).
check(
  'widget.js reads the route language attribute',
  widgetScript.includes("getAttribute('data-lang')"),
);
check(
  'widget.js lets the route language win over the stored preference',
  widgetScript.includes('var explicitLang = Boolean(savedLanguage) && !routeLanguage;'),
);
check(
  'widget.js keeps the old priority without data-lang',
  widgetScript.includes("var lang = routeLanguage || savedLanguage || pageLanguage() || 'ru';"),
);
// У / и /ka общий api_key: после мягкой навигации RU → KA из localStorage
// поднималось русское приветствие. Одинокую реплику бота на своих страницах
// заменяем приветствием с сервера, реальный диалог не трогаем.
check(
  'widget.js replaces a stored greeting-only history on locale pages',
  widgetScript.includes('var storedGreetingOnly =') &&
    widgetScript.includes('applyConfig(config, Boolean(routeLanguage) && storedGreetingOnly)'),
);

// Task 3: вместо технического «проверьте соединение» — мягкий текст с
// предложением оставить номер. Английская строка должна совпадать дословно.
const EN_NET_ERROR =
  "I'm having trouble connecting right now. Please try again in a minute or leave your phone number.";
const RU_NET_ERROR =
  'Не получается ответить прямо сейчас. Попробуйте ещё раз через минуту или оставьте номер телефона.';
const KA_NET_ERROR =
  'ახლა ვერ გიპასუხებთ. სცადეთ თავიდან ერთ წუთში ან დატოვეთ ტელეფონის ნომერი.';
check('widget.js has the new English netError copy', widgetScript.includes(EN_NET_ERROR));
check('widget.js has the new Russian netError copy', widgetScript.includes(RU_NET_ERROR));
check('widget.js has the new Georgian netError copy', widgetScript.includes(KA_NET_ERROR));
check(
  'old English netError copy is gone',
  !widgetScript.includes('Could not get a response. Check your connection'),
);
check(
  'old Russian netError copy is gone',
  !widgetScript.includes('Не удалось получить ответ. Проверьте соединение'),
);
// configError — отдельная ошибка домена, её трогать не должны.
check(
  'configError copy is untouched',
  widgetScript.includes('The widget cannot connect: this site domain is not allowed for the key.'),
);

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
