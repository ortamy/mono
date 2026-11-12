/**
 * Контракт AEO-аудита: категории, проверки и результат.
 *
 * Типы изоморфные — их импортирует и API (сервер), и виджет (клиент), поэтому
 * здесь нет ни `node:`, ни сетевых зависимостей.
 */

import type { B2aReport } from './b2a';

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

/**
 * Один запрос к ChatGPT в пробе видимости: реальный поисковый интент клиента,
 * сгенерированный моделью по title/description сайта.
 */
export interface AuditVisibilityQuery {
  /** Текст, который реально отправили модели. Нужен, чтобы прогон был воспроизводим. */
  query: string;
  /**
   * `true` — домен упомянут в ответе или цитатах; `false` — модель ответила и
   * домена в ответе нет; `null` — ответа нет (ошибка/таймаут).
   *
   * `false` — сильное утверждение «вас не назвали», и оно требует ответа:
   * ошибку провайдера нельзя записывать как `false`, иначе недоступность
   * ChatGPT выглядела бы как слабая видимость клиента.
   */
  mentioned: boolean | null;
}

/**
 * Доля голоса в AI (Share of Voice): пять реальных запросов и то, в скольких
 * ответах ChatGPT назвал домен клиента.
 *
 * Почему не брендовые запросы вида «что такое Clinic»: в таком вопросе название
 * бизнеса уже есть, и упоминание почти гарантировано формулировкой, а не
 * видимостью. Запросы генерируются по нише и городу из title/description —
 * иначе цифра ничего не значит.
 */
export interface AuditVisibility {
  /** Модель, ответившая на запросы (не та, что их сгенерировала). */
  model: string;
  /** Модель, сгенерировавшая запросы; `null` — запросы собраны не моделью. */
  queryModel: string | null;
  /** Когда реально снимали ответы (ISO). */
  measuredAt: string;
  /** `true` — результат взят из кэша прошлого скана, LLM не вызывали. */
  cached: boolean;
  /** Сколько запросов задали (потолок — пять). */
  asked: number;
  /** Сколько ответов получили: `asked - answered` — ошибки провайдера. */
  answered: number;
  /** Сколько ответов упомянули домен клиента. */
  mentioned: number;
  /**
   * `mentioned / asked`, 0–100. Знаменатель — заданные запросы, а не ответы:
   * «2 из 5» остаётся «2 из 5», даже если два запроса упали. Рядом в UI
   * показывается `answered`, чтобы это не читалось как «0 упоминаний».
   */
  percent: number | null;
  queries: AuditVisibilityQuery[];
  /**
   * `true` — ответы получены резервной бесплатной моделью, а не основной
   * поисковой. UI обязан предупредить: это ответы «по памяти», не выдача
   * AI-поиска. Публичный сканер это поле не ставит.
   */
  fallback?: boolean;
  /**
   * `true` — у модели был веб-поиск; `false` — ответы по памяти. Нужен, чтобы
   * не выдавать резервную модель за измерение AI-выдачи.
   */
  webSearch?: boolean;
}

/**
 * Уровень доступа, с которым собран ответ.
 *
 * `admin` — сессия `/admin` или `accounts.role = 'admin'`: в ответе есть все 24
 * проверки. `guest` — обычный посетитель и клиент без роли админа: `checks`
 * приходят пустыми, а вкладка «Технический отчёт» закрыта пейволлом.
 */
export type AuditAccess = 'admin' | 'guest';

/** Успешный HTTP-ответ аудита. */
export interface AuditResponse extends AuditResult {
  ok: true;
  checkedAt: string;
  url: {
    requested: string;
    final: string;
  };
  /**
   * Тир, в котором собран ответ. Поле аддитивное и необязательное: старые
   * потребители его не читают, а клиент без поля считает себя гостем
   * (fail-closed), чтобы кэш или прокси не открыли платный слой случайно.
   */
  access?: AuditAccess;
  /**
   * Проба видимости в ChatGPT. `null`/отсутствует — пробу не запускали
   * (фича выключена, нет ключа или модели не ответили). Это не «ноль
   * упоминаний»: UI обязан показать пустое состояние, а не 0%.
   */
  visibility?: AuditVisibility | null;
  /**
   * B2A-слой: score, checks и top-3 для автономных покупателей. Поле
   * аддитивное и заполняется только для профиля `b2a-readiness`; AEO/Web3 и
   * старые отчёты его не получают.
   */
  b2a?: B2aReport | null;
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
