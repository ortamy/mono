// Верхний анонс Agent Marketplace: правила показа, тексты, аналитика и
// контракт со sticky-шапкой.
//
// Тест не запускает браузер: решения о показе — чистые функции, а разметка и
// CSS проверяются по исходникам. Главные регрессии, которые он сторожит:
//  - баннер появляется на странице каталога /agents и дублирует CTA;
//  - sticky-шапка уезжает под fixed-бар, потому что top не сдвинули;
//  - закрытие перестало сохраняться, и баннер возвращается после перезагрузки;
//  - событие уходит без banner_id или под чужим именем.
import { readFileSync } from 'node:fs';

import {
  ANNOUNCEMENT_ATTR,
  ANNOUNCEMENT_COPY,
  ANNOUNCEMENT_EVENT,
  ANNOUNCEMENT_ID,
  ANNOUNCEMENT_INIT_SCRIPT,
  ANNOUNCEMENT_OPEN,
  ANNOUNCEMENT_STORAGE_KEY,
  MARKETPLACE_SEEN_KEY,
  announcementLang,
  announcementShouldShow,
  isAnnouncementPath,
  isMarketplacePath,
  normalizeAnnouncementPath,
} from '../lib/announcement.ts';
import { GOALS } from '../lib/metrika.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

/* ------------------------------ маршруты ---------------------------------- */

check('нормализация пути убирает хвостовой слэш', normalizeAnnouncementPath('/ai-agents/') === '/ai-agents');
check('нормализация пути сохраняет корень', normalizeAnnouncementPath('/') === '/');
check('нормализация склеивает относительный путь', normalizeAnnouncementPath('ai-agents') === '/ai-agents');

check('главная показывает анонс', isAnnouncementPath('/') && isAnnouncementPath('/en'));
check(
  'раздел AI-агентов показывает анонс',
  isAnnouncementPath('/ai-agents') &&
    isAnnouncementPath('/ai-agents/') &&
    isAnnouncementPath('/ai-agents/work/support-furniture') &&
    isAnnouncementPath('/en/ai-agents') &&
    isAnnouncementPath('/en/ai-agents/work/foo/'),
);
check(
  'страницы каталога анонс не показывают',
  !isAnnouncementPath('/agents') &&
    !isAnnouncementPath('/agents/') &&
    !isAnnouncementPath('/agents/some-slug') &&
    !isAnnouncementPath('/en/agents') &&
    !isAnnouncementPath('/en/agents/foo') &&
    isMarketplacePath('/agents') &&
    isMarketplacePath('/en/agents/'),
);
check(
  'остальные страницы анонс не показывают',
  ['/pricing', '/concierge', '/agent-os', '/en/pricing', '/blog', '/ka', '/ka/ai-agents'].every(
    (path) => !isAnnouncementPath(path),
  ) && !isMarketplacePath('/pricing'),
);
check('KA исключён из анонса', announcementLang('/ka/ai-agents') === null);
check('RU и EN распознаются', announcementLang('/ai-agents') === 'ru' && announcementLang('/en/ai-agents') === 'en');

check(
  'показ выключается закрытием',
  announcementShouldShow('/ai-agents', true, false) === false &&
    announcementShouldShow('/ai-agents', false, false) === true,
);
check(
  'показ выключается визитом в магазин в сессии',
  announcementShouldShow('/ai-agents', false, true) === false,
);
check(
  'маршрут важнее хранилищ',
  announcementShouldShow('/agents', false, false) === false &&
    announcementShouldShow('/', false, false) === true,
);

/* ------------------------------- тексты ----------------------------------- */

const words = (value: string) =>
  value
    .replace(/[—–-]/g, ' ')
    .split(/\s+/)
    .filter((token) => /[A-Za-zА-Яа-яЁё0-9]/.test(token));

for (const lang of ['ru', 'en'] as const) {
  const copy = ANNOUNCEMENT_COPY[lang];
  check(`${lang}: полный текст не длиннее 8 слов`, words(copy.desktop).length <= 8, String(words(copy.desktop).length));
  check(`${lang}: мобильный текст короче полного`, words(copy.mobile).length < words(copy.desktop).length);
  check(`${lang}: CTA не длиннее 2 слов`, words(copy.cta).length <= 2, copy.cta);
  check(
    `${lang}: есть ссылка на каталог`,
    copy.href === (lang === 'en' ? '/en/agents/' : '/agents/'),
  );
  check(`${lang}: крестик подписан`, copy.close.trim().length > 0 && copy.label.trim().length > 0);
}

check('RU ведёт на каталог', ANNOUNCEMENT_COPY.ru.href === '/agents/');
check('EN ведёт на каталог', ANNOUNCEMENT_COPY.en.href === '/en/agents/');
check('id анонса стабилен', ANNOUNCEMENT_ID === 'marketplace_launch');

/* ---------------------------- хранилища и скрипт -------------------------- */

check('ключ закрытия — в localStorage', ANNOUNCEMENT_STORAGE_KEY === 'mono.announcement.marketplace_launch');
check('ключ визита — в sessionStorage', MARKETPLACE_SEEN_KEY === 'mono.marketplace.seen');
check(
  'init-скрипт читает оба ключа и ставит атрибут',
  ANNOUNCEMENT_INIT_SCRIPT.includes(ANNOUNCEMENT_STORAGE_KEY) &&
    ANNOUNCEMENT_INIT_SCRIPT.includes(MARKETPLACE_SEEN_KEY) &&
    ANNOUNCEMENT_INIT_SCRIPT.includes(ANNOUNCEMENT_ATTR) &&
    ANNOUNCEMENT_INIT_SCRIPT.includes(ANNOUNCEMENT_OPEN) &&
    ANNOUNCEMENT_INIT_SCRIPT.includes('document.documentElement.setAttribute'),
);
check(
  'init-скрипт скрывает анонс на страницах каталога',
  ANNOUNCEMENT_INIT_SCRIPT.includes("base==='/agents'"),
);
check('событие смены анонса объявлено', ANNOUNCEMENT_EVENT === 'mono:announcementchange');

/* ------------------------------ компонент --------------------------------- */

const banner = read('components/layout/announcement-banner.tsx');
const layout = read('app/layout.tsx');
const globals = read('app/globals.css');
const events = read('lib/announcement-events.ts');

check('баннер — клиентский компонент', banner.startsWith("'use client';") || banner.includes("'use client';"));
// 2026-11-09: анонс переведён с GlassPanel на сплошной чёрный хром. Стекло,
// blur и градиентная кнопка ушли — остались чёрный фон, белый текст и одна
// волосяная граница.
check(
  'баннер — сплошная чёрная полоса, без GlassPanel',
  banner.includes('className="announcement-banner"') &&
    !banner.includes("from '@/components/ui/glass'") &&
    !banner.includes('<GlassPanel'),
);
check(
  'CTA анонса — прозрачная с белой обводкой',
  banner.includes('border-[var(--hdr-ink)]') &&
    banner.includes('text-[var(--hdr-ink)]') &&
    !banner.includes('announcement-banner__cta'),
);
check('баннер монтируется в корневом layout', layout.includes("from '@/components/layout/announcement-banner'") && layout.includes('<AnnouncementBanner />'));
check(
  'баннер стоит выше страницы',
  layout.indexOf('<AnnouncementBanner />') > 0 &&
    layout.indexOf('<AnnouncementBanner />') < layout.indexOf('{children}'),
);
check('init-скрипт подключён в head', layout.includes('ANNOUNCEMENT_INIT_SCRIPT') && layout.includes('mono-announcement-init'));
check('крестик сохраняет закрытие', banner.includes('dismissAnnouncement') && read('lib/announcement.ts').includes('writeFlag(ANNOUNCEMENT_STORAGE_KEY'));
check('site-header.tsx не знает про баннер', !read('components/site-header.tsx').includes('announcement'));
check('клик и показ отправляются в аналитику', banner.includes("trackAnnouncementEvent('banner_click'") && banner.includes("trackAnnouncementEvent('banner_impression'"));
check(
  'события несут banner_id',
  events.includes('banner_id: ANNOUNCEMENT_ID') && events.includes('GOALS.bannerClick') && events.includes('GOALS.bannerImpression'),
);
check(
  'цели Метрики добавлены',
  GOALS.bannerClick === 'banner_click' && GOALS.bannerImpression === 'banner_impression',
);
check('показ не дублируется на одном маршруте', banner.includes('impressions.current.has(key)'));

/* --------------------------------- CSS ------------------------------------ */

check(
  'бар fixed и скрыт по умолчанию',
  /\.announcement-banner\s*\{[\s\S]*?position:\s*fixed/.test(globals) &&
    /\.announcement-banner\s*\{[\s\S]*?display:\s*none/.test(globals) &&
    /\.announcement-banner\s*\{[\s\S]*?background-color:\s*var\(--hdr-bg\)/.test(globals),
);
check(
  'открытый бар показывается по атрибуту',
  /html\[data-announcement='open'\]\s+\.announcement-banner\s*\{[^}]*display:\s*block/.test(globals),
);
check(
  'body резервирует высоту бара',
  /html\[data-announcement='open'\]\s+body\s*\{[^}]*padding-top:\s*var\(--announcement-banner-height\)/.test(globals),
);
check(
  'sticky-шапка сдвигается на высоту бара',
  /html\[data-announcement='open'\]\s+header\.sticky\s*\{[^}]*top:\s*var\(--announcement-banner-height\)/.test(globals),
);
check('высота бара задана один раз', globals.includes('--announcement-banner-height: 44px'));
// Vercel Dark (Pure Black): у анонса больше нет ни градиента, ни цветной
// кромки, ни blur. Проверяем не «стало красивее», а что старый материал не
// вернулся случайно: правило ищется только в блоке анонса.
const announcementCss = globals.slice(globals.indexOf('/* ===== Верхний анонс'));
check(
  'у анонса нет градиента, blur и цветной кромки',
  announcementCss.length > 0 &&
    !announcementCss.includes('linear-gradient') &&
    !announcementCss.includes('backdrop-filter') &&
    !announcementCss.includes('color-mix') &&
    !announcementCss.includes('::after'),
);
check(
  'в баннере нет новых HEX',
  !/(?:#[0-9a-fA-F]{3,8})(?![0-9a-zA-Z])/.test(banner.replace(/\/\*[\s\S]*?\*\//g, '')),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
