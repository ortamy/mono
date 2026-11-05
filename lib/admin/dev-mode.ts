/**
 * Developer Mode: общий контракт клиента и сервера.
 *
 * Здесь только типы, константы и чистые функции — модуль попадает и в браузер,
 * и в роуты, поэтому `node:*`, `next/server` и стор агентов импортировать
 * нельзя. Zod-схемы живут рядом с обработчиками (`dev-mode-store.ts`), чтобы
 * валидация оставалась на сервере, а клиент не тянул лишний слой.
 *
 * Почему «предложение», а не «действие»: агенты mono. не меняют сайт — они
 * пишут отчёт (`runAgentReport`), а `action_queue` знает только три вида
 * действий (Telegram, письмо, база знаний). Developer Mode показывает то, что
 * агент *предлагает* изменить, и применяет правку только внутри превью. Это
 * сохраняет инвариант «модель предлагает — человек решает — код исполняет».
 */

/** Источник события: живая сессия оркестратора или демонстрационный сценарий. */
export type DevStreamSource = 'real' | 'demo';

/** Четыре поверхности Developer Mode. */
export type DevSurface = 'stream' | 'hitl' | 'run' | 'preview';

/**
 * Состояния контроля исполнения (control plane).
 *
 * `IDLE` — нет активного запуска; `RUNNING` — шаги идут; `PAUSING` — пауза
 * запрошена, но текущий шаг ещё дорабатывает; `PAUSED` — ждём resume;
 * `STOPPED` — администратор остановил запуск; `ERROR` — цикл упал.
 */
export type DevSessionState = 'IDLE' | 'RUNNING' | 'PAUSING' | 'PAUSED' | 'STOPPED' | 'ERROR';

/** Снимок контроля для капсулы и модалки «Поток». */
export interface DevSessionControlSnapshot {
  state: DevSessionState;
  sessionId: string | null;
  currentStep: number;
  totalSteps: number;
  updatedAt: string;
}

export type DevProposalKind = 'text' | 'style';

/** `critical` — стиль, токены или несколько узлов: без человека не применяется. */
export type DevProposalSeverity = 'low' | 'critical';

export type DevProposalStatus = 'proposed' | 'approved' | 'rejected';

/** Предложение правки. `before`/`after` всегда приходят с сервера. */
export interface DevProposal {
  id: string;
  /** Растёт при каждом решении: защита от применения устаревшего диффа. */
  version: number;
  source: DevStreamSource;
  agentName: string;
  targetPath: string;
  selector: string;
  kind: DevProposalKind;
  severity: DevProposalSeverity;
  before: string;
  after: string;
  rationale: string;
  status: DevProposalStatus;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

export type DevSessionStatus =
  | 'idle'
  | 'planning'
  | 'awaiting_approval'
  | 'approved'
  | 'executing'
  | 'completed'
  | 'rejected'
  | 'failed';

/** Статус одного шага плана в снимке. */
export type DevStepState = 'pending' | 'running' | 'done' | 'failed';

/**
 * Шаг плана для модалки «Поток».
 *
 * Плана в снимке раньше не было — только счётчики, поэтому UI не мог показать,
 * кто что делает. Теперь сервер отдаёт до 8 шагов с агентом, действием и
 * статусом; это же число ограничивает список, чтобы в модалке не было скролла.
 */
export interface DevStepSnapshot {
  /** Имя роли (например, «CTO-архитектор»). */
  agent: string;
  /** Действие шага, обрезанное сервером. */
  task: string;
  state: DevStepState;
}

/** Снимок состояния мета-оркестратора для шапки листа. */
export interface DevStatusSnapshot {
  source: DevStreamSource;
  status: DevSessionStatus;
  currentStep: number;
  totalSteps: number;
  agentNames: string[];
  sessionId: string | null;
  updatedAt: string;
  /** Шаги плана (≤8). Пусто, когда плана нет. */
  steps: DevStepSnapshot[];
  /** Контроль исполнения: пауза/стоп живут отдельно от статуса сессии. */
  control: DevSessionControlSnapshot | null;
}

export type DevLogKind = 'step' | 'info' | 'proposal' | 'decision';

/** Одна строка потока: кто, что и когда. */
export interface DevLogEntry {
  id: string;
  at: string;
  agent: string;
  text: string;
  kind: DevLogKind;
  source: DevStreamSource;
}

/** Сколько строк держим в памяти: поток бесконечный, DOM — нет. */
export const DEV_MODE_MAX_LOG = 200;

/**
 * Состояние соединения. `polling` — EventSource не поднялся, лист живёт на
 * опросе; `offline` — недоступно и то и другое (например, статический экспорт).
 */
export type DevConnection = 'idle' | 'connecting' | 'live' | 'polling' | 'offline';

/** Что показать в превью: предложение, которое человек выбрал или одобрил. */
export interface DevPreviewFocus {
  id: string;
  selector: string;
  after: string;
  path: string;
}

/**
 * Короткие системные статусы для HUD: они приходят из той же админской метрики,
 * что и MRR, поэтому второго запроса не требуется.
 *
 * `storageMode` важен основателю: `file` означает файловый fallback — данные не в
 * Supabase, и это надо видеть, а не выяснять по падению отчётов.
 */
export interface DevSystemStatus {
  storageMode: 'supabase' | 'file';
  mrr: number;
  paidClients: number;
  paidTarget: number;
  /** Пульс продукта, 0–100 (детерминированная оценка health score). */
  health: number;
}

/**
 * План, который шторка получила от мета-оркестратора.
 *
 * Хранится на клиенте только до решения человека: сервер уже сохранил сессию в
 * `awaiting_approval`, а сам план и прогноз пришли в ответе `POST /orchestrate`.
 * После `approve` карточка исчезает, а поток подхватывает исполняемую сессию.
 */
export interface DevRunPlan {
  sessionId: string;
  goal: string;
  steps: number;
  impact: 'low' | 'medium' | 'high';
  status: string;
}

export const DEV_MODE_STREAM_PATH = '/api/admin/dev-mode/stream';

/** Страницы, которые можно открыть в превью. Список закрытый: произвольный URL нельзя. */
// 2026-11-05: /agents переехал на /ai-agents, поэтому превью открывает новый
// канон раздела — старый адрес отдаёт 301, и iframe показывал бы редирект.
export const DEV_MODE_PREVIEW_PATHS = ['/', '/ai-agents', '/pricing', '/concierge'] as const;

export type DevModePreviewPath = (typeof DEV_MODE_PREVIEW_PATHS)[number];

/**
 * Безопасный путь для iframe.
 *
 * Правило то же, что у `next` в `proxy.ts`: только внутренний путь от корня.
 * Протокол, `//` (protocol-relative) и `\` (некоторые браузеры считают его `/`)
 * отбиваются — иначе превью превращается в открытый редирект.
 */
export function safeDevPath(raw: string | null | undefined): string {
  if (!raw) return '/';
  const value = raw.trim();
  if (!value.startsWith('/')) return '/';
  if (value.startsWith('//') || value.includes('\\') || value.includes(':') || value.includes('#')) {
    return '/';
  }
  return value;
}

/** Путь из закрытого списка превью; всё остальное — главная. */
export function devPreviewPath(raw: string | null | undefined): DevModePreviewPath {
  const path = safeDevPath(raw);
  return (DEV_MODE_PREVIEW_PATHS as readonly string[]).includes(path)
    ? (path as DevModePreviewPath)
    : '/';
}

/** Критичное предложение требует явного решения человека. */
export function isCriticalProposal(proposal: Pick<DevProposal, 'severity'>): boolean {
  return proposal.severity === 'critical';
}

/** Открытые предложения — только они попадают в HITL-блок. */
export function pendingProposals(proposals: DevProposal[]): DevProposal[] {
  return proposals.filter((proposal) => proposal.status === 'proposed');
}
