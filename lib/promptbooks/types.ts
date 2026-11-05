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
 * Файлы контекста (миграция 060).
 *
 * Промптбук — инструкция, файл — документ. Потолки нарочно разные: 20 000
 * символов промпта и 300 000 символов одного файла. В промпт файл целиком не
 * попадает никогда — `lib/promptbooks/context.ts` выбирает релевантные куски
 * под общий бюджет 6 000 символов.
 */
export const PROMPTBOOK_FILE_NAME_MAX = 200;
/** Потолок извлечённого текста: CHECK `char_length(content) <= 300000` в 060. */
export const PROMPTBOOK_FILE_TEXT_MAX = 300_000;
/** Потолок исходного файла в байтах: CHECK `size_bytes <= 4194304` в 060. */
export const PROMPTBOOK_FILE_MAX_BYTES = 4 * 1024 * 1024;
/** Сколько файлов можно прикрепить к одному промптбуку. */
export const PROMPTBOOK_FILES_MAX = 12;
/** Сколько ролей можно привязать к одной карточке. */
export const PROMPTBOOK_AGENT_SLUGS_MAX = 24;

/**
 * Форматы MVP. PDF/DOCX отклоняются осознанно: парсер — это новая зависимость
 * и риск для серверного бандла, а `ARCHITECTURE.md`, плейбуки и исследования
 * обычно приходят текстом. Расширение — отдельная миграция и отдельный парсер.
 */
export const PROMPTBOOK_FILE_MIME_TYPES = [
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/yaml',
] as const;
export type PromptbookFileMime = (typeof PROMPTBOOK_FILE_MIME_TYPES)[number];

const MIME_BY_EXTENSION: Record<string, PromptbookFileMime> = {
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.yml': 'application/yaml',
  '.yaml': 'application/yaml',
};

/** Расширения, которые принимает загрузка. Список — контракт для UI и роута. */
export const PROMPTBOOK_FILE_EXTENSIONS = Object.keys(MIME_BY_EXTENSION);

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
  /**
   * Роли, которым доступны файлы контекста этой карточки (миграция 060).
   * Пусто — контекст доступен только ручному запуску промпта.
   */
  agentSlugs: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Файл контекста без текста: этого достаточно списку в панели.
 *
 * Полный текст читается только сборщиком контекста
 * (`getPromptbookFilesWithContent`), поэтому `select('*')` промптбуков и
 * список файлов остаются лёгкими.
 */
export interface PromptbookFile {
  id: string;
  promptbookId: string;
  name: string;
  mime: PromptbookFileMime;
  sizeBytes: number;
  chars: number;
  createdAt: string;
}

/** Тело загрузки: имя нормализует сервер, текст приходит уже декодированным. */
export interface PromptbookFileDraft {
  name: string;
  mime?: PromptbookFileMime;
  sizeBytes?: number;
  content: string;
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

/**
 * Схема файла контекста (060).
 *
 * Содержимое уже извлечено сервером из загруженного файла (UTF-8, CRLF → LF),
 * поэтому здесь только проверка границ. `.trim()` до `.min(1)`: файл из одних
 * пробелов — это пустой файл.
 */
export const promptbookFileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Имя файла обязательно')
    .max(PROMPTBOOK_FILE_NAME_MAX, `Имя длиннее ${PROMPTBOOK_FILE_NAME_MAX} символов`),
  content: z
    .string()
    .trim()
    .min(1, 'Файл пуст')
    .max(PROMPTBOOK_FILE_TEXT_MAX, `Текст длиннее ${PROMPTBOOK_FILE_TEXT_MAX} символов`),
  mime: z.enum(PROMPTBOOK_FILE_MIME_TYPES).optional(),
  sizeBytes: z.number().int().min(1).max(PROMPTBOOK_FILE_MAX_BYTES).optional(),
});

/**
 * Схема привязки ролей: тот же PATCH-роут, что у текста промпта, но отдельным
 * телом `{ agentSlugs }`. `.strict()` — опечатка в имени поля должна давать
 * 400, а не молчаливое «ничего не изменилось».
 */
export const promptbookAgentsSchema = z
  .object({
    agentSlugs: z.array(z.string().trim().min(1).max(80)).max(PROMPTBOOK_AGENT_SLUGS_MAX),
  })
  .strict();

/** Категория приводится к нижнему регистру: «Sales» и «sales» — одна группа. */
export function normalizeCategory(value: string | undefined | null): string {
  return (value ?? '').trim().toLowerCase().slice(0, PROMPTBOOK_CATEGORY_MAX) || DEFAULT_PROMPTBOOK_CATEGORY;
}

/**
 * Имя файла из `File.name`: только базовое имя, без пути и управляющих
 * символов. Пути вида `../../.env` не должны ни попадать в БД, ни становиться
 * именем карточки в UI.
 */
export function normalizeFileName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const base = value.replace(/\\/g, '/').split('/').pop() ?? '';
  return base
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PROMPTBOOK_FILE_NAME_MAX);
}

/** MIME по расширению; `null` — формат не поддержан (PDF, DOCX, zip…). */
export function mimeForFileName(name: string): PromptbookFileMime | null {
  const lowered = name.trim().toLowerCase();
  const dot = lowered.lastIndexOf('.');
  if (dot <= 0) return null;
  return MIME_BY_EXTENSION[lowered.slice(dot)] ?? null;
}

/**
 * Нормализация привязки ролей: обрезка, нижний регистр (slug-и в проекте
 * строчные) и дедупликация. Валидность самих slug-ов проверяет роут по списку
 * агентов — стор не должен зависеть от `lib/ai-agents`.
 */
export function normalizeAgentSlugs(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const slug = item.trim().toLowerCase().slice(0, 80);
    if (!slug) continue;
    seen.add(slug);
    if (seen.size >= PROMPTBOOK_AGENT_SLUGS_MAX) break;
  }
  return Array.from(seen);
}
