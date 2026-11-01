import { z } from 'zod';

/**
 * Промптбук — статический системный промпт, который администратор хранит в
 * админке и запускает/копирует вручную.
 *
 * Отличие от задачи агента: у промптбука нет исполнителя, расписания и истории
 * запусков. Это библиотека текста, поэтому и таблица отдельная (`promptbooks`,
 * миграция 050), а не строка в `tasks`.
 */

/** Потолки совпадают с CHECK в миграции 050 и с лимитами API. */
export const PROMPTBOOK_TITLE_MAX = 120;
export const PROMPTBOOK_CATEGORY_MAX = 32;
export const PROMPTBOOK_CONTENT_MAX = 20_000;

/**
 * Потолок материала для запуска. Промпт в 20 000 символов — это библиотека,
 * а не запрос: модель получает данные в `wrapUntrusted`, и раздувать user-блок
 * до размеров документа незачем.
 */
export const PROMPTBOOK_INPUT_MAX = 4_000;

/** Категория по умолчанию: промпт не обязан принадлежать бизнес-функции. */
export const DEFAULT_PROMPTBOOK_CATEGORY = 'general';

/** Режим хранения, который API отдаёт в UI. `file` — миграция ещё не применена. */
export type PromptbookStorage = 'supabase' | 'file';

export interface Promptbook {
  id: string;
  title: string;
  category: string;
  content: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** Тело создания промптбука (без id и дат — их ставит сервер). */
export interface PromptbookDraft {
  title: string;
  category: string;
  content: string;
}

/**
 * Схема создания. `.trim()` до `.min(1)` — иначе строка из пробелов прошла бы
 * проверку длины. Лимиты дублируют CHECK в БД: zod даёт 400 с понятным текстом,
 * Postgres — 500, если лимит когда-нибудь разойдётся.
 */
export const promptbookDraftSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Название обязательно')
    .max(PROMPTBOOK_TITLE_MAX, `Название длиннее ${PROMPTBOOK_TITLE_MAX} символов`),
  category: z
    .string()
    .trim()
    .max(PROMPTBOOK_CATEGORY_MAX, `Категория длиннее ${PROMPTBOOK_CATEGORY_MAX} символов`)
    .optional(),
  content: z
    .string()
    .trim()
    .min(1, 'Текст промпта обязателен')
    .max(PROMPTBOOK_CONTENT_MAX, `Промпт длиннее ${PROMPTBOOK_CONTENT_MAX} символов`),
});

/** Схема правки: любое подмножество полей создания. */
export const promptbookPatchSchema = promptbookDraftSchema.partial();

/**
 * Схема запуска: один входной текст. Верхняя граница — защита от раздувания
 * счёта за токены и от случайной вставки целого документа.
 */
export const promptbookRunSchema = z.object({
  input: z
    .string()
    .trim()
    .min(1, 'Вставьте материал для перевода')
    .max(PROMPTBOOK_INPUT_MAX, `Материал длиннее ${PROMPTBOOK_INPUT_MAX} символов`),
});

/** Категория приводится к нижнему регистру: «Sales» и «sales» — одна группа. */
export function normalizeCategory(value: string | undefined | null): string {
  return (value ?? '').trim().toLowerCase().slice(0, PROMPTBOOK_CATEGORY_MAX) || DEFAULT_PROMPTBOOK_CATEGORY;
}
