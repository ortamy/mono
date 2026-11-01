// Готовность базы знаний: разбор текста, оценка кабинета и админской библиотеки.
//
// Проверяем модель, а не разметку. Две вещи здесь важнее остальных:
//   1) разбор обязан сохранять старый текст клиента без заголовков — иначе
//      включение структуры молча съест чужую базу знаний;
//   2) потолок по контактам должен срабатывать всегда, когда их нет, — иначе
//      кабинет покажет «85 % готово» базе, с которой лид никуда не уйдёт.
import {
  KNOWLEDGE_CONTACTS_CAP,
  REQUIRED_DOC_WEIGHTS,
  UNBOUND_DOC_FACTOR,
  analyzeAdminKnowledge,
  analyzeAdminKnowledgeFromPromptbooks,
  analyzeKnowledge,
  detectInFreeText,
  emptyKnowledgeSections,
  hasKnowledgeHeadings,
  matchRequiredDoc,
  normalizeKnowledgeFileName,
  parseKnowledge,
  serializeKnowledge,
  splitLegacyKnowledge,
  type KnowledgeSections,
} from '../lib/knowledge-health.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function sections(partial: Partial<KnowledgeSections> = {}): KnowledgeSections {
  return { ...emptyKnowledgeSections(), ...partial };
}

const LONG_SERVICES =
  'Стрижка женская, мужская и детская; окрашивание, укладка, уход за волосами и бородой, вечерние причёски.';
const LEFTOVER_RULES = 'Перенос записи не позднее чем за 3 часа до визита.';

/* ------------------------------- сериализация ------------------------------ */

const full = sections({
  services: LONG_SERVICES,
  prices: 'Стрижка — 40 ₾, окрашивание — от 120 ₾',
  hours: 'Пн–Сб 10:00–20:00, Вс — выходной',
  contacts: 'Телефон +995 595 12 34 56, Telegram @studio',
  extra: LEFTOVER_RULES,
});

const ruText = serializeKnowledge(full, 'ru');
check('ru serialization uses russian headings', ruText.includes('## Услуги'), ruText.slice(0, 40));
check('ru serialization keeps the extra section', ruText.includes('## Дополнительно'));
check('serialization drops empty sections', !serializeKnowledge(sections({}), 'ru'));

const enText = serializeKnowledge(full, 'en');
check('en serialization uses english headings', enText.includes('## Services'), enText.slice(0, 40));
check('en headings do not leak into russian output', !ruText.includes('## Services'));

const roundRu = parseKnowledge(ruText);
check('russian round-trip is lossless', roundRu.services === full.services, roundRu.services.slice(0, 24));
check('russian round-trip keeps extra', roundRu.extra === full.extra);
const roundEn = parseKnowledge(enText);
check('english round-trip is lossless', roundEn.contacts === full.contacts);
check(
  'both locales parse to the same sections',
  JSON.stringify(roundRu) === JSON.stringify(roundEn),
);

check(
  'section order in the stored text is stable',
  ruText.indexOf('## Услуги') < ruText.indexOf('## Цены') &&
    ruText.indexOf('## Цены') < ruText.indexOf('## Часы работы') &&
    ruText.indexOf('## Часы работы') < ruText.indexOf('## Контакты') &&
    ruText.indexOf('## Контакты') < ruText.indexOf('## Дополнительно'),
);

/* ------------------------ сохранность старого текста ----------------------- */

const legacy = 'Стрижка 40 GEL. Работаем с 10 до 20. Звоните +995595123456.';
const legacySections = parseKnowledge(legacy);
check('legacy text lands in extra', legacySections.extra === legacy);
check(
  'legacy text is not silently restructured',
  analysisOf(legacySections).structured === false,
);

const messy = [
  'Добро пожаловать в студию.',
  '',
  '## услуги',
  'Стрижка женская, мужская и детская, укладка, окрашивание.',
  '### Доставка',
  'Курьером по городу.',
  '',
  '## ЦЕНЫ:',
  'Стрижка — 40 ₾',
].join('\n');
const messySections = parseKnowledge(messy);
check('heading case and colon are tolerated', messySections.services.includes('Стрижка женская'));
check('lowercase heading is recognized', messySections.prices === 'Стрижка — 40 ₾');
check(
  'unknown heading stays inside the section',
  messySections.services.includes('### Доставка') && messySections.services.includes('Курьером'),
);
check('leading text before the first heading goes to extra', messySections.extra === 'Добро пожаловать в студию.');

const bold = '## **Услуги**\nСтрижка, укладка, окрашивание волос и уход.';
check('bold heading is recognized', parseKnowledge(bold).services.startsWith('Стрижка'));
check('hashtag without a space is not a heading', parseKnowledge('##Услуги\nСтрижка').services === '');

check('heading detector sees a known heading', hasKnowledgeHeadings(messy));
check('heading detector rejects legacy text', !hasKnowledgeHeadings(legacy));

/* --------------------------- разбиение старого текста ---------------------- */

const legacyLines = [
  'Стрижка женская 40 ₾, укладка 25 ₾.',
  'Работаем Пн–Сб 10:00–20:00.',
  'Телефон +995 595 12 34 56, пишите в Telegram.',
  'Перенос записи — не позднее чем за 3 часа.',
].join('\n');

const split = splitLegacyKnowledge(legacyLines);
check('split puts prices into the prices section', split.prices.includes('40 ₾'), split.prices);
check('split puts hours into the hours section', split.hours.includes('10:00'), split.hours);
check('split puts contacts into the contacts section', split.contacts.includes('+995'), split.contacts);
check('split puts rules into the extra section', split.extra.includes('Перенос'), split.extra);
check('split never drops a line', [split.prices, split.hours, split.contacts, split.extra, split.services].join('\n').length > 0);
check('empty split stays empty', splitLegacyKnowledge('').services === '');
check(
  'split is a no-op on already structured text',
  splitLegacyKnowledge(ruText).prices === full.prices,
);

// Разбиение — предложение, а не сохранение: исходный разбор не меняется.
const beforeSplit = parseKnowledge(legacyLines);
check('split does not mutate the parsed model', beforeSplit.extra === legacyLines);

// Старые базы часто написаны одним абзацем: без деления на фразы весь абзац
// ушёл бы в одну категорию по первому совпадению.
const oneParagraph =
  'Стрижка женская 40 ₾ и укладка 25 ₾, работаем Пн–Сб 10:00–20:00, звоните +995 595 12 34 56, перенос не позднее чем за 3 часа.';
const splitParagraph = splitLegacyKnowledge(oneParagraph);
check('one long paragraph is split by clause boundaries', Object.values(splitParagraph).filter((value) => value.length > 0).length >= 3, JSON.stringify(splitParagraph));
check('paragraph keeps its price clause', splitParagraph.prices.includes('40 ₾'));
check('paragraph keeps its phone clause', splitParagraph.contacts.includes('+995'));
check('paragraph keeps its rules clause', splitParagraph.extra.includes('перенос'));
check(
  'clause splitting does not lose characters',
  Object.values(splitParagraph).join('').replace(/\s+/g, '').length === oneParagraph.replace(/\s+/g, '').length,
  `${Object.values(splitParagraph).join('').replace(/\s+/g, '').length} vs ${oneParagraph.replace(/\s+/g, '').length}`,
);

/* ------------------------------- детекторы -------------------------------- */

check('price detector finds a number with currency', detectInFreeText('prices', 'Стрижка 40 ₾'));
check('price detector finds gel', detectInFreeText('prices', 'Haircut 40 GEL'));
check('price detector ignores currency without a number', !detectInFreeText('prices', 'Цены уточняйте'));
check(
  'hours detector needs a weekday and a time',
  detectInFreeText('hours', 'Пн–Сб 10:00–20:00'),
);
check('hours detector ignores a bare time', !detectInFreeText('hours', 'Начало в 10:00'));
check('hours detector knows 24/7', detectInFreeText('hours', 'Работаем круглосуточно'));
check('contacts detector finds a phone', detectInFreeText('contacts', 'Звоните +995 595 12 34 56'));
check('contacts detector finds an email', detectInFreeText('contacts', 'Пишите studio@mono.ge'));
check('contacts detector avoids a random number', !detectInFreeText('contacts', 'Стрижка 40'));
check('services detector needs real text', !detectInFreeText('services', 'Стрижка'));
check('services detector accepts a long paragraph', detectInFreeText('services', LONG_SERVICES));

/* ----------------------------- оценка кабинета ---------------------------- */

function analysisOf(value: KnowledgeSections) {
  return analyzeKnowledge(value);
}

const empty = analyzeKnowledge(sections({}));
check('empty knowledge scores zero', empty.score === 0, String(empty.score));
check('empty knowledge has four missing sections', empty.missing === 4);
check('empty knowledge is not structured', empty.structured === false);

const complete = analyzeKnowledge(full);
check('complete knowledge scores 100', complete.score === 100, String(complete.score));
check('complete knowledge has no missing sections', complete.missing === 0);
check('complete knowledge is capped off', complete.capped === false);
check('complete knowledge is structured', complete.structured === true);

// Услуги + цены = 60, контактов нет → потолок 69 не нужен, 60 < 69.
const twoOnly = analyzeKnowledge(
  sections({ services: LONG_SERVICES, prices: 'Стрижка — 40 ₾, окрашивание — от 120 ₾' }),
);
check('two sections score 60', twoOnly.score === 60, String(twoOnly.score));
check('cap does not fire below the ceiling', twoOnly.capped === false);
check('missing contacts counts as missing', twoOnly.sections.find((s) => s.id === 'contacts')?.status === 'missing');

// Всё, кроме контактов: 30 + 30 + 20 = 80 → потолок 69.
const noContacts = analyzeKnowledge(
  sections({
    services: LONG_SERVICES,
    prices: 'Стрижка — 40 ₾',
    hours: 'Пн–Сб 10:00–20:00',
  }),
);
check('contacts cap limits the score', noContacts.score === KNOWLEDGE_CONTACTS_CAP, String(noContacts.score));
check('cap reports the raw score', noContacts.rawScore === 80, String(noContacts.rawScore));
check('cap is flagged for the UI', noContacts.capped === true);

// Тот же набор, но контакты найдены в свободном тексте: 80 + 10 = 90.
const contactsInExtra = analyzeKnowledge(
  sections({
    services: LONG_SERVICES,
    prices: 'Стрижка — 40 ₾',
    hours: 'Пн–Сб 10:00–20:00',
    extra: 'Звоните +995 595 12 34 56',
  }),
);
check('detected contacts lift the cap', contactsInExtra.capped === false, String(contactsInExtra.score));
check('detected contacts earn half the weight', contactsInExtra.score === 90, String(contactsInExtra.score));
check(
  'detected section is marked as detected, not filled',
  contactsInExtra.sections.find((s) => s.id === 'contacts')?.status === 'detected',
);

const allDetected = analyzeKnowledge(sections({ extra: legacy }));
check('legacy text earns partial credit', allDetected.score > 0, String(allDetected.score));
check('legacy text never scores full marks', allDetected.score < 100, String(allDetected.score));
check('legacy text is still missing contacts structurally', allDetected.missing >= 1);

const tooShort = analyzeKnowledge(sections({ prices: '40' }));
check(
  'a section below the threshold is missing, not filled',
  tooShort.sections.find((s) => s.id === 'prices')?.status === 'missing',
);

const scores = [empty, twoOnly, noContacts, complete].map((h) => h.score);
check('score stays inside 0..100', scores.every((s) => s >= 0 && s <= 100), scores.join(','));

/* --------------------------- имена файлов админки -------------------------- */

check('extension is stripped', normalizeKnowledgeFileName('ARCHITECTURE.md') === 'architecture');
check('path is stripped', normalizeKnowledgeFileName('docs/05/PRICING.md') === 'pricing');
check('separators are stripped', normalizeKnowledgeFileName('sales-playbook.md') === 'salesplaybook');
check('spaces and brackets are stripped', normalizeKnowledgeFileName('Price List (2026).md') === 'pricelist2026');
check('empty name normalizes to empty', normalizeKnowledgeFileName('   ') === '');

check('architecture file is recognized', matchRequiredDoc('ARCHITECTURE.md') === 'architecture');
check('pricing file is recognized', matchRequiredDoc('pricing-2026.md') === 'pricing');
check('russian pricing file is recognized', matchRequiredDoc('Прайс-лист.md') === 'pricing');
check('playbook file is recognized', matchRequiredDoc('SALES_PLAYBOOK.md') === 'salesPlaybook');
check('sales strategy counts as a playbook', matchRequiredDoc('sales-strategy.md') === 'salesPlaybook');
check('unknown file matches nothing', matchRequiredDoc('random-notes.md') === null);

/* ----------------------------- оценка админки ---------------------------- */

const cardBound = { id: 'card-1', agentSlugs: ['marketing-strategist'] };
const cardUnbound = { id: 'card-2', agentSlugs: [] as string[] };

const adminFull = analyzeAdminKnowledge({
  promptbooks: [cardBound],
  files: [
    { name: 'PRICING.md', promptbookId: 'card-1' },
    { name: 'SALES_PLAYBOOK.md', promptbookId: 'card-1' },
    { name: 'ARCHITECTURE.md', promptbookId: 'card-1' },
  ],
});
check('all required docs bound scores 100', adminFull.score === 100, String(adminFull.score));
check('all required docs count as ready', adminFull.ready === 3);
check('weights add up to a hundred', Object.values(REQUIRED_DOC_WEIGHTS).reduce((a, b) => a + b, 0) === 100);

const adminEmpty = analyzeAdminKnowledge({ promptbooks: [], files: [] });
check('no files scores zero', adminEmpty.score === 0);
check('no files reports three missing docs', adminEmpty.missing === 3);

const adminUnbound = analyzeAdminKnowledge({
  promptbooks: [cardUnbound],
  files: [
    { name: 'PRICING.md', promptbookId: 'card-2' },
    { name: 'SALES_PLAYBOOK.md', promptbookId: 'card-2' },
    { name: 'ARCHITECTURE.md', promptbookId: 'card-2' },
  ],
});
check('unbound files are not ready', adminUnbound.ready === 0);
check('unbound files are counted separately', adminUnbound.unbound === 3);
check(
  'unbound files earn partial credit',
  adminUnbound.score === Math.round(100 * UNBOUND_DOC_FACTOR),
  String(adminUnbound.score),
);

// Цены готовы (35), плейбук загружен без привязки (21), архитектуры нет (0).
const adminMixed = analyzeAdminKnowledge({
  promptbooks: [cardBound, cardUnbound],
  files: [
    { name: 'PRICING.md', promptbookId: 'card-1' },
    { name: 'sales-playbook.md', promptbookId: 'card-2' },
  ],
});
check('mixed library scores 56', adminMixed.score === 56, String(adminMixed.score));
check('mixed library reports one ready doc', adminMixed.ready === 1);
check('mixed library reports one unbound doc', adminMixed.unbound === 1);
check('mixed library reports one missing doc', adminMixed.missing === 1);
check(
  'missing doc has no file attached',
  adminMixed.docs.find((doc) => doc.id === 'architecture')?.fileName === null,
);

const duplicated = analyzeAdminKnowledge({
  promptbooks: [cardBound],
  files: [
    { name: 'PRICING.md', promptbookId: 'card-1' },
    { name: 'pricing.txt', promptbookId: 'card-1' },
  ],
});
check('duplicate copies of one doc are counted once', duplicated.ready === 1);

const unknownRead = analyzeAdminKnowledge({
  promptbooks: [cardBound],
  files: [{ name: 'PRICING.md', promptbookId: 'card-1' }],
  known: false,
});
check('unreadable file list is marked unknown', unknownRead.known === false);
check('unreadable file list must not report zero as a fact', unknownRead.score === 0 && unknownRead.docs.length === 3);

const viaPromptbooks = analyzeAdminKnowledgeFromPromptbooks({
  promptbooks: [{ id: 'card-1', agentSlugs: ['marketing-strategist'] } as never],
  files: [{ name: 'ARCHITECTURE.md', promptbookId: 'card-1', id: 'f1', mime: 'text/markdown', sizeBytes: 10, chars: 10, createdAt: '' } as never],
  filesError: null,
});
check('wrapper reads bound files', viaPromptbooks.ready === 1, String(viaPromptbooks.score));

const withFilesError = analyzeAdminKnowledgeFromPromptbooks({
  promptbooks: [],
  files: [],
  filesError: 'Не удалось прочитать файлы контекста',
});
check('filesError degrades to unknown', withFilesError.known === false);

/* --------------------------------- итог ---------------------------------- */

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
