import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getEducationDocs, isReviewDue, REVIEW_DUE_DAYS } from '../education';
import type { EducationDoc } from '../education-types';
import { createServiceClient } from '@/utils/supabase/client';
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

/** Одна оценка из `education_feedback` (миграция 016). */
export interface EducationFeedbackRow {
  doc_slug: string;
  section_id: string;
  helpful: boolean;
  comment: string | null;
  created_at: string;
}

export interface EducationFeedbackSummary {
  helpful: number;
  unhelpful: number;
  sections: {
    docSlug: string;
    sectionId: string;
    count: number;
    comments: string[];
  }[];
}

/**
 * Чистая агрегация оценок: её проверяют тесты, а handler только подставляет
 * данные из базы. Сортировка — по числу «не помогло», затем по последнему
 * комментарию (порядок строк уже от новых к старым).
 */
export function summarizeEducationFeedback(
  rows: EducationFeedbackRow[],
  limit = 5,
): EducationFeedbackSummary {
  const grouped = new Map<string, EducationFeedbackSummary['sections'][number]>();

  for (const row of rows) {
    if (row.helpful) continue;

    const key = `${row.doc_slug}|${row.section_id}`;
    const existing = grouped.get(key) ?? {
      docSlug: row.doc_slug,
      sectionId: row.section_id,
      count: 0,
      comments: [],
    };

    existing.count += 1;
    if (row.comment && existing.comments.length < 3) existing.comments.push(row.comment);
    grouped.set(key, existing);
  }

  const sections = Array.from(grouped.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);

  return {
    helpful: rows.filter((row) => row.helpful).length,
    unhelpful: rows.filter((row) => !row.helpful).length,
    sections,
  };
}

function sectionLabel(
  docs: EducationDoc[],
  docSlug: string,
  sectionId: string,
): { docTitle: string; sectionTitle: string } {
  const doc = docs.find((item) => item.slug === docSlug);
  const section = doc?.sections.find((item) => item.id === sectionId);

  return {
    docTitle: doc?.title ?? docSlug,
    sectionTitle: section?.title ?? sectionId,
  };
}

/**
 * Оценки за период. Если Supabase не настроен или миграция 016 не применена,
 * возвращаем пустой список: отчёт об актуальности не должен падать из-за
 * необязательной части.
 */
async function loadFeedbackRows(since: Date): Promise<EducationFeedbackRow[]> {
  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('education_feedback')
      .select('doc_slug, section_id, helpful, comment, created_at')
      .gte('created_at', since.toISOString())
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      console.warn('[education-sync] feedback unavailable:', error.message);
      return [];
    }

    return (data ?? []) as EducationFeedbackRow[];
  } catch (error) {
    console.warn(
      '[education-sync] feedback skipped:',
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

export async function buildEducationSyncReport(
  task: Task,
  now: Date = new Date(),
): Promise<EducationSyncResult> {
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

  const feedback = summarizeEducationFeedback(
    await loadFeedbackRows(new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)),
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

  lines.push('', '## Обратная связь', '');
  if (feedback.helpful + feedback.unhelpful === 0) {
    lines.push('Оценок за последние 90 дней нет (или таблица `education_feedback` недоступна).');
  } else {
    lines.push(
      `За 90 дней: «помогло» — ${feedback.helpful}, «не помогло» — ${feedback.unhelpful}.`,
    );

    if (feedback.sections.length > 0) {
      lines.push('', '| Материал | Раздел | Отметок | Комментарий |', '|---|---|---|---|');
      for (const item of feedback.sections) {
        const label = sectionLabel(docs, item.docSlug, item.sectionId);
        lines.push(
          `| ${cell(label.docTitle)} | ${cell(label.sectionTitle)} | ${item.count} | ${cell(item.comments[0] ?? '—')} |`,
        );
      }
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
  for (const item of feedback.sections) {
    const label = sectionLabel(docs, item.docSlug, item.sectionId);
    todo.push(
      `- [ ] Разобрать раздел «${label.sectionTitle}» в «${label.docTitle}»: ${item.count} отметок «не помогло».`,
    );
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
      `${envMissing.length} env и ${scriptsMissing.length} скриптов без упоминания` +
      (feedback.unhelpful > 0 ? `, ${feedback.unhelpful} отметок «не помогло»` : '') +
      '.',
    markdown: lines.join('\n'),
  };
}
