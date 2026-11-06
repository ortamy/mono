import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BACKLOG_ITEMS, BACKLOG_SOURCE, BACKLOG_UPDATED_AT } from '../../data/backlog';
import { buildBacklog } from './parse';
import type { BacklogPayload } from './types';

/**
 * Серверная сборка бэклога.
 *
 * Источник один: `docs/01-product/BACKLOG.md` (или путь из индекса). Файл
 * читается на каждый запрос — бэклог меняется без пересборки, а `no-store`
 * на API сохраняет актуальность. 16 пунктов читаются за миллисекунды; кэш
 * здесь не нужен.
 *
 * Импортировать этот модуль можно только из серверного кода: он тянет `fs`.
 */

export const BACKLOG_SOURCE_PATH = join(process.cwd(), BACKLOG_SOURCE);

export function getBacklog(): BacklogPayload {
  const markdown = readFileSync(BACKLOG_SOURCE_PATH, 'utf8');
  return buildBacklog(markdown, {
    items: BACKLOG_ITEMS,
    sourceDoc: BACKLOG_SOURCE,
    fallbackUpdatedAt: BACKLOG_UPDATED_AT,
  });
}
