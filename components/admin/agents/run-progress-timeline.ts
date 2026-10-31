/**
 * Таймлайн прогресса запуска агента.
 *
 * `POST /api/admin/agents/run` отвечает одним JSON в конце: ни SSE, ни
 * промежуточных записей в `agent_runs` у него нет. Поэтому стадии двигает
 * клиент, и единственная честная граница — «Done»: её ставит только реальный
 * ответ. Полоса сознательно не доходит до 100% сама — потолок 90%, чтобы
 * «готово» нельзя было спутать с «ещё думаем».
 *
 * Модуль без React и DOM: таймлайн проверяется юнит-тестом в Node.
 */

/** Пять стадий запуска: индекс совпадает с индексом в `runProgress.stages`. */
export const RUN_STAGE_IDS = ['preflight', 'gather', 'reasoning', 'drafting', 'done'] as const;
export type RunStageId = (typeof RUN_STAGE_IDS)[number];

/** Сколько стадий в контракте: `stages` в словаре — кортеж ровно этой длины. */
export const RUN_STAGE_COUNT = RUN_STAGE_IDS.length;

/** Потолок автоматической полосы: 100% ставит только ответ API. */
export const CAP_PERCENT = 90;

/** Шаг таймера: 120 мс — полоса двигается плавно, без лишних рендеров. */
export const TICK_MS = 120;

export interface StageAnchor {
  /** Миллисекунды с момента запуска. */
  at: number;
  /** Индекс стадии, которая идёт начиная с этой миллисекунды. */
  stage: number;
  /** Процент полосы в этой точке. */
  percent: number;
}

/**
 * Опорные точки таймлайна. Долгий запуск (аутрич — до 4 минут) доходит до
 * «Drafting Action» и медленно ползёт к 90%, а не замирает на месте.
 */
const ANCHORS: StageAnchor[] = [
  { at: 0, stage: 0, percent: 4 },
  { at: 1_200, stage: 1, percent: 12 },
  { at: 4_000, stage: 2, percent: 34 },
  { at: 12_000, stage: 3, percent: 62 },
  { at: 40_000, stage: 3, percent: 84 },
];

/** Прогресс по прошедшим миллисекундам: между якорями линейно, после — к 90%. */
export function progressAt(elapsedMs: number): { stage: number; percent: number } {
  const elapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;

  let index = 0;
  for (let i = 0; i < ANCHORS.length; i += 1) {
    if (elapsed >= ANCHORS[i].at) index = i;
  }

  const anchor = ANCHORS[index];
  const next = ANCHORS[index + 1];

  if (next) {
    const span = next.at - anchor.at;
    const ratio = span > 0 ? Math.min(1, (elapsed - anchor.at) / span) : 1;
    return {
      stage: anchor.stage,
      percent: anchor.percent + (next.percent - anchor.percent) * ratio,
    };
  }

  // Хвост: асимптотически тянемся к потолку, но не обгоняем финал.
  const tail = Math.min(1, 1 - Math.exp(-(elapsed - anchor.at) / 30_000));
  const percent = anchor.percent + (CAP_PERCENT - anchor.percent) * tail;
  return { stage: anchor.stage, percent: Math.min(CAP_PERCENT, percent) };
}
