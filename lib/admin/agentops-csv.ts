import type {
  AgentOpsAdminOverview,
  AgentOpsRecentRow,
} from './agentops';

/**
 * CSV для экспорта AgentOps.
 *
 * Почему модуль отдельный и чистый: формат — часть контракта («отчёт боссу»),
 * его проще проверить тестом, чем глазами на проде. Здесь нет ни БД, ни HTTP.
 *
 * Правила:
 *   1. BOM + CRLF: Excel открывает UTF-8 без BOM как «кракозябры», а CSV по
 *      RFC 4180 использует CRLF.
 *   2. Формулы экранируются: ячейка, начинающаяся с `= + - @` (и табов), может
 *      выполниться в таблице. Добавляем апостроф — значение остаётся текстом.
 *   3. Кавычки/запятые/переводы строк — в кавычки, внутренние кавычки удвоены.
 *   4. Никаких внутренних id в выгрузке: только то, что клиент может прочитать.
 */

const BOM = '\uFEFF';
const CRLF = '\r\n';

/** Одна ячейка CSV: экранирование формул и кавычек. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

function row(cells: readonly (string | number | null | undefined)[]): string {
  return cells.map(csvCell).join(',') + CRLF;
}

function isoDay(value: string): string {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return value;
  return new Date(ms).toISOString();
}

export interface AgentOpsCsvMeta {
  projectSlug: string;
  projectName: string;
  windowDays: number;
  generatedAt: string;
}

/** Сводка по дням — то, что нужно вложить в письмо или отдать финансовому. */
export function buildAgentOpsDailyCsv(
  overview: AgentOpsAdminOverview,
  meta: AgentOpsCsvMeta,
): string {
  const lines: string[] = [];
  lines.push(BOM);
  lines.push(row(['# project', meta.projectName, meta.projectSlug]));
  lines.push(row(['# window_days', meta.windowDays, 'generated_at', isoDay(meta.generatedAt)]));
  lines.push(
    row([
      'date',
      'calls',
      'success',
      'errors',
      'success_rate_pct',
      'p50_ms',
      'p95_ms',
      'settled_usd',
      'settled_calls',
      'required_402',
      'failed_payments',
      'unique_agents',
      'identity_coverage_pct',
    ]),
  );

  overview.daily.forEach((point) => {
    lines.push(
      row([
        point.date,
        point.calls,
        Math.max(0, point.calls - point.errors),
        point.errors,
        point.calls > 0 ? Math.round(((point.calls - point.errors) / point.calls) * 1000) / 10 : '',
        '',
        '',
        point.settledUsd.toFixed(2),
        '',
        '',
        '',
        '',
        '',
      ]),
    );
  });

  // Итоги последней строкой: в таблице они читаются без второго файла.
  const totals = overview.totals;
  lines.push(
    row([
      'TOTAL',
      totals.calls,
      totals.success,
      totals.errors,
      totals.successRatePct ?? '',
      totals.p50Ms ?? '',
      totals.p95Ms ?? '',
      totals.settledUsd.toFixed(2),
      totals.settledCalls,
      totals.requiredCalls,
      totals.failedCalls,
      totals.uniqueAgents,
      totals.identityCoveragePct ?? '',
    ]),
  );

  return lines.join('');
}

/** Сырые запросы окна: одна строка = одно событие. Без внутренних id. */
export function buildAgentOpsEventsCsv(
  rows: readonly AgentOpsRecentRow[],
  meta: AgentOpsCsvMeta,
): string {
  const lines: string[] = [];
  lines.push(BOM);
  lines.push(row(['# project', meta.projectName, meta.projectSlug]));
  lines.push(row(['# window_days', meta.windowDays, 'generated_at', isoDay(meta.generatedAt)]));
  lines.push(
    row([
      'occurred_at',
      'method',
      'route',
      'status_code',
      'status_class',
      'agent',
      'identity_tier',
      'latency_ms',
      'payment_status',
      'amount_usd',
      'decline_code',
    ]),
  );

  rows.forEach((event) => {
    lines.push(
      row([
        isoDay(event.occurredAt),
        event.method,
        event.route,
        event.statusCode,
        event.statusClass,
        event.agentName,
        event.tier,
        event.latencyMs ?? '',
        event.paymentStatus,
        event.amountUsd === null ? '' : event.amountUsd.toFixed(6),
        event.declineCode ?? '',
      ]),
    );
  });

  return lines.join('');
}

/** Имя файла: только безопасные символы, иначе заголовок ломает браузер. */
export function agentOpsCsvFilename(meta: AgentOpsCsvMeta, scope: string): string {
  const slug = meta.projectSlug.replace(/[^a-z0-9-]/gi, '-').toLowerCase().slice(0, 40) || 'project';
  const date = isoDay(meta.generatedAt).slice(0, 10);
  const safeScope = scope.replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'summary';
  return `agentops-${slug}-${meta.windowDays}d-${date}-${safeScope}.csv`;
}
