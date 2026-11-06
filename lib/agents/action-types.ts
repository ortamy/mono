import { z } from 'zod';

import {
  FINANCIAL_ANALYST_CURRENCIES,
  FINANCIAL_ANALYST_MAX_HORIZON_MONTHS,
  FINANCIAL_ANALYST_MIN_HORIZON_MONTHS,
  type FinancialAnalystCurrency,
} from './types';

/**
 * Контракты Action Layer: типы действий, payload и черновика агента.
 *
 * Модуль изоморфный (только zod, без `fs` и Supabase): его импортируют и
 * серверные инструменты (`lib/agents/tools/action-tools.ts`), и клиентская
 * очередь в админке (`components/admin/action-queue.tsx`).
 *
 * Ключевая идея: модель никогда не исполняет действие. Она (или серверный
 * код после её ответа) создаёт `AgentDraft` со статусом `pending`, а отправляет
 * только детерминированный исполнитель после одобрения человеком. Поэтому
 * `ActionPayload` — данные, а не команда: исполнитель сам решает, что с ними
 * делать, и валидирует их ещё раз перед отправкой.
 */

/** Виды действий, которые поддерживает очередь. */
export const ACTION_TYPES = [
  'send_telegram',
  'send_email',
  'save_knowledge',
  'publish_artifact',
  /*
   * FinOps-отчёт (миграция 094). Действие не меняет код и промпты: оно
   * публикует готовый отчёт/план в очередь решений, чтобы человек видел, чтó
   * именно он одобряет. Исполнитель переводит черновик в `approved` и пишет
   * снимок цифр в `admin_actions` (`finops.report.approved`).
   */
  'publish_finops_report',
  /*
   * Черновик финансовой модели (`ai-financial-analyst`, миграция 098).
   *
   * Это единственный вид, чей одобренный текст по смыслу становится документом
   * клиента: финансовой моделью, по которой инвестор принимает решение. Поэтому
   * он существует отдельно, а не как `send_email`: агент не отправляет результат
   * и не выбирает адресата — он кладёт черновик в очередь, партнёр-экономист
   * редактирует его и нажимает Approve, а доставку клиенту делает человек.
   */
  'publish_financial_model',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

/** Статусы черновика. `approved` означает «исполнено», а не «разрешено». */
export const ACTION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

/**
 * Класс риска черновика (миграция 089).
 *
 * Это не украшение карточки: по нему строится политика одобрения. `critical` —
 * необратимая публикация, `high` — сообщение наружу, `medium` — изменение
 * данных тенанта, `low` — обратимое действие внутри системы.
 */
export const ACTION_RISKS = ['low', 'medium', 'high', 'critical'] as const;
export type ActionRisk = (typeof ACTION_RISKS)[number];

/**
 * Политика исполнения.
 *
 * `approval_required` — только ручной Approve человеком (единственная
 * разрешённая политика для внешних записей). `auto_approved` зарезервирована
 * под будущие обратимые действия; БД и `assertPolicyAllowsDraft` запрещают её
 * для деструктивных видов.
 */
export const ACTION_POLICIES = ['approval_required', 'auto_approved'] as const;
export type ActionPolicy = (typeof ACTION_POLICIES)[number];

/**
 * Виды действий, которые нельзя авто-одобрять ни при каких условиях.
 * Список — контракт трёх сторон: код (`action-policy`), check-констрейнт
 * миграции 089 и тест. Публикация необратима, отправка уходит третьему лицу.
 */
export const DESTRUCTIVE_ACTION_TYPES = [
  'send_telegram',
  'send_email',
  'publish_artifact',
] as const;
export type DestructiveActionType = (typeof DESTRUCTIVE_ACTION_TYPES)[number];

export function isDestructiveActionType(value: unknown): value is DestructiveActionType {
  return (
    typeof value === 'string' &&
    (DESTRUCTIVE_ACTION_TYPES as readonly string[]).includes(value)
  );
}

/**
 * Виды действий, которые требуют подписи человека по смыслу продукта, даже если
 * технически ничего не публикуют.
 *
 * `publish_financial_model` (миграция 098) — черновик финансовой модели. Он
 * ничего не отправляет: подпись фиксируется в журнале, доставку клиенту делает
 * партнёр. Но одобренный текст становится документом, по которому инвестор
 * принимает решение, поэтому авто-одобрение исключено так же жёстко, как у
 * деструктивных видов: check-констрейнт в БД и `assertPolicyAllowsDraft`
 * отказывают `auto_approved`, а не только «по умолчанию не ставят».
 *
 * Список отдельный от `DESTRUCTIVE_ACTION_TYPES`, потому что разная причина
 * запрета: там — необратимый побочный эффект, здесь — обязательная подпись.
 * Смешав их, очередь потеряла бы возможность объяснить, почему действие
 * заблокировано.
 */
export const MANUAL_SIGNATURE_ACTION_TYPES = ['publish_financial_model'] as const;
export type ManualSignatureActionType = (typeof MANUAL_SIGNATURE_ACTION_TYPES)[number];

export function requiresManualSignature(value: unknown): value is ManualSignatureActionType {
  return (
    typeof value === 'string' &&
    (MANUAL_SIGNATURE_ACTION_TYPES as readonly string[]).includes(value)
  );
}

/**
 * «Что именно меняется» для карточки одобрения (089).
 *
 * `before`/`after` — произвольные проекции (без самих секретов): для отправки
 * это канал/получатель/превью, для публикации — путь/версия/хеш. `summary`
 * обязателен: человек должен понять изменение без открытия payload.
 */
export interface ActionDiff {
  summary: string;
  before?: unknown;
  after?: unknown;
}

/** Потолок summary: карточка, а не отчёт. */
export const MAX_DIFF_SUMMARY = 300;
/** Потолок JSONB diff: раздутая карточка ломает очередь и ответ API. */
export const MAX_DIFF_BYTES = 8192;

export function isActionRisk(value: unknown): value is ActionRisk {
  return typeof value === 'string' && (ACTION_RISKS as readonly string[]).includes(value);
}

export function isActionPolicy(value: unknown): value is ActionPolicy {
  return typeof value === 'string' && (ACTION_POLICIES as readonly string[]).includes(value);
}

/**
 * Нормализовать diff из JSONB/файла. `null` — поля не было (старая строка).
 * Мусор не роняет очередь: без summary diff не показываем, но черновик живой.
 */
export function normalizeActionDiff(value: unknown): ActionDiff | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const summary = typeof input.summary === 'string' ? input.summary.trim().slice(0, MAX_DIFF_SUMMARY) : '';
  if (!summary) return null;

  const diff: ActionDiff = { summary };
  if ('before' in input) diff.before = input.before;
  if ('after' in input) diff.after = input.after;

  try {
    return JSON.stringify(diff).length <= MAX_DIFF_BYTES ? diff : { summary };
  } catch {
    return { summary };
  }
}

/** Потолок текста сообщения: Telegram режет на 4096, письмо — на разумном. */
export const MAX_ACTION_TEXT = 4000;
/** Потолок базы знаний: тот же лимит, что у /api/dashboard/knowledge. */
export const MAX_KNOWLEDGE_TEXT = 200_000;
/** Потолок темы письма. */
export const MAX_ACTION_SUBJECT = 200;
/** Потолок адреса получателя. */
export const MAX_ACTION_EMAIL = 254;
/** Потолок chat_id Telegram (в реальности — до 20 символов). */
export const MAX_CHAT_ID = 64;
/**
 * Потолок ключа идемпотентности. Ключ строит сервер (см. `lib/outreach`), а не
 * модель: `outreach:<campaign>:<prospectId>:step1` укладывается в 200 символов
 * с большим запасом, а более длинный ключ — уже ошибка вызывающей стороны.
 */
export const MAX_DEDUPE_KEY = 200;

/**
 * Артефакты AX-дизайнера: виды файлов, которые роль отдаёт на публикацию.
 *
 * Список — контракт трёх сторон: генераторы (`lib/agents/artifacts`), таблица
 * `agent_artifacts` (check-констрейнт в 078) и очередь действий, которая
 * одобряет публикацию. Опечатка здесь разошлась бы со схемой БД молча.
 */
export const ARTIFACT_KINDS = ['jsonld', 'llms_txt', 'capability_manifest'] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

/** Потолок пути публикуемого файла: это имя/путь, а не URL. */
export const MAX_ARTIFACT_PATH = 120;
/** Потолок превью в очереди: оператор читает фрагмент, а не весь JSON-LD. */
export const MAX_ARTIFACT_PREVIEW = 600;
/** Потолок размера артефакта: тот же порядок, что у базы знаний на файл. */
export const MAX_ARTIFACT_BYTES = 200_000;

/* -------------------------------------------------------------------------- */
/* Battle Card (аутрич)                                                       */
/* -------------------------------------------------------------------------- */

/**
 * «Battle Card» — карточка боевого контекста для администратора.
 *
 * Зачем. Черновик аутрича раньше был одной строкой текста: клиника, боль и
 * канал жили только внутри «Ready to send to …». Оператор не видел, почему
 * сообщение написано именно так, и не мог скопировать тело без служебного
 * заголовка. Карточка разделяет три вещи: кто получатель (ссылки), зачем ему
 * писать (боль и угол), что именно отправлять (тело).
 *
 * Границы доверия:
 *   • `painPoint`, `revenueLoss`, `angle` и `loyaltyImpact` пишет модель по
 *     фактам с сайта — это заметки для оператора, проспект их никогда не видит;
 *   • `revenueLoss` — единственная заметка, где разрешена цифра: это ОЦЕНКА
 *     недельной потери в деньгах, а не факт о клинике (см.
 *     `validateBattleNotes` в `lib/outreach/prompt.ts`). UI помечает её чипом
 *     «оценка», чтобы оператор не принял диапазон за измерение;
 *   • `clinicName`, `city`, `recommendedChannel`, `targetSocials` собирает
 *     сервер из базы (`lib/outreach/battle-card.ts`), потому что модель по
 *     контракту не знает контактов и не может выдумать чужую ссылку;
 *   • поле необязательное и «мягкое»: битая карточка отбрасывается, но не
 *     блокирует отправку черновика.
 */
export const OUTREACH_CHANNELS = ['telegram', 'instagram', 'email', 'phone', 'website'] as const;
export type OutreachChannel = (typeof OUTREACH_CHANNELS)[number];

export const MAX_BATTLE_CLINIC = 200;
export const MAX_BATTLE_CITY = 80;
/** «Проблема»: качественный разрыв, без цифр и денег. */
export const MAX_BATTLE_PAIN = 120;
/** «Потеря выручки»: единственная заметка, где разрешена оценка в деньгах. */
export const MAX_BATTLE_REVENUE = 140;
/** «Наше решение»: что именно делает mono. */
export const MAX_BATTLE_ANGLE = 160;
/** «Влияние на лояльность»: вторая, тихая потеря — пациент не возвращается. */
export const MAX_BATTLE_LOYALTY = 160;
export const MAX_BATTLE_SOCIALS = 6;
export const MAX_BATTLE_LABEL = 80;
export const MAX_BATTLE_HREF = 500;
/**
 * Потолок тела черновика в карточке.
 *
 * Тело аутрич-черновика — три языковых блока по ≤1000 символов плюс ярлыки
 * RU/EN/KA (требование CRO: одно письмо в трёх языках). 3 400 хватает с
 * запасом, а `MAX_ACTION_TEXT` (4000) остаётся внешним потолком релея.
 */
export const MAX_BATTLE_DRAFT = 3400;

/* -------------------------------------------------------------------------- */
/* Визуальный аудит аутрича                                                   */
/* -------------------------------------------------------------------------- */

/**
 * «Visual Audit» — что оператор видит на сайте проспекта.
 *
 * Зачем это в payload, а не отдельной таблицей. Аудит имеет смысл только в
 * связке с черновиком: на него опираются заметки карточки и открывающее
 * предложение письма. Отдельная таблица потребовала бы join'а на каждом чтении
 * очереди, миграции и синхронизации жизненного цикла, ничего не дав: аудит
 * неизменяем, живёт ровно столько же, сколько черновик, и весит несколько
 * сотен байт (картинки лежат в Storage, здесь только пути).
 *
 * Зрение — вспомогательный слой: при любом сбое (нет chromium, сайт не открылся,
 * модель ответила 402) черновик всё равно создаётся, а поле просто не появляется
 * или приходит с `error`. Поэтому ни одно поле аудита не обязательно для
 * отправки сообщения.
 */
export const VISUAL_VIEWPORTS = ['desktop', 'mobile'] as const;
export type VisualViewport = (typeof VISUAL_VIEWPORTS)[number];

export function isVisualViewport(value: unknown): value is VisualViewport {
  return typeof value === 'string' && (VISUAL_VIEWPORTS as readonly string[]).includes(value);
}

/** Наблюдений на карточку — не больше трёх: аудит читают перед отправкой. */
export const MAX_VISUAL_FINDINGS = 3;
/** Одно наблюдение: одна проверяемая фраза, без простыней. */
export const MAX_VISUAL_FINDING = 120;
/** Причина сбоя для оператора: одна строка. */
export const MAX_VISUAL_ERROR = 200;
export const MAX_VISUAL_CTA_LABELS = 8;
export const MAX_VISUAL_CTA_LABEL = 40;
/** Путь объекта в Storage: `prospects/<uuid>/step1-desktop.jpg`. */
export const MAX_SHOT_PATH = 160;
/**
 * Строгий шаблон пути скриншота.
 *
 * Путь приходит из JSONB, то есть его можно отредактировать руками в базе, а
 * дальше он попадает в `storage.download()`. Без этой проверки значение вида
 * `../../other-bucket/file.jpg` превратило бы админский роут в произвольное
 * чтение хранилища. Класс символов запрещает `..`, `/` в лишних местах и
 * произвольные имена файлов.
 */
export const SHOT_PATH_PATTERN = /^prospects\/[A-Za-z0-9-]{1,64}\/step[0-9]{1,2}-(desktop|mobile)\.jpg$/;

/**
 * Сигналы страницы, снятые Playwright'ом БЕЗ модели.
 *
 * Это единственная часть аудита, которой можно верить как факту: наличие
 * iframe чата, `tel:`-ссылки и положение кнопки записи считает браузер, а не
 * LLM. Наблюдения модели опираются на сигналы как на второе мнение, иначе
 * модель уверенно «видит» кнопку, которой нет (проверено на живом прогоне:
 * booleans vision-модели противоречили её же тексту).
 *
 * `null` означает «не проверяли» (страница не открылась / мобильная версия не
 * снята) и никогда не должен читаться как «нет».
 */
export interface VisualSignals {
  chatWidget: boolean | null;
  /** На сайте вообще есть кнопка/ссылка записи — независимо от положения. */
  bookingCta: boolean | null;
  bookingAboveFoldDesktop: boolean | null;
  bookingAboveFoldMobile: boolean | null;
  phoneVisible: boolean | null;
  /** Тексты кнопок с сайта: легальная латиница для языкового валидатора. */
  ctaLabels: string[];
}

/** Метаданные одного скриншота. Байты и размеры нужны UI до загрузки картинки. */
export interface VisualShotMeta {
  path: string;
  bytes: number;
  width: number;
  height: number;
}

export interface OutreachVisualAudit {
  findings: string[];
  signals: VisualSignals;
  desktop: VisualShotMeta | null;
  mobile: VisualShotMeta | null;
  /** ISO-время съёмки: оператор видит, насколько «свежий» скриншот. */
  capturedAt: string;
  /** Реальная модель, которая смотрела скриншоты (может быть fallback). */
  model: string;
  /** Причина деградации: не открылся сайт, нет vision-ключа, модель упала. */
  error?: string | null;
}

/** Куда можно написать: ссылка либо ярлык без ссылки (href = null). */
export interface OutreachSocialLink {
  kind: OutreachChannel;
  label: string;
  /**
   * `https://…`, `tel:…` или `mailto:…`. `null` — значение есть, но ссылкой не
   * становится: UI покажет чип без перехода.
   */
  href: string | null;
}

export interface OutreachBattleCard {
  clinicName: string;
  city: string;
  /** «Проблема»: конкретный разрыв, замеченный на сайте. */
  painPoint: string;
  /**
   * «Потеря выручки»: недельная оценка в деньгах (единственная заметка с
   * цифрами). Необязательное поле, потому что карточки, созданные до этой
   * версии, лежат в `action_queue.payload` без него — обязательность
   * `battleCardSchema` отбросила бы такие строки целиком (`.catch(undefined)`).
   */
  revenueLoss?: string;
  /** «Наше решение»: как mono. закрывает эту проблему. */
  angle: string;
  /** «Влияние на лояльность»: почему пациент не возвращается. */
  loyaltyImpact?: string;
  recommendedChannel: OutreachChannel;
  targetSocials: OutreachSocialLink[];
  /** Тело сообщения без служебного заголовка — то, что копирует оператор. */
  draftBody: string;
  /**
   * Что показали скриншоты сайта. Необязательное и «мягкое» поле: старые
   * черновики и запуски без зрения (OUTREACH_VISUAL=0) выглядят как раньше.
   */
  visualAudit?: OutreachVisualAudit;
}

/**
 * Клиентская проекция Battle Card для кабинета клиента.
 *
 * Карточка целиком (`OutreachBattleCard`) — контекст оператора студии: в ней
 * есть `visualAudit`, оценка выручки и служебные поля очереди. Владельцу
 * бизнеса для решения нужно меньше: кто адресат, в чём боль, как её закрываем и
 * что именно отправится. Проекция плоская и без id: источник остаётся в
 * `payload` на сервере, а клиент получает только разрешённые поля.
 *
 * `companyName` — переименованный `clinicName`: слово «клиника» в кабинете
 * HR-агентства читалось бы как чужие данные.
 */
export interface ClientBattleCard {
  companyName: string;
  city: string;
  painPoint: string;
  angle: string;
  draftBody: string;
  channel: OutreachChannel;
  /** Первый безопасный контакт из `targetSocials`; null — в карточке его нет. */
  contact: { label: string; href: string } | null;
}

/* -------------------------------------------------------------------------- */
/* Payload                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Пометка демо-сида. Сейчас единственное значение — `'demo'`.
 *
 * Зачем: витрина показывает черновики с настоящим текстом, но по кнопке
 * «Одобрить» сообщение не должно уходить реальному адресату. Исполнитель
 * (`executeAction`) видит метку и только фиксирует статус, без побочных
 * эффектов. В обычных черновиках поля нет — их поведение не меняется, а
 * неизвестное значение схема отбрасывает (`.optional()` не пропускает мусор).
 */
export type DemoSeedMarker = 'demo';

export interface TelegramActionPayload {
  kind: 'send_telegram';
  text: string;
  /** Чат получателя. Пусто — TELEGRAM_CHAT_ID студии (Phase 0). */
  chatId?: string;
  /**
   * Контекст для админки. Исполнитель его не читает: наружу уходит только
   * `text`. Поле необязательное — черновики жизненного цикла и строки,
   * созданные до этой версии, остаются валидными.
   */
  battleCard?: OutreachBattleCard;
  /** Демо-сид: одобрить, но ничего не отправлять (см. `DemoSeedMarker`). */
  seed?: DemoSeedMarker;
}

export interface EmailActionPayload {
  kind: 'send_email';
  to: string;
  subject: string;
  text: string;
  /** Демо-сид: одобрить, но ничего не отправлять (см. `DemoSeedMarker`). */
  seed?: DemoSeedMarker;
}

export interface KnowledgeActionPayload {
  kind: 'save_knowledge';
  text: string;
  /** Демо-сид: одобрить, но не перезаписывать базу знаний. */
  seed?: DemoSeedMarker;
}

/**
 * Публикация артефакта AX-дизайнера.
 *
 * Почему отдельный вид действия, а не `save_knowledge`: база знаний — текст для
 * виджета клиента, артефакт — файл с путём, хешем и версией. Смешав их, очередь
 * потеряла бы главное для публикации: возможность доказать, что одобрен и
 * опубликован один и тот же файл (`sha256`).
 *
 * `artifactId` — единственный источник содержимого: исполнитель берёт файл из
 * `agent_artifacts`, а не из payload. `preview` нужен только для карточки в
 * очереди и наружу не уходит.
 */
export interface PublishArtifactActionPayload {
  kind: 'publish_artifact';
  /** UUID строки `agent_artifacts`; по нему исполнитель читает контент. */
  artifactId: string;
  artifactKind: ArtifactKind;
  /** Хост/система + режим: по нему считаются версии пакета. */
  artifactKey: string;
  /** Имя файла в пакете (`llms.txt`, `jsonld.json`, `capability.json`). */
  path: string;
  sha256: string;
  bytes: number;
  /** Фрагмент содержимого для карточки одобрения. */
  preview: string;
  seed?: DemoSeedMarker;
}

/**
 * FinOps-отчёт (`token-optimizer`, миграция 094).
 *
 * Почему это отдельный вид действия, а не `send_telegram`. Решение владельца:
 * все предложения агента идут через `action_queue`, а человек нажимает
 * «Одобрить» и получает готовый отчёт/план. Отправлять его в Telegram —
 * лишний побочный эффект: отчёт нужен внутри системы, а `send_telegram`
 * зафиксировал бы доставку, которой не было.
 *
 * `report` — Markdown-текст ответа модели; цифры в `totals`/`anomalyCount`
 * посчитаны кодом, а не моделью, и лежат в payload отдельно. Так карточка
 * одобрения показывает проверяемые числа, даже если текст отчёта длинный.
 */
export const MAX_FINOPS_REPORT = 12_000;
/** Пять предложений хватает: очередь — журнал решений, а не свалка. */
export const MAX_FINOPS_SUGGESTIONS = 5;
export const MAX_FINOPS_SUGGESTION_ID = 80;
export const MAX_FINOPS_SUGGESTION_TITLE = 160;
export const MAX_FINOPS_SUGGESTION_DETAIL = 600;
/** Окно отчёта: те же границы, что у `listAgentRunsForCostWindow`. */
export const MIN_FINOPS_WINDOW_DAYS = 1;
export const MAX_FINOPS_WINDOW_DAYS = 90;

export interface FinopsReportSuggestion {
  id: string;
  title: string;
  detail: string;
  risk: 'low' | 'medium' | 'high';
  /** Оценка экономии за 30 дней; `null` — экономию в деньгах не посчитать. */
  estimatedSavingsUsdPerMonth: number | null;
}

export interface FinopsReportTotals {
  totalUsd: number;
  runs: number;
  pricedRuns: number;
  promptTokens: number;
  completionTokens: number;
}

export interface FinopsReportActionPayload {
  kind: 'publish_finops_report';
  /** Готовый Markdown-отчёт роли. */
  report: string;
  windowDays: number;
  totals: FinopsReportTotals;
  anomalyCount: number;
  suggestions: FinopsReportSuggestion[];
  /** Демо-сид: одобрить, но не считать отчёт официальным. */
  seed?: DemoSeedMarker;
}

/* -------------------------------------------------------------------------- */
/* Финансовая модель (ai-financial-analyst, 098)                              */
/* -------------------------------------------------------------------------- */

/**
 * Потолок черновика финансовой модели.
 *
 * Это три таблицы (P&L, Cash Flow, Unit Economics), сценарии, допущения и
 * резюме для инвестора — 20 000 символов покрывают 12–24 месяца с запасом.
 * Больше — уже не модель, а выгрузка; вторая половина всё равно не читается в
 * карточке очереди.
 */
export const MAX_FINANCIAL_REPORT = 20_000;
/**
 * Минимум, ниже которого черновик не является моделью.
 *
 * Роль без вводных возвращает одну строку «Нужны вводные данные…». Такой ответ
 * в очередь не ставится: партнёр не должен одобрять или отклонять просьбу
 * прислать цифры.
 */
export const MIN_FINANCIAL_REPORT = 200;
/** Потолок названия бизнеса в карточке одобрения. */
export const MAX_FINANCIAL_BUSINESS = 200;

/**
 * Черновик финансовой модели (`ai-financial-analyst`).
 *
 * Отличие от `publish_finops_report`: там внутренний отчёт о расходах студии,
 * здесь — будущий документ клиента. Поэтому в payload лежат явные параметры
 * модели (`business`, `currency`, `horizonMonths`), которые партнёр видит на
 * карточке одобрения до открытия текста, и сам текст модели.
 *
 * Полей «кому отправить» здесь нет намеренно: это не канал доставки. Агент не
 * имеет адресата и не может отправить результат клиенту — доставку выполняет
 * человек после Approve. Так HITL не зависит от дисциплины модели.
 *
 * `report` — единственный редактируемый партнёром текст: в очереди он правится
 * целиком (таблицы, допущения и резюме — один Markdown), а не по частям, иначе
 * партнёр правил бы шапку таблицы в одном поле, а строки — в другом.
 */
export interface FinancialModelActionPayload {
  kind: 'publish_financial_model';
  /** Чей это бизнес — для карточки одобрения; не PII, а название/описание. */
  business: string;
  currency: FinancialAnalystCurrency;
  horizonMonths: number;
  /** Полный Markdown-черновик: паспорт, допущения, P&L, Cash Flow, UE, сценарии, резюме. */
  report: string;
  /** Демо-сид: одобрить, но не считать модель официальной. */
  seed?: DemoSeedMarker;
}

export type ActionPayload =
  | TelegramActionPayload
  | EmailActionPayload
  | KnowledgeActionPayload
  | PublishArtifactActionPayload
  | FinopsReportActionPayload
  | FinancialModelActionPayload;

const outreachChannelSchema = z.enum(OUTREACH_CHANNELS);

/**
 * Ссылка карточки. Схема разрешает только безопасные схемы: `javascript:` в
 * поле, которое UI рендерит как `href`, — это XSS в админке.
 */
const socialLinkSchema = z.object({
  kind: outreachChannelSchema,
  label: z.string().trim().min(1).max(MAX_BATTLE_LABEL),
  href: z
    .string()
    .trim()
    .max(MAX_BATTLE_HREF)
    .regex(/^(https?:\/\/|tel:|mailto:)/i, 'недопустимая схема ссылки')
    .nullable(),
});

/**
 * Скриншот в приватном бакете. Схема строгая: путь читает админский роут,
 * поэтому шаблон из `SHOT_PATH_PATTERN` — не косметика, а граница доступа.
 */
const visualShotSchema = z.object({
  path: z
    .string()
    .trim()
    .max(MAX_SHOT_PATH)
    .regex(SHOT_PATH_PATTERN, 'недопустимый путь скриншота'),
  bytes: z.number().int().nonnegative().max(5_000_000),
  width: z.number().int().positive().max(5000),
  height: z.number().int().positive().max(12000),
});

/**
 * Аудит «мягкий»: битое поле отбрасывается целиком (`.catch(undefined)`), а не
 * блокирует карточку и, тем более, отправку сообщения. Отдельное `.catch` на
 * `visualAudit` нужно, чтобы испорченный аудит не уносил с собой заметки.
 */
const visualAuditSchema = z.object({
  findings: z
    .array(z.string().trim().min(1).max(MAX_VISUAL_FINDING))
    .max(MAX_VISUAL_FINDINGS),
  signals: z.object({
    chatWidget: z.boolean().nullable(),
    bookingCta: z.boolean().nullable(),
    bookingAboveFoldDesktop: z.boolean().nullable(),
    bookingAboveFoldMobile: z.boolean().nullable(),
    phoneVisible: z.boolean().nullable(),
    ctaLabels: z
      .array(z.string().trim().min(1).max(MAX_VISUAL_CTA_LABEL))
      .max(MAX_VISUAL_CTA_LABELS),
  }),
  desktop: visualShotSchema.nullable(),
  mobile: visualShotSchema.nullable(),
  capturedAt: z.string().trim().min(1).max(40),
  model: z.string().trim().max(80),
  error: z.string().trim().max(MAX_VISUAL_ERROR).nullable().optional(),
});

/**
 * `battleCard` намеренно «мягкий»: `.catch(undefined)` отбрасывает битую
 * карточку, а не весь payload. Иначе опечатка в заметке модели заблокировала бы
 * одобрение сообщения, которое само по себе корректно.
 */
const battleCardSchema = z.object({
  clinicName: z.string().trim().min(1).max(MAX_BATTLE_CLINIC),
  city: z.string().trim().max(MAX_BATTLE_CITY),
  painPoint: z.string().trim().min(1).max(MAX_BATTLE_PAIN),
  revenueLoss: z.string().trim().max(MAX_BATTLE_REVENUE).optional(),
  angle: z.string().trim().min(1).max(MAX_BATTLE_ANGLE),
  loyaltyImpact: z.string().trim().max(MAX_BATTLE_LOYALTY).optional(),
  recommendedChannel: outreachChannelSchema,
  targetSocials: z.array(socialLinkSchema).max(MAX_BATTLE_SOCIALS),
  draftBody: z.string().trim().min(1).max(MAX_BATTLE_DRAFT),
  visualAudit: visualAuditSchema.optional().catch(undefined),
});

const telegramPayloadSchema = z.object({
  kind: z.literal('send_telegram'),
  text: z.string().trim().min(1).max(MAX_ACTION_TEXT),
  chatId: z.string().trim().min(1).max(MAX_CHAT_ID).optional(),
  battleCard: battleCardSchema.optional().catch(undefined),
  seed: z.literal('demo').optional(),
});

const emailPayloadSchema = z.object({
  kind: z.literal('send_email'),
  to: z.string().trim().email().max(MAX_ACTION_EMAIL),
  subject: z.string().trim().min(1).max(MAX_ACTION_SUBJECT),
  text: z.string().trim().min(1).max(MAX_ACTION_TEXT),
  seed: z.literal('demo').optional(),
});

const knowledgePayloadSchema = z.object({
  kind: z.literal('save_knowledge'),
  text: z.string().trim().min(10).max(MAX_KNOWLEDGE_TEXT),
  seed: z.literal('demo').optional(),
});

/**
 * Схема публикации артефакта.
 *
 * Путь проверяется шаблоном, а не только длиной: его склеивают с каталогом
 * пакета при публикации, поэтому `../` и абсолютные пути сюда попасть не должны.
 * `sha256` обязателен: без него одобрение относится к «файлу вообще».
 */
const artifactPayloadSchema = z.object({
  kind: z.literal('publish_artifact'),
  artifactId: z.string().uuid('ожидается id артефакта'),
  artifactKind: z.enum(ARTIFACT_KINDS),
  artifactKey: z.string().trim().min(1).max(200),
  path: z
    .string()
    .trim()
    .min(1)
    .max(MAX_ARTIFACT_PATH)
    .regex(/^[a-z0-9][a-z0-9._/-]*$/i, 'недопустимый путь артефакта'),
  sha256: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'ожидается sha256'),
  bytes: z.number().int().nonnegative().max(MAX_ARTIFACT_BYTES),
  preview: z.string().trim().min(1).max(MAX_ARTIFACT_PREVIEW),
  seed: z.literal('demo').optional(),
});

/**
 * Схема FinOps-отчёта.
 *
 * Числа проверяются как неотрицательные и конечные: `NaN`/`Infinity` в JSONB
 * сломали бы карточку одобрения. `report` ограничен 12 000 символов — это
 * отчёт, а не копия истории прогонов.
 */
const finopsSuggestionSchema = z.object({
  id: z.string().trim().min(1).max(MAX_FINOPS_SUGGESTION_ID),
  title: z.string().trim().min(1).max(MAX_FINOPS_SUGGESTION_TITLE),
  detail: z.string().trim().min(1).max(MAX_FINOPS_SUGGESTION_DETAIL),
  risk: z.enum(['low', 'medium', 'high']),
  estimatedSavingsUsdPerMonth: z.number().finite().nonnegative().nullable(),
});

const finopsReportPayloadSchema = z.object({
  kind: z.literal('publish_finops_report'),
  report: z.string().trim().min(20).max(MAX_FINOPS_REPORT),
  windowDays: z
    .number()
    .int()
    .min(MIN_FINOPS_WINDOW_DAYS)
    .max(MAX_FINOPS_WINDOW_DAYS),
  totals: z.object({
    totalUsd: z.number().finite().nonnegative(),
    runs: z.number().int().nonnegative(),
    pricedRuns: z.number().int().nonnegative(),
    promptTokens: z.number().int().nonnegative(),
    completionTokens: z.number().int().nonnegative(),
  }),
  anomalyCount: z.number().int().nonnegative(),
  suggestions: z.array(finopsSuggestionSchema).max(MAX_FINOPS_SUGGESTIONS),
  seed: z.literal('demo').optional(),
});

/**
 * Схема черновика финансовой модели.
 *
 * `report` ограничен снизу: короткий ответ «нужны вводные данные» — не модель, и
 * одобрять его бессмысленно. `currency` — только из списка: значение уходит в
 * шапку таблиц и в подпись карточки, произвольная строка выглядела бы как валюта
 * клиента. `horizonMonths` — целое в пределах модели, не «12.5».
 *
 * `business` ограничен 200 символами: это подпись карточки, а не описание
 * бизнеса (оно живёт в `report` и в брифе).
 */
const financialModelPayloadSchema = z.object({
  kind: z.literal('publish_financial_model'),
  business: z.string().trim().min(1).max(MAX_FINANCIAL_BUSINESS),
  currency: z.enum(FINANCIAL_ANALYST_CURRENCIES),
  horizonMonths: z
    .number()
    .int()
    .min(FINANCIAL_ANALYST_MIN_HORIZON_MONTHS)
    .max(FINANCIAL_ANALYST_MAX_HORIZON_MONTHS),
  report: z.string().trim().min(MIN_FINANCIAL_REPORT).max(MAX_FINANCIAL_REPORT),
  seed: z.literal('demo').optional(),
});

const PAYLOAD_SCHEMAS = {
  send_telegram: telegramPayloadSchema,
  send_email: emailPayloadSchema,
  save_knowledge: knowledgePayloadSchema,
  publish_artifact: artifactPayloadSchema,
  publish_finops_report: finopsReportPayloadSchema,
  publish_financial_model: financialModelPayloadSchema,
} as const;

export type ParseActionPayloadResult =
  | { ok: true; payload: ActionPayload }
  | { ok: false; error: string };

/**
 * Разобрать payload по виду действия.
 *
 * Проверка обязательна на двух границах: при создании черновика (агент мог
 * вернуть пустой текст) и перед исполнением (JSONB в базе могли поправить
 * руками или он устарел после смены схемы).
 */
export function parseActionPayload(actionType: ActionType, payload: unknown): ParseActionPayloadResult {
  const schema = PAYLOAD_SCHEMAS[actionType];
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join('.') || 'payload';
    return { ok: false, error: `${where}: ${issue?.message ?? 'некорректные данные'}` };
  }
  return { ok: true, payload: parsed.data as ActionPayload };
}

export function isActionType(value: unknown): value is ActionType {
  return typeof value === 'string' && (ACTION_TYPES as readonly string[]).includes(value);
}

export function isActionStatus(value: unknown): value is ActionStatus {
  return typeof value === 'string' && (ACTION_STATUSES as readonly string[]).includes(value);
}

/* -------------------------------------------------------------------------- */
/* Черновик                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Черновик действия — то, что видит администратор в очереди.
 *
 * `agentName`, `agentSlug` и `accountName` — проекция для UI: в базе лежат
 * только id, имена подставляются при чтении. Пустая строка означает «не
 * удалось разрешить», а не ошибку: очередь должна открываться, даже если
 * аккаунт уже удалён.
 */
export interface AgentDraft {
  id: string;
  agentId: string;
  agentName: string;
  agentSlug: string;
  accountId: string | null;
  accountName: string | null;
  actionType: ActionType;
  payload: ActionPayload;
  status: ActionStatus;
  /**
   * Ключ идемпотентности, вычисленный сервером. `null` — старая строка или
   * действие, которому ключ не нужен (черновики жизненного цикла).
   */
  dedupeKey: string | null;
  /**
   * Идемпотентность (089): серверный ключ, уникальный среди `pending`.
   * Повторный запуск с тем же ключом возвращает существующий черновик, а не
   * создаёт второй. Для старых строк и файлового fallback — `null`.
   */
  idempotencyKey: string | null;
  /** Класс риска (089). У старых строк без колонки — `medium`. */
  risk: ActionRisk;
  /** Что именно меняется; `null` — старая строка без diff. */
  diff: ActionDiff | null;
  /** Политика исполнения. Для внешних записей всегда `approval_required`. */
  policy: ActionPolicy;
  /**
   * Проспект, которому адресован аутрич-черновик. `null` — внутреннее действие
   * или сообщение клиенту (`accountId`).
   */
  prospectId: string | null;
  /** Причина последней неудачной попытки исполнения. */
  error: string | null;
  executedAt: string | null;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* Агенты жизненного цикла                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Роли, которые пишут черновики сообщений клиенту (Phase 0).
 *
 * Список живёт здесь, а не в executive.ts: по нему принимают решение три
 * стороны — построение промпта, роут запуска (создавать ли черновик) и
 * тесты/сид. Ошибка в одной строке иначе разъехалась бы между ними.
 *
 * `revenue-guardian` вышел из списка в Phase 2: CRO больше не отправляет
 * сообщение одному клиенту, его ответ — ежедневный план выручки
 * (`lib/agents/cro.ts`), а не черновик в Action Queue.
 */
export const LIFECYCLE_AGENT_SLUGS = ['client-onboarder', 'support-concierge'] as const;

export type LifecycleAgentSlug = (typeof LIFECYCLE_AGENT_SLUGS)[number];

export function isLifecycleAgentSlug(value: string): value is LifecycleAgentSlug {
  return (LIFECYCLE_AGENT_SLUGS as readonly string[]).includes(value);
}

/**
 * Какое действие по умолчанию предлагает роль.
 *
 * Пока все три пишут сообщение в Telegram: это единственный настроенный канал.
 * `save_knowledge` появится у онбордера позже, когда у базы знаний будет
 * безопасный предпросмотр в кабинете; `send_email` — после подключения
 * провайдера почты.
 */
export function actionTypeForLifecycleAgent(slug: LifecycleAgentSlug): ActionType {
  switch (slug) {
    case 'client-onboarder':
      return 'send_telegram';
    case 'support-concierge':
      return 'send_telegram';
  }
}
