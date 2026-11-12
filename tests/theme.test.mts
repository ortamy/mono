// Тема сайта: светлая по умолчанию, тёмная — по переключателю, одна на все страницы.
//
// Проверяем именно те места, где тема может «отвязаться»: корневой layout
// (атрибут и скрипт без вспышки), два слоя токенов (--mono-*, agentos-*),
// палитра Vercel в скоупе админки, палитра портфолио и единственный
// переключатель в шапке.
import { readFileSync } from 'node:fs';
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY, normalizeTheme } from '../lib/theme.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const layout = read('app/layout.tsx');
const tokens = read('components/ui/tokens.css');
const design = read('app/design/design.css');
const globals = read('app/globals.css');
const tailwind = read('tailwind.config.ts');
const header = read('components/site-header.tsx');
const menu = read('components/site-menu.tsx');
const theme = read('lib/theme.ts');
const adminLayout = read('app/admin/layout.tsx');

/* ------------------------------- корень ---------------------------------- */

check('html несёт светлую тему по умолчанию', layout.includes('data-theme="light"'));
check('html помечен suppressHydrationWarning', layout.includes('suppressHydrationWarning'));
check('скрипт темы подключён в head', layout.includes('THEME_INIT_SCRIPT') && layout.includes('<head>'));
check('скрипт темы — до отрисовки, инлайн', THEME_INIT_SCRIPT.includes('document.documentElement.setAttribute'));
check('скрипт читает сохранённый ключ', THEME_INIT_SCRIPT.includes(THEME_STORAGE_KEY));
check('нормализация темы: всё кроме dark — light', normalizeTheme('dark') === 'dark' && normalizeTheme(null) === 'light' && normalizeTheme('system') === 'light');

/* ------------------------------- токены ---------------------------------- */

check('светлая тема объявлена в :root', /:root,\s*\[data-theme='light'\]\s*\{[^}]*--mono-bg:\s*#fafafa/i.test(tokens));
check('тёмная тема — отдельный блок', /\[data-theme='dark'\]\s*\{[^}]*--mono-bg:\s*#09090b/i.test(tokens));
check('текст в тёмной теме светлый', /\[data-theme='dark'\]\s*\{[^}]*--mono-ink:\s*#fafafa/i.test(tokens));
check('--agentos-* ссылаются на --mono-*', tokens.includes('--agentos-bg: var(--mono-bg)'));
// Публичный хром — Vercel Dark (Pure Black): шапка и анонс всегда чёрные, в
// обеих темах. Поэтому --hdr-* — фиксированные значения, а не ссылки на
// --mono-* (в светлой теме ink тёмный и шапка стала бы белой).
check(
  '--hdr-* — постоянный чёрный хром, не тема страницы',
  tokens.includes('--hdr-bg: #000000') &&
    tokens.includes('--hdr-ink: #ffffff') &&
    tokens.includes('--hdr-line: #262626') &&
    tokens.includes('--hdr-accent-bg: #ffffff'),
);
check(
  'тёмная тема не перекрашивает публичный хром',
  !/\[data-theme='dark'\]\s*\{[^}]*--hdr-bg:/i.test(tokens),
);

/* ------------------------- палитра Vercel в админке ----------------------- */

check('маркер палитры стоит в серверном каркасе /admin', adminLayout.includes('data-admin-scope'));
check(
  'палитра Vercel ограничена админкой',
  tokens.includes('html:has([data-admin-scope])') &&
    /html:has\(\[data-admin-scope\]\)\[data-theme='dark'\]\s*\{[^}]*--mono-bg:\s*#000000/i.test(tokens),
);
check(
  'скоуп админки не трогает семантику и материалы',
  !/html:has\(\[data-admin-scope\][^}]*--mono-(up|down|llm|neon|island|inverse|glass|scrim)\s*:/i.test(
    tokens,
  ),
);
check(
  'публичная палитра осталась прежней',
  /:root,\s*\[data-theme='light'\]\s*\{[^}]*--mono-bg:\s*#fafafa/i.test(tokens) &&
    /\[data-theme='dark'\]\s*\{[^}]*--mono-bg:\s*#09090b/i.test(tokens),
);
check(
  'публичный :root не получает shadcn-имён',
  // Первое объявление --background идёт уже в admin-скоупе, а не в базовых
  // блоках. Сравнение по позиции, а не по regex: в комментариях встречается
  // `:root`, и жадный шаблон дал бы ложное срабатывание.
  tokens.indexOf('--background:') > tokens.indexOf('html:has([data-admin-scope])'),
);
// Инверсия остаётся тёмной CTA-поверхностью и в тёмной теме: два базовых
// объявления плюс скоуп `.bg-agentos-inverse`, который перекрашивает сам блок,
// не ломая текст ink-кнопок (он живёт на сырых inverse-токенах).
check(
  'инверсный блок объявлен в обеих темах и остаётся тёмным в dark',
  (tokens.match(/--mono-inverse-bg:/g) || []).length === 3 &&
    tokens.includes("[data-theme='dark'] .bg-agentos-inverse") &&
    /\[data-theme='dark'\]\s*\{[^}]*--mono-inverse-bg:\s*#fafafa/i.test(tokens),
);
check('атрибут data-chrome больше не используется', !tokens.includes('data-chrome') && !header.includes('data-chrome'));

/* --------------------------- Tailwind и legacy ---------------------------- */

check(
  'цвета Tailwind — переменные, а не хардкод',
  /ink:\s*'var\(--agentos-ink\)'/.test(tailwind) && /bg:\s*'var\(--agentos-bg\)'/.test(tailwind),
);
check('в tailwind нет hex-значений палитры', !/#[0-9a-f]{6}/i.test(tailwind.split('colors:')[1]?.split('borderRadius')[0] ?? ''));

/* --------------------------- контракт shadcn ------------------------------ */

const componentsJson = JSON.parse(read('components.json'));
check(
  'shadcn настроен на Tailwind 3, без v4-стиля',
  componentsJson.style === 'new-york' &&
    componentsJson.tailwind?.config === 'tailwind.config.ts' &&
    componentsJson.tailwind?.css === 'app/globals.css' &&
    componentsJson.tailwind?.cssVariables === true,
);
check(
  'Tailwind отдаёт классы контракта shadcn',
  /background:\s*'var\(--background\)'/.test(tailwind) &&
    /muted:\s*\{[^}]*DEFAULT:\s*'var\(--muted\)'/.test(tailwind) &&
    /border:\s*'var\(--border\)'/.test(tailwind),
);
check(
  'мост shadcn объявлен в admin-скоупе',
  tokens.includes('--background: var(--mono-bg)') &&
    tokens.includes('--muted-foreground: var(--mono-muted)') &&
    tokens.includes('--destructive-foreground: var(--mono-accent-ink)'),
);
check(
  'дефолтный бордер админки не бьёт утилиты',
  tokens.includes(':where(html:has([data-admin-scope])) body *'),
);
check(
  'legacy-переменные globals.css удалены',
  !/(^|[^-\w])var\(--(bg|surface|card|line|muted|white)\)/.test(globals) &&
    !globals.includes('--bg:var(--mono-bg)'),
);
check(
  'globals.css читает токены напрямую',
  globals.includes('background:var(--mono-bg)') && globals.includes('color:var(--mono-ink)'),
);
check(
  'globals.css не задаёт тёмный фон напрямую',
  !/--bg:#09090b/.test(globals),
);
check(
  'портфолио больше не прибито к одной теме',
  !/\.design-scope\s*,\s*\[data-theme/.test(design) && !design.includes(".design-scope[data-theme='dark']"),
);
check('палитра портфолио живёт под [data-theme]', design.includes("[data-theme='light']") && design.includes("[data-theme='dark']"));

/* ------------------------------ переключатель ---------------------------- */

check('шапка рендерит переключатель темы', header.includes('ThemeToggle'));
check('в меню дубля нет — переключатель один', !menu.includes('ThemeToggle') && !menu.includes('onToggleTheme'));
check('переключатель описан в lib/theme.ts', theme.includes('applyTheme') && theme.includes('THEME_STORAGE_KEY'));
check('старый ключ портфолио читается для совместимости', theme.includes("'design-theme'"));

/* ------------------------- страницы без своей темы ----------------------- */

const PAGES = [
  'app/page.tsx',
  'app/about/page.tsx',
  'app/web/page.tsx',
  'app/contact/page.tsx',
  'app/privacy/page.tsx',
  'app/pricing/page.tsx',
  'app/login/page.tsx',
  'app/not-found.tsx',
  // /agent-os следует общему переключателю темы; тёмный скоуп ставит только
  // мокап консоли в hero (проверяется ниже), а не обёртка страницы.
  'app/agent-os/page.tsx',
  'app/en/agent-os/page.tsx',
  // Enterprise OS — лендинг крупного сегмента: следует общему переключателю
  // темы, как /agent-os и /enterprise, и не включает свой скоуп.
  'app/enterprise-os/page.tsx',
  'app/en/enterprise-os/page.tsx',
  'components/auth/auth-screen.tsx',
  'components/docs/DocsReader.tsx',
  // Публичная документация /docs следует общему переключателю темы: своих
  // data-theme ни индекс, ни страница документа, ни каркас не задают.
  'app/docs/page.tsx',
  'app/docs/[slug]/page.tsx',
  'components/docs/PublicDocsLayout.tsx',
  'components/design/design-shell.tsx',
];
const withOwnTheme = PAGES.filter((file) => /data-theme=/.test(read(file)));
check('страницы не задают тему сами', withOwnTheme.length === 0, withOwnTheme.join(' '));

// Мокап консоли — единственная тёмная поверхность на светлой странице: он сам
// включает тёмный скоуп, чтобы читаться как продуктовый скриншот.
const dashboard = read('components/agent-os/dashboard.tsx');
check(
  'мокап /agent-os остаётся тёмным в обеих темах',
  dashboard.includes('data-theme="dark"') &&
    dashboard.includes('agentos-dark-scope') &&
    dashboard.includes('agent-os-mockup'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
