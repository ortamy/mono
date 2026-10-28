/**
 * Поиск по разделу «Обучение»: нормализация, транслитерация, лёгкий стемминг
 * и сниппет для выдачи.
 *
 * Зачем отдельный модуль: поиск должен одинаково находить «телеграм» и
 * «Telegram», «возврата» и «возвраты», при этом не ломать имена переменных
 * вроде `TELEGRAM_CHAT_ID`. Логика чистая (без React), поэтому её покрывают
 * `tests/education.test.mts`.
 */

/**
 * Кириллица → латиница. Обе стороны поиска приводятся к латинице, поэтому
 * запрос «рендер» находит «Render», а «телеграм» — «Telegram».
 */
const TRANSLIT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  і: 'i',
  ї: 'i',
  є: 'e',
  ґ: 'g',
};

/**
 * Русские окончания, которые чаще всего мешают поиску. Длинные суффиксы идут
 * первыми, чтобы «возвратами» не превратилось в «возврат».
 */
const RU_SUFFIXES = [
  'иями',
  'ями',
  'ами',
  'ов',
  'ев',
  'ий',
  'ый',
  'ая',
  'ое',
  'ые',
  'ие',
  'ой',
  'ей',
  'ах',
  'ях',
  'ам',
  'ям',
  'ом',
  'ем',
  'у',
  'ю',
  'а',
  'я',
  'ы',
  'и',
  'е',
  'о',
  'ь',
];

function transliterate(value: string): string {
  return value.replace(/[а-яёіїєґ]/g, (char) => TRANSLIT[char] ?? char);
}

/**
 * Единая форма для сравнения: нижний регистр, латиница, только буквы/цифры и
 * `_`. Подчёркивание сохраняем: `TELEGRAM_CHAT_ID` — это имя переменной, ради
 * которого поиск и открывают.
 */
export function normalizeEducationSearch(value: string): string {
  return transliterate(value.toLowerCase().replace(/ё/g, 'е'))
    .replace(/[^a-z0-9_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Лёгкий стемминг: только для слов без цифр и подчёркиваний. */
export function stemEducationTerm(term: string): string {
  if (term.length < 5 || /[0-9_]/.test(term)) return term;

  for (const suffix of RU_SUFFIXES) {
    if (term.endsWith(suffix) && term.length - suffix.length >= 4) {
      return term.slice(0, -suffix.length);
    }
  }

  if (/^[a-z]+s$/.test(term) && term.length >= 6) return term.slice(0, -1);

  return term;
}

/** Слова запроса в форме, в которой они сравниваются с haystack. */
export function educationSearchTerms(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-яіїєґ0-9_]+/i)
    .map((term) => term.trim())
    .filter(Boolean)
    .map((term) => normalizeEducationSearch(stemEducationTerm(term)))
    .filter(Boolean);
}

/** Слова запроса как их ввёл пользователь — для подсветки сниппета. */
export function educationRawTerms(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/\s+/)
    .map((term) => term.trim())
    .filter(Boolean);
}

/** Совпадение требует все слова: «ключ telegram» не разбрасывает выдачу. */
export function matchesEducationSection(haystack: string, terms: string[]): boolean {
  return terms.length > 0 && terms.every((term) => haystack.includes(term));
}

/**
 * Сниппет вокруг первого вхождения слова запроса. Если слово не нашлось
 * (например, совпало после транслитерации), показываем начало текста.
 */
export function educationSnippet(text: string, rawTerms: string[], length = 160): string {
  const lower = text.toLowerCase();
  let at = -1;

  for (const term of rawTerms) {
    if (term.length < 3) continue;
    const index = lower.indexOf(term);
    if (index >= 0 && (at < 0 || index < at)) at = index;
  }

  const start = at <= 40 ? 0 : at - 40;
  const slice = text.slice(start, start + length).trim();

  return `${start > 0 ? '… ' : ''}${slice}${start + length < text.length ? ' …' : ''}`;
}
