import {
  ACTIVE_ACCOUNTS_TARGET_PCT,
  CONVERSION_TARGET_PCT,
  MRR_TARGET_USD,
} from './health-config';
import type { AdminMetrics, HealthComponentId } from './metrics-types';
import { ADMIN_PAID_PLANS } from './types';

/**
 * «Next Best Actions» Phase 1: детерминированные правила, без LLM.
 *
 * Почему на клиенте, а не в промпте:
 *   • рекомендации пересчитываются вместе с метриками, без задержки и токенов;
 *   • каждое действие объяснимо: оно выбирается по компоненту health score и
 *     подставляет реальные цифры, а не пересказ модели;
 *   • когда появится LLM-советник, этот модуль останется fallback-слоем — UI
 *     сможет показать «правила вместо модели», если провайдер недоступен.
 *
 * Модуль изоморфный: только числа и строки, без React и серверных импортов.
 * Тексты Phase 1 — на русском (осознанное решение: рекомендации не переводятся
 * через модель; подписи интерфейса остаются в admin-i18n.ts на RU и EN).
 */

export type PulseSurface =
  | 'overview'
  | 'clients'
  | 'payments'
  | 'leads'
  | 'analytics'
  | 'content'
  | 'actions'
  | 'agents';

export type PulseEffort = 'S' | 'M' | 'L';
export type PulseConfidence = 'low' | 'medium' | 'high';

export interface PulseAction {
  id: string;
  /** Императивный заголовок: что сделать. */
  title: string;
  /** Почему: конкретная цифра из метрик, а не общее рассуждение. */
  why: string;
  /** Ожидаемый эффект. */
  impact: string;
  /** Как понять, что действие сработало. */
  success: string;
  effort: PulseEffort;
  confidence: PulseConfidence;
  /** Куда вести администратора из карточки действия. */
  surface: PulseSurface;
  /** Компонент B2B или группа Ops, из которой выведено действие. */
  component?: HealthComponentId | 'ops';
}

interface Candidate extends PulseAction {
  /** Больше — важнее. Риски (просрочка, HITL) всегда выше роста. */
  priority: number;
}

const MIN_PLAN_PRICE = Math.min(...ADMIN_PAID_PLANS.map((plan) => plan.amount));
const MAX_PLAN_PRICE = Math.max(...ADMIN_PAID_PLANS.map((plan) => plan.amount));
const PLAN_RANGE = `$${MIN_PLAN_PRICE}–${MAX_PLAN_PRICE}`;

/** Форматирование без Intl: одинаковый текст на сервере и в браузере. */
function usd(value: number): string {
  return `$${Math.round(value)}`;
}

function pct(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '0%';
  return `${value.toFixed(digits).replace('.', ',')}%`;
}

function signedPct(delta: number | null): string {
  if (delta === null || !Number.isFinite(delta)) return 'нет базы сравнения';
  const sign = delta > 0 ? '+' : '';
  return `${sign}${Math.round(delta)}%`;
}

function componentGap(metrics: AdminMetrics, id: HealthComponentId | 'ops'): number {
  if (id === 'ops') {
    const ops = metrics.health.groups.find((group) => group.id === 'ops');
    if (!ops) return 0;
    return (ops.weight * (100 - ops.score)) / 100;
  }
  const component = metrics.health.components.find((row) => row.id === id);
  if (!component) return 0;
  return (component.weight * (100 - component.score)) / 100;
}

/**
 * Три действия, отсортированные по важности.
 *
 * Правило выбора: сначала всё, что теряет деньги прямо сейчас (просрочка,
 * ожидающие посетители), затем компоненты с самым большим взвешенным разрывом,
 * затем «здоровые» действия на рост. Дубли по смыслу отбрасываются.
 */
export function buildNextBestActions(metrics: AdminMetrics): PulseAction[] {
  const health = metrics.health;
  const candidates: Candidate[] = [];

  // 1. Просроченные аккаунты: деньги уже теряются.
  if (health.expiredAccounts > 0) {
    candidates.push({
      id: 'winback-expired',
      priority: 1000 + health.expiredAccounts,
      title: `Верните ${health.expiredAccounts} просроченных клиентов`,
      why: `${health.expiredAccounts} аккаунтов с истёкшей оплатой уже платили, но сейчас не приносят MRR.`,
      impact: `Один возвращённый клиент ≈ +${PLAN_RANGE} MRR.`,
      success: 'Просроченных аккаунтов: 0',
      effort: 'M',
      confidence: 'high',
      surface: 'clients',
      component: 'revenue',
    });
  }

  // 2. Очередь HITL: посетитель ждёт менеджера прямо сейчас.
  if (metrics.system.waitingNow > 0) {
    candidates.push({
      id: 'answer-hitl',
      priority: 900 + metrics.system.waitingNow,
      title: `Ответьте ${metrics.system.waitingNow} посетителям в очереди`,
      why: `${metrics.system.waitingNow} диалогов ждут менеджера; долгое ожидание снижает конверсию виджета.`,
      impact: 'Быстрый ответ повышает шанс записи и лида.',
      success: 'Очередь HITL: 0',
      effort: 'S',
      confidence: 'high',
      surface: 'overview',
    });
  }

  // 3. Компоненты с наибольшим взвешенным разрывом.
  if (componentGap(metrics, 'conversion') > 8) {
    candidates.push({
      id: 'convert-onboarding',
      priority: 100 + componentGap(metrics, 'conversion'),
      title: 'Доведите клиентов до оплаты',
      why: `Активная конверсия free → paid ${pct(health.activePaidConversionPct)} при цели ${CONVERSION_TARGET_PCT}%.`,
      impact: `+1 платный клиент ≈ +${PLAN_RANGE} MRR.`,
      success: `Конверсия ≥ ${CONVERSION_TARGET_PCT}%.`,
      effort: 'M',
      confidence: 'medium',
      surface: 'clients',
      component: 'conversion',
    });
  }

  if (componentGap(metrics, 'revenue') > 8) {
    candidates.push({
      id: 'raise-mrr',
      priority: 100 + componentGap(metrics, 'revenue'),
      title: 'Поднимите MRR к цели',
      why: `MRR ${usd(metrics.kpi.mrr.current)} из ${usd(MRR_TARGET_USD)}; платных ${health.billablePaidClients}/${health.paidTarget}.`,
      impact: 'Продление или апгрейд добавляет деньги без нового лида.',
      success: `MRR ≥ ${usd(MRR_TARGET_USD)}.`,
      effort: 'M',
      confidence: 'medium',
      surface: 'payments',
      component: 'revenue',
    });
  }

  if (componentGap(metrics, 'growth') > 8) {
    candidates.push({
      id: 'grow-leads',
      priority: 100 + componentGap(metrics, 'growth'),
      title: 'Усильте поток лидов',
      why: `Лиды за 30 дней: ${metrics.kpi.leads.current} (${signedPct(metrics.kpi.leads.deltaPct)} к прошлому окну).`,
      impact: 'Больше квалифицированных лидов → больше оплат.',
      success: 'Лиды +20% к прошлому 30-дневному окну.',
      effort: 'M',
      confidence: 'medium',
      surface: 'content',
      component: 'growth',
    });
  }

  if (componentGap(metrics, 'engagement') > 8) {
    candidates.push({
      id: 'activate-accounts',
      priority: 100 + componentGap(metrics, 'engagement'),
      title: 'Активируйте существующих клиентов',
      why: `Только ${pct(health.activeRatioPct)} аккаунтов были активны за 30 дней.`,
      impact: 'Активные клиенты реже уходят и чаще продлеваются.',
      success: `Активных ≥ ${ACTIVE_ACCOUNTS_TARGET_PCT}%.`,
      effort: 'M',
      confidence: 'medium',
      surface: 'clients',
      component: 'engagement',
    });
  }

  if (componentGap(metrics, 'ops') > 5 || metrics.system.errors > 0) {
    candidates.push({
      id: 'fix-operations',
      priority: 100 + componentGap(metrics, 'ops'),
      title: 'Устраните операционные ошибки',
      why: `${metrics.system.errors} ошибок, ${metrics.system.waitingNow} ждут менеджера, ${metrics.warnings.length} предупреждений.`,
      impact: 'Меньше ошибок → меньше ручных разборов и потерянных лидов.',
      success: 'Ошибок: 0; очередь HITL: 0.',
      effort: 'S',
      confidence: 'high',
      surface: 'analytics',
      component: 'ops',
    });
  }

  // 4. Если всё здорово — не выдумываем тревогу, а предлагаем рост.
  candidates.push(
    {
      id: 'ask-referrals',
      priority: 10,
      title: 'Попросите рекомендации у довольных клиентов',
      why: `Оценка ${health.score}/100 — хороший момент, чтобы попросить 2–3 рекомендации.`,
      impact: 'Реферал дешевле платного лида и приходит тёплым.',
      success: '2 рекомендации за неделю.',
      effort: 'S',
      confidence: 'medium',
      surface: 'clients',
    },
    {
      id: 'publish-case',
      priority: 9,
      title: 'Опубликуйте кейс с цифрами',
      why: 'Кейс усиливает доверие к офферу и конверсию лендинга.',
      impact: 'Больше входящих лидов без рекламного бюджета.',
      success: '1 кейс опубликован.',
      effort: 'M',
      confidence: 'medium',
      surface: 'content',
    },
    {
      id: 'audit-funnel',
      priority: 8,
      title: 'Проверьте самый дорогой шаг воронки',
      why: 'Воронка регистрация → знание → диалог → оплата показывает, где теряются клиенты.',
      impact: 'Один исправленный шаг даёт больше оплат без новых лидов.',
      success: 'Потери на шаге снижены на 10 п.п.',
      effort: 'M',
      confidence: 'low',
      surface: 'analytics',
    },
  );

  const seen = new Set<string>();
  return candidates
    .sort((left, right) => right.priority - left.priority)
    .filter((candidate) => {
      if (seen.has(candidate.id)) return false;
      seen.add(candidate.id);
      return true;
    })
    .slice(0, 3)
    .map((candidate) => {
      // `priority` — внутренний вес сортировки, в UI он не нужен.
      const { priority, ...action } = candidate;
      void priority;
      return action;
    });
}
