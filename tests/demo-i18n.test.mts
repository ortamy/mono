// Мультиязычная демо-страница Dental House: KA / EN / RU.
//
// Проверяем то, что легко сломать при правке словаря или карты маршрутов:
//   1. грузинский — язык по умолчанию и на странице, и у виджета;
//   2. во всех трёх языках заполнены hero, услуги с ценами, FAQ и футер;
//   3. цены в словаре не разошлись с content/demos/dental-house.json, по которому
//      отвечает AI-консьерж (иначе сайт обещает одну цену, а бот — другую);
//   4. страница объявляет язык виджету, а глобальный загрузчик его слушает —
//      иначе чат остался бы грузинским после переключения страницы;
//   5. стартовый язык — константа, а не localStorage: иначе серверный HTML и
//      первый клиентский рендер разойдутся и hydration упадёт.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COPY, DEFAULT_DEMO_LANG, DEMO_LANGS } from '../app/demo/dental-house/copy.ts';
import { resolveWidgetRoute } from '../lib/widget-route.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const pageFile = read('app/demo/dental-house/page.tsx');
const demoUi = read('app/demo/dental-house/dental-house-demo.tsx');
const globalWidget = read('components/widget/global-widget.tsx');

// ── 1. Язык по умолчанию и набор языков ────────────────────────────────────

check('default demo language is Georgian', DEFAULT_DEMO_LANG === 'ka', DEFAULT_DEMO_LANG);
check('switcher offers KA, EN and RU', DEMO_LANGS.join(',') === 'ka,en,ru', DEMO_LANGS.join(','));
check(
  'there is copy for every switcher language',
  DEMO_LANGS.every((lang) => Boolean(COPY[lang])),
);
check(
  'dental-house route starts the widget in Georgian',
  resolveWidgetRoute('/demo/dental-house')?.lang === 'ka',
  String(resolveWidgetRoute('/demo/dental-house')?.lang),
);
check(
  'other demos keep their Russian widget language',
  resolveWidgetRoute('/demo/hotel')?.lang === 'ru',
  String(resolveWidgetRoute('/demo/hotel')?.lang),
);

// ── 2. Все блоки страницы переведены ───────────────────────────────────────

for (const lang of DEMO_LANGS) {
  const copy = COPY[lang];
  const where = `[${lang}]`;

  check(`${where} header has tagline, hours and booking CTA`, Boolean(
    copy.header.tagline.trim() && copy.header.hours.trim() && copy.header.bookCta.trim(),
  ));
  check(`${where} header has a language label for aria-label`, Boolean(copy.header.language.trim()));
  check(`${where} demo banner is filled`, copy.banner.trim().length > 40, `${copy.banner.length} chars`);
  check(`${where} hero has title, accent and lead`, Boolean(
    copy.hero.title.trim() && copy.hero.titleAccent.trim() && copy.hero.lead.trim(),
  ));
  check(`${where} hero checklist has 3 items`, copy.hero.checklist.length === 3);
  check(`${where} hero checklist items are filled`, copy.hero.checklist.every((item) => item.trim().length > 0));

  check(`${where} FAQ has a title and 2+ exchange`, Boolean(copy.faq.title.trim()) && copy.faq.items.length >= 2);
  check(
    `${where} FAQ items have question and answer`,
    copy.faq.items.every((item) => item.question.trim().length > 0 && item.answer.trim().length > 0),
  );
  check(`${where} FAQ CTA and note are filled`, Boolean(copy.faq.askCta.trim() && copy.faq.note.trim()));

  check(`${where} services block has eyebrow, title and note`, Boolean(
    copy.services.eyebrow.trim() && copy.services.title.trim() && copy.services.note.trim(),
  ));
  check(`${where} has 5 services`, copy.services.items.length === 5, `count=${copy.services.items.length}`);
  check(
    `${where} services have name, price, duration and description`,
    copy.services.items.every(
      (item) => item.name.trim() && item.price.trim() && item.duration.trim() && item.description.trim(),
    ),
  );
  // Первая услуга — бесплатная консультация, у неё цены в GEL нет.
  check(
    `${where} paid services are priced in GEL`,
    copy.services.items.slice(1).every((item) => /GEL|ლარი/.test(item.price)),
    copy.services.items.map((item) => item.price).join(' | '),
  );

  check(`${where} has 3 feature cards with text`, copy.features.length === 3 && copy.features.every(
    (item) => item.title.trim() && item.text.trim(),
  ));
  check(`${where} footer note is filled`, copy.footer.note.trim().length > 0);
}

// ── 3. Цены сайта совпадают с базой знаний консьержа ───────────────────────

type DemoJson = { services: { name: string; price: string }[] };
const content = JSON.parse(read('content/demos/dental-house.json')) as DemoJson;

/** Только числа: «от 100 GEL», «100 ლარიდან» и «from 100 GEL» — одна цена. */
const priceNumbers = (price: string) => (price.match(/\d+/g) ?? []).join(',');
const contentPrices = content.services.map((service) => priceNumbers(service.price)).join('|');

check('content JSON still has 5 priced services', content.services.length === 5);
for (const lang of DEMO_LANGS) {
  check(
    `[${lang}] prices match content/demos/dental-house.json`,
    COPY[lang].services.items.map((item) => priceNumbers(item.price)).join('|') === contentPrices,
    COPY[lang].services.items.map((item) => item.price).join(' | '),
  );
}

// ── 4. Виджет следует за языком страницы ───────────────────────────────────

check('demo UI publishes its language for the widget', demoUi.includes('setDemoLanguage(SLUG, lang)'));
check(
  'demo UI withdraws the choice when unmounted',
  demoUi.includes('clearDemoLanguage(SLUG)'),
);
check('global widget subscribes to the demo language store', globalWidget.includes('subscribeDemoLanguage'));
check(
  'global widget only applies the language of its own demo',
  globalWidget.includes('pageLanguage?.slug === demoSlug'),
);
check(
  'demo language store has a null server snapshot (hydration-safe)',
  read('lib/demo-language.ts').includes('getDemoLanguageServerSnapshot'),
);
check(
  'launcher is re-keyed by the effective language',
  globalWidget.includes('key={`${context.apiKey}:${context.lang}`}'),
);
check(
  'demo page does not mount the widget itself',
  !pageFile.includes('WidgetLauncher') && !demoUi.includes('WidgetLauncher'),
);

// ── 5. Гидратация и постраничная разметка ──────────────────────────────────

check('metadata stays in the server wrapper', pageFile.includes('export const metadata'));
check('demo stays noindex', pageFile.includes('index: false'));
check('language starts from a constant, not storage', !demoUi.includes('localStorage.getItem'));
check('language state initialises from the default', /useState<DemoLang>\(DEFAULT_DEMO_LANG\)/.test(demoUi));
check('page tags its content with the current language', demoUi.includes('lang={lang}'));
check('switcher exposes pressed state to screen readers', demoUi.includes('aria-pressed={active}'));

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
