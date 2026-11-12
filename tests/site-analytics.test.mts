// Собственный счётчик просмотров сайта (миграция 059).
//
// Проверяем без БД: фильтры proxy (боты, prefetch, RSC, служебные разделы),
// классификацию источников, устройство, нормализацию путей и агрегат для
// дашборда. Запись в Supabase в тесте отключена — как в остальных тестах
// проекта, SUPABASE_* удаляются до импорта.
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const {
  MAX_PATH_LENGTH,
  classifySource,
  detectDevice,
  isBotUserAgent,
  isExcludedPath,
  normalizeHost,
  normalizePath,
  pageViewFor,
  parseReferrerHost,
} = await import('../lib/site-analytics.ts');

const { buildSiteSummary } = await import('../lib/admin/metrics.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_UA =
  'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_TABLET_UA =
  'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/* ------------------------------ боты и устройства ------------------------------ */

check('Googlebot is a bot', isBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'));
check('empty UA is a bot', isBotUserAgent(null) && isBotUserAgent('') && isBotUserAgent('   '));
check('curl is a bot', isBotUserAgent('curl/8.4.0'));
check('telegram preview is a bot', isBotUserAgent('TelegramBot (like TwitterBot)'));
check('real Chrome is not a bot', !isBotUserAgent(BROWSER_UA));
check('iPhone Safari is not a bot', !isBotUserAgent(IPHONE_UA));
check('iPhone → mobile', detectDevice(IPHONE_UA) === 'mobile', detectDevice(IPHONE_UA));
check('iPad → tablet', detectDevice(IPAD_UA) === 'tablet', detectDevice(IPAD_UA));
check('Android tablet → tablet', detectDevice(ANDROID_TABLET_UA) === 'tablet', detectDevice(ANDROID_TABLET_UA));
check('desktop Chrome → desktop', detectDevice(BROWSER_UA) === 'desktop', detectDevice(BROWSER_UA));
check('client hint ?1 without UA markers → mobile', detectDevice('', '?1') === 'mobile');
check('no UA but hint ?0 → desktop', detectDevice(null, '?0') === 'desktop');

/* ---------------------------------- хосты ---------------------------------- */

check('host normalized: www + port + case', normalizeHost('WWW.Mono.IM:3000') === 'mono.im', String(normalizeHost('WWW.Mono.IM:3000')));
check('localhost rejected (no dot)', normalizeHost('localhost') === null);
check('garbage host rejected', normalizeHost('__bad host__') === null);
check('referrer host extracted', parseReferrerHost('https://google.com/search?q=1') === 'google.com');
check('javascript: referrer rejected', parseReferrerHost('javascript:alert(1)') === null);
check('empty referrer is direct', parseReferrerHost(null) === null);

/* --------------------------------- источники -------------------------------- */

check('no referrer → direct', classifySource(null, null, 'mono.im') === 'direct');
check('google.com → google', classifySource('google.com') === 'google');
check('google.co.uk → google', classifySource('www.google.co.uk') === 'google');
check('m.facebook.com → facebook', classifySource('m.facebook.com') === 'facebook');
check('l.instagram.com → instagram', classifySource('l.instagram.com') === 'instagram');
check('t.me → telegram', classifySource('t.me') === 'telegram');
check('lnkd.in → linkedin', classifySource('lnkd.in') === 'linkedin');
check('own host → direct', classifySource('mono.im', null, 'mono.im') === 'direct');
check('own subdomain → direct', classifySource('www.mono.im', null, 'mono.im') === 'direct');
check('unknown site → other', classifySource('news.ycombinator.com') === 'other');
check('utm newsletter → email', classifySource(null, 'newsletter') === 'email');
check('utm tg → telegram', classifySource(null, 'tg') === 'telegram');
check('utm beats referrer', classifySource('google.com', 'telegram') === 'telegram');
check('unknown utm → other', classifySource(null, 'some-blog') === 'other');
check('bad utm shape ignored → direct', classifySource(null, 'has spaces') === 'direct');

/* ----------------------------------- пути ----------------------------------- */

check('trailing slash stripped', normalizePath('/blog/case/') === '/blog/case', String(normalizePath('/blog/case/')));
check('root stays root', normalizePath('/') === '/');
check('double slashes collapsed', normalizePath('//a//b') === '/a/b', String(normalizePath('//a//b')));
check('relative path rejected', normalizePath('blog') === null);
check('empty path rejected', normalizePath('') === null);
check('control chars rejected', normalizePath('/x/\u0007') === null);
const longPath = '/' + 'a'.repeat(300);
const normalizedLong = normalizePath(longPath) ?? '';
check('long path capped', normalizedLong.length <= MAX_PATH_LENGTH, String(normalizedLong.length));
check('/admin excluded', isExcludedPath('/admin') && isExcludedPath('/admin/leads'));
// /docs — публичная документация, обычный трафик сайта. Внутренние документы
// команды живут в /admin/docs и отсекаются префиксом /admin.
check('/docs is public traffic', !isExcludedPath('/docs') && !isExcludedPath('/docs/api-reference'));
check('/dashboard excluded', isExcludedPath('/dashboard/overview'));
check('/partners excluded', isExcludedPath('/partners'));
check('/api excluded', isExcludedPath('/api/health'));
check('static file excluded', isExcludedPath('/og.png') && isExcludedPath('/sitemap.xml'));
check('normal page not excluded', !isExcludedPath('/pricing') && !isExcludedPath('/blog'));

/* -------------------------------- фильтр proxy ------------------------------- */

interface FakeRequest {
  method?: string;
  pathname?: string;
  search?: string;
  headers?: Record<string, string>;
  hasAdminCookie?: boolean;
}

function request(over: FakeRequest = {}) {
  const headers: Record<string, string> = {
    'user-agent': BROWSER_UA,
    accept: 'text/html,application/xhtml+xml',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-dest': 'document',
    host: 'mono.im',
    ...(over.headers || {}),
  };
  return {
    method: over.method ?? 'GET',
    pathname: over.pathname ?? '/',
    search: over.search ?? '',
    hasAdminCookie: over.hasAdminCookie ?? false,
    header: (name: string) => headers[name.toLowerCase()] ?? null,
  };
}

const normal = pageViewFor(request());
check('normal navigation is counted', normal !== null);
check('path normalized in payload', normal?.path === '/');
check('payload defaults: direct + desktop', normal?.source === 'direct' && normal?.device === 'desktop');
check('trailing slash in payload', pageViewFor(request({ pathname: '/pricing/' }))?.path === '/pricing');
check('POST not counted', pageViewFor(request({ method: 'POST' })) === null);
check('admin cookie not counted', pageViewFor(request({ hasAdminCookie: true })) === null);
check('/admin not counted', pageViewFor(request({ pathname: '/admin' })) === null);
check(
  '/docs is counted as a page view',
  pageViewFor(request({ pathname: '/docs' })) !== null &&
    pageViewFor(request({ pathname: '/docs/api-reference/' }))?.path === '/docs/api-reference',
);
check('/dashboard not counted', pageViewFor(request({ pathname: '/dashboard/leads' })) === null);
check('/api not counted', pageViewFor(request({ pathname: '/api/health' })) === null);
check('_next asset not counted', pageViewFor(request({ pathname: '/_next/static/chunk.js' })) === null);
check('static asset not counted', pageViewFor(request({ pathname: '/og.png' })) === null);
check('RSC query not counted', pageViewFor(request({ search: '?_rsc=1abc' })) === null);
check('router prefetch not counted', pageViewFor(request({ headers: { 'next-router-prefetch': '1' } })) === null);
check('purpose: prefetch not counted', pageViewFor(request({ headers: { purpose: 'prefetch' } })) === null);
check('sec-fetch-mode cors not counted', pageViewFor(request({ headers: { 'sec-fetch-mode': 'cors' } })) === null);
check('sec-fetch-dest image not counted', pageViewFor(request({ headers: { 'sec-fetch-dest': 'image' } })) === null);
check('json accept not counted', pageViewFor(request({ headers: { accept: 'application/json' } })) === null);
check('bot UA not counted', pageViewFor(request({ headers: { 'user-agent': 'Googlebot/2.1' } })) === null);
check('bot-less API-like request not counted', pageViewFor(request({ headers: { 'user-agent': '' } })) === null);
check('utm source in payload', pageViewFor(request({ search: '?utm_source=newsletter' }))?.source === 'email');
check(
  'external referrer in payload',
  pageViewFor(request({ headers: { referer: 'https://t.me/monochannel' } }))?.source === 'telegram',
);
check(
  'referrer host stored',
  pageViewFor(request({ headers: { referer: 'https://www.google.com/search' } }))?.referrerHost === 'google.com',
);
check(
  'iphone navigation → mobile',
  pageViewFor(request({ headers: { 'user-agent': IPHONE_UA } }))?.device === 'mobile',
);

/* -------------------------------- агрегат UI -------------------------------- */

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-11-01T12:00:00Z');

function view(daysAgo: number, over: Record<string, unknown> = {}) {
  return {
    path: '/',
    referrerHost: null,
    source: 'direct',
    device: 'mobile',
    createdAt: new Date(NOW.getTime() - daysAgo * DAY_MS).toISOString(),
    ...over,
  };
}

const empty = buildSiteSummary(null, NOW);
check('missing table → unavailable', empty.source === 'unavailable');
check('unavailable keeps 30 empty days', empty.series.length === 30, String(empty.series.length));
check('unavailable has three devices', empty.devices.length === 3);
check('unavailable is not "0 views" lie', empty.totalViews === 0 && empty.sources.length === 0);

const rows = [
  view(1, { source: 'google', path: '/blog/case', device: 'mobile' }),
  view(2, { source: 'google', path: '/blog/case', device: 'mobile' }),
  view(3, { source: 'google', path: '/blog/case', device: 'desktop' }),
  view(4, { source: 'google', path: '/pricing', device: 'mobile' }),
  view(2, { source: 'telegram', path: '/pricing', device: 'desktop' }),
  view(3, { source: 'telegram', path: '/pricing', device: 'desktop' }),
  view(20, { source: 'other', path: '/about', device: 'tablet' }),
  // Предыдущее окно (31–60 дней назад): только для дельты.
  view(40, { source: 'yandex', path: '/blog/case', device: 'desktop' }),
];

const summary = buildSiteSummary(rows, NOW);
check('total views for 30 days', summary.totalViews === 7, String(summary.totalViews));
check('previous window counted separately', summary.previousViews === 1, String(summary.previousViews));
check('delta vs previous window', summary.deltaPct === 600, String(summary.deltaPct));
check('series has 30 days', summary.series.length === 30, String(summary.series.length));
check(
  'series sums to total',
  summary.series.reduce((total, point) => total + point.value, 0) === 7,
);
check('top source first', summary.sources[0]?.id === 'google' && summary.sources[0]?.count === 4);
check(
  'sources sorted desc',
  summary.sources.map((entry) => entry.count).join(',') === '4,2,1',
  summary.sources.map((entry) => entry.id + ':' + entry.count).join(' '),
);
check('previous-window source not in top', !summary.sources.some((entry) => entry.id === 'yandex'));
check('no rest when <= 5 sources', summary.restSources === 0 && summary.restSourceViews === 0);
check('top pages', summary.paths[0]?.id === '/blog/case' && summary.paths[0]?.count === 3, summary.paths.map((p) => p.id).join(' '));
check('paths sorted desc', summary.paths.map((entry) => entry.count).join(',') === '3,3,1');
check('devices fixed order', summary.devices.map((entry) => entry.id).join(',') === 'mobile,desktop,tablet');
check(
  'device counts',
  summary.devices.map((entry) => entry.count).join(',') === '3,3,1',
  summary.devices.map((entry) => entry.id + ':' + entry.count).join(' '),
);

// Больше пяти источников: остальное должно быть сведено в restSources.
const manySources = ['direct', 'google', 'yandex', 'telegram', 'linkedin', 'facebook', 'instagram', 'email'];
const many = buildSiteSummary(
  manySources.map((source, index) => view(1 + index, { source, path: '/page-' + index })),
  NOW,
);
check('top limited to 5', many.sources.length === 5, String(many.sources.length));
check('rest sources counted', many.restSources === 3, String(many.restSources));
check('rest views summed', many.restSourceViews === 3, String(many.restSourceViews));
check('top pages limited to 5', many.paths.length === 5, String(many.paths.length));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
