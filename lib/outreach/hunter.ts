import { AgentDeadlineError, callAgentText, type AgentLlmProvider } from '@/lib/agents/llm';
import type { OutreachVisualAudit, TelegramActionPayload } from '@/lib/agents/action-types';
import { levelAtLeast } from '@/lib/agents/intelligence';
import type { IntelligenceLevel } from '@/lib/accounts/types';
import * as store from '@/lib/agents/store';
import { draftAction } from '@/lib/agents/tools/action-tools';

import { buildBattleCard } from './battle-card';
import { fetchSiteFacts } from './enrich';
import { allowedLatinForProspect } from './language';
import {
  buildHunterPrompt,
  composeRelayText,
  hasOutreachContact,
  outreachDedupeKey,
  parseHunterOutput,
  validateBattleNotes,
  validateHunterDraft,
} from './prompt';
import { listProspects, updateProspectFacts, updateProspectStatus } from './prospects';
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

async function generateDraft(
  prospect: OutreachProspect,
  correction: string,
  deadlineAt?: number,
  visual: VisualAuditFacts | null = null,
  level: IntelligenceLevel = 'standard',
): Promise<Generation> {
  const prompt = buildHunterPrompt(prospect, correction, visual, { level });
  const result = await callAgentText({
    system: prompt.system,
    user: prompt.user,
    // Чуть выше базы: письмо должно звучать живо, но правила всё равно держат.
    temperature: 0.7,
    // JSON-конверт добавляет ключи к телу: 1000 токенов покрывают 500 символов
    // сообщения плюс четыре заметки (120 + 140 + 160 + 160) и не режут ответ на
    // середине объекта. 700 не хватало: кириллица токенизируется плотнее.
    maxTokens: 1000,
    deadlineAt,
  });
  return { raw: result.text, provider: result.provider };
}

interface AcceptedNotes {
  message: string;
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
  visual?: VisualAuditFacts | null,
): Acceptance {
  const parsed = parseHunterOutput(raw);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };

  const allowedLatin = allowedLatinFor(prospect, visual);
  const message = validateHunterDraft(parsed.value.message, prospect.locale, allowedLatin);
  const notes = validateBattleNotes({
    painPoint: parsed.value.painPoint,
    revenueLoss: parsed.value.revenueLoss,
    angle: parsed.value.angle,
    loyaltyImpact: parsed.value.loyaltyImpact,
    locale: prospect.locale,
    allowedLatin,
  });
  const errors = [
    ...message.errors.map((error) => `message: ${error}`),
    ...notes.errors,
  ];

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      message: message.text,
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
  visual?: VisualAuditFacts | null,
): AcceptedNotes | null {
  const parsed = parseHunterOutput(raw);
  const allowedLatin = allowedLatinFor(prospect, visual);
  const message = validateHunterDraft(
    parsed.ok ? parsed.value.message : raw,
    prospect.locale,
    allowedLatin,
  );
  if (!message.ok) return null;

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
    message: message.text,
    painPoint: notes?.ok ? notes.painPoint : '',
    revenueLoss: notes?.ok ? notes.revenueLoss : '',
    angle: notes?.ok ? notes.angle : '',
    loyaltyImpact: notes?.ok ? notes.loyaltyImpact : '',
  };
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
  deadlineAt?: number,
  visual: VisualAuditFacts | null = null,
  level: IntelligenceLevel = 'standard',
): Promise<
  | {
      ok: true;
      message: string;
      painPoint: string;
      revenueLoss: string;
      angle: string;
      loyaltyImpact: string;
      provider: AgentLlmProvider;
    }
  | { ok: false; errors: string[] }
> {
  const first = await generateDraft(prospect, '', deadlineAt, visual, level);
  const firstCheck = acceptStrict(first.raw, prospect, visual);
  if (firstCheck.ok) return { ok: true, ...firstCheck.value, provider: first.provider };

  const second = await generateDraft(prospect, firstCheck.errors.join('; '), deadlineAt, visual, level);
  const secondCheck = acceptStrict(second.raw, prospect, visual);
  if (secondCheck.ok) return { ok: true, ...secondCheck.value, provider: second.provider };

  const degraded = acceptDegraded(second.raw, prospect, visual);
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

export async function draftBatch(options: DraftBatchOptions = {}): Promise<DraftBatchResult> {
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 25);
  const step = Math.max(1, Math.floor(options.step ?? 1));
  const level = options.level ?? 'standard';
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
  const prospects = await listProspects({ status: 'new', limit: poolLimit });
  const result: DraftBatchResult = {
    items: [],
    created: 0,
    existing: 0,
    preview: 0,
    failed: 0,
    skipped: 0,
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

    const prospect = await withFacts(initial, options.enrich === true);

    // Обогащение ходит в сеть: после него дедлайн мог уже наступить. Не начинаем
    // модельный вызов, который всё равно не успеет, и не помечаем проспекта
    // ошибкой — он остаётся `new` для следующего запуска.
    if (outOfTime()) {
      result.partial = true;
      result.stoppedReason = 'deadline';
      break;
    }

    const dedupeKey = outreachDedupeKey(prospect, step);

    if (!hasOutreachContact(prospect)) {
      // Помечаем, чтобы следующая пачка не начиналась с тех же пустых строк.
      // Если контакт появится позже, строку можно вернуть в `new` вручную.
      try {
        await updateProspectStatus(prospect.id, 'skipped');
      } catch (error) {
        console.warn(
          '[outreach/hunter] skip status update failed:',
          error instanceof Error ? error.message.slice(0, 200) : error,
        );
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
      let visualFacts: VisualAuditFacts | null = null;
      let visualAudit: OutreachVisualAudit | null = null;

      if (visualRemaining > 0 && !outOfTime() && prospect.website.trim()) {
        visualRemaining -= 1;
        visualStats.attempted += 1;

        const outcome = await runVisualAudit({ prospect, step, deadlineAt });
        visualAudit = outcome.audit;
        visualFacts = outcome.facts;

        if (outcome.audit?.desktop || outcome.audit?.mobile) visualStats.captured += 1;
        if (outcome.facts) visualStats.findings += outcome.facts.findings.length;
        if (outcome.error) visualStats.failed += 1;
      }

      const visualSummary = visualAudit
        ? {
            captured: Boolean(visualAudit.desktop || visualAudit.mobile),
            findings: visualAudit.findings.length,
            error: visualAudit.error ?? null,
          }
        : undefined;

      const generated = await generateValidated(prospect, deadlineAt, visualFacts, level);
      if (!generated.ok) {
        result.items.push({
          prospectId: prospect.id,
          companyName: prospect.companyName,
          status: 'failed',
          error: `Валидатор: ${generated.errors.join('; ')}`,
        });
        result.failed += 1;
        processed += 1;
        continue;
      }

      // Тело без заголовка уходит и в релей, и в карточку: заголовок собирает
      // `composeRelayText`, оператор копирует `draftBody`.
      const relayText = composeRelayText(prospect, generated.message);
      const battleCard = buildBattleCard(
        prospect,
        {
          painPoint: generated.painPoint,
          revenueLoss: generated.revenueLoss,
          angle: generated.angle,
          loyaltyImpact: generated.loyaltyImpact,
          draftBody: generated.message,
        },
        visualAudit,
      );

      if (preview) {
        result.items.push({
          prospectId: prospect.id,
          companyName: prospect.companyName,
          status: 'preview',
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
        await updateProspectStatus(prospect.id, 'drafted');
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
        error: error instanceof Error ? error.message.slice(0, 300) : 'неизвестная ошибка',
      });
      result.failed += 1;
      processed += 1;
    }
  }

  return result;
}
