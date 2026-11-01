import { oneLine } from '@/lib/ai-guard';
import { HUNTER_SLUG } from '@/lib/outreach/hunter';
import { countProspectsByStatus, listProspects } from '@/lib/outreach/prospects';
import type { OutreachProspect, ProspectStatus } from '@/lib/outreach/types';

import type { AgentDraft } from './action-types';
import { elapsedMs, median } from './pipeline-format';
import { listActionDrafts, listAgentRuns, listAgents } from './store';
import type { AgentRun } from './types';

/**
 * Пайплайн Hunter как четыре стадии: проспект → обогащение → черновик → очередь.
 *
 * Модуль серверный: тянет `node:fs` и Supabase через сторы, поэтому клиент
 * импортирует из него только типы (`import type`) — как `lib/agents/audit.ts`.
 *
 * Зачем отдельный модуль, а не проекция прямо в роуте: выборку данных и
 * вычисление стадий нужно проверять тестом без HTTP. Сама проекция
 * (`buildPipelineSnapshot`) чистая и про React не знает, а форматирование
 * длительностей вынесено в `./pipeline-format.ts` — его импортирует браузер.
 *
 * **Что здесь честно не считается.** В базе нет ни длительности прогона, ни
 * токенов, ни стоимости: `agent_runs` хранит только `created_at` и пишется один
 * раз в конце, а `lib/agents/llm.ts` выбрасывает `usage` из ответа модели
 * (`callAgentText` возвращает только текст и провайдера), в отличие от виджета,
 * который пишет `llm_request` с токенами. Поэтому `telemetry` заполнена
 * `null`, а UI обязан рисовать прочерк, а не выдуманный ноль.
 *
 * **Что выводится из реальных меток времени.** `outreach_prospects` хранит
 * `created_at` и `enriched_at` (обогащение), `action_queue` — `created_at` и
 * `executed_at` (ожидание и исполнение). Из них и собираются медианы стадий:
 * это измерение, а не оценка, но только для тех строк, у которых обе метки
 * есть. Число таких строк отдаётся рядом (`samples`), чтобы медиана не
 * выглядела представительной, не будучи ею.
 */

/** Порядок узлов графа. UI рисует строго в этом порядке, тест это проверяет. */
export const PIPELINE_STAGE_IDS = ['prospect', 'enrich', 'draft', 'queue'] as const;
export type PipelineStageId = (typeof PIPELINE_STAGE_IDS)[number];

/** Одна стадия: сколько объектов дошло, сколько ждёт и сколько занял переход. */
export interface PipelineStage {
  id: PipelineStageId;
  /** Сколько записей реально дошло до стадии. */
  count: number;
  /** Сколько стоит в этой стадии прямо сейчас; `null` — стадия не ждёт. */
  waiting: number | null;
  /** Медианное время перехода в стадию; `null` — нет ни одной пары меток. */
  medianMs: number | null;
  /** На скольких записях посчитана медиана: 0 — медианы нет. */
  samples: number;
}

export interface PipelineProspectRow {
  id: string;
  companyName: string;
  city: string;
  status: ProspectStatus;
  createdAt: string;
  enrichedAt: string | null;
  /** Обогащение проспекта, мс; `null` — сайт не читали. */
  enrichMs: number | null;
  siteTitle: string;
  email: string;
}

/**
 * Черновик и его очередь в одной строке.
 *
 * `llmMs` — от готовых фактов до готового черновика (включая повторную попытку
 * валидатора). `waitMs` — от появления черновика до исполнения, то есть сколько
 * он ждал человека и отправки.
 */
export interface PipelineDraftRow {
  id: string;
  prospectId: string;
  companyName: string;
  status: AgentDraft['status'];
  createdAt: string;
  executedAt: string | null;
  llmMs: number | null;
  waitMs: number | null;
}

export interface PipelineRunRow {
  id: string;
  status: AgentRun['status'];
  createdAt: string;
  valueGenerated: boolean;
  /** Первая строка сводки: у Hunter это счётчики пакета, а не Markdown-отчёт. */
  summary: string;
}

/** Статус прогона так, как его видит UI: ровно значения констрейнта `agent_runs`. */
export type PipelineRunStatus = AgentRun['status'];

/**
 * Метрики, которых в базе нет. Поле существует, чтобы контракт не врал: UI
 * рендерит прочерк, а не «0 токенов». Когда появится миграция с телеметрией,
 * заполнится здесь, и компоненты не изменятся.
 */
export interface PipelineTelemetry {
  tokens: number | null;
  costUsd: number | null;
  durationMs: number | null;
}

/** Причины, по которым выборка не равна всей базе. Тексты — в словаре. */
export type PipelineWarning = 'sampled' | 'agent_missing';

export interface PipelineSnapshot {
  generatedAt: string;
  /** Имя агента из базы; при отсутствии строки — slug. */
  agentName: string;
  /** Всего проспектов в базе (по счётчикам статусов, не по выборке). */
  totalProspects: number;
  /** Ровно четыре стадии в порядке `PIPELINE_STAGE_IDS`. */
  stages: PipelineStage[];
  telemetry: PipelineTelemetry;
  lastRun: PipelineRunRow | null;
  recentRuns: PipelineRunRow[];
  prospects: PipelineProspectRow[];
  drafts: PipelineDraftRow[];
  warnings: PipelineWarning[];
}

/** Сколько проспектов читаем для медиан: больше в базе — честное предупреждение. */
export const PIPELINE_SAMPLE_LIMIT = 500;

/** Сколько прогонов Hunter запрашиваем: для «последнего запуска» и полосы истории. */
export const PIPELINE_RUN_LIMIT = 20;

/** Сколько строк отдаём в разбор стадии. Больше не помещается в панель. */
export const PIPELINE_INSPECTOR_LIMIT = 12;

/** Сколько прогонов показываем в блоке последних запусков. */
export const PIPELINE_RUNS_SHOWN = 5;

/** Сводка прогона режется: это одна строка блока, а не отчёт целиком. */
const SUMMARY_MAX = 280;

/* -------------------------------------------------------------------------- */
/* Проекция                                                                   */
/* -------------------------------------------------------------------------- */

export interface PipelineInput {
  /** Выборка проспектов (не больше `PIPELINE_SAMPLE_LIMIT`). */
  prospects: OutreachProspect[];
  /** Точные счётчики по статусам: по ним считается «всего» и «ждут». */
  prospectCounts: Record<string, number>;
  /** Черновики очереди, любые агенты: связь с проспектом — по `prospectId`. */
  drafts: AgentDraft[];
  /** Прогоны Hunter из `agent_runs`. */
  runs: AgentRun[];
  agentName: string;
  agentMissing?: boolean;
  /** Фиксированное время для детерминированных тестов. */
  generatedAt?: string;
}

function byCreatedDesc<T extends { createdAt: string }>(left: T, right: T): number {
  return right.createdAt.localeCompare(left.createdAt);
}

/** Отбросить `null` от `elapsedMs`: пара меток есть и разница не отрицательная. */
function isFiniteNumber(value: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function runRow(run: AgentRun): PipelineRunRow {
  return {
    id: run.id,
    status: run.status,
    createdAt: run.createdAt,
    valueGenerated: run.valueGenerated,
    summary: oneLine(run.outputText, SUMMARY_MAX) || run.error || '',
  };
}

/**
 * Собрать снимок пайплайна из уже прочитанных строк.
 *
 * Функция чистая: порядок входа не важен (сортирует сама), время можно задать
 * снаружи. Именно её проверяет `tests/pipeline.test.mts` на подготовленных
 * данных, а `loadHunterPipeline` — тонкая обёртка с запросами.
 */
export function buildPipelineSnapshot(input: PipelineInput): PipelineSnapshot {
  const generatedAt = input.generatedAt ?? new Date().toISOString();

  const prospects = [...input.prospects].sort(byCreatedDesc);
  const drafts = [...input.drafts].sort(byCreatedDesc);
  const runs = [...input.runs].sort(byCreatedDesc);

  const totalProspects = Object.values(input.prospectCounts).reduce(
    (sum, count) => sum + (Number.isFinite(count) ? count : 0),
    0,
  );
  const waitingProspects = input.prospectCounts.new ?? 0;

  // Черновик принадлежит пайплайну только если он создан из проспекта: так
  // размечен Hunter (`prospect_id`), у агентов жизненного цикла его нет.
  const linkedDrafts = drafts.filter((draft) => Boolean(draft.prospectId));

  const prospectById = new Map(prospects.map((prospect) => [prospect.id, prospect]));

  const enrichDurations = prospects
    .map((prospect) => (prospect.enrichedAt ? elapsedMs(prospect.createdAt, prospect.enrichedAt) : null))
    .filter(isFiniteNumber);

  const draftDurations = linkedDrafts
    .map((draft) => {
      const prospect = prospectById.get(draft.prospectId ?? '');
      if (!prospect) return null;
      // Отсчёт — от готовых фактов: без них модель всё равно писала бы по
      // названию и городу, и разница попала бы в «медленную модель».
      return elapsedMs(prospect.enrichedAt ?? prospect.createdAt, draft.createdAt);
    })
    .filter(isFiniteNumber);

  const queueDurations = linkedDrafts
    .filter((draft) => draft.status === 'approved' && draft.executedAt)
    .map((draft) => elapsedMs(draft.createdAt, draft.executedAt))
    .filter(isFiniteNumber);

  const waitingEnrich = prospects.filter(
    (prospect) => !prospect.enrichedAt && prospect.website !== '' && prospect.status === 'new',
  ).length;

  const stages: PipelineStage[] = [
    {
      id: 'prospect',
      count: totalProspects,
      waiting: waitingProspects,
      // У прибытия нет стадии-предшественника: медиану считать не из чего.
      medianMs: null,
      samples: 0,
    },
    {
      id: 'enrich',
      count: enrichDurations.length,
      waiting: waitingEnrich,
      medianMs: median(enrichDurations),
      samples: enrichDurations.length,
    },
    {
      id: 'draft',
      count: linkedDrafts.length,
      waiting: null,
      medianMs: median(draftDurations),
      samples: draftDurations.length,
    },
    {
      id: 'queue',
      count: linkedDrafts.length,
      waiting: linkedDrafts.filter((draft) => draft.status === 'pending').length,
      medianMs: median(queueDurations),
      samples: queueDurations.length,
    },
  ];

  const warnings: PipelineWarning[] = [];
  if (input.agentMissing) warnings.push('agent_missing');
  if (totalProspects > prospects.length) warnings.push('sampled');

  return {
    generatedAt,
    agentName: input.agentName,
    totalProspects,
    stages,
    // Метрик нет в схеме — см. комментарий к модулю. Ноль здесь был бы ложью.
    telemetry: { tokens: null, costUsd: null, durationMs: null },
    lastRun: runs.length > 0 ? runRow(runs[0]) : null,
    recentRuns: runs.slice(0, PIPELINE_RUNS_SHOWN).map(runRow),
    prospects: prospects.slice(0, PIPELINE_INSPECTOR_LIMIT).map((prospect) => ({
      id: prospect.id,
      companyName: prospect.companyName,
      city: prospect.city,
      status: prospect.status,
      createdAt: prospect.createdAt,
      enrichedAt: prospect.enrichedAt,
      enrichMs: prospect.enrichedAt ? elapsedMs(prospect.createdAt, prospect.enrichedAt) : null,
      siteTitle: prospect.siteTitle,
      email: prospect.email,
    })),
    drafts: linkedDrafts.slice(0, PIPELINE_INSPECTOR_LIMIT).map((draft) => {
      const prospect = prospectById.get(draft.prospectId ?? '');
      return {
        id: draft.id,
        prospectId: draft.prospectId ?? '',
        companyName: prospect?.companyName ?? '—',
        status: draft.status,
        createdAt: draft.createdAt,
        executedAt: draft.executedAt,
        llmMs: prospect
          ? elapsedMs(prospect.enrichedAt ?? prospect.createdAt, draft.createdAt)
          : null,
        waitMs: elapsedMs(draft.createdAt, draft.executedAt),
      };
    }),
    warnings,
  };
}

/* -------------------------------------------------------------------------- */
/* Загрузка                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Прочитать данные Hunter и собрать снимок.
 *
 * Порядок запросов: сначала агенты (нужен id Hunter для `agent_runs`), затем
 * остальные три параллельно. Ошибки чтения не глушим: роут отвечает 503/500 с
 * внятным текстом, а панель показывает причину вместо пустого графа.
 */
export async function loadHunterPipeline(): Promise<PipelineSnapshot> {
  const agents = await listAgents();
  const hunter = agents.find((agent) => agent.slug === HUNTER_SLUG) ?? null;

  const [prospectCounts, prospects, drafts, runs] = await Promise.all([
    countProspectsByStatus(),
    listProspects({ limit: PIPELINE_SAMPLE_LIMIT }),
    listActionDrafts({ limit: 200 }),
    hunter
      ? listAgentRuns({ agentId: hunter.id, limit: PIPELINE_RUN_LIMIT })
      : Promise.resolve<AgentRun[]>([]),
  ]);

  return buildPipelineSnapshot({
    prospects,
    prospectCounts,
    drafts,
    runs,
    agentName: hunter?.name ?? HUNTER_SLUG,
    agentMissing: hunter === null,
  });
}
