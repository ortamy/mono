/**
 * Технический слой AEO-аудита: 24 проверки → группы по категориям.
 *
 * Данные уже приходят в `result.checks`: ID, категория, вес, баллы, статус и
 * сырая причина (`evidence`). Здесь нет ни DOM, ни сети — модуль только
 * раскладывает проверки и считает сводку, поэтому один и тот же чек-лист
 * показывают вкладка модалки, PDF и PNG, и они не расходятся.
 *
 * Статус в техническом отчёте бинарный: `Pass` или `Fail`. Рубрика умеет
 * `partial` (проверка выполнена частично), и такой результат считается `Fail`:
 * проверка не пройдена, но её вклад виден в баллах `points/weight`. Это честнее
 * зелёной галочки на половине проверки.
 */

import {
  AUDIT_CATEGORY_ORDER,
  AUDIT_TECH_CATEGORY_META,
  AUDIT_TECH_UI,
  type AuditLang,
} from '@/data/ai-audit';
import type {
  AuditCategoryId,
  AuditCategoryResult,
  AuditCheckResult,
  AuditResponse,
  AuditStatus,
} from '@/lib/aeo-audit/types';
import { formatReportDate, shortDomain } from '@/lib/audit-report-format';

export type AuditTechStatus = 'pass' | 'fail';

export interface AuditTechGroup {
  category: AuditCategoryId;
  checks: AuditCheckResult[];
  /** Вес категории в общей оценке (из `result.categories`). */
  weight: number;
  /** Сколько баллов категория принесла. */
  points: number;
  pass: number;
  fail: number;
}

export interface AuditTechTotals {
  total: number;
  pass: number;
  fail: number;
  points: number;
  weight: number;
}

/** Бинарный статус для технического отчёта: всё, кроме pass, — fail. */
export function auditTechStatus(status: AuditStatus): AuditTechStatus {
  return status === 'pass' ? 'pass' : 'fail';
}

export function isAuditTechPass(check: Pick<AuditCheckResult, 'status'>): boolean {
  return auditTechStatus(check.status) === 'pass';
}

/**
 * Сводка по всем проверкам.
 *
 * `points` — сумма вкладов, а не итоговый скор: cap (закрытый доступ) применяется
 * в рубрике уже после проверок. Для чек-листа важнее честная сумма баллов, чем
 * повторный cap.
 */
export function auditTechTotals(checks: readonly AuditCheckResult[]): AuditTechTotals {
  let pass = 0;
  let points = 0;
  let weight = 0;

  for (const check of checks) {
    if (isAuditTechPass(check)) pass += 1;
    points += check.points;
    weight += check.weight;
  }

  return { total: checks.length, pass, fail: checks.length - pass, points, weight };
}

/**
 * Группирует проверки в порядке рубрики (`AUDIT_CATEGORY_ORDER`).
 *
 * Веса и баллы категории берём из `result.categories`, если они есть: рубрика
 * считает их один раз, и дублировать арифметику в UI не нужно. Проверки внутри
 * категории сохраняют порядок `result.checks` — он же порядок рубрики.
 */
export function groupAuditChecks(
  checks: readonly AuditCheckResult[],
  categories: readonly AuditCategoryResult[] = [],
): AuditTechGroup[] {
  const categoryById = new Map(categories.map((category) => [category.id, category]));

  return AUDIT_CATEGORY_ORDER.flatMap((category) => {
    const groupChecks = checks.filter((check) => check.category === category);
    if (groupChecks.length === 0) return [];

    const aggregate = categoryById.get(category);
    const pass = groupChecks.filter(isAuditTechPass).length;

    return [
      {
        category,
        checks: groupChecks,
        weight:
          aggregate?.weight ?? groupChecks.reduce((sum, check) => sum + check.weight, 0),
        points:
          aggregate?.points ?? groupChecks.reduce((sum, check) => sum + check.points, 0),
        pass,
        fail: groupChecks.length - pass,
      },
    ];
  });
}

/**
 * Подставляет значения в шаблон словаря (`{total}`, `{pass}`…).
 *
 * Один шаблон на экран, PDF и PNG: переводятся только формулировки, а не
 * арифметика. Неизвестный плейсхолдер остаётся как есть — тест поймает опечатку
 * в словаре, а человек не увидит пустую строку.
 */
export function fillAuditTechCopy(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/* -------------------------------------------------------------------------- */
/* Экспорт технической вкладки                                                */
/* -------------------------------------------------------------------------- */

/** Основа имени CSV: `ai-visibility-checks-example.com.csv`. */
const CSV_FILE_BASE = 'ai-visibility-checks';

/** Ячейка CSV: кавычки, переводы строк и запятые не должны ломать таблицу. */
function csvCell(value: string): string {
  const text = value.replace(/\r?\n/g, ' ').trim();
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Ячейка Markdown-таблицы: `|` внутри evidence иначе создаёт лишний столбец. */
function markdownCell(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
}

/**
 * CSV только с техническим чек-листом: заголовок и ровно 24 проверки.
 *
 * Никаких бизнес-графиков, оценок и оффера: файл открывают в таблице или
 * скрипте. Категория идёт отдельным столбцом, чтобы группировка сохранялась
 * после сортировки; `Pass`/`Fail` — те же бинарные статусы, что на экране.
 */
export function auditTechCsv(result: AuditResponse, lang: AuditLang): string {
  const copy = AUDIT_TECH_UI[lang];
  const groups = groupAuditChecks(result.checks, result.categories);

  const header = [
    copy.categoryColumn,
    copy.statusColumn,
    copy.checkColumn,
    copy.evidenceColumn,
    copy.pointsColumn,
    copy.weightColumn,
  ];

  const rows = groups.flatMap((group) =>
    group.checks.map((check) => [
      AUDIT_TECH_CATEGORY_META[group.category].label[lang],
      isAuditTechPass(check) ? copy.pass : copy.fail,
      check.id,
      check.evidence,
      String(check.points),
      String(check.weight),
    ]),
  );

  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/**
 * Markdown-версия технического отчёта для буфера обмена.
 *
 * Тот же состав, что на экране: домен, HTTP-статус, версия рубрики, сводка
 * `pass/fail` и таблица по каждой категории. Формат рассчитан на вставку в
 * Linear/Notion/PR: машинные ID в code-span, причины экранированы, чтобы `|`
 * не ломал таблицу.
 */
export function auditTechMarkdown(result: AuditResponse, lang: AuditLang): string {
  const copy = AUDIT_TECH_UI[lang];
  const groups = groupAuditChecks(result.checks, result.categories);
  const totals = auditTechTotals(result.checks);
  const domain = shortDomain(result.url.final || result.url.requested);

  const summary = fillAuditTechCopy(copy.summary, {
    total: totals.total,
    pass: totals.pass,
    fail: totals.fail,
  });
  const meta = fillAuditTechCopy(copy.metaLine, {
    status: result.meta.httpStatus,
    version: result.version,
    date: formatReportDate(result.checkedAt, lang),
  });

  const lines: string[] = [`# ${copy.title}`, '', `${copy.kicker}: ${domain || '—'}`, meta, summary, ''];

  for (const group of groups) {
    lines.push(
      `## ${AUDIT_TECH_CATEGORY_META[group.category].label[lang]} (${group.points}/${group.weight})`,
      '',
      `| ${copy.statusColumn} | ${copy.checkColumn} | ${copy.evidenceColumn} | ${copy.pointsColumn} |`,
      '| --- | --- | --- | --- |',
    );

    for (const check of group.checks) {
      lines.push(
        `| ${isAuditTechPass(check) ? copy.pass : copy.fail} | \`${check.id}\` | ${markdownCell(check.evidence)} | ${check.points}/${check.weight} |`,
      );
    }

    lines.push('');
  }

  lines.push(`_${copy.footnote}_`);

  return `${lines.join('\n').trim()}\n`;
}

/** Имя CSV: домен чистим от символов, запрещённых в файловых системах. */
export function auditTechCsvFileName(domain: string): string {
  const safe = (domain.trim() || 'site').replace(/[\\/:*?"<>|]+/g, '-').replace(/\.+$/, '');
  return `${CSV_FILE_BASE}-${safe}.csv`;
}
