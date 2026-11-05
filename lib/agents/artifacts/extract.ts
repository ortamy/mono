/**
 * Extractor артефактов AX-дизайнера: Markdown-ответ модели → файлы пакета.
 *
 * Зачем отдельный шаг, а не «сохраним весь отчёт». Отчёт — человекочитаемая
 * история прогона (`agent_runs.output_text`), а артефакты — версионируемые файлы
 * с путём, размером и хешем. Публиковать Markdown целиком нельзя: в нём есть
 * таблицы разрывов и handoff, которым не место на сайте клиента.
 *
 * Контракт жёсткий и детерминированный: промпт требует ровно три fenced-блока с
 * тегами `jsonld`, `llms` и `capability`. Модель, написавшая ```json вместо
 * ```jsonld, получит не «тихо другой файл», а понятную причину в отчёте — иначе
 * публикация стала бы угадыванием.
 *
 * Модуль изоморфный: без сети, без `fs`, без криптографии. Хеш считает стор при
 * сохранении, здесь — только содержимое и проверки формы.
 */

import type { ArtifactKind } from '../action-types';

import { utf8Bytes } from './facts';
import { AX_LLMS_TXT_MAX_BYTES } from './llms-txt';

/** Тег fence в ответе модели → вид артефакта и имя файла в пакете. */
const FENCES = {
  jsonld: { kind: 'jsonld', path: 'jsonld.json' },
  llms: { kind: 'llms_txt', path: 'llms.txt' },
  capability: { kind: 'capability_manifest', path: 'capability.json' },
} as const satisfies Record<string, { kind: ArtifactKind; path: string }>;

type FenceTag = keyof typeof FENCES;

const FENCE_RE = /```(jsonld|llms|capability)[ \t]*\r?\n([\s\S]*?)```/gi;

export interface ExtractedArtifact {
  kind: ArtifactKind;
  /** Имя файла в пакете; путь относительный, без каталогов вверх. */
  path: string;
  content: string;
  bytes: number;
}

export interface AxExtractResult {
  /** `true`, если найден хотя бы один валидный артефакт. */
  ok: boolean;
  artifacts: ExtractedArtifact[];
  /** Причины, по которым блок пропущен; пишутся в отчёт запуска. */
  issues: string[];
}

function validateJsonLd(content: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return 'jsonld: блок не является валидным JSON';
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return 'jsonld: ожидается JSON-объект';
  }
  const record = parsed as Record<string, unknown>;
  if (typeof record['@context'] !== 'string' || !record['@context'].includes('schema.org')) {
    return 'jsonld: нет @context schema.org';
  }
  if (!Array.isArray(record['@graph']) || record['@graph'].length === 0) {
    return 'jsonld: пустой @graph — публиковать нечего';
  }
  return null;
}

function validateLlms(content: string): string | null {
  const trimmed = content.trim();
  if (!trimmed) return 'llms: пустой файл';
  if (!trimmed.startsWith('# ') && !trimmed.startsWith('<!--')) {
    return 'llms: файл должен начинаться с заголовка H1 или комментария черновика';
  }
  const bytes = utf8Bytes(trimmed);
  if (bytes > AX_LLMS_TXT_MAX_BYTES) {
    return `llms: ${bytes} байт превышает потолок ${AX_LLMS_TXT_MAX_BYTES}`;
  }
  return null;
}

function validateCapability(content: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return 'capability: блок не является валидным JSON';
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return 'capability: ожидается JSON-объект';
  }
  if (Object.keys(parsed as Record<string, unknown>).length === 0) {
    return 'capability: пустой объект';
  }
  return null;
}

const VALIDATORS: Record<FenceTag, (content: string) => string | null> = {
  jsonld: validateJsonLd,
  llms: validateLlms,
  capability: validateCapability,
};

/**
 * Разобрать ответ модели на артефакты.
 *
 * Никогда не бросает: битый блок — это `issues`, а не падение запуска. Отчёт
 * уже сохранён, и человек должен увидеть текст плюс честную причину, почему
 * файл не попал в очередь.
 */
export function extractAxArtifacts(report: string): AxExtractResult {
  const artifacts: ExtractedArtifact[] = [];
  const issues: string[] = [];
  const seen = new Set<FenceTag>();

  FENCE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FENCE_RE.exec(report)) !== null) {
    const tag = match[1].toLowerCase() as FenceTag;
    const body = match[2].replace(/\r\n/g, '\n').trim();
    if (!(tag in FENCES)) continue;
    if (seen.has(tag)) {
      issues.push(`${tag}: повторный блок пропущен — публикуется первый`);
      continue;
    }
    seen.add(tag);

    const problem = VALIDATORS[tag](body);
    if (problem) {
      issues.push(problem);
      continue;
    }

    const spec = FENCES[tag];
    artifacts.push({
      kind: spec.kind,
      path: spec.path,
      content: body,
      bytes: utf8Bytes(body),
    });
  }

  if (artifacts.length === 0 && issues.length === 0) {
    issues.push('артефакты не найдены: в ответе нет блоков ```jsonld, ```llms или ```capability');
  }

  return { ok: artifacts.length > 0, artifacts, issues };
}
