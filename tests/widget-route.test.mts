// Контекст виджета по URL: ключ клиента выбирает маршрут, а не страница.
//
// Проверяем главное, что легко сломать при правке карты маршрутов:
//   1. /admin/* и /dashboard/* виджета не получают;
//   2. у каждого живого демо свой ключ, и он совпадает с content/*.json
//      и реестром lib/pilot-clients.ts (иначе разъедутся брендинг и база знаний);
//   3. всё остальное, включая шаблоны /demo/guesthouse и /demo/autoservice,
//      получает ключ студии; /en/* — отдельный английский ключ.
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
  '/agentic',
  '/agentic/',
  '/agentic/thank-you',
  '/en/agentic',
  '/en/agentic/',
  '/agent-os',
  '/agent-os/',
  '/en/agent-os',
  '/en/agent-os/',
  '/enterprise',
  '/enterprise/',
  '/enterprise/security',
  '/en/enterprise',
  '/en/enterprise/',
]) {
  check(`${path} is excluded`, isWidgetRouteExcluded(path), JSON.stringify(resolveWidgetRoute(path)));
  check(`${path} resolves to no widget`, keyOf(path) === null);
}

check('/agentic is a campaign route', isAgenticRoute('/agentic') && isAgenticRoute('/en/agentic'));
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
  '/agents',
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

// ── 5. Маунт и изоляция контекста в исходниках ─────────────────────────────

const layout = read('app/layout.tsx');
const globalWidget = read('components/widget/global-widget.tsx');
const launcher = read('components/widget/widget-launcher.tsx');

check('root layout mounts GlobalWidget', layout.includes('<GlobalWidget />'));
check(
  'global widget reads the pathname',
  globalWidget.includes('usePathname') && globalWidget.includes('resolveWidgetRoute(pathname)'),
);
check('global widget keys the launcher by client', globalWidget.includes('key={context.apiKey}'));
check('launcher can drop the previous widget instance', launcher.includes('teardownWidget(win)'));
check('launcher reloads the script on context change', launcher.includes('data-mono-widget-loader'));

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

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
