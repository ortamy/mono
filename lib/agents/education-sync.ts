import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getEducationDocs, isReviewDue, REVIEW_DUE_DAYS } from '../education';
import type { Task } from './types';

/**
 * Агент-хранитель раздела «Обучение»: отчёт об актуальности инструкций.
 *
 * Ничего не пишет и не меняет: только читает `content/education`, `.env.example`
 * и `package.json`, находит устаревшие материалы, расхождения с настройками
 * проекта и источники, которых больше нет. Результат — markdown-ТЗ, которое
 * администратор (или кодовый агент) выполняет вручную и закрывает ревью.
 *
 * Почему без LLM: цена ошибки в инструкции — неверные действия оператора.
 * Отчёт строится детерминированно, а тексты правит человек или агент с ревью.
 */

const WORKSPACE = process.cwd();

export interface EducationSyncResult {
  summary: string;
  markdown: string;
}

function readEnvNames(): string[] {
  const path = join(WORKSPACE, '.env.example');
  if (!existsSync(path)) return [];

  return readFileSync(path, 'utf8')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => /^([A-Z][A-Z0-9_]+)=/.exec(line.trim())?.[1] ?? '')
    .filter(Boolean);
}

function readScriptNames(): string[] {
  const path = join(WORKSPACE, 'package.json');
  if (!existsSync(path)) return [];

  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as { scripts?: Record<string, string> };
    return Object.keys(parsed.scripts ?? {});
  } catch {
    return [];
  }
}

function maxAgeOf(task: Task): number {
  const value = (task.config as { maxAgeDays?: unknown }).maxAgeDays;
  if (typeof value !== 'number' || !Number.isFinite(value)) return REVIEW_DUE_DAYS;
  return Math.min(365, Math.max(30, Math.round(value)));
}

function cell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

export function buildEducationSyncReport(task: Task, now: Date = new Date()): EducationSyncResult {
  const maxAgeDays = maxAgeOf(task);
  const docs = getEducationDocs(now);
  const totalSections = docs.reduce((sum, doc) => sum + doc.sections.length, 0);

  // Поисковый текст уже без markdown — по нему и проверяем упоминания.
  const corpus = docs
    .flatMap((doc) => [
      doc.title,
      doc.description,
      doc.owner,
      doc.tags.join(' '),
      ...doc.sections.map((section) => section.text),
    ])
    .join(' ');

  const stale = docs.filter((doc) => isReviewDue(doc.reviewed, now, maxAgeDays));
  const envMissing = readEnvNames().filter((name) => !corpus.includes(name));
  const scriptsMissing = readScriptNames().filter((name) => !corpus.includes(name));
  const brokenSources = docs.flatMap((doc) =>
    doc.sources
      .filter((source) => !existsSync(join(WORKSPACE, source)))
      .map((source) => ({ doc, source })),
  );

  const today = now.toISOString().slice(0, 10);

  const lines: string[] = [
    '# Обучение: отчёт об актуальности',
    '',
    `Дата: ${today}. Материалов: ${docs.length}, разделов: ${totalSections}. Порог проверки: ${maxAgeDays} дней.`,
    '',
    '## Что требует проверки',
    '',
  ];

  if (stale.length === 0) {
    lines.push(`Все материалы проверены в пределах ${maxAgeDays} дней.`);
  } else {
    lines.push('| Материал | Ответственный | Проверено | Файл |', '|---|---|---|---|');
    for (const doc of stale) {
      lines.push(
        `| ${cell(doc.title)} | ${cell(doc.owner)} | ${doc.reviewed ?? 'нет даты'} | \`${doc.sourcePath}\` |`,
      );
    }
  }

  lines.push('', '## Расхождения с проектом', '');

  if (envMissing.length === 0 && scriptsMissing.length === 0) {
    lines.push('Расхождений не найдено.');
  } else {
    if (envMissing.length > 0) {
      lines.push(
        `### env-переменные без упоминания (${envMissing.length})`,
        '',
        ...envMissing.map((name) => `- \`${name}\``),
        '',
      );
    }
    if (scriptsMissing.length > 0) {
      lines.push(
        `### npm-скрипты без упоминания (${scriptsMissing.length})`,
        '',
        ...scriptsMissing.map((name) => `- \`npm run ${name}\``),
        '',
      );
    }
  }

  lines.push('', '## Источники, которых больше нет', '');
  if (brokenSources.length === 0) {
    lines.push('Все пути из frontmatter `sources` существуют.');
  } else {
    for (const { doc, source } of brokenSources) {
      lines.push(`- \`${doc.sourcePath}\` → \`${source}\` — файла нет`);
    }
  }

  lines.push('', '## ТЗ на обновление', '');

  const todo: string[] = [];
  for (const doc of stale) {
    todo.push(`- [ ] Проверить и обновить \`${doc.sourcePath}\` (${doc.title}), затем поставить свежий \`reviewed\`.`);
  }
  for (const name of envMissing) {
    todo.push(`- [ ] Упомянуть \`${name}\` в подходящем runbook (\`content/education/service-*.mdx\`).`);
  }
  for (const name of scriptsMissing) {
    todo.push(`- [ ] Описать \`npm run ${name}\` в \`service-local-dev.mdx\` или убрать из проекта.`);
  }
  for (const { doc, source } of brokenSources) {
    todo.push(`- [ ] Починить \`sources\`: \`${doc.sourcePath}\` ссылается на \`${source}\`.`);
  }
  if (todo.length === 0) todo.push('- [ ] Ничего делать не нужно: инструкции актуальны.');

  lines.push(...todo);
  lines.push(
    '',
    '## Как обновить',
    '',
    '1. Внести правки в `content/education/*.mdx` (frontmatter `reviewed` — сегодняшняя дата).',
    '2. Прогнать `npx tsx scripts/check-education.mts` — структура, ссылки, секреты.',
    '3. Прогнать `npx tsx tests/education.test.mts` и `npm run build:static`.',
    '4. Закоммитить вместе с источниками изменившегося кода или настроек.',
  );

  return {
    summary:
      `Обучение: ${stale.length} из ${docs.length} материалов требуют проверки; ` +
      `${envMissing.length} env и ${scriptsMissing.length} скриптов без упоминания.`,
    markdown: lines.join('\n'),
  };
}
