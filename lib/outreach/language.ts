import type { ProspectLocale } from './types';

/**
 * Языковые правила аутрича в одном месте.
 *
 * Вынесено из `lib/outreach/prompt.ts`, потому что проверку «нет английских
 * вставок» теперь используют двое: валидатор писем и валидатор наблюдений
 * визуального аудита. Держать её копию во втором модуле значило бы чинить
 * «Book Now в русском тексте» дважды и по-разному. Модуль изоморфный: только
 * регулярки, без `fs` и сети.
 */

/** Название языка для промпта: модель должна видеть язык, а не код локали. */
export const PROSPECT_LANGUAGE_NAMES: Record<ProspectLocale, string> = {
  ru: 'Russian',
  ka: 'Georgian',
  en: 'English',
};

/**
 * Латинские слова, которые разрешены в русском и грузинском тексте.
 *
 * Это имена собственные, а не «английский текст»: клиент пишет в Telegram,
 * интеграция называется Altegio, тариф считается в GEL/USD. Всё остальное
 * латинское — ошибка: именно так в русский черновик попадало «we can hook into
 * Altegio». Слова короче трёх букв («AI») не считаются английской речью.
 */
const BRAND_WORDS = new Set([
  'aeo',
  'agent',
  'ai',
  'altegio',
  'chatgpt',
  'crm',
  'facebook',
  'gel',
  'google',
  'instagram',
  'llm',
  'mono',
  'perplexity',
  'sms',
  'telegram',
  'usd',
  'whatsapp',
  'youtube',
]);

const LATIN_WORD = /[A-Za-z][A-Za-z'’-]*/g;

/**
 * Найти английские вставки.
 *
 * Кроме брендов разрешены слова из `allowedLatin`: имя и домен проспекта — в
 * Тбилиси половина клиник называется латиницей («Smile Studio»), и без этого
 * список английских слов ругался бы на легальное имя клиники. Сюда же попадают
 * тексты кнопок с самого сайта: «Book Now» — это его собственные слова, а не
 * перевод модели.
 */
export function englishFragments(value: string, allowedLatin: readonly string[]): string[] {
  const allowed = new Set(BRAND_WORDS);
  for (const token of allowedLatin) {
    for (const word of token.match(LATIN_WORD) ?? []) allowed.add(word.toLowerCase());
  }

  const found: string[] = [];
  for (const word of value.match(LATIN_WORD) ?? []) {
    const letters = word.replace(/[^A-Za-z]/g, '');
    if (letters.length < 3) continue;
    /**
     * Грузинский приклеивает послелог через дефис к латинскому имени
     * («Smile Studio-სთვის»), и шаблон слова захватывает хвостовой дефис.
     * Сравниваем и с буквами без пунктуации, иначе легальное имя клиники
     * считалось бы английской вставкой в грузинском блоке.
     */
    if (allowed.has(word.toLowerCase()) || allowed.has(letters.toLowerCase())) continue;
    if (!found.includes(word)) found.push(word);
  }
  return found;
}

export interface LetterCounts {
  cyrillic: number;
  georgian: number;
  latin: number;
}

/** Сколько букв каждого алфавита: по ним проверяется язык текста. */
export function countLetters(value: string): LetterCounts {
  return {
    cyrillic: (value.match(/[\u0400-\u04FF]/g) ?? []).length,
    georgian: (value.match(/[\u10A0-\u10FF]/g) ?? []).length,
    latin: (value.match(/[A-Za-z]/g) ?? []).length,
  };
}

/**
 * Легальная латиница проспекта: имя, домен и — для визуального аудита — тексты
 * кнопок с его собственного сайта.
 *
 * «Book Now» на сайте клиники — это её слова, а не английская вставка модели:
 * без них наблюдение «кнопка Book Now уезжает под сгиб» не прошло бы проверку
 * языка. Всё, что модель добавила от себя, по-прежнему считается ошибкой.
 */
export function allowedLatinForProspect(
  companyName: string,
  website: string,
  extra: readonly string[] = [],
): string[] {
  return [companyName, website, ...extra].join(' ').match(/[A-Za-z][A-Za-z'’-]*/g) ?? [];
}
