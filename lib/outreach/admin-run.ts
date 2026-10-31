import { oneLine } from '@/lib/ai-guard';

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

/**
 * Мягкий дедлайн под `maxDuration = 300` в роуте: 240 с на пайплайн и минута
 * запаса, чтобы запись `agent_runs`/аудита успела завершиться до обрыва запроса.
 */
export const OUTREACH_RUN_DEADLINE_MS = 240_000;

export const DEFAULT_OUTREACH_LIMIT = 5;
export const MAX_OUTREACH_LIMIT = 10;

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

/**
 * Настройки запуска из окружения.
 *
 * Кнопка в карточке не спрашивает параметры: для SaaS-запуска «одна кнопка — до
 * пяти черновиков» это лишний шаг. Значения по умолчанию — 5 проспектов, enrich
 * включён, первый шаг последовательности. Настройки читаются из env, а не из
 * `tasks.config`: конфиг задачи относится к расписанию, а не к ручному запуску,
 * и в админке его всё равно негде редактировать.
 */
export function readOutreachRunOptions(): OutreachRunOptions {
  const rawLimit = process.env.OUTREACH_BATCH_LIMIT?.trim();
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : Number.NaN;
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(MAX_OUTREACH_LIMIT, Math.max(1, parsedLimit))
    : DEFAULT_OUTREACH_LIMIT;

  const rawEnrich = process.env.OUTREACH_ENRICH?.trim().toLowerCase();
  const enrich = rawEnrich
    ? rawEnrich !== '0' && rawEnrich !== 'false' && rawEnrich !== 'off'
    : true;

  return { limit, enrich, step: 1 };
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
  deadlineAt: number;
}): Promise<OutreachRunResult> {
  const options = readOutreachRunOptions();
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
