import { GRAPH_INPUT_KEY, GRAPH_RESERVED_KEY } from './schema';

/**
 * Состояние графа и его резервная бухгалтерия.
 *
 * Состояние — плоская карта каналов (`Record<string, unknown>`). Узлы пишут в
 * него частичным патчем (`mergeState`), а движок дополнительно ведёт резервный
 * канал `__graph` со счётчиками и последним статусом. Резерв читается защитно:
 * строку, записанную другой версией, движок не должен ронять исключением.
 */

export type GraphState = Record<string, unknown>;

/**
 * Стартовый payload прогона, если он есть и имеет форму объекта.
 *
 * Читается защитно: старые прогоны не имеют канала `input`, а битая строка из
 * БД не должна ронять сборку контекста.
 */
export function getGraphInput(state: GraphState): Record<string, unknown> | null {
  const raw = state[GRAPH_INPUT_KEY];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

/** Служебная бухгалтерия движка (живёт под `__graph`). */
export interface GraphBookkeeping {
  lastNode: string | null;
  lastStatus: 'ok' | 'error' | null;
  lastError: string | null;
  stepCount: number;
  visits: Record<string, number>;
}

export function emptyBookkeeping(): GraphBookkeeping {
  return { lastNode: null, lastStatus: null, lastError: null, stepCount: 0, visits: {} };
}

/** Прочитать бухгалтерию, не доверяя форме: битые поля — в безопасные умолчания. */
export function getBookkeeping(state: GraphState): GraphBookkeeping {
  const raw = state[GRAPH_RESERVED_KEY];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return emptyBookkeeping();
  const record = raw as Record<string, unknown>;

  const visits: Record<string, number> = {};
  const visitsRaw = record.visits;
  if (visitsRaw !== null && typeof visitsRaw === 'object' && !Array.isArray(visitsRaw)) {
    for (const [key, value] of Object.entries(visitsRaw as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        visits[key] = Math.max(0, Math.trunc(value));
      }
    }
  }

  const lastStatus = record.lastStatus === 'ok' || record.lastStatus === 'error' ? record.lastStatus : null;
  return {
    lastNode: typeof record.lastNode === 'string' ? record.lastNode : null,
    lastStatus,
    lastError: typeof record.lastError === 'string' ? record.lastError : null,
    stepCount:
      typeof record.stepCount === 'number' && Number.isFinite(record.stepCount)
        ? Math.max(0, Math.trunc(record.stepCount))
        : 0,
    visits,
  };
}

/** Записать бухгалтерию: возвращает новое состояние, не мутируя вход. */
export function setBookkeeping(state: GraphState, bookkeeping: GraphBookkeeping): GraphState {
  return { ...state, [GRAPH_RESERVED_KEY]: { ...bookkeeping } };
}

/**
 * Слить патч узла в состояние.
 *
 * Резервные каналы `__graph` и `input` узел перезаписать не может — они
 * отбрасываются, как и ключи со значением `undefined`. Это держит инвариант
 * «движок владеет бухгалтерией и стартовым входом» даже при некорректном узле.
 */
export function mergeState(
  base: GraphState,
  patch: Record<string, unknown> | undefined,
): GraphState {
  const next: GraphState = { ...base };
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (key === GRAPH_RESERVED_KEY || key === GRAPH_INPUT_KEY) continue;
    if (value === undefined) continue;
    next[key] = value;
  }
  return next;
}
