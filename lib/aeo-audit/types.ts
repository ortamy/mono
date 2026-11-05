/**
 * Контракт AEO-аудита: категории, проверки и результат.
 *
 * Типы изоморфные — их импортирует и API (сервер), и виджет (клиент), поэтому
 * здесь нет ни `node:`, ни сетевых зависимостей.
 */

export type AuditCategoryId =
  | 'discovery'
  | 'llms'
  | 'schema'
  | 'structure'
  | 'meta'
  | 'trust'
  | 'technical';

export type AuditCheckId =
  | 'robots_txt'
  | 'robots_ai_access'
  | 'sitemap_access'
  | 'sitemap_declared'
  | 'llms_txt'
  | 'jsonld_valid'
  | 'jsonld_organization'
  | 'jsonld_offer'
  | 'jsonld_faq'
  | 'jsonld_sameas'
  | 'heading_structure'
  | 'question_headings'
  | 'answer_first'
  | 'content_length'
  | 'alt_text'
  | 'title'
  | 'description'
  | 'canonical'
  | 'lang'
  | 'contact'
  | 'social_profiles'
  | 'reviews'
  | 'transport'
  | 'not_js_rendered';

export type AuditStatus = 'pass' | 'partial' | 'fail' | 'unavailable';

export type AuditBand = 'critical' | 'watch' | 'stable' | 'strong';

export interface AuditCheckResult {
  id: AuditCheckId;
  category: AuditCategoryId;
  weight: number;
  points: number;
  status: AuditStatus;
  /** Короткое машинное объяснение: «title 82 chars», «GPTBot blocked». */
  evidence: string;
}

export interface AuditCategoryResult {
  id: AuditCategoryId;
  weight: number;
  points: number;
}

export interface AuditTopIssue {
  id: AuditCheckId;
  /** Сколько баллов можно вернуть, исправив проблему. */
  points: number;
  severity: 'high' | 'medium' | 'low';
}

export interface AuditResult {
  version: string;
  readable: boolean;
  score: number | null;
  band: AuditBand | null;
  categories: AuditCategoryResult[];
  checks: AuditCheckResult[];
  topIssues: AuditTopIssue[];
  meta: {
    httpStatus: number;
    jsRendered: boolean;
    truncated: boolean;
    cached?: boolean;
    /** Потолок, если сработал cap (закрытый доступ или noindex). */
    cap?: number;
  };
  /** Причина, если `readable: false`. */
  error?: 'unreadable' | 'js_rendered';
}

/** Успешный HTTP-ответ аудита. */
export interface AuditResponse extends AuditResult {
  ok: true;
  checkedAt: string;
  url: {
    requested: string;
    final: string;
  };
}

export interface AuditErrorResponse {
  ok: false;
  error: string;
}

export interface AuditCheckDefinition {
  id: AuditCheckId;
  category: AuditCategoryId;
  weight: number;
  /** Оценка трудоёмкости фикса: 1 — файл, 3 — контент/структура. */
  effort: 1 | 2 | 3;
}
