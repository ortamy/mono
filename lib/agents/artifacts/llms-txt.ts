/**
 * `build_llms_txt` — детерминированная сборка `llms.txt` для AI-потребителя.
 *
 * `llms.txt` — карта сайта для языковых моделей: кто это, что здесь есть и куда
 * идти за действием. Поэтому файл собирается из фактов снимка, а не из прозы
 * модели:
 *   • имя организации обязано встречаться на странице;
 *   • каждая ссылка обязана быть известна снимку (главная, canonical или ссылка
 *     с главной) — иначе в карту попадёт выдуманный раздел;
 *   • заголовки разделов — авторский текст, но деньги в них проверяются так же,
 *     как в JSON-LD.
 *
 * Формат. Заголовки секций английские (`Pages`, `Actions`) — это конвенция
 * файла для моделей, а названия и заметки остаются на языке клиента. HTML-
 * комментарий в первой строке помечает черновик: файл ещё не опубликован и не
 * должен читаться как обещание.
 */

import type { AxSiteFacts } from '../tools/ax-site-fetcher';

import {
  axSiteCorpus,
  hasUndeclaredMoney,
  isFactualText,
  isKnownUrl,
  utf8Bytes,
} from './facts';
import type { AxArtifactIssue, AxArtifactResult } from './types';

/** Потолок файла: больше модели читают неохотно, а карта — оглавление. */
export const AX_LLMS_TXT_MAX_BYTES = 8_000;

const MAX_SECTIONS = 25;
const MAX_ACTIONS = 12;
const MAX_TITLE = 80;
const MAX_NOTE = 160;
const MAX_SUMMARY = 300;

const DRAFT_MARKER = '<!-- Черновик AX-дизайнера mono. Не опубликовано. -->';

export interface AxLlmsTxtSection {
  title: string;
  url: string;
  note?: string;
}

export interface AxLlmsTxtPlan {
  /** Имя организации; обязано встречаться на странице. */
  name: string;
  /** Краткое описание одной строкой (blockquote) — авторский текст. */
  summary: string;
  /** Разделы/страницы: что есть на сайте. */
  sections: AxLlmsTxtSection[];
  /** Действия: куда идти, чтобы записаться, купить, оставить заявку. */
  actions?: AxLlmsTxtSection[];
}

export interface AxLlmsTxtArtifact {
  text: string;
  bytes: number;
}

function resolveUrl(value: string, facts: AxSiteFacts): string | null {
  if (!isKnownUrl(value, facts)) return null;
  return new URL(value, facts.origin).toString();
}

function noteIssue(field: string, note: string, corpus: string): AxArtifactIssue | null {
  if (!hasUndeclaredMoney(note, corpus)) return null;
  return {
    field,
    message: 'Заметка содержит сумму, которой нет в снимке сайта. Уберите цену или подтвердите её фактом.',
  };
}

/**
 * Собрать `llms.txt` из плана и фактов. Как и JSON-LD, возвращает все проблемы
 * сразу и не бросает.
 */
export function buildLlmsTxt(
  plan: AxLlmsTxtPlan,
  facts: AxSiteFacts,
): AxArtifactResult<AxLlmsTxtArtifact> {
  if (!facts.ok) {
    return {
      ok: false,
      issues: [
        {
          field: 'facts',
          message: 'Снимок сайта не получен: llms.txt нельзя собрать из выдуманных фактов.',
        },
      ],
    };
  }

  const corpus = axSiteCorpus(facts);
  const issues: AxArtifactIssue[] = [];
  const usedFacts: string[] = [];

  const name = (plan.name ?? '').trim().slice(0, MAX_TITLE);
  if (!name) {
    issues.push({ field: 'name', message: 'Название пустое.' });
  } else if (!isFactualText(name, corpus)) {
    issues.push({
      field: 'name',
      message: `«${name}» не встречается на странице. Возьмите название из title или H1.`,
    });
  } else {
    usedFacts.push(`title/heading: ${name}`);
  }

  const summary = (plan.summary ?? '').trim().slice(0, MAX_SUMMARY);
  if (summary.length < 10) {
    issues.push({ field: 'summary', message: 'Сводка короче 10 символов: она должна объяснять, что это за сайт.' });
  } else {
    const issue = noteIssue('summary', summary, corpus);
    if (issue) issues.push(issue);
  }

  const seenUrls = new Set<string>();
  const renderSection = (
    fieldPrefix: string,
    raw: AxLlmsTxtSection,
    index: number,
  ): string | null => {
    const title = (raw.title ?? '').trim().slice(0, MAX_TITLE);
    if (!title) {
      issues.push({ field: `${fieldPrefix}[${index}].title`, message: 'Заголовок раздела пустой.' });
      return null;
    }
    const url = resolveUrl((raw.url ?? '').trim(), facts);
    if (!url) {
      issues.push({
        field: `${fieldPrefix}[${index}].url`,
        message: `Ссылка «${(raw.url ?? '').slice(0, 120)}» не найдена на странице. В llms.txt попадают только реальные ссылки.`,
      });
      return null;
    }
    if (seenUrls.has(url)) return null;
    seenUrls.add(url);
    usedFacts.push(`link: ${url.slice(0, 120)}`);

    const note = (raw.note ?? '').trim().slice(0, MAX_NOTE);
    if (note) {
      const issue = noteIssue(`${fieldPrefix}[${index}].note`, note, corpus);
      if (issue) issues.push(issue);
    }
    return `- [${title}](${url})${note ? ` — ${note}` : ''}`;
  };

  const sectionLines = (plan.sections ?? [])
    .slice(0, MAX_SECTIONS)
    .map((section, index) => renderSection('sections', section, index))
    .filter((line): line is string => line !== null);

  if (sectionLines.length === 0) {
    issues.push({
      field: 'sections',
      message: 'Нет ни одного раздела: llms.txt без ссылок не помогает агенту.',
    });
  }

  const actionLines = (plan.actions ?? [])
    .slice(0, MAX_ACTIONS)
    .map((action, index) => renderSection('actions', action, index))
    .filter((line): line is string => line !== null);

  if (issues.length > 0) return { ok: false, issues };

  const text = [
    DRAFT_MARKER,
    '',
    `# ${name}`,
    '',
    `> ${summary}`,
    '',
    '## Pages',
    ...sectionLines,
    ...(actionLines.length > 0 ? ['', '## Actions', ...actionLines] : []),
    '',
  ].join('\n');

  const bytes = utf8Bytes(text);
  if (bytes > AX_LLMS_TXT_MAX_BYTES) {
    return {
      ok: false,
      issues: [
        {
          field: 'sections',
          message: `Файл ${bytes} байт превышает потолок ${AX_LLMS_TXT_MAX_BYTES}: сократите разделы, карта — оглавление, а не документация.`,
        },
      ],
    };
  }

  return { ok: true, value: { text, bytes }, usedFacts };
}
