/**
 * Подпись и цвет статуса датасета.
 *
 * `canceled` — не отдельный статус БД, а `failed` + `error_code = canceled`,
 * поэтому список и детальная страница обязаны читать одно и то же правило,
 * иначе отменённый прогон выглядел бы как упавший.
 */

import type { AdminDatasetsMessages } from '@/lib/admin-i18n-datasets';
import {
  isCanceledDataset,
  type AdminDatasetSummary,
} from '@/lib/datasets/admin-types';

export function datasetStatusLabel(
  dataset: Pick<AdminDatasetSummary, 'status' | 'errorCode'>,
  copy: AdminDatasetsMessages,
): string {
  return isCanceledDataset(dataset) ? copy.canceled : copy.statuses[dataset.status];
}

export function datasetStatusTone(
  dataset: Pick<AdminDatasetSummary, 'status' | 'errorCode'>,
): string {
  if (isCanceledDataset(dataset)) {
    return 'border border-agentos-line bg-agentos-soft text-agentos-muted';
  }
  if (dataset.status === 'completed') {
    return 'border border-agentos-upLine bg-agentos-upSoft text-agentos-upText';
  }
  if (dataset.status === 'failed') {
    return 'border border-agentos-downLine bg-agentos-downSoft text-agentos-downText';
  }
  if (dataset.status === 'running') {
    return 'border border-agentos-warn/40 bg-agentos-warn/5 text-agentos-warn';
  }
  return 'border border-agentos-line bg-agentos-soft text-agentos-muted';
}
