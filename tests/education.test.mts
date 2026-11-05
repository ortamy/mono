/**
 * Тесты раздела «Обучение»: разбор markdown на аккордеоны, поисковый текст,
 * актуальность материалов и целостность дерева групп.
 *
 * Запуск: npx tsx tests/education.test.mts
 */
import {
  educationPlainText,
  getEducationDocs,
  getEducationGroups,
  isReviewDue,
  REVIEW_DUE_DAYS,
  splitEducationDoc,
} from '../lib/education.ts';
import {
  educationRawTerms,
  educationSearchTerms,
  educationSnippet,
  matchesEducationSection,
  normalizeEducationSearch,
  stemEducationTerm,
} from '../lib/education-search.ts';

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, extra = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
  if (ok) passed += 1;
  else failed += 1;
}

// ── splitEducationDoc ──────────────────────────────────────────────────────
const sample = [
  '# Заголовок материала',
  '',
  'Вступление до первого раздела.',
  '',
  '## Первый вопрос',
  '',
  'Текст первого раздела.',
  '',
  '```bash',
  '## это не заголовок, а комментарий в коде',
  'echo test',
  '```',
  '',
  '## Второй вопрос',
  '',
  'Текст второго раздела.',
].join('\n');

const parsed = splitEducationDoc(sample);
check('вступление отделено от разделов', parsed.intro.includes('Вступление до первого раздела'));
check('разделов ровно два', parsed.sections.length === 2, String(parsed.sections.length));
check('заголовок раздела без `##`', parsed.sections[0]?.title === 'Первый вопрос');
check(
  'заголовок внутри code-блока не режет раздел',
  parsed.sections[0]?.body.includes('## это не заголовок'),
);
check('тело второго раздела на месте', parsed.sections[1]?.body.includes('Текст второго раздела'));

// ── educationPlainText ────────────────────────────────────────────────────
const plain = educationPlainText('## 502\n\n**Важно**: проверь `TELEGRAM_CHAT_ID`.\n\n- пункт');
check('текст для поиска без markdown-звёзд', !plain.includes('**'));
check('текст для поиска без обратных кавычек', !plain.includes('`'));
check('env-имя сохраняется в поиске', plain.includes('TELEGRAM_CHAT_ID'));
check('номера и слова сохраняются', plain.includes('502') && plain.toLowerCase().includes('важно'));

// ── isReviewDue ───────────────────────────────────────────────────────────
const now = new Date('2026-10-28T00:00:00Z');
check('свежая дата не требует проверки', !isReviewDue('2026-10-28', now));
check('вчерашняя дата не требует проверки', !isReviewDue('2026-10-27', now));
check(
  'дата старше порога требует проверки',
  isReviewDue('2026-01-01', now),
  `${REVIEW_DUE_DAYS} дней`,
);
check('без даты материал считается непроверенным', isReviewDue(null, now));

// ── Собранные материалы ───────────────────────────────────────────────────
const docs = getEducationDocs(now);
check('материалы найдены', docs.length >= 3, String(docs.length));

const sectionIds = new Set<string>();
for (const doc of docs) {
  check(`«${doc.slug}»: есть название и описание`, Boolean(doc.title && doc.description));
  check(`«${doc.slug}»: группа известна`, doc.groupId !== 'other', doc.groupTitle);
  check(
    `«${doc.slug}»: дата проверки заполнена`,
    typeof doc.reviewed === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(doc.reviewed ?? ''),
    String(doc.reviewed),
  );
  check(`«${doc.slug}»: разделы есть`, doc.sections.length > 0, String(doc.sections.length));
  // Левое меню — колонка 240 px: подпись 1–2 слова, иначе панель режет её
  // многоточием и пункты перестают различаться. Полное название остаётся в title.
  check(
    `«${doc.slug}»: короткая подпись для меню`,
    typeof doc.navTitle === 'string' && doc.navTitle.trim().length > 0 && doc.navTitle.length <= 28,
    doc.navTitle,
  );
  check(
    `«${doc.slug}»: подпись не длиннее двух слов`,
    doc.navTitle.split(/\s+/).filter(Boolean).length <= 2,
    doc.navTitle,
  );
  check(
    `«${doc.slug}»: ссылка на GitHub ведёт на файл`,
    doc.githubUrl.includes(doc.sourcePath) && doc.githubUrl.startsWith('https://github.com/'),
  );

  for (const section of doc.sections) {
    check(`«${doc.slug}»: id раздела уникален`, !sectionIds.has(section.id), section.id);
    sectionIds.add(section.id);
    check(`«${doc.slug}»: раздел «${section.title}» не пуст`, section.html.length > 0);
  }
}

// ── Группы ────────────────────────────────────────────────────────────────
const groups = getEducationGroups(now);
check('группы собраны', groups.length > 0, String(groups.length));
check(
  'в группе нет пустых материалов',
  groups.every((group) => group.docs.length > 0),
);
check(
  'порядок групп: инциденты раньше продаж',
  groups.findIndex((group) => group.id === 'incidents') <
    groups.findIndex((group) => group.id === 'sales'),
);
check(
  'все документы попали в группы',
  groups.reduce((sum, group) => sum + group.docs.length, 0) === docs.length,
);

// ── Поиск: транслитерация, стемминг, сниппет ─────────────────────────────
check(
  'транслитерация: «Телеграм» → telegram',
  normalizeEducationSearch('Телеграм') === 'telegram',
);
check('стемминг: «возврата» → возврат', stemEducationTerm('возврата') === 'возврат');
check(
  'стемминг не трогает имена переменных',
  stemEducationTerm('TELEGRAM_CHAT_ID') === 'TELEGRAM_CHAT_ID',
);
check(
  'стемминг: английское множественное число',
  stemEducationTerm('errors') === 'error',
);

const crossScriptHaystack = normalizeEducationSearch('Telegram: бот, чат и вебхук');
check(
  'поиск находит латиницу по кириллическому запросу',
  matchesEducationSection(crossScriptHaystack, educationSearchTerms('телеграм')),
);
check(
  'поиск по env-имени не теряет подчёркивания',
  matchesEducationSection(
    normalizeEducationSearch('Проверить TELEGRAM_CHAT_ID в env'),
    educationSearchTerms('telegram_chat_id'),
  ),
);
check(
  'поиск по словоформе находит другую форму',
  matchesEducationSection(
    normalizeEducationSearch('Возвраты денег и отмена подписки'),
    educationSearchTerms('возврата'),
  ),
);
check(
  'сырые слова для подсветки сохраняют ввод',
  educationRawTerms('Возврата денег').join(' ') === 'возврата денег',
);

const snippet = educationSnippet(
  'Первая строка без ключевых слов. Клиент хочет возврат денег за подписку. Конец.',
  ['возврат'],
  80,
);
check('сниппет содержит слово запроса', snippet.toLowerCase().includes('возврат'));
check('сниппет ограничен по длине', snippet.length <= 100, String(snippet.length));

console.log(`\nИТОГ: ${passed}/${passed + failed}`);
process.exit(failed === 0 ? 0 : 1);
