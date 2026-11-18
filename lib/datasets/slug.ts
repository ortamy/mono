/**
 * Слаг ниши для имени файла: `Стоматологии Тбилиси` → `stomatologii-tbilisi`.
 *
 * Зачем транслит, а не «оставить кириллицу»: имя `dataset-Стоматологии.csv`
 * ломается в URL, архивах и чужих скриптах. Таблица покрывает русский (основной
 * язык продаж) и украинские буквы; всё остальное (включая эмодзи и иероглифы)
 * вычищается, а не угадывается.
 *
 * Результат состоит только из `[a-z0-9-]`, поэтому не может вывести файл за
 * пределы выходной папки (`../../etc` → `etc`).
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
  й: 'y',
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
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  // Украинские буквы: ниша может прийти и из киевского рынка.
  є: 'ie',
  і: 'i',
  ї: 'i',
  ґ: 'g',
};

/** Длина слага: длиннее — уже неудобно для файла и URL. */
const MAX_SLUG_LENGTH = 60;

/** Fallback: пустая или полностью нелатинская ниша не оставит файл без имени. */
const FALLBACK_SLUG = 'niche';

export function nicheSlug(input: string): string {
  const lower = input.trim().toLowerCase();
  if (!lower) return FALLBACK_SLUG;

  const transliterated = Array.from(lower)
    .map((char) => TRANSLIT[char] ?? char)
    .join('');

  const slug = transliterated
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');

  return slug || FALLBACK_SLUG;
}
