/**
 * JSON микро-датасета: полный сырой результат для глубокого PDF и будущего API.
 *
 * `JSON.stringify(result, null, 2)` + завершающий перевод строки — тот же формат,
 * что у остальных артефактов репозитория: файл читаем глазами и диффится, если его
 * когда-нибудь положат под git (сейчас `reports/` в `.gitignore` — данные клиентов
 * не должны попадать в репозиторий).
 */

import type { DatasetResult } from './types';

export function datasetJson(result: DatasetResult): string {
  return `${JSON.stringify(result, null, 2)}\n`;
}
