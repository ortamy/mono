/**
 * Хранилище Developer Mode: предложения правок и демонстрационный сценарий.
 *
 * Почему в памяти, а не в таблице: применение правки в этом срезе заканчивается
 * превью (`components/admin/dev-mode-preview.tsx`). Ни `content/`, ни
 * `data/`, ни Supabase, ни git не меняются, поэтому и хранить нечего — новая
 * таблица потребовала бы миграции, RLS и решения человека по DDL (протокол в
 * ARCHITECTURE.md), а durability у превью не нужна. Перезапуск процесса
 * возвращает демо-набор, и это честно: applied = 0.
 *
 * Модуль только серверный: его импортирует SSE-роут. Клиент получает те же
 * данные через `/api/admin/dev-mode/proposals`.
 */

import type {
  DevLogKind,
  DevProposal,
  DevProposalKind,
  DevProposalSeverity,
  DevStreamSource,
} from './dev-mode';

export type DevDecisionCode = 'NOT_FOUND' | 'CONFLICT' | 'ALREADY_DECIDED';

export type DevDecisionResult =
  | { ok: true; proposal: DevProposal }
  | { ok: false; code: DevDecisionCode; error: string; proposal?: DevProposal };

/** Больше 40 предложений в памяти не держим: это демо-канал, а не журнал. */
const MAX_PROPOSALS = 40;

const DEMO_H1_SELECTOR = '#main-content h1';
const DEMO_H1_BEFORE = 'Разработка AI-решений под ключ';

/**
 * Демо-предложения. Тексты — реальные: `before` совпадает с тем, что сейчас
 * лежит в `app/page.tsx` (H1 героя), чтобы дифф не выглядел выдуманным.
 * `source: 'demo'` — по нему UI рисует бейдж «Демо» и не притворяется живой
 * сессией оркестратора.
 */
const DEMO_SEED: ReadonlyArray<{
  id: string;
  agentName: string;
  selector: string;
  kind: DevProposalKind;
  severity: DevProposalSeverity;
  before: string;
  after: string;
  rationale: string;
}> = [
  {
    id: 'demo-copy-h1',
    agentName: 'CTA-редактор',
    selector: DEMO_H1_SELECTOR,
    kind: 'text',
    severity: 'low',
    before: DEMO_H1_BEFORE,
    after: 'AI-системы, которые продают',
    rationale:
      'Первый экран обещает «разработку», а оффер студии — работающие AI-агенты. Новая формулировка короче и называет результат.',
  },
  {
    id: 'demo-style-h1',
    agentName: 'CTO-архитектор',
    selector: DEMO_H1_SELECTOR,
    kind: 'style',
    severity: 'critical',
    before: 'font-size: 52px',
    after: 'font-size: 60px',
    rationale:
      'На 1280 px заголовок теряет вес рядом с иллюстрацией. Кегль 60 px возвращает оптический баланс; правка стиля — критичная, без человека не применяется.',
  },
];

const proposals = new Map<string, DevProposal>();
let storeVersion = 0;
let seeded = false;

function nowIso(): string {
  return new Date().toISOString();
}

function seedOnce(): void {
  if (seeded) return;
  seeded = true;
  for (const seed of DEMO_SEED) {
    proposals.set(seed.id, {
      id: seed.id,
      version: 1,
      source: 'demo',
      agentName: seed.agentName,
      targetPath: '/',
      selector: seed.selector,
      kind: seed.kind,
      severity: seed.severity,
      before: seed.before,
      after: seed.after,
      rationale: seed.rationale,
      status: 'proposed',
      createdAt: nowIso(),
      decidedAt: null,
      decidedBy: null,
    });
  }
}

/** Версия хранилища: по ней SSE понимает, что пора переслать список. */
export function devProposalVersion(): number {
  return storeVersion;
}

/** Все предложения, свежие сверху. */
export function listDevProposals(): DevProposal[] {
  seedOnce();
  // `Array.from`, а не спред: target — es5, и for-of по итератору Map требует
  // downlevelIteration, которого в проекте нет.
  return Array.from(proposals.values()).sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
}

export function getDevProposal(id: string): DevProposal | undefined {
  seedOnce();
  return proposals.get(id);
}

/**
 * Решение человека. `expectedVersion` — обязательное условие: пока лист висел
 * открытым, предложение могло измениться, и применять устаревший дифф нельзя.
 * Ошибки различаются кодом, роут превращает их в 404/409.
 */
export function decideDevProposal(
  id: string,
  decision: 'approve' | 'reject',
  expectedVersion: number,
  actor: string,
): DevDecisionResult {
  seedOnce();

  const current = proposals.get(id);
  if (!current) return { ok: false, code: 'NOT_FOUND', error: 'Предложение не найдено' };

  if (current.version !== expectedVersion) {
    return {
      ok: false,
      code: 'CONFLICT',
      error: 'Предложение изменилось — обновите список',
      proposal: current,
    };
  }

  if (current.status !== 'proposed') {
    return {
      ok: false,
      code: 'ALREADY_DECIDED',
      error: 'Решение уже принято',
      proposal: current,
    };
  }

  const next: DevProposal = {
    ...current,
    version: current.version + 1,
    status: decision === 'approve' ? 'approved' : 'rejected',
    decidedAt: nowIso(),
    decidedBy: actor,
  };

  proposals.set(id, next);
  storeVersion += 1;

  if (proposals.size > MAX_PROPOSALS) {
    // Удаляем самые старые решённые; открытые не трогаем.
    const decided = Array.from(proposals.values())
      .filter((proposal) => proposal.status !== 'proposed')
      .sort((left, right) => (left.decidedAt ?? '').localeCompare(right.decidedAt ?? ''));
    for (const proposal of decided.slice(0, proposals.size - MAX_PROPOSALS)) {
      proposals.delete(proposal.id);
    }
  }

  return { ok: true, proposal: next };
}

/* -------------------------------------------------------------------------- */
/* Демонстрационный сценарий                                                  */
/* -------------------------------------------------------------------------- */

export interface DevDemoStep {
  agent: string;
  text: string;
  kind: DevLogKind;
}

/**
 * Сценарий демо-потока. Одна строка на такт. Агенты названы по ролям из
 * `SEED_AGENTS` — придуманных «Designer»/«Copywriter» здесь нет намеренно:
 * в репозитории вымышленный отчёт запрещён (`STUB_AGENT_SLUGS`), и демо не
 * должно выглядеть как работа несуществующей роли.
 */
export const DEV_DEMO_TIMELINE: ReadonlyArray<DevDemoStep> = [
  { agent: 'CTO-архитектор', text: 'Проверяет заголовок hero на главной.', kind: 'info' },
  { agent: 'CTA-редактор', text: 'Сравнивает H1 с оффером из data/offers.ts.', kind: 'step' },
  { agent: 'CTA-редактор', text: 'Предлагает правку H1: короче и про результат.', kind: 'proposal' },
  { agent: 'QA-инспектор', text: 'Проверяет перенос заголовка на 375 px.', kind: 'step' },
  { agent: 'CTO-архитектор', text: 'Предлагает критичную правку кегля H1.', kind: 'proposal' },
  { agent: 'QA-инспектор', text: 'Проверяет контраст заголовка в тёмной теме.', kind: 'step' },
  { agent: 'CTA-редактор', text: 'Готовит дифф для человека.', kind: 'info' },
  { agent: 'CTO-архитектор', text: 'Ждёт решения человека по критичной правке.', kind: 'decision' },
];

/** Строка сценария по номеру такта (циклически). */
export function demoStepAt(tick: number): DevDemoStep {
  const index = ((tick % DEV_DEMO_TIMELINE.length) + DEV_DEMO_TIMELINE.length) % DEV_DEMO_TIMELINE.length;
  return DEV_DEMO_TIMELINE[index];
}

/** Демо-снимок статуса: «планирование» из трёх шагов. */
export function demoSnapshot(tick: number): {
  source: DevStreamSource;
  status: 'planning' | 'executing';
  currentStep: number;
  totalSteps: number;
} {
  const totalSteps = DEV_DEMO_TIMELINE.length;
  return {
    source: 'demo',
    status: tick < 2 ? 'planning' : 'executing',
    currentStep: Math.min(tick + 1, totalSteps),
    totalSteps,
  };
}
