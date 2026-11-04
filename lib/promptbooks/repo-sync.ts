import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { PROMPT_ARCHITECT_SLUG } from '@/lib/agents/prompts/prompt-architect';
import { LEAD_DEVELOPER_SLUG } from '@/lib/agents/types';

import {
  REPO_CONTEXT_CATEGORY,
  REPO_CONTEXT_CONTENT,
  REPO_CONTEXT_TITLE,
  REPO_DOCS,
} from './repo-context';
import {
  PromptbookConflictError,
  createPromptbook,
  createPromptbookFile,
  getPromptbookFilesWithContent,
  listPromptbooks,
  setPromptbookAgents,
  updatePromptbook,
  updatePromptbookFile,
} from './store';
import type { Promptbook } from './types';

/**
 * Синхронизация документов репозитория в карточку промптбука.
 *
 * Зачем: роли-архитекторы (`lead-developer`, `prompt-architect`) пишут ответ по
 * ARCHITECTURE.md и HANDOFF.md. Эти документы меняются каждую неделю, а миграции
 * применяются вручную один раз — если зашить канон в SQL, прод навсегда
 * останется с устаревшим каноном без единого сигнала об ошибке. Поэтому источник
 * правды — репозиторий, а база хранит его проекцию в `promptbook_files`.
 *
 * Как вызывается:
 *   • из `buildPromptWithLiveData` для слагов из `CANON_AGENT_SLUGS` — перед
 *     сборкой контекста, чтобы первый же запуск после деплоя читал свежие файлы;
 *   • из `scripts/promptbooks-sync.mts` (`npm run promptbooks:sync`) — вручную
 *     или в CI, с `force: true`.
 *
 * Гарантии:
 *   • читаются только пути из `REPO_DOCS` (фиксированный allowlist), не из
 *     пользовательского ввода;
 *   • запись идёт только если содержимое изменилось (сравнение с тем, что уже
 *     лежит в базе), поэтому повторный вызов не дёргает БД;
 *   • функция никогда не бросает: недоступная база или отсутствующий файл —
 *     предупреждение в лог и ТЗ без контекста, а не 502 у запуска.
 */

export type RepoSyncAction = 'created' | 'updated' | 'unchanged' | 'missing';

export interface RepoSyncFileState {
  name: string;
  action: RepoSyncAction;
  /** Символов текста (после нормализации CRLF → LF). */
  chars: number;
  /** Байт исходного файла: `size_bytes` в 060 хранит именно его. */
  bytes: number;
}

export interface RepoSyncResult {
  ok: boolean;
  cardId: string | null;
  files: RepoSyncFileState[];
  error?: string;
  /** Почему синхронизация не выполнялась в этот раз. */
  skipped?: 'cached' | 'disabled';
}

/**
 * Кэш на процесс: в проде документы меняются только вместе с деплоем
 * (процесс перезапускается — кэш пуст), а в dev правки нужны сразу. Поэтому
 * кэш короткий и только для production.
 */
const CACHE_MS = 5 * 60 * 1000;
let cache: { at: number; result: RepoSyncResult } | null = null;

/** Сброс кэша: нужен тесту, который вызывает синхронизацию дважды. */
export function resetRepoDocSyncCache(): void {
  cache = null;
}

/** Выключатель для окружений без service_role: `LEAD_DEVELOPER_SYNC_DOCS=0`. */
export function repoDocSyncDisabled(): boolean {
  return process.env.LEAD_DEVELOPER_SYNC_DOCS === '0';
}

/** Нормализация та же, что в `createPromptbookFile`, иначе сравнение врёт. */
function normalizeContent(text: string): string {
  // BOM снимаем явно: `readFileSync(..., 'utf8')` оставляет \uFEFF в начале,
  // и он попал бы в content как невидимый первый символ.
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
}

interface ReadRepoDoc {
  name: string;
  mime: 'text/markdown';
  content: string;
  bytes: number;
  chars: number;
}

interface RepoDocReadFailure {
  name: string;
  error: string;
}

function readRepoDocs(): { docs: ReadRepoDoc[]; failures: RepoDocReadFailure[] } {
  const docs: ReadRepoDoc[] = [];
  const failures: RepoDocReadFailure[] = [];

  for (const doc of REPO_DOCS) {
    try {
      const absolute = join(process.cwd(), doc.path);
      const raw = readFileSync(absolute, 'utf8');
      const content = normalizeContent(raw);
      const bytes = statSync(absolute).size;
      // Потолки 060: 300 000 символов текста и 4 МБ исходника. Проверяем до
      // записи, чтобы не получить 400 от PostgREST в середине синхронизации.
      if (!content) throw new Error('файл пуст');
      if (content.length > 300_000) throw new Error(`текст длиннее 300 000 символов (${content.length})`);
      if (bytes > 4 * 1024 * 1024) throw new Error(`файл больше 4 МБ (${bytes} байт)`);
      docs.push({ ...doc, content, bytes, chars: content.length });
    } catch (error) {
      failures.push({
        name: doc.name,
        error: error instanceof Error ? error.message.slice(0, 200) : String(error),
      });
    }
  }

  return { docs, failures };
}

/**
 * Найти карточку по заголовку, создать при отсутствии и привязать роль.
 * Создание — только когда миграция 063 ещё не применена: это делает агент
 * работоспособным в файловом режиме и после отката, не дожидаясь SQL.
 */
async function ensureRepoCard(): Promise<Promptbook | null> {
  const needle = REPO_CONTEXT_TITLE.trim().toLowerCase();
  const find = async (): Promise<Promptbook | null> => {
    const { promptbooks } = await listPromptbooks();
    return (
      promptbooks.find((promptbook) => promptbook.title.trim().toLowerCase() === needle) ?? null
    );
  };

  let card = await find();

  if (!card) {
    try {
      card = await createPromptbook({
        title: REPO_CONTEXT_TITLE,
        category: REPO_CONTEXT_CATEGORY,
        content: REPO_CONTEXT_CONTENT,
      });
    } catch (error) {
      // Два одновременных запуска (или запуск + CLI) могли создать карточку
      // параллельно: проигравший получает конфликт заголовка, но карточка уже
      // существует — перечитываем её, а не обрываем синхронизацию.
      if (!(error instanceof PromptbookConflictError)) throw error;
      card = await find();
      if (!card) throw error;
    }
  }

  /**
   * Карточка — тоже проекция: контент и категория меняются вместе с кодом.
   * Без этого сравнения правка `REPO_CONTEXT_CONTENT` доезжала бы только до
   * файлов, а текст карточки на проде оставался бы прежним. `updatePromptbook`
   * не трогает `agent_slugs`, поэтому привязка ниже сохраняется.
   */
  if (card.content.trim() !== REPO_CONTEXT_CONTENT.trim() || card.category !== REPO_CONTEXT_CATEGORY) {
    const updated = await updatePromptbook(card.id, {
      category: REPO_CONTEXT_CATEGORY,
      content: REPO_CONTEXT_CONTENT,
    });
    if (updated) card = updated;
  }

  if (!card.agentSlugs.includes(LEAD_DEVELOPER_SLUG)) {
    const updated = await setPromptbookAgents(card.id, [...card.agentSlugs, LEAD_DEVELOPER_SLUG]);
    if (updated) card = updated;
  }

  /**
   * «Prompt Architect» (076) читает тот же канон, что и ведущий разработчик:
   * отдельная карточка с теми же файлами дублировала бы 174 КБ в базе и
   * разъехалась бы с ней при следующей синхронизации. Поэтому роль
   * привязывается к существующей карточке, и привязка чинится здесь же: если
   * миграция 076 не применена (файловый режим, откат), первый запуск всё равно
   * получит контекст.
   */
  if (!card.agentSlugs.includes(PROMPT_ARCHITECT_SLUG)) {
    const updated = await setPromptbookAgents(card.id, [
      ...card.agentSlugs,
      PROMPT_ARCHITECT_SLUG,
    ]);
    if (updated) card = updated;
  }

  return card;
}

export async function syncRepoDocsToPromptbook(
  options: { force?: boolean } = {},
): Promise<RepoSyncResult> {
  if (repoDocSyncDisabled()) {
    return { ok: true, cardId: null, files: [], skipped: 'disabled' };
  }

  const cacheAllowed = process.env.NODE_ENV === 'production' && !options.force;
  if (cacheAllowed && cache && Date.now() - cache.at < CACHE_MS) {
    return { ...cache.result, skipped: 'cached' };
  }

  const { docs, failures } = readRepoDocs();
  const files: RepoSyncFileState[] = failures.map((failure) => ({
    name: failure.name,
    action: 'missing',
    chars: 0,
    bytes: 0,
  }));

  try {
    const card = await ensureRepoCard();
    if (!card) {
      return { ok: false, cardId: null, files, error: 'карточка контекста не найдена и не создана' };
    }

    const existing = await getPromptbookFilesWithContent([card.id]);
    const byName = new Map(
      existing.map((file) => [file.name.trim().toLowerCase(), file] as const),
    );

    for (const doc of docs) {
      const row = byName.get(doc.name.toLowerCase());
      if (row && normalizeContent(row.content) === doc.content) {
        files.push({ name: doc.name, action: 'unchanged', chars: doc.chars, bytes: doc.bytes });
        continue;
      }

      if (row) {
        await updatePromptbookFile(card.id, row.id, {
          name: doc.name,
          mime: doc.mime,
          sizeBytes: doc.bytes,
          content: doc.content,
        });
        files.push({ name: doc.name, action: 'updated', chars: doc.chars, bytes: doc.bytes });
        continue;
      }

      await createPromptbookFile(card.id, {
        name: doc.name,
        mime: doc.mime,
        sizeBytes: doc.bytes,
        content: doc.content,
      });
      files.push({ name: doc.name, action: 'created', chars: doc.chars, bytes: doc.bytes });
    }

    const result: RepoSyncResult = {
      ok: failures.length === 0,
      cardId: card.id,
      files,
      ...(failures.length > 0
        ? { error: failures.map((failure) => `${failure.name}: ${failure.error}`).join('; ') }
        : {}),
    };

    if (files.some((file) => file.action === 'created' || file.action === 'updated')) {
      console.info(
        '[promptbooks] repo docs synced:',
        files
          .filter((file) => file.action !== 'unchanged')
          .map((file) => `${file.name} ${file.action} (${file.chars} chars)`)
          .join(', '),
      );
    }

    if (result.ok && cacheAllowed) cache = { at: Date.now(), result };
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : String(error);
    console.warn('[promptbooks] repo docs sync failed:', message);
    return { ok: false, cardId: null, files, error: message };
  }
}
