import { AgentDeadlineError, callAgentText, type AgentLlmProvider } from '@/lib/agents/llm';
import type {
  AgentDraft,
  OutreachVisualAudit,
  TelegramActionPayload,
} from '@/lib/agents/action-types';
import { levelAtLeast } from '@/lib/agents/intelligence';
import type { IntelligenceLevel } from '@/lib/accounts/types';
import * as store from '@/lib/agents/store';
import { draftAction } from '@/lib/agents/tools/action-tools';

import { buildBattleCard } from './battle-card';
import { fetchSiteFacts } from './enrich';
import { allowedLatinForProspect } from './language';
import {
  buildHunterPrompt,
  composeOutreachBody,
  composeRelayText,
  hasOutreachContact,
  outreachDedupeKey,
  parseHunterMessages,
  parseHunterOutput,
  validateBattleNotes,
  validateOutreachMessages,
} from './prompt';
import type { OutreachMessages } from './prompt';
import { listProspects, updateProspectFacts, updateProspectStatus } from './prospects';
import { isFollowUpDue, MAX_OUTREACH_STEP, nextOutreachStep, outreachStepFromDedupeKey } from './sequence';
import type { OutreachProspect } from './types';
import { runVisualAudit } from './visual/audit';
import type { VisualAuditFacts } from './visual/prompt';

/**
 * Пакет черновиков для аутрича.
 *
 * Модель пишет тело, сервер собирает заголовок и ставит `send_telegram` в
 * очередь действий. Отправки нет: исполнитель доставит текст в Telegram
 * администратора (`TELEGRAM_CHAT_ID`), человек скопирует его и отправит вручную.
 *
 * Запускается из карточки агента (`/api/admin/agents/run` →
 * `lib/outreach/admin-run.ts`). `preview` остаётся библиотечным режимом для
 * тестов и отладки: он не пишет в очередь и не меняет статусы проспектов.
 *
 * Идемпотентность: ключ `outreach:<campaign>:<prospectId>:stepN`. Перед вызовом
 * модели проверяем, нет ли уже pending/approved черновика — это экономит токены
 * и защищает от повторной постановки после перезапуска.
 *
 * Ошибка одного проспекта не роняет пакет: он остаётся `new`, попадает в отчёт
 * с причиной, а остальные обрабатываются. `deadlineAt` ограничивает весь пакет
 * по времени: по исчерпании возвращается частичный результат.
 */

export const HUNTER_SLUG = 'outreach-hunter';

export interface DraftBatchOptions {
  /** Сколько проспектов обработать за запуск. */
  limit?: number;
  /** Сходить на сайт за заголовком/description, если фактов ещё нет. */
  enrich?: boolean;
  /** Только сгенерировать тексты, ничего не писать в очередь и в статусы. */
  preview?: boolean;
  /** Шаг последовательности: 1 — первое касание. */
  step?: number;
  /**
   * Точечный запуск: обработать только эти проспекты (выбор в «Лид-менеджере»).
   * Без поля пакет, как раньше, берёт первые `limit` строк в нужном статусе.
   */
  prospectIds?: string[];
  /**
   * Следующий шаг для уже одобренных проспектов: шаг вычисляется по истории
   * очереди (1 → 2 → 3), а не задаётся снаружи. Так кнопка «Follow-up» не должна
   * знать, у кого какое касание было последним.
   */
  followUp?: boolean;
  /**
   * Уровень интеллекта запуска. Standard — прежнее поведение; Mindful включает
   * визуальный аудит в промпт; Super Smart дополнительно разрешает конкурентов
   * и follow-up (данные передаются отдельно, см. `HunterPromptOptions`).
   */
  level?: IntelligenceLevel;
  /**
   * Уже проверенный агент из админского роута. Без него `draftBatch` ищет
   * `outreach-hunter` по slug — ветка для тестов и библиотечных вызовов.
   */
  agentId?: string;
  /**
   * Абсолютный дедлайн (ms epoch) для всего пакета. Перед каждым проспектом и
   * перед повторной попыткой проверяем остаток; если время вышло, возвращаем
   * частичный результат, а не ждём таймаут HTTP-функции.
   */
  deadlineAt?: number;
  /**
   * Включить визуальный аудит: Playwright снимает сайт, vision-модель называет
   * наблюдения, и они попадают в карточку и в промпт письма.
   *
   * Выключено по умолчанию: запуск требует chromium и платного vision-ключа, а
   * пачка аутрича должна работать и без них. Включается через `OUTREACH_VISUAL=1`
   * (см. `readOutreachRunOptions`).
   */
  visual?: boolean;
  /**
   * Сколько проспектов пакета снимать за запуск. По умолчанию 2: один проспект —
   * это 10–15 секунд браузера плюс vision-вызов, а дедлайн роута 300 секунд на
   * весь пакет. Остальные проспекты получат обычный черновик без аудита.
   */
  visualLimit?: number;
}

export type DraftBatchItemStatus = 'created' | 'existing' | 'preview' | 'failed';

export interface DraftBatchItem {
  prospectId: string;
  companyName: string;
  status: DraftBatchItemStatus;
  /** Касание, к которому относится черновик. */
  step: number;
  draftId?: string;
  /** Готовый текст «Ready to send to …» — для preview и для лога. */
  relayText?: string;
  provider?: AgentLlmProvider;
  error?: string;
  /** Что дал визуальный аудит этого проспекта (только при `visual: true`). */
  visual?: VisualAuditItemSummary;
}

export interface VisualAuditItemSummary {
  /** Скриншоты сохранены (в Storage — обе версии, иначе хотя бы desktop). */
  captured: boolean;
  /** Модель вернула хотя бы одно проверяемое наблюдение. */
  findings: number;
  /** Причина деградации: сайт не открылся, модель упала, Storage недоступен. */
  error: string | null;
}

export interface VisualBatchStats {
  /** Проспектов, которые пытались снять. */
  attempted: number;
  /** Из них со скриншотами в Storage. */
  captured: number;
  /** Сумма наблюдений по всем аудитам. */
  findings: number;
  /** Аудитов, которые деградировали хотя бы частично. */
  failed: number;
}

export interface DraftBatchResult {
  items: DraftBatchItem[];
  created: number;
  existing: number;
  preview: number;
  failed: number;
  /** Проспекты без телефона/Instagram/email: им некуда отправлять вручную. */
  skipped: number;
  /** Follow-up: у проспекта ещё нет одобренного первого касания. */
  awaiting: number;
  /** Follow-up: предыдущий шаг одобрен, но задержка ещё не прошла. */
  notDue: number;
  /** Follow-up: финальный шаг уже одобрен, продолжать нечего. */
  completed: number;
  /** true — пакет остановлен по дедлайну, часть проспектов не обработана. */
  partial: boolean;
  /** Причина остановки; null — пакет доработал до конца очереди/лимита. */
  stoppedReason: 'deadline' | null;
  /** Сводка зрения. Поле отсутствует, если аудит не запрашивали. */
  visual?: VisualBatchStats;
}

function assertLlmConfigured(): void {
  if (!process.env.OPENROUTER_API_KEY && !process.env.DEEPSEEK_API_KEY && !process.env.VIBECODE_API_KEY) {
    throw new Error(
      'Нет ни одного ключа LLM: задайте OPENROUTER_API_KEY, DEEPSEEK_API_KEY или VIBECODE_API_KEY в .env.local',
    );
  }
}

async function resolveHunterAgent(): Promise<{ id: string; slug: string }> {
  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === HUNTER_SLUG);
  if (!agent) {
    throw new Error(
      `Агент ${HUNTER_SLUG} не найден. Примените supabase/migrations/044_outreach_mvp.sql или проверьте SEED_AGENTS.`,
    );
  }
  return { id: agent.id, slug: agent.slug };
}

interface Generation {
  raw: string;
  provider: AgentLlmProvider;
}

interface DraftContext {
  level: IntelligenceLevel;
  step: number;
  previousTouch?: string | null;
}

async function generateDraft(
  prospect: OutreachProspect,
  correction: string,
  deadlineAt: number | undefined,
  visual: VisualAuditFacts | null,
  context: DraftContext,
): Promise<Generation> {
  const prompt = buildHunterPrompt(prospect, correction, visual, {
    level: context.level,
    step: context.step,
    previousTouch: context.previousTouch ?? null,
  });
  const result = await callAgentText({
    system: prompt.system,
    user: prompt.user,
    // Чуть выше базы: письмо должно звучать живо, но правила всё равно держат.
    temperature: 0.7,
    // Три языковых блока (до 1000 символов каждый) плюс четыре заметки.
    // Грузинский токенизируется в 2–3 раза дороже латиницы, поэтому запас
    // 4000, а не расчётные 2 500: обрезанный JSON теряет весь черновик, а
    // max_tokens — это потолок, а не расход.
    maxTokens: 4000,
    deadlineAt,
  });
  return { raw: result.text, provider: result.provider };
}

interface AcceptedNotes {
  /** Три блока одного и того же письма: ru, en, ka (ka может быть плейсхолдером). */
  messages: OutreachMessages;
  painPoint: string;
  revenueLoss: string;
  angle: string;
  loyaltyImpact: string;
}

type Acceptance =
  | { ok: true; value: AcceptedNotes }
  | { ok: false; errors: string[] };

/**
 * Легальные латинские слова проспекта: имя клиники, домен сайта и — если был
 * визуальный аудит — тексты кнопок с его собственного сайта.
 *
 * В Тбилиси половина клиник называется латиницей («Smile Studio»). Без этого
 * списка проверка «нет английских слов» ругалась бы на законное имя и после
 * двух попыток оставила бы проспекта без карточки. Тексты кнопок нужны по той же
 * причине: письмо вправе пересказать наблюдение «кнопка Book Now уезжает под
 * сгиб», и это слова сайта, а не английская вставка модели.
 */
function allowedLatinFor(prospect: OutreachProspect, visual?: VisualAuditFacts | null): string[] {
  return allowedLatinForProspect(
    prospect.companyName,
    prospect.website,
    visual?.signals.ctaLabels ?? [],
  );
}

/**
 * Строгий разбор ответа: JSON-конверт + правила сообщения + правила заметок.
 *
 * Промпт просит JSON, но модель может ответить прозой. Это не ошибка запуска:
 * ошибка возвращается вызывающей стороне, а та делает одну повторную попытку с
 * перечнем причин. Отдельный путь деградации — `acceptDegraded`.
 */
function acceptStrict(
  raw: string,
  prospect: OutreachProspect,
  step: number,
  visual?: VisualAuditFacts | null,
): Acceptance {
  const parsed = parseHunterOutput(raw);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };

  const allowedLatin = allowedLatinFor(prospect, visual);
  const messages = validateOutreachMessages(parsed.value.messages, { step, allowedLatin });
  const notes = validateBattleNotes({
    painPoint: parsed.value.painPoint,
    revenueLoss: parsed.value.revenueLoss,
    angle: parsed.value.angle,
    loyaltyImpact: parsed.value.loyaltyImpact,
    locale: prospect.locale,
    allowedLatin,
  });
  // Ошибки блоков уже префиксированы локалью (`ru: ...`), заметок — полем.
  const errors = [...messages.errors, ...notes.errors];

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      messages: messages.messages,
      painPoint: notes.painPoint,
      revenueLoss: notes.revenueLoss,
      angle: notes.angle,
      loyaltyImpact: notes.loyaltyImpact,
    },
  };
}

/**
 * Деградация после двух неудач: принимаем нормальное сообщение без карточки.
 *
 * Черновик без заметок оператор всё равно может отправить, а потерянный проспект
 * (статус `failed`) требует ручной починки. После отклонения дедупликация
 * позволяет создать новый черновик с уже исправленным промптом.
 */
function acceptDegraded(
  raw: string,
  prospect: OutreachProspect,
  step: number,
  visual?: VisualAuditFacts | null,
): AcceptedNotes | null {
  /**
   * Деградируем только по заметкам. Письма без трёх блоков больше не бывает:
   * один русский текст — это не «частично валидный» черновик, а нарушение
   * главного требования CRO. JSON с `messages`, но без заметок — принимаем.
   */
  const messagesParse = parseHunterMessages(raw);
  if (!messagesParse.ok) return null;

  const allowedLatin = allowedLatinFor(prospect, visual);
  const messages = validateOutreachMessages(messagesParse.value, { step, allowedLatin });
  if (!messages.ok) return null;

  const parsed = parseHunterOutput(raw);
  const notes = parsed.ok
    ? validateBattleNotes({
        painPoint: parsed.value.painPoint,
        revenueLoss: parsed.value.revenueLoss,
        angle: parsed.value.angle,
        loyaltyImpact: parsed.value.loyaltyImpact,
        locale: prospect.locale,
        allowedLatin,
      })
    : null;

  return {
    messages: messages.messages,
    painPoint: notes?.ok ? notes.painPoint : '',
    revenueLoss: notes?.ok ? notes.revenueLoss : '',
    angle: notes?.ok ? notes.angle : '',
    loyaltyImpact: notes?.ok ? notes.loyaltyImpact : '',
  };
}

/**
 * Коррекция для второй попытки: ошибка валидатора + точный формат.
 *
 * Голого «does not end with a question» модели недостаточно: она не знает, что
 * P.S. обязан быть в скобках **в самом конце**, иначе вопрос перестаёт быть
 * последним предложением. В проде это дало два одинаковых провала подряд у
 * gpt-6-sol (22.12.2026), хотя пример в системном промпте есть. Формат —
 * наша инструкция, а не данные проспекта, поэтому идёт как correction.
 */
export function hunterCorrection(errors: readonly string[]): string {
  return errors
    .map((error) =>
      error === 'does not end with a question'
        ? 'does not end with a question: the last sentence before the P.S. must end with "?", and the P.S. must be in parentheses at the very end, e.g. "Can I send it to you here? (P.S. If it is easier, reply RU or KA.)"'
        : error,
    )
    .join('; ');
}

/**
 * Сгенерировать черновик с одной повторной попыткой.
 *
 * Вторая попытка получает список ошибок валидаторов (включая «ответ не JSON»).
 * Это дешевле, чем оставить проспекта без черновика из-за одного лишнего числа.
 * Если и вторая попытка не дала карточку, но текст сообщения валиден — отдаём
 * его без заметок.
 */
async function generateValidated(
  prospect: OutreachProspect,
  deadlineAt: number | undefined,
  visual: VisualAuditFacts | null,
  context: DraftContext,
): Promise<
  | {
      ok: true;
      messages: OutreachMessages;
      painPoint: string;
      revenueLoss: string;
      angle: string;
      loyaltyImpact: string;
      provider: AgentLlmProvider;
    }
  | { ok: false; errors: string[] }
> {
  const first = await generateDraft(prospect, '', deadlineAt, visual, context);
  const firstCheck = acceptStrict(first.raw, prospect, context.step, visual);
  if (firstCheck.ok) return { ok: true, ...firstCheck.value, provider: first.provider };

  const second = await generateDraft(
    prospect,
    hunterCorrection(firstCheck.errors),
    deadlineAt,
    visual,
    context,
  );
  const secondCheck = acceptStrict(second.raw, prospect, context.step, visual);
  if (secondCheck.ok) return { ok: true, ...secondCheck.value, provider: second.provider };

  const degraded = acceptDegraded(second.raw, prospect, context.step, visual);
  if (degraded) return { ok: true, ...degraded, provider: second.provider };

  return { ok: false, errors: secondCheck.errors };
}

/** Проспект с фактами, если включено обогащение и сайт ещё не читали. */
async function withFacts(prospect: OutreachProspect, enrich: boolean): Promise<OutreachProspect> {
  if (!enrich || prospect.siteTitle || prospect.siteDescription || !prospect.website) return prospect;

  const facts = await fetchSiteFacts(prospect.website);
  if (!facts.title && !facts.description) return prospect;

  try {
    await updateProspectFacts(prospect.id, facts);
  } catch (error) {
    // Факты — улучшение, а не условие: черновик можно писать и без них.
    console.warn(
      '[outreach/hunter] facts save failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }

  return {
    ...prospect,
    siteTitle: facts.title,
    siteDescription: facts.description,
    // Пустая добыча не должна стирать контакт, который уже был в базе.
    email: facts.email || prospect.email,
  };
}

/** Шаг из ключа `outreach:...:stepN`. `null` — ключ не нашего формата. */
function stepFromDraft(draft: AgentDraft): number | null {
  return outreachStepFromDedupeKey(draft.dedupeKey);
}

/** Тело предыдущего письма без служебного заголовка «Ready to send to …». */
function bodyFromDraft(draft: AgentDraft): string {
  // В ActionPayload есть виды без поля `text` (публикация артефакта), поэтому
  // читаем поле только если оно реально есть в payload, а не приводим union.
  const text = draft.payload && 'text' in draft.payload ? draft.payload.text : '';
  if (typeof text !== 'string') return '';
  // Три языковых блока — это ~2 000 символов; прежние 1 200 резали предыдущее
  // касание посередине и врали модели о том, что уже было сказано.
  return text
    .trim()
    .replace(/^Ready to send to[^\n]*\n+/i, '')
    .slice(0, 3200);
}

export async function draftBatch(options: DraftBatchOptions = {}): Promise<DraftBatchResult> {
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 25);
  const level = options.level ?? 'standard';
  const followUp = options.followUp === true;
  if (followUp && !levelAtLeast(level, 'super-smart')) {
    throw new Error('Follow-up доступен только на уровне Super Smart');
  }
  const requestedStep = Math.min(Math.max(Math.floor(options.step ?? 1), 1), MAX_OUTREACH_STEP);
  const preview = options.preview === true;
  const deadlineAt = options.deadlineAt;
  const outOfTime = (): boolean =>
    typeof deadlineAt === 'number' && deadlineAt > 0 && Date.now() >= deadlineAt;

  /**
   * Бюджет зрения на пакет, а не на проспект. Один аудит — это 10–15 секунд
   * браузера и vision-вызов; при лимите 10 проспектов зрение съело бы весь
   * дедлайн роута (300 с). Поэтому по умолчанию снимаем только первые два
   * проспекта с сайтом, остальные получают обычный черновик.
   */
  const visualEnabled = options.visual === true && levelAtLeast(level, 'mindful');
  const visualStats: VisualBatchStats = { attempted: 0, captured: 0, findings: 0, failed: 0 };
  let visualRemaining = visualEnabled
    ? Math.min(Math.max(Math.floor(options.visualLimit ?? 2), 1), 5)
    : 0;

  assertLlmConfigured();

  /**
   * Тянем с запасом: часть проспектов из OSM/CSV идёт без телефона и Instagram,
   * и после фильтра контактов от первой пятёрки может остаться один. Пакет
   * должен собрать `limit` черновиков, а не «сколько получилось из первых строк».
   */
  const poolLimit = Math.min(limit * 10, 200);
  const prospects = followUp
    ? await listProspects({ statuses: ['drafted'], limit: poolLimit, ids: options.prospectIds })
    : await listProspects({ status: 'new', limit: poolLimit, ids: options.prospectIds });
  const approvedHistory = followUp
    ? await store.listActionDraftsForProspects(prospects.map((prospect) => prospect.id), 'approved')
    : [];
  const historyByProspect = new Map<string, AgentDraft[]>();
  for (const draft of approvedHistory) {
    if (!draft.prospectId) continue;
    const rows = historyByProspect.get(draft.prospectId) ?? [];
    rows.push(draft);
    historyByProspect.set(draft.prospectId, rows);
  }

  const result: DraftBatchResult = {
    items: [],
    created: 0,
    existing: 0,
    preview: 0,
    failed: 0,
    skipped: 0,
    awaiting: 0,
    notDue: 0,
    completed: 0,
    partial: false,
    stoppedReason: null,
    ...(visualEnabled ? { visual: visualStats } : {}),
  };

  if (prospects.length === 0) return result;

  const agent = preview
    ? null
    : options.agentId
      ? { id: options.agentId, slug: HUNTER_SLUG }
      : await resolveHunterAgent();
  let processed = 0;

  for (const initial of prospects) {
    if (processed >= limit) break;
    if (outOfTime()) {
      result.partial = true;
      result.stoppedReason = 'deadline';
      break;
    }

    const prospect = followUp ? initial : await withFacts(initial, options.enrich === true);

    // Обогащение ходит в сеть: после него дедлайн мог уже наступить. Не начинаем
    // модельный вызов, который всё равно не успеет, и не помечаем проспекта
    // ошибкой — он остаётся `new` для следующего запуска.
    if (outOfTime()) {
      result.partial = true;
      result.stoppedReason = 'deadline';
      break;
    }

    /**
     * Шаг. Для follow-up он не задаётся снаружи, а вычисляется по последнему
     * одобренному касанию: так один запуск честно двигает каждого проспекта на
     * его собственный следующий шаг и не пишет второй follow-up тому, кто ещё не
     * получил первый.
     */
    let step = requestedStep;
    let previousTouch: string | null = null;
    let previousVisual: OutreachVisualAudit | null = null;

    if (followUp) {
      const approved = (historyByProspect.get(prospect.id) ?? [])
        .map((draft) => ({ draft, step: stepFromDraft(draft) }))
        .filter((row): row is { draft: AgentDraft; step: number } => row.step !== null)
        .sort((left, right) => right.step - left.step);

      const latest = approved[0];
      if (!latest) {
        result.awaiting += 1;
        continue;
      }

      const next = nextOutreachStep(latest.step);
      if (!next) {
        // Финальный шаг уже одобрен: писать больше нечего, но проспект не ошибка.
        result.completed += 1;
        continue;
      }

      if (!isFollowUpDue(latest.draft.executedAt, next)) {
        result.notDue += 1;
        continue;
      }

      step = next;
      previousTouch = bodyFromDraft(latest.draft) || null;
      previousVisual =
        latest.draft.payload.kind === 'send_telegram'
          ? latest.draft.payload.battleCard?.visualAudit ?? null
          : null;
    }

    const dedupeKey = outreachDedupeKey(prospect, step);

    if (!hasOutreachContact(prospect)) {
      // Помечаем, чтобы следующая пачка не начиналась с тех же пустых строк.
      // Follow-up не трогает статус: проспект уже `drafted`, и повторный
      // follow-up невозможен без нового одобрения.
      if (!followUp) {
        try {
          await updateProspectStatus(prospect.id, 'skipped');
        } catch (error) {
          console.warn(
            '[outreach/hunter] skip status update failed:',
            error instanceof Error ? error.message.slice(0, 200) : error,
          );
        }
      }
      result.skipped += 1;
      continue;
    }

    if (!preview) {
      const existing = await store.findActionDraftByDedupe(dedupeKey);
      if (existing && existing.status !== 'rejected') {
        result.items.push({
          prospectId: prospect.id,
          companyName: prospect.companyName,
          status: 'existing',
          step,
          draftId: existing.id,
        });
        result.existing += 1;
        processed += 1;
        continue;
      }
    }

    try {
      /**
       * Визуальный аудит идёт ПЕРЕД генерацией письма: наблюдения попадают в
       * промпт первого же вызова, иначе первое предложение не сможет на них
       * опереться. Ошибка аудита не прерывает черновик — он просто пишется по
       * фактам сайта, как до этой возможности.
       */
      let visualFacts: VisualAuditFacts | null =
        previousVisual && previousVisual.findings.length > 0
          ? { findings: previousVisual.findings, signals: previousVisual.signals }
          : null;
      let visualAudit: OutreachVisualAudit | null = previousVisual;

      if (!followUp && visualRemaining > 0 && !outOfTime() && prospect.website.trim()) {
        visualRemaining -= 1;
        visualStats.attempted += 1;

        const outcome = await runVisualAudit({ prospect, step, deadlineAt });
        visualAudit = outcome.audit;
        visualFacts = outcome.facts;

        if (outcome.audit?.desktop || outcome.audit?.mobile) visualStats.captured += 1;
        if (outcome.facts) visualStats.findings += outcome.facts.findings.length;
        if (outcome.error) visualStats.failed += 1;
      }

      const visualSummary = visualAudit && !followUp
        ? {
            captured: Boolean(visualAudit.desktop || visualAudit.mobile),
            findings: visualAudit.findings.length,
            error: visualAudit.error ?? null,
          }
        : undefined;

      const generated = await generateValidated(prospect, deadlineAt, visualFacts, {
        level,
        step,
        previousTouch,
      });
      if (!generated.ok) {
        result.items.push({
          prospectId: prospect.id,
          companyName: prospect.companyName,
          status: 'failed',
          step,
          error: `Валидатор: ${generated.errors.join('; ')}`,
        });
        result.failed += 1;
        processed += 1;
        continue;
      }

      // Тело без заголовка уходит и в релей, и в карточку: заголовок собирает
      // `composeRelayText`, оператор копирует `draftBody`. В карточку кладём все
      // три блока — оператор выбирает язык получателя, а не ищет его в релее.
      const body = composeOutreachBody(generated.messages);
      const relayText = composeRelayText(prospect, generated.messages);
      const battleCard = buildBattleCard(
        prospect,
        {
          painPoint: generated.painPoint,
          revenueLoss: generated.revenueLoss,
          angle: generated.angle,
          loyaltyImpact: generated.loyaltyImpact,
          draftBody: body,
        },
        visualAudit,
      );

      if (preview) {
        result.items.push({
          prospectId: prospect.id,
          companyName: prospect.companyName,
          status: 'preview',
          step,
          relayText,
          provider: generated.provider,
          ...(visualSummary ? { visual: visualSummary } : {}),
        });
        result.preview += 1;
        processed += 1;
        continue;
      }

      if (!agent) throw new Error('Агент не разрешён в режиме preview');

      const payload: TelegramActionPayload = { kind: 'send_telegram', text: relayText };
      if (battleCard) payload.battleCard = battleCard;

      const draft = await draftAction(
        agent.id,
        null,
        'send_telegram',
        payload,
        { dedupeKey, prospectId: prospect.id },
      );

      try {
        if (!followUp) await updateProspectStatus(prospect.id, 'drafted');
      } catch (error) {
        console.warn(
          '[outreach/hunter] status update failed:',
          error instanceof Error ? error.message.slice(0, 200) : error,
        );
      }

      result.items.push({
        prospectId: prospect.id,
        companyName: prospect.companyName,
        status: 'created',
        step,
        draftId: draft.id,
        relayText,
        provider: generated.provider,
        ...(visualSummary ? { visual: visualSummary } : {}),
      });
      result.created += 1;
      processed += 1;
    } catch (error) {
      if (error instanceof AgentDeadlineError || outOfTime()) {
        // Дедлайн — не ошибка проспекта: оставляем его в `new`, чтобы следующий
        // запуск продолжил с того же места.
        result.partial = true;
        result.stoppedReason = 'deadline';
        break;
      }

      result.items.push({
        prospectId: prospect.id,
        companyName: prospect.companyName,
        status: 'failed',
        step,
        error: error instanceof Error ? error.message.slice(0, 300) : 'неизвестная ошибка',
      });
      result.failed += 1;
      processed += 1;
    }
  }

  return result;
}
