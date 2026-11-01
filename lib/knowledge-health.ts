import type { PromptbookFile, Promptbook } from './promptbooks/types';

/**
 * Готовность базы знаний — одна чистая модель на два кабинета.
 *
 * Задача: показать клиенту, каких разделов не хватает в его базе знаний, а
 * администратору — какие обязательные документы контекста ещё не загружены в
 * библиотеку промптбуков. Оценка считается по факту данных, а не по галочкам,
 * которые кто-то поставил руками: клиент правит текст — оценка меняется сразу.
 *
 * Модуль изоморфный: его импортируют клиентские компоненты кабинета, админка и
 * тесты. Поэтому здесь нет ни `fs`, ни `node:*`, ни `zod`. Типы промптбуков
 * берутся type-only импортом — он стирается при сборке, и серверный модуль
 * `lib/promptbooks/types.ts` (zod-схемы) не попадает в клиентский бандл.
 *
 * Почему структура живёт в той же строке `account.knowledge`, а не в отдельной
 * колонке: `account.knowledge` — контракт виджета (`app/api/widget/chat/route.ts`,
 * `lib/agents/tenant.ts`). Отдельные поля потребовали бы миграции, правки обоих
 * сторов и сборки промпта; заголовки `## Услуги` решают ту же задачу без
 * изменения контракта — модель читает их как обычный Markdown.
 */

/* -------------------------------------------------------------------------- */
/* Разделы кабинета клиента                                                   */
/* -------------------------------------------------------------------------- */

/** Обязательные разделы. Порядок — порядок в форме и в оценке. */
export const KNOWLEDGE_SECTION_IDS = ['services', 'prices', 'hours', 'contacts'] as const;

export type KnowledgeSectionId = (typeof KNOWLEDGE_SECTION_IDS)[number];

/** Свободный текст: правила записи, переносы, всё, что не попало в разделы. */
export type KnowledgeSectionKey = KnowledgeSectionId | 'extra';

export type KnowledgeSectionStatus = 'filled' | 'detected' | 'missing';

/**
 * `filled` — раздел заполнен и текст длиннее порога;
 * `detected` — раздел пуст, но нужные данные нашлись в свободном тексте:
 *   старые базы писались без заголовков, и объявлять их «пустыми» нечестно;
 * `missing` — данных нет вовсе.
 */
export interface KnowledgeSections {
  services: string;
  prices: string;
  hours: string;
  contacts: string;
  extra: string;
}

export type KnowledgeSectionDraft = Partial<KnowledgeSections>;

export type KnowledgeLang = 'ru' | 'en';

/** Пустая база: каждая секция — строка, поэтому форма не работает с `undefined`. */
export function emptyKnowledgeSections(): KnowledgeSections {
  return { services: '', prices: '', hours: '', contacts: '', extra: '' };
}

/**
 * Заголовки, которыми разделы сериализуются в `account.knowledge`.
 *
 * Язык заголовка = язык кабинета: англоязычному клиенту странно видеть
 * «## Услуги» в собственном тексте. Разбор при этом принимает оба набора
 * (см. `HEADING_ALIASES`), поэтому переключение языка не ломает структуру.
 */
const HEADINGS: Record<KnowledgeLang, Record<KnowledgeSectionKey, string>> = {
  ru: {
    services: 'Услуги',
    prices: 'Цены',
    hours: 'Часы работы',
    contacts: 'Контакты',
    extra: 'Дополнительно',
  },
  en: {
    services: 'Services',
    prices: 'Prices',
    hours: 'Hours',
    contacts: 'Contacts',
    extra: 'More details',
  },
};

/**
 * Синонимы заголовков: то, что клиент мог написать сам, и то, что пишем мы.
 * Ключи нормализованы `normalizeHeading` — нижний регистр, без звёздочек и
 * двоеточия на конце.
 */
const HEADING_ALIASES: Record<string, KnowledgeSectionKey> = {
  услуги: 'services',
  услуга: 'services',
  'перечень услуг': 'services',
  services: 'services',
  service: 'services',

  цены: 'prices',
  цена: 'prices',
  прайс: 'prices',
  'прайс лист': 'prices',
  'прайс-лист': 'prices',
  прайслист: 'prices',
  стоимость: 'prices',
  prices: 'prices',
  price: 'prices',
  'price list': 'prices',
  pricing: 'prices',

  'часы работы': 'hours',
  'график работы': 'hours',
  'режим работы': 'hours',
  hours: 'hours',
  'opening hours': 'hours',
  'working hours': 'hours',

  контакты: 'contacts',
  контактная: 'contacts',
  'контактная информация': 'contacts',
  'контакты и адрес': 'contacts',
  contacts: 'contacts',
  contact: 'contacts',

  дополнительно: 'extra',
  прочее: 'extra',
  другое: 'extra',
  правила: 'extra',
  'more details': 'extra',
  additional: 'extra',
  other: 'extra',
  notes: 'extra',
};

/**
 * Порог «раздел заполнен» в символах: защита от заголовка с прочерком вместо данных.
 *
 * Пороги низкие намеренно. «Стрижка — 40 ₾» — это 14 символов, и это честно
 * заполненный раздел цен: заставлять клиента писать абзац, чтобы получить
 * галочку, значит врать в обратную сторону. Отсекаются только заголовки без
 * данных («Цены: —»).
 */
export const KNOWLEDGE_SECTION_MIN_CHARS: Record<KnowledgeSectionId, number> = {
  services: 40,
  prices: 12,
  hours: 12,
  contacts: 15,
};

/**
 * Веса разделов в оценке. Контакты весят меньше не потому, что не важны, а
 * потому что их отсутствие ловит отдельный потолок (см. `KNOWLEDGE_CONTACTS_CAP`):
 * без контактов заявка не доходит до клиента, это не «минус 20 %», а стоп-фактор.
 */
export const KNOWLEDGE_SECTION_WEIGHTS: Record<KnowledgeSectionId, number> = {
  services: 30,
  prices: 30,
  hours: 20,
  contacts: 20,
};

/**
 * Потолок оценки, пока пусты «Контакты»: лид без телефона — мёртвый лид, и
 * показывать 85 % при пустых контактах было бы враньём в интерфейсе.
 */
export const KNOWLEDGE_CONTACTS_CAP = 69;

/** Доля веса за данные, найденные в свободном тексте без заголовка. */
const DETECTED_FACTOR = 0.5;

export interface KnowledgeSectionState {
  id: KnowledgeSectionId;
  status: KnowledgeSectionStatus;
  /** Сколько символов реально в разделе (0 — раздел пуст). */
  chars: number;
  /** Вклад в оценку: вес × (1 | 0.5 | 0). */
  points: number;
}

export interface KnowledgeHealth {
  sections: KnowledgeSectionState[];
  /** Итоговая оценка 0–100, после потолка по контактам. */
  score: number;
  /** Оценка до потолка — нужна, чтобы объяснить «почему 69 %». */
  rawScore: number;
  /** true — сработал потолок: контакты пусты, а сумма была бы выше. */
  capped: boolean;
  /** Есть ли в тексте хотя бы один распознанный раздел. */
  structured: boolean;
  /** Всего символов базы знаний. */
  chars: number;
  filled: number;
  detected: number;
  missing: number;
}

/* -------------------------------------------------------------------------- */
/* Разбор и сборка текста                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Строка заголовка Markdown: до трёх пробелов отступа, 1–6 решёток, текст.
 * `##Услуги` без пробела не считается заголовком — так его не пишут руками,
 * а Markdown его не признаёт.
 */
const HEADING_LINE_RE = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;

function normalizeHeading(raw: string): string {
  return raw
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[:\s]+$/, '')
    .trim()
    .toLowerCase();
}

function matchHeading(line: string): KnowledgeSectionKey | null {
  const match = HEADING_LINE_RE.exec(line);
  if (!match) return null;
  return HEADING_ALIASES[normalizeHeading(match[1])] ?? null;
}

/**
 * Разобрать текст базы знаний на разделы.
 *
 * Текст без единого знакомого заголовка целиком уходит в `extra` — это
 * требование к сохранности: старая база клиента не должна потерять ни строки
 * из-за того, что мы включили структуру. Неизвестный заголовок (`## Доставка`)
 * остаётся в тексте раздела как обычная строка: он принадлежит тому разделу,
 * внутри которого стоит, и не пропадает.
 */
export function parseKnowledge(text: string): KnowledgeSections {
  const sections = emptyKnowledgeSections();
  const chunks: Record<KnowledgeSectionKey, string[]> = {
    services: [],
    prices: [],
    hours: [],
    contacts: [],
    extra: [],
  };

  let current: KnowledgeSectionKey = 'extra';

  for (const line of (text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const heading = matchHeading(line);
    if (heading) {
      current = heading;
      continue;
    }
    chunks[current].push(line);
  }

  for (const key of Object.keys(chunks) as KnowledgeSectionKey[]) {
    sections[key] = chunks[key].join('\n').trim();
  }

  return sections;
}

/**
 * Собрать разделы обратно в `account.knowledge`.
 *
 * Пустые разделы не пишутся: заголовок без текста — шум для модели и лишний
 * «пустой» раздел в глаза клиенту. Порядок фиксирован, чтобы текст не менялся
 * от сохранения к сохранению (иначе `dirty` дёргался бы на пустом месте).
 */
export function serializeKnowledge(sections: KnowledgeSectionDraft, lang: KnowledgeLang = 'ru'): string {
  const order: KnowledgeSectionKey[] = ['services', 'prices', 'hours', 'contacts', 'extra'];
  const blocks: string[] = [];

  for (const key of order) {
    const body = (sections[key] ?? '').trim();
    if (!body) continue;
    blocks.push(`## ${HEADINGS[lang][key]}\n\n${body}`);
  }

  return blocks.join('\n\n');
}

/** Заголовок раздела для UI (подсказка в поле): тот же текст, что уйдёт в текст. */
export function knowledgeHeading(key: KnowledgeSectionKey, lang: KnowledgeLang = 'ru'): string {
  return HEADINGS[lang][key];
}

/**
 * Правила и оговорки: им место в «Дополнительно», а не в услугах. Проверяются
 * раньше остальных категорий, потому что «перенос за 3 часа» содержит и время,
 * и его легко принять за часы работы.
 */
const RE_RULES = /перенос|перенест|отмен|возврат|правил|гарант|cancel|refund|reschedul|policy/i;

/**
 * Есть ли в тексте хотя бы один знакомый заголовок раздела.
 *
 * Нужно, чтобы отличить «уже структурировано» от «старый текст без разметки»:
 * во втором случае панель предлагает разложить текст, а в первом — нет.
 */
export function hasKnowledgeHeadings(text: string): boolean {
  for (const line of (text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    if (matchHeading(line)) return true;
  }
  return false;
}

/**
 * Разложить старый текст без заголовков по разделам.
 *
 * Это осознанно эвристика, и она запускается ТОЛЬКО по кнопке: клиент видит
 * результат в полях, может поправить и не сохранять. Автоматически применять
 * её при открытии панели нельзя — угадывание не должно менять чужой текст
 * без спроса.
 *
 * Если в тексте уже есть знакомые заголовки, никакой эвристики не нужно:
 * возвращается обычный разбор.
 */
export function splitLegacyKnowledge(text: string): KnowledgeSections {
  const trimmed = (text ?? '').replace(/\r\n?/g, '\n').trim();
  const sections = emptyKnowledgeSections();
  if (!trimmed) return sections;

  if (hasKnowledgeHeadings(trimmed)) return parseKnowledge(trimmed);

  const buckets: Record<KnowledgeSectionKey, string[]> = {
    services: [],
    prices: [],
    hours: [],
    contacts: [],
    extra: [],
  };

  /**
   * Длинную строку режем по границам фраз — точки, запятые, точки с запятой,
   * сохраняя разделители: старые базы часто написаны одним абзацем через
   * запятые, и без этого весь абзац ушёл бы в одну категорию по первому
   * совпадению (например, целиком в «Цены» из-за одной цены). Потерять символ
   * нельзя, поэтому разделитель остаётся в конце фразы.
   */
  const pieces: string[] = [];
  for (const line of trimmed.split('\n')) {
    const value = line.trim();
    if (!value) continue;

    if (value.length <= 120) {
      pieces.push(value);
      continue;
    }

    const clauses = value.match(/[^.!?…,;]+[.!?…,;]*\s*/g) ?? [value];
    for (const clause of clauses) {
      const part = clause.trim();
      if (part) pieces.push(part);
    }
  }

  for (const piece of pieces) {
    let key: KnowledgeSectionKey;
    if (RE_RULES.test(piece)) key = 'extra';
    else if (detectInFreeText('contacts', piece)) key = 'contacts';
    else if (detectInFreeText('prices', piece)) key = 'prices';
    else if (detectInFreeText('hours', piece)) key = 'hours';
    else key = 'services';

    buckets[key].push(piece);
  }

  for (const key of Object.keys(buckets) as KnowledgeSectionKey[]) {
    sections[key] = buckets[key].join('\n');
  }

  return sections;
}

/* -------------------------------------------------------------------------- */
/* Поиск данных в свободном тексте                                            */
/* -------------------------------------------------------------------------- */

/**
 * `\p{L}` требует флага `u`, а `u`-флаг в литерале запрещён при target ниже
 * ES6 (см. tsconfig: `target: "es5"`). Поэтому регулярка собирается из строки —
 * тот же приём, что в `lib/promptbooks/context.ts`.
 */
const LETTER = '\\p{L}';

/** День недели отдельным словом: «пн», «ср», «mon». Без границ «вс» ловило бы «все». */
const RE_WEEKDAY = new RegExp(
  `(?:^|[^${LETTER}])(?:пн|вт|ср|чт|пт|сб|вс|mon|tue|wed|thu|fri|sat|sun)(?:[^${LETTER}]|$)`,
  'iu',
);

/** Время: 10:00, 9.30. Нужен вместе с днём недели, иначе «10:00» — это что угодно. */
const RE_TIME = /\d{1,2}[:.]\d{2}/;

/** Круглосуточно — режим работы без дней недели. */
const RE_ALWAYS_OPEN = /круглосуточно|24\s*\/\s*7|open\s*24/i;

/** Цена: число с валютой. Одна валюта без числа не считается. */
const RE_PRICE = /\d[\d\s.,]*\s*(?:₾|gel|лари|руб|₽|\$|€|usd|eur)/i;

/** Телефон: от 9 цифр с разделителями — грузинские номера короче не бывают. */
const RE_PHONE = /\+?\d[\d\s().-]{7,}\d/;

const RE_EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;

const RE_CONTACT_WORD = /telegram|whatsapp|viber|адрес|address/i;

/** Минимум свободного текста, чтобы считать его «услугами без заголовка». */
const DETECTED_SERVICES_MIN_CHARS = 80;

/**
 * Найти признаки раздела в тексте без заголовков. Детекторы узкие специально:
 * лучше сказать «не хватает», чем показать «готово» на ложном совпадении.
 */
export function detectInFreeText(id: KnowledgeSectionId, text: string): boolean {
  const value = (text ?? '').trim();
  if (!value) return false;

  if (id === 'services') return value.length >= DETECTED_SERVICES_MIN_CHARS;
  if (id === 'prices') return RE_PRICE.test(value);
  if (id === 'hours') return (RE_WEEKDAY.test(value) && RE_TIME.test(value)) || RE_ALWAYS_OPEN.test(value);
  return RE_PHONE.test(value) || RE_EMAIL.test(value) || RE_CONTACT_WORD.test(value);
}

/* -------------------------------------------------------------------------- */
/* Оценка кабинета клиента                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Оценка 0–100 по разделам. Чистая функция — покрыта `tests/knowledge-health.test.mts`.
 *
 * Считается по черновику, а не по сохранённому снимку: клиент видит, как оценка
 * растёт, пока печатает, и не ждёт «Сохранить».
 */
export function analyzeKnowledge(sections: KnowledgeSections): KnowledgeHealth {
  const extra = (sections.extra ?? '').trim();

  const rows = KNOWLEDGE_SECTION_IDS.map((id) => {
    const body = (sections[id] ?? '').trim();
    const chars = body.length;
    const min = KNOWLEDGE_SECTION_MIN_CHARS[id];

    let status: KnowledgeSectionStatus;
    if (chars >= min) status = 'filled';
    else if (chars === 0 && detectInFreeText(id, extra)) status = 'detected';
    else status = 'missing';

    const factor = status === 'filled' ? 1 : status === 'detected' ? DETECTED_FACTOR : 0;
    return { id, status, chars, points: KNOWLEDGE_SECTION_WEIGHTS[id] * factor };
  });

  const rawScore = Math.round(rows.reduce((sum, row) => sum + row.points, 0));
  const contactsMissing = rows.some((row) => row.id === 'contacts' && row.status === 'missing');
  const capped = contactsMissing && rawScore > KNOWLEDGE_CONTACTS_CAP;
  const score = capped ? KNOWLEDGE_CONTACTS_CAP : rawScore;

  return {
    sections: rows,
    score,
    rawScore,
    capped,
    structured: KNOWLEDGE_SECTION_IDS.some((id) => (sections[id] ?? '').trim().length > 0),
    chars:
      extra.length +
      KNOWLEDGE_SECTION_IDS.reduce((sum, id) => sum + (sections[id] ?? '').trim().length, 0),
    filled: rows.filter((row) => row.status === 'filled').length,
    detected: rows.filter((row) => row.status === 'detected').length,
    missing: rows.filter((row) => row.status === 'missing').length,
  };
}

/* -------------------------------------------------------------------------- */
/* Обязательные документы админской библиотеки                                */
/* -------------------------------------------------------------------------- */

/**
 * Файлы, без которых агенты отвечают общими словами: архитектура продукта,
 * плейбук продаж и цены. Порядок — по важности для ответа клиенту.
 */
export const REQUIRED_DOC_IDS = ['pricing', 'salesPlaybook', 'architecture'] as const;

export type RequiredDocId = (typeof REQUIRED_DOC_IDS)[number];

/**
 * Веса документов. Цены и плейбук продаж весят больше архитектуры: первые два
 * нужны в каждом разговоре с клиентом, архитектура — в инженерных задачах.
 */
export const REQUIRED_DOC_WEIGHTS: Record<RequiredDocId, number> = {
  pricing: 35,
  salesPlaybook: 35,
  architecture: 30,
};

/**
 * Токены имени файла. Сравнение идёт по нормализованному имени (без пути,
 * расширения и разделителей), поэтому `pricing-2026.md`, `PRICING.md` и
 * `Price List.txt` — один и тот же документ.
 *
 * Токен `sales` намеренно широкий: администратор вправе назвать файл
 * `sales-strategy.md`, и это всё ещё плейбук продаж. Обратная сторона — файл
 * `sales.md` не отличить от `sales-playbook.md`; для трёх обязательных
 * документов это приемлемо, а список виден в UI.
 */
const REQUIRED_DOC_TOKENS: Record<RequiredDocId, string[]> = {
  pricing: ['pricing', 'price', 'pricelist', 'прайс', 'тариф', 'стоимость'],
  salesPlaybook: ['salesplaybook', 'playbook', 'sales', 'продажи', 'скрипт'],
  architecture: ['architecture', 'архитектур'],
};

/**
 * Доля веса за загруженный, но не привязанный к роли файл.
 *
 * Контекст собирает `lib/promptbooks/context.ts` через `listPromptbooksForAgent`:
 * файл карточки без `agentSlugs` не доходит до модели вообще. Загруженный, но
 * неподключённый документ — это половина дела, а не готовность.
 */
export const UNBOUND_DOC_FACTOR = 0.6;

export type RequiredDocStatus = 'ready' | 'unbound' | 'missing';

/** Минимум, который нужен от файла: имя и карточка. */
export interface KnowledgeFileLike {
  name: string;
  promptbookId: string;
}

/** Минимум, который нужен от карточки: id и привязка к ролям. */
export interface KnowledgePromptbookLike {
  id: string;
  agentSlugs?: readonly string[] | null;
}

export interface RequiredDocState {
  id: RequiredDocId;
  status: RequiredDocStatus;
  /** Найденный файл — чтобы UI показал «загружен как PRICING.md». */
  fileName: string | null;
  promptbookId: string | null;
  /** Вклад в оценку: вес × (1 | 0.6 | 0). */
  points: number;
}

export interface AdminKnowledgeHealth {
  docs: RequiredDocState[];
  score: number;
  ready: number;
  unbound: number;
  missing: number;
  /**
   * false — список файлов прочитать не удалось (`filesError` у API). Оценку в
   * этом случае показывать нельзя: 0 % выглядел бы как «ничего не загружено»,
   * хотя на самом деле «неизвестно».
   */
  known: boolean;
}

/**
 * Имя файла к сравнимому виду: базовое имя, нижний регистр, без расширения и
 * разделителей. `ARCHITECTURE.md` → `architecture`, `PRICING (2026).md` → `pricing2026`.
 */
export function normalizeKnowledgeFileName(raw: string): string {
  const base = (raw ?? '').replace(/\\/g, '/').split('/').pop() ?? '';
  const lowered = base.trim().toLowerCase();
  const dot = lowered.lastIndexOf('.');
  const stem = dot > 0 ? lowered.slice(0, dot) : lowered;
  return stem.replace(/[^a-z0-9а-яё]+/g, '');
}

/** Какому обязательному документу соответствует файл. `null` — ни одному. */
export function matchRequiredDoc(fileName: string): RequiredDocId | null {
  const normalized = normalizeKnowledgeFileName(fileName);
  if (!normalized) return null;

  for (const id of REQUIRED_DOC_IDS) {
    const tokens = REQUIRED_DOC_TOKENS[id];
    for (const token of tokens) {
      if (normalized.indexOf(token) !== -1) return id;
    }
  }

  return null;
}

/**
 * Готовность админской библиотеки: какие из обязательных документов уже есть
 * и доходят ли они до агентов.
 *
 * `known: false` — мягкая деградация: API отвечает `filesError`, когда таблицу
 * 060 не удалось прочитать. Тогда возвращаются пустые `docs` и `score: 0`, а
 * `known: false` говорит интерфейсу показать прочерк вместо нуля.
 */
export function analyzeAdminKnowledge(input: {
  files: readonly KnowledgeFileLike[];
  promptbooks: readonly KnowledgePromptbookLike[];
  known?: boolean;
}): AdminKnowledgeHealth {
  const known = input.known !== false;
  const files = known ? input.files ?? [] : [];
  const promptbooks = input.promptbooks ?? [];

  const cards = new Map<string, KnowledgePromptbookLike>();
  for (const card of promptbooks) {
    if (card && typeof card.id === 'string') cards.set(card.id, card);
  }

  const found = new Map<RequiredDocId, KnowledgeFileLike>();
  for (const file of files) {
    const id = matchRequiredDoc(file?.name);
    if (!id || found.has(id)) continue;
    found.set(id, file);
  }

  const docs = REQUIRED_DOC_IDS.map((id) => {
    const file = found.get(id) ?? null;
    const card = file ? cards.get(file.promptbookId) : undefined;
    const bound = Boolean(card && Array.isArray(card.agentSlugs) && card.agentSlugs.length > 0);

    let status: RequiredDocStatus;
    if (!file) status = 'missing';
    else if (bound) status = 'ready';
    else status = 'unbound';

    const weight = REQUIRED_DOC_WEIGHTS[id];
    const factor = status === 'ready' ? 1 : status === 'unbound' ? UNBOUND_DOC_FACTOR : 0;

    return {
      id,
      status,
      fileName: file ? file.name : null,
      promptbookId: file ? file.promptbookId : null,
      points: weight * factor,
    };
  });

  const score = known ? Math.round(docs.reduce((sum, doc) => sum + doc.points, 0)) : 0;

  return {
    docs,
    score,
    ready: docs.filter((doc) => doc.status === 'ready').length,
    unbound: docs.filter((doc) => doc.status === 'unbound').length,
    missing: docs.filter((doc) => doc.status === 'missing').length,
    known,
  };
}

/**
 * Оценка по «сырым» данным API: список файлов и карточек приходит раздельно.
 * Отдельная обёртка, чтобы админский компонент не собирал типы руками.
 */
export function analyzeAdminKnowledgeFromPromptbooks(input: {
  promptbooks: readonly Promptbook[];
  files: readonly PromptbookFile[];
  filesError?: string | null;
}): AdminKnowledgeHealth {
  return analyzeAdminKnowledge({
    promptbooks: input.promptbooks ?? [],
    files: input.files ?? [],
    known: !input.filesError,
  });
}
