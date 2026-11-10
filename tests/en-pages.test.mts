// Английская версия сайта под /en: страницы, hreflang, общий хром и чистота
// английского текста.
//
// Это страж от трёх типов регрессий, которые уже случались при локализации:
//  - страница есть в меню, но файла нет (404 вместо английской версии);
//  - страница отрендерилась без общей шапки/подвала (клиент выпадает из навигации);
//  - в английскую страницу уехал русский текст из скопированного компонента или
//    JSON. Комментарии на русском — конвенция репозитория и разрешены, видимый
//    текст и строковые данные — только английские.
import { existsSync, readFileSync } from 'node:fs';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

/**
 * Английские страницы под /en. /en/ai-agents и /en/blog появились раньше и
 * проверяются отдельно (tests/agents-en.test.mts), а заглушка
 * /en/under-construction/ — служебная, её текст не маркетинговый.
 */
const EN_PAGES = [
  'app/en/page.tsx',
  // /en/agents — the English twin of the agent catalog: the catalog moved off
  // the home page to its own e-commerce route (RU /agents). Hreflang pair,
  // shared chrome and sitemap entry are checked below.
  'app/en/agents/page.tsx',
  // /en/industries — EN twin of the /industries index behind the header's
  // "All industries" item. The three commercial industry landings are still
  // RU-only, so the cards link to them (narrow exception, as in the header).
  'app/en/industries/page.tsx',
  'app/en/concierge/page.tsx',
  'app/en/pricing/page.tsx',
  'app/en/contact/page.tsx',
  'app/en/privacy/page.tsx',
  'app/en/terms/page.tsx',
  'app/en/about/page.tsx',
  'app/en/web/page.tsx',
  'app/en/voice/page.tsx',
  'app/en/cases/page.tsx',
  'app/en/ai-agents/clinics-hotels/page.tsx',
  'app/en/agent-os/page.tsx',
  'app/en/enterprise/page.tsx',
  // /en/partners — английский двойник /partners: партнёрская программа с тремя
  // high-ticket уровнями. Собирается из общего PartnerLanding, страница тонкая.
  'app/en/partners/page.tsx',
  // AI Audience — полноценный продуктовый лендинг с RU-двойником /ai-audience.
  'app/en/ai-audience/page.tsx',
  // /en/omnichannel-ai и /en/revenue-engine —
  // индексируемые лендинги среднего сегмента (Omnichannel AI и Revenue Engine):
  // полноценные EN-страницы с шапкой, подвалом, hreflang и парой в sitemap.
  // Реестр заглушек lib/dev-pages.ts теперь пуст: последняя плашка вышла
  // 2026-11-04 вместе с лендингом «Омниканального ИИ».
  // Бывший /en/mid-market/agentic-system сюда больше не входит: продукт стал
  // Agent OS (/en/agent-os), а старый адрес — meta-refresh заглушка на него
  // (как /en/system на /en/for-small-business), поэтому общей шапки и buildMetadata у
  // него нет намеренно. Русские двойники — app/mid-market/*, их существование и
  // noindex сторожит tests/site-header.test.mts.
  // A.R.G.U.S. — индексируемый лендинг безопасности ИИ, пара к
  // app/enterprise/argus; его метаданные и sitemap проверяет tests/argus.test.mts.
  // /en/ai-search — AI Search (AEO), бывший Lead Gen System: настоящий
  // индексируемый продуктовый лендинг, страница индексируется и входит в
  // app/sitemap.ts. Русский двойник — app/ai-search/page.tsx.
  'app/en/ai-search/page.tsx',
  'app/en/omnichannel-ai/page.tsx',
  'app/en/revenue-engine/page.tsx',
  'app/en/enterprise/argus/page.tsx',
  // /en/enterprise-os — EN-двойник нового лендинга крупного сегмента
  // (мульти-агентные сети, HITL и безопасность, выделенный SLA). Пара
  // app/enterprise-os ↔ app/en/enterprise-os, поэтому страница объявляет
  // hreflang и входит в sitemap.
  'app/en/enterprise-os/page.tsx',
  // /en/for-small-business — EN-хаб решений. Заменил /en/system: старая страница теперь
  // noindex-заглушка на /en/for-small-business/ и в контракт английских страниц не входит.
  'app/en/for-small-business/page.tsx',
];

/**
 * JSON-источники английского текста: копии лежат рядом с компонентами не зря.
 *
 * `data/site-en.json` здесь больше нет: английская главная переписана инлайн
 * (как и русская) и берёт общие строки витрины из `marketplaceCopy('en')`,
 * поэтому отдельный JSON стал вторым источником правды и был удалён.
 */
const EN_JSON = [
  'content/en/concierge.json',
  'content/en/privacy.json',
  'content/en/terms.json',
  'content/en/web.json',
];

/**
 * Убирает комментарии `//` и `/* … *\/`, не трогая строки.
 *
 * Наивная замена по `//` разрезала бы URL вида https://t.me/... и любую строку
 * с двумя слэшами внутри, поэтому идём посимвольно и запоминаем, что мы внутри
 * строки. Комментарии в JSX (`{/* … *\/}`) обрабатываются тем же правилом: это
 * блочные комментарии.
 */
function stripComments(source: string): string {
  let out = '';
  let i = 0;
  let state: 'code' | 'single' | 'double' | 'template' | 'line' | 'block' = 'code';

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (state === 'code') {
      if (ch === '/' && next === '/') {
        state = 'line';
        i += 2;
        continue;
      }
      if (ch === '/' && next === '*') {
        state = 'block';
        i += 2;
        continue;
      }
      if (ch === "'") state = 'single';
      else if (ch === '"') state = 'double';
      else if (ch === '`') state = 'template';
      out += ch;
      i++;
      continue;
    }

    if (state === 'line') {
      // Строка кода заканчивается переводом строки; сам перевод сохраняем,
      // чтобы не склеить соседние строки (это важно для сообщений об ошибке).
      if (ch === '\n') {
        state = 'code';
        out += ch;
      }
      i++;
      continue;
    }

    if (state === 'block') {
      if (ch === '*' && next === '/') {
        state = 'code';
        i += 2;
      } else {
        i++;
      }
      continue;
    }

    // Внутри строки: копируем как есть, экранирование не даёт закрыть её раньше.
    out += ch;
    if (ch === '\\') {
      out += next ?? '';
      i += 2;
      continue;
    }
    if (
      (state === 'single' && ch === "'") ||
      (state === 'double' && ch === '"') ||
      (state === 'template' && ch === '`')
    ) {
      state = 'code';
    }
    i++;
  }

  return out;
}

const CYRILLIC = /[\u0400-\u04FF]/;

/** Видимый/данной текст страницы без комментариев: первый кириллический фрагмент. */
function cyrillicInSource(source: string): string | null {
  const code = stripComments(source);
  const index = code.search(CYRILLIC);
  if (index < 0) return null;
  return code.slice(Math.max(0, index - 30), index + 30).replace(/\s+/g, ' ');
}

/** Все строковые значения JSON: в английском файле кириллицы быть не должно. */
function cyrillicInJson(value: unknown, key = '$'): string | null {
  if (typeof value === 'string') {
    if (CYRILLIC.test(value)) return `${key}: ${value.slice(0, 60)}`;
    return null;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      const found = cyrillicInJson(value[index], `${key}[${index}]`);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [childKey, child] of Object.entries(value)) {
      const found = cyrillicInJson(child, `${key}.${childKey}`);
      if (found) return found;
    }
  }
  return null;
}

/* --------------------------- самопроверка хелперов ----------------------- */

// Хелперы проверяют сами себя: иначе «нет кириллицы» могло бы проходить просто
// потому, что стриппер съел весь файл или не заметил строку.
const STRIP_SAMPLE = [
  "const url = 'https://t.me/x'; // русский комментарий",
  '/* русский блок */',
  "const t = 'Hello';",
].join('\n');
check(
  'comment stripper drops comments and keeps strings',
  stripComments(STRIP_SAMPLE) === "const url = 'https://t.me/x'; \n\nconst t = 'Hello';",
  JSON.stringify(stripComments(STRIP_SAMPLE)),
);
check('comment stripper ignores Cyrillic in comments', cyrillicInSource('// Привет\nconst x = 1;') === null);
check('cyrillic detector sees Cyrillic in strings', cyrillicInSource("const x = 'Привет';") !== null);
check(
  'JSON detector walks nested values',
  cyrillicInJson({ a: ['ok', { b: 'Привет' }] }) !== null && cyrillicInJson({ a: ['ok', { b: 'Hello' }] }) === null,
);

/* ------------------------------ файлы страниц ----------------------------- */

for (const file of EN_PAGES) {
  check(`${file} exists`, exists(file));
}

/* --------------------- metadata: canonical + hreflang ru/en --------------- */

for (const file of EN_PAGES) {
  if (!exists(file)) continue;
  const src = read(file);
  // hreflang обязан объявлять обе локали: без него Google не склеит пару и
  // английская страница будет конкурировать с русской как дубль.
  const hasBuildMetadata = /buildMetadata\s*\(/.test(src);
  const hasLanguages = /languages\s*:\s*\{[^}]*\bru\s*:/.test(src) && /languages\s*:\s*\{[^}]*\ben\s*:/.test(src);
  check(`${file} uses buildMetadata with ru/en hreflang`, hasBuildMetadata && hasLanguages);
  check(`${file} declares an /en canonical path`, /path\s*:\s*['"`]\/en/.test(src), (src.match(/path\s*:\s*['"`][^'"`]*['"`]/) ?? [''])[0]);
}

/* ----------------------- общий хром: шапка и подвал ---------------------- */

for (const file of EN_PAGES) {
  if (!exists(file)) continue;
  const src = read(file);
  check(`${file} renders the shared SiteHeader`, src.includes('<SiteHeader'), src.includes('SiteHeader') ? '' : 'no SiteHeader');
  // Кампанийные лендинги (/en/enterprise) используют курируемый
  // EnterpriseFooter вместо общего SiteFooter — это тот же контракт «страница
  // не остаётся без подвала», просто с другим набором ссылок.
  check(
    `${file} renders a footer with lang="en"`,
    /<(?:SiteFooter|EnterpriseFooter)\s+lang=["']en["']/.test(src),
    (src.match(/<(?:SiteFooter|EnterpriseFooter)[^>]*>/) ?? [''])[0],
  );
  check(`${file} wraps content in lang="en"`, /\blang=["']en["']/.test(src));
}

/* ---------------------- английский текст без кириллицы ------------------- */

for (const file of EN_PAGES) {
  if (!exists(file)) continue;
  const found = cyrillicInSource(read(file));
  check(`${file} has no Cyrillic outside comments`, found === null, found ?? '');
}

for (const file of EN_JSON) {
  check(`${file} exists`, exists(file));
  if (!exists(file)) continue;
  let parsed: unknown;
  try {
    parsed = JSON.parse(read(file));
  } catch (error) {
    check(`${file} is valid JSON`, false, String(error));
    continue;
  }
  const found = cyrillicInJson(parsed);
  check(`${file} has no Cyrillic in string values`, found === null, found ?? '');
}

/* ------------------------------ карта сайта ------------------------------ */

// EN-страницы должны быть в sitemap.ts: иначе английская версия выпадает из
// индекса, а hreflang ссылается на URL, которого краулер не видел.
const sitemap = read('app/sitemap.ts');
for (const [ruPath, enPath] of [
  ['/', '/en'],
  // Каталог агентов — отдельная пара RU ↔ EN, как и остальные страницы.
  ['/agents', '/en/agents'],
  ['/industries', '/en/industries'],
  ['/concierge', '/en/concierge'],
  ['/pricing', '/en/pricing'],
  ['/about', '/en/about'],
  ['/contact', '/en/contact'],
  ['/privacy', '/en/privacy'],
  ['/terms', '/en/terms'],
  ['/web', '/en/web'],
  ['/ai-agents', '/en/ai-agents'],
  ['/voice', '/en/voice'],
  ['/cases', '/en/cases'],
  ['/ai-agents/clinics-hotels', '/en/ai-agents/clinics-hotels'],
  ['/agent-os', '/en/agent-os'],
  ['/enterprise', '/en/enterprise'],
  // Enterprise OS: RU-канонический лендинг крупного сегмента и его EN-двойник.
  ['/enterprise-os', '/en/enterprise-os'],
  // A.R.G.U.S.: RU-канонический лендинг безопасности ИИ и его EN-двойник.
  ['/enterprise/argus', '/en/enterprise/argus'],
  // Хаб решений: /for-small-business ↔ /en/for-small-business (бывшая пара /system ↔ /en/system).
  ['/for-small-business', '/en/for-small-business'],
  // AI Audience: RU-канонический лендинг и его EN-двойник.
  ['/ai-audience', '/en/ai-audience'],
  // Партнёрская программа: три high-ticket уровня, EN-копия app/en/partners.
  ['/partners', '/en/partners'],
] as Array<[string, string]>) {
  check(`sitemap pairs ${ruPath} with ${enPath}`, sitemap.includes(`'${enPath}'`), enPath);
}

// KA-заглушки не должны попадать в карту и должны быть noindex: иначе в индексе
// висят тонкие страницы с русским текстом «заглушка».
const KA_STUBS: Array<[string, string]> = [
  ['/ka/audit', 'app/ka/audit/page.tsx'],
  ['/ka/web', 'app/ka/web/page.tsx'],
  ['/ka/about', 'app/ka/about/page.tsx'],
  ['/ka/privacy', 'app/ka/privacy/page.tsx'],
];
for (const [path, file] of KA_STUBS) {
  check(`sitemap excludes ${path}`, !sitemap.includes(`'${path}'`));
  check(`${path} is noindex`, read(file).includes('index: false') && read(file).includes('follow: false'));
}

// /demo — витрина живых демо; сам хаб индексируется, демо-сайты остаются noindex.
check('sitemap lists the demo hub', sitemap.includes("canonicalPageUrl('/demo')"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
