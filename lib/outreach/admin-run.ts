import { oneLine } from '@/lib/ai-guard';
import type { Task } from '@/lib/agents/types';

import { draftBatch, HUNTER_SLUG, type DraftBatchResult } from './hunter';

/**
 * Админский запуск аутрича без CLI.
 *
 * Роут карточки агента вызывает этот сервис вместо `runAgentReport`: пайплайн
 * (list → enrich → generate → action_queue) уже живёт в `draftBatch`, а здесь
 * добавляются только конфиг запуска, дедлайн и детерминированный отчёт.
 *
 * Почему не в `executive.ts`: `runAgentReport` — общий генератор Markdown для
 * карточки и оркестратора. Побочные действия (очередь черновиков, статусы
 * проспектов) не должны случаться при шаге оркестратора.
 */

/** Дедлайн под `maxDuration = 120` в роуте: 100 с на пайплайн и запас на запись. */
export const OUTREACH_RUN_DEADLINE_MS = 100_000;

export const DEFAULT_OUTREACH_LIMIT = 5;
export const MAX_OUTREACH_LIMIT = 10;
export const MAX_OUTREACH_STEP = 5;

export interface OutreachRunOptions {
  limit: number;
  enrich: boolean;
  step: number;
}

export interface OutreachRunStats {
  created: number;
  existing: number;
  preview: number;
  failed: number;
  skipped: number;
  partial: boolean;
  stoppedReason: DraftBatchResult['stoppedReason'];
  limit: number;
  enrich: boolean;
  step: number;
  draftIds: string[];
}

export interface OutreachRunResult {
  result: DraftBatchResult;
  options: OutreachRunOptions;
  summary: string;
  stats: OutreachRunStats;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

/**
 * Настройки запуска из `tasks.config`.
 *
 * Значения необязательные: старая задача без `limit`/`enrich` должна работать.
 * Никогда не парсим число из `instruction` — это текст для человека, а не
 * конфиг, и он легко ломается при редактировании.
 */
export function readOutreachRunOptions(task: Task | null): OutreachRunOptions {
  const config = task?.config ?? {};

  return {
    limit: clampInt(config.limit, DEFAULT_OUTREACH_LIMIT, 1, MAX_OUTREACH_LIMIT),
    // Enrich — часть пайплайна; отключается только явным `enrich: false`.
    enrich: typeof config.enrich === 'boolean' ? config.enrich : true,
    step: clampInt(config.step, 1, 1, MAX_OUTREACH_STEP),
  };
}

function safeName(value: string): string {
  // Компания приходит из CSV/OSM. Убираем символы, которыми можно сломать
  // markdown-список или подставить ссылку в отчёт агента.
  return oneLine(value, 160).replace(/[\[\]|]/g, '');
}

function statusLabel(item: DraftBatchResult['items'][number]): string {
  switch (item.status) {
    case 'created':
      return 'создан черновик';
    case 'existing':
      return 'уже был в очереди';
    case 'preview':
      return 'preview без записи';
    case 'failed':
      return `ошибка: ${oneLine(item.error ?? 'неизвестно', 200)}`;
  }
}

/**
 * Детерминированный Markdown-отчёт для модалки агента.
 *
 * Тексты черновиков сюда не попадают: они уже в `action_queue`, а отчёт должен
 * оставаться коротким и не дублировать персональные данные. UI рисует этот
 * текст тем же markdown-парсером, что и остальные отчёты.
 */
export function formatOutreachSummary(
  result: DraftBatchResult,
  options: OutreachRunOptions,
): string {
  const total = result.created + result.existing;
  const title =
    total > 0
      ? `## Аутрич: ${result.created} новых, ${result.existing} уже в очереди`
      : '## Аутрич: новых черновиков нет';

  const lines = [
    title,
    '',
    `- Создано: ${result.created}`,
    `- Уже было в очереди: ${result.existing}`,
    `- Пропущено без контакта: ${result.skipped}`,
    `- Ошибок: ${result.failed}`,
    `- Лимит: ${options.limit} · Enrich: ${options.enrich ? 'да' : 'нет'} · Шаг: ${options.step}`,
  ];

  if (result.partial) {
    lines.push(
      '',
      `> Остановлено по дедлайну: обработано ${result.items.length} из ${options.limit}. Остальные проспекты остаются в статусе new и будут взяты следующим запуском.`,
    );
  }

  if (result.items.length > 0) {
    lines.push('', '### Результаты');
    for (const item of result.items) {
      const draft = item.draftId ? ` (draft ${item.draftId})` : '';
      lines.push(`- «${safeName(item.companyName)}» — ${statusLabel(item)}${draft}`);
    }
  } else if (!result.partial) {
    if (result.skipped > 0) {
      lines.push(
        '',
        'Найденные проспекты пропущены: у них нет телефона, Instagram или email. Проверьте базу через `npm run outreach:import` или добавьте контакты вручную.',
      );
    } else {
      lines.push(
        '',
        'Новых проспектов в статусе new нет. Импортируйте базу через `npm run outreach:import` или проверьте статусы проспектов.',
      );
    }
  }

  if (result.created > 0 || result.existing > 0) {
    lines.push(
      '',
      'Дальше: откройте «Очередь действий» и одобрите черновики по одному. Сообщение уйдёт в Telegram только после одобрения.',
    );
  }

  return lines.join('\n');
}

export async function runOutreachAgent(input: {
  agentId: string;
  task: Task | null;
  deadlineAt: number;
}): Promise<OutreachRunResult> {
  const options = readOutreachRunOptions(input.task);
  const result = await draftBatch({
    agentId: input.agentId,
    limit: options.limit,
    enrich: options.enrich,
    step: options.step,
    preview: false,
    deadlineAt: input.deadlineAt,
  });

  return {
    result,
    options,
    summary: formatOutreachSummary(result, options),
    stats: {
      created: result.created,
      existing: result.existing,
      preview: result.preview,
      failed: result.failed,
      skipped: result.skipped,
      partial: result.partial,
      stoppedReason: result.stoppedReason,
      limit: options.limit,
      enrich: options.enrich,
      step: options.step,
      draftIds: result.items
        .map((item) => item.draftId)
        .filter((id): id is string => typeof id === 'string'),
    },
  };
}

export { HUNTER_SLUG };
