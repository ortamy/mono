/**
 * Генераторы артефактов AX-дизайнера (слой B).
 *
 * Слой A (`lib/agents/tools/ax-*-fetcher.ts`) читает факты, слой B собирает из
 * них публикуемые файлы. Модель между ними проектирует план — какие сущности и
 * действия нужны; ни один файл не собирается без проверки факта.
 *
 * Точка входа для будущего Action Layer: генераторы чистые, возвращают
 * `AxArtifactResult`, поэтому writer сможет положить `value` в очередь
 * одобрения, а `issues` — в отчёт без повторного парсинга Markdown.
 */

export { buildJsonLd } from './jsonld';
export type {
  AxJsonLdArtifact,
  AxJsonLdFaqPlan,
  AxJsonLdNode,
  AxJsonLdOrganizationPlan,
  AxJsonLdPlan,
  AxJsonLdServicePlan,
} from './jsonld';

export { AX_LLMS_TXT_MAX_BYTES, buildLlmsTxt } from './llms-txt';
export type { AxLlmsTxtArtifact, AxLlmsTxtPlan, AxLlmsTxtSection } from './llms-txt';

export { extractAxArtifacts } from './extract';
export type { AxExtractResult, ExtractedArtifact } from './extract';

export { gateArtifactsByTier } from './gate';
export type { DroppedArtifact, GatedArtifacts } from './gate';

export {
  axSiteCorpus,
  hasUndeclaredMoney,
  isFactualText,
  isKnownUrl,
  knownUrls,
  normalizeFactText,
  utf8Bytes,
} from './facts';

export type { AxArtifactIssue, AxArtifactResult } from './types';
