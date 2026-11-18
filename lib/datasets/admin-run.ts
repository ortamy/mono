/**
 * Воркер админского микро-датасета: claim → скан → строки в БД → completed.
 *
 * Использует тот же `generateDataset`, что и CLI, поэтому правила `Error`/`n/a`,
 * порог B2A и состав CSV не расходятся между кнопкой в админке и скриптом.
 * Единственное отличие — `onSiteDone` асинхронный: строка сохраняется до того,
 * как пул берёт следующий сайт, и прогресс виден в поллинге.
 *
 * Вызывается из `after()` POST-роута. Не бросает: исключение здесь уже некому
 * обработать, а статус строки закрывается через `failDataset`.
 */

import { runAeoScan } from '@/lib/aeo-audit/run';

import { generateDataset } from './generate';
import {
  DatasetStorageError,
  claimDataset,
  completeDataset,
  failDataset,
  saveSiteResult,
  updateDatasetProgress,
} from './reports';
import type { AdminDatasetErrorCode } from './admin-types';

const MAX_ERROR_MESSAGE = 500;

function errorMessageOf(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_MESSAGE);
}

function classifyRunError(error: unknown): AdminDatasetErrorCode {
  if (error instanceof DatasetStorageError) return 'storage';
  const message = errorMessageOf(error);
  if (/timeout|aborted|ETIMEDOUT|ECONNRESET/i.test(message)) return 'timeout';
  return 'internal';
}

export async function runDatasetGeneration(id: string): Promise<void> {
  let claimed;
  try {
    claimed = await claimDataset(id);
  } catch (error) {
    console.warn('[datasets/run] claim failed:', errorMessageOf(error));
    return;
  }

  // `null` — строку уже взяли, она завершена или попытки исчерпаны. Это не ошибка.
  if (!claimed) return;

  const counts = { readable: 0, jsRendered: 0, errored: 0 };

  try {
    const result = await generateDataset({
      niche: claimed.niche,
      rawInput: claimed.inputText,
      inputFile: 'admin',
      slug: claimed.slug,
      inputHash: claimed.inputHash,
      concurrency: claimed.concurrency,
      b2a: claimed.b2a,
      scan: (url, options) => runAeoScan(url, { b2a: options.b2a }),
      onSiteDone: async (row, done, total) => {
        // Сохраняем строку до прогресса: если процесс упадёт между двумя
        // записями, лучше «сайт есть, счётчик отстал», чем наоборот.
        await saveSiteResult(id, row);

        if (row.status === 'ok') counts.readable += 1;
        else if (row.status === 'js_rendered') counts.jsRendered += 1;
        else if (row.status === 'error') counts.errored += 1;

        await updateDatasetProgress(id, {
          done,
          total,
          readable: counts.readable,
          jsRendered: counts.jsRendered,
          errored: counts.errored,
        });
      },
    });

    await completeDataset(id, {
      meta: result.meta,
      summary: result.summary,
      attempts: claimed.attempts,
    });

    console.info(
      `[datasets/run] ${id} completed: ${result.summary.ok}/${result.summary.sites} readable, ` +
        `${result.summary.errors} error, avg ${result.summary.score.average ?? 'n/a'}`,
    );
  } catch (error) {
    console.warn(`[datasets/run] ${id} failed:`, errorMessageOf(error));
    await failDataset(id, {
      code: classifyRunError(error),
      message: errorMessageOf(error),
      attempts: claimed.attempts,
    }).catch((failError: unknown) => {
      console.warn('[datasets/run] could not mark dataset as failed:', errorMessageOf(failError));
    });
  }
}
