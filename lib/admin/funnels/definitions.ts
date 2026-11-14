import type { FunnelDefinition } from './types';

/**
 * Реестр воронок. Определение — данные: стадии читаются из таблиц по
 * предикатам, поэтому новую воронку добавляет запись в массив, а не новый
 * запрос. Шаблон маркетплейса параметризован каталогом: один товар ещё не
 * требует нового кода, а разбивка по продуктам приходит из `marketplace_products`.
 *
 * Чего здесь намеренно нет:
 *   • лида как стадии AEO — аудит до чекаута не сохраняется, а связка
 *     «заявка → гостевой счёт» по email на текущем объёме даёт ноль совпадений;
 *   • Hunter-пайплайна — это исходящий аутрич, а не путь клиента.
 */

export const AEO_FUNNEL: FunnelDefinition = {
  id: 'aeo-audit',
  kind: 'bespoke',
  owner: 'sales',
  identity: 'person',
  entryStageId: 'checkout-started',
  moneyStageId: 'checkout-paid',
  successStageId: 'audit-fulfilled',
  windowDays: [7, 30, 90],
  stages: [
    {
      id: 'checkout-started',
      source: 'aeo-sessions',
      // Любая сессия — вход. Предикат по id, а не по статусу: платёж задним
      // числом не должен «создавать» человека, которого не было в окне.
      reachedWhen: { field: 'id', op: 'notNull' },
      atField: 'created_at',
      // Счёт живёт 30 минут, но вебхук может зависнуть дольше: 2 часа — порог,
      // после которого молчание провайдера перестаёт быть вариантом нормы.
      slaHours: 2,
      stuckWhen: { field: 'status', op: 'in', value: ['open', 'pending'] },
      stuckMoneyField: 'amount_usd',
      hasRealTime: true,
    },
    {
      id: 'checkout-paid',
      source: 'aeo-sessions',
      reachedWhen: { field: 'status', op: 'in', value: ['paid', 'underpaid'] },
      atField: 'paid_at',
      // Фактически полученная сумма; если её нет — движок возьмёт amount_usd.
      moneyField: 'paid_amount_usd',
      hasRealTime: true,
    },
    {
      id: 'email-sent',
      source: 'aeo-sessions',
      reachedWhen: { field: 'email_sent_at', op: 'notNull' },
      atField: 'email_sent_at',
      hasRealTime: true,
    },
    {
      id: 'audit-fulfilled',
      source: 'aeo-sessions',
      reachedWhen: { field: 'fulfilled_at', op: 'notNull' },
      atField: 'fulfilled_at',
      hasRealTime: true,
    },
  ],
  dataGaps: ['aeo-audit-not-persisted', 'aeo-fulfillment-manual'],
};

export const SUBSCRIPTION_FUNNEL: FunnelDefinition = {
  id: 'widget-subscription',
  kind: 'bespoke',
  owner: 'finance',
  identity: 'account',
  entryStageId: 'registered',
  moneyStageId: 'subscription-paid',
  successStageId: 'subscription-paid',
  windowDays: [7, 30, 90],
  stages: [
    {
      id: 'registered',
      source: 'accounts',
      reachedWhen: { field: 'id', op: 'notNull' },
      atField: 'createdAt',
      hasRealTime: true,
    },
    {
      id: 'knowledge-loaded',
      source: 'accounts',
      reachedWhen: { field: 'knowledgeLoaded', op: 'eq', value: true },
      atField: 'createdAt',
      hasRealTime: false,
      // Платный аккаунт не обязан проходить базу знаний: стадии подписки не
      // строго последовательны, и «вывести» шаг из оплаты значило бы соврать.
      inferFromLater: false,
    },
    {
      id: 'first-dialog',
      source: 'accounts',
      reachedWhen: { field: 'dialogsUsed', op: 'gt', value: 0 },
      atField: 'createdAt',
      hasRealTime: false,
      inferFromLater: false,
    },
    {
      id: 'subscription-paid',
      source: 'accounts',
      // «Активный план», а не «когда-то платил»: заблокированный или истёкший
      // аккаунт в успехе не считается, даже если поле плана ещё не сброшено.
      reachedWhen: { field: 'activePaid', op: 'eq', value: true },
      atField: 'createdAt',
      // Цена тарифа: MRR, а не полученные деньги. Это осознанно: воронка
      // подписки показывает текущий план, а книга выручки живёт в «Платежах».
      moneyField: 'planPriceUsd',
      hasRealTime: false,
    },
  ],
  dataGaps: ['subscription-mrr-not-payments'],
};

export const MARKETPLACE_FUNNEL: FunnelDefinition = {
  id: 'marketplace-agent',
  kind: 'template',
  owner: 'sales',
  identity: 'account',
  entryStageId: 'order-requested',
  moneyStageId: 'order-paid',
  successStageId: 'first-agent-run',
  windowDays: [7, 30, 90],
  template: { catalog: 'marketplace-products', kind: 'agent', status: 'live' },
  stages: [
    {
      id: 'order-requested',
      source: 'marketplace-orders',
      reachedWhen: { field: 'id', op: 'notNull' },
      atField: 'requested_at',
      slaHours: 24,
      stuckWhen: { field: 'status', op: 'in', value: ['requested', 'pending_payment'] },
      stuckMoneyField: 'amount_usd',
      hasRealTime: true,
    },
    {
      id: 'order-paid',
      source: 'marketplace-orders',
      reachedWhen: { field: 'status', op: 'in', value: ['paid', 'granted'] },
      atField: 'paid_at',
      moneyField: 'amount_usd',
      hasRealTime: true,
    },
    {
      id: 'access-granted',
      source: 'marketplace-orders',
      reachedWhen: { field: 'status', op: 'eq', value: 'granted' },
      atField: 'granted_at',
      hasRealTime: true,
    },
    {
      id: 'first-agent-run',
      source: 'agent-runs',
      reachedWhen: { field: 'status', op: 'eq', value: 'success' },
      atField: 'created_at',
      hasRealTime: true,
    },
  ],
  dataGaps: ['marketplace-manual-grants-excluded', 'marketplace-run-attribution'],
};

export const PROJECT_FUNNEL: FunnelDefinition = {  id: 'project-impl',
  kind: 'bespoke',
  owner: 'delivery',
  identity: 'record',
  entryStageId: 'project-created',
  moneyStageId: 'project-won',
  successStageId: 'project-delivered',
  windowDays: [7, 30, 90],
  stages: [
    {
      id: 'project-created',
      source: 'projects',
      reachedWhen: { field: 'id', op: 'notNull' },
      atField: 'created_at',
      hasRealTime: true,
    },
    {
      id: 'project-in-progress',
      source: 'projects',
      reachedWhen: {
        field: 'status',
        op: 'in',
        value: ['discovery', 'proposal', 'negotiation', 'won', 'delivered'],
      },
      atField: 'created_at',
      hasRealTime: false,
    },
    {
      id: 'project-won',
      source: 'projects',
      reachedWhen: { field: 'status', op: 'in', value: ['won', 'delivered'] },
      atField: 'created_at',
      moneyField: 'total_value_usd',
      // 21 день — обещание по сдаче, а не SLA продажи: считаем от создания
      // проекта, потому что отметки «выигран» в схеме нет.
      slaHours: 21 * 24,
      stuckWhen: { field: 'status', op: 'eq', value: 'won' },
      hasRealTime: false,
    },
    {
      id: 'project-delivered',
      source: 'projects',
      reachedWhen: { field: 'status', op: 'eq', value: 'delivered' },
      atField: 'created_at',
      hasRealTime: false,
    },
  ],
  dataGaps: ['projects-not-linked-to-leads'],
};

/**
 * B2A: агентская оплата вызова через x402.
 *
 * Что здесь честно измеряется сегодня:
 *   • «оплата предъявлена» — строка журнала `x402_payments` (успех или отказ);
 *   • «settle прошёл» — `status = 'success'`, деньги списаны;
 *   • «транзакция записана» — у успеха есть `tx_hash`.
 *
 * Чего здесь пока нет и почему:
 *   • 402-челлендж и подпись не логируются, поэтому верх воронки («увидел цену →
 *     заплатил») появится только после `x402_challenges`;
 *   • verify-отказы не пишутся в журнал (в `failed` попадает только отказ
 *     обработчика после verify), поэтому ранние отказы не видны;
 *   • идентичности агента нет: `payer` — кошелёк, и у отказа его может не быть.
 *     Поэтому при отсутствии адреса попытка считается отдельной записью.
 *
 * Эти пробелы объявлены в `dataGaps`, а не замалчиваются: воронка должна
 * показывать, где именно она недосчитывает.
 */
export const X402_FUNNEL: FunnelDefinition = {
  id: 'x402-payments',
  kind: 'bespoke',
  owner: 'finance',
  identity: 'wallet',
  entryStageId: 'payment-presented',
  moneyStageId: 'settled',
  successStageId: 'settled',
  windowDays: [7, 30, 90],
  stages: [
    {
      id: 'payment-presented',
      source: 'x402-payments',
      // Любая строка журнала — попытка с подписью. Выручку на этом шаге не
      // считаем: у `failed` в `amount` объявленная цена, а не списание.
      reachedWhen: { field: 'status', op: 'in', value: ['success', 'failed'] },
      atField: 'created_at',
      hasRealTime: true,
    },
    {
      id: 'settled',
      source: 'x402-payments',
      reachedWhen: { field: 'status', op: 'eq', value: 'success' },
      atField: 'created_at',
      moneyField: 'amount',
      hasRealTime: true,
    },
    {
      id: 'tx-recorded',
      source: 'x402-payments',
      // Синтетическое поле адаптера: receipt пришёл с transaction. Это не
      // отдельное событие в БД, а проверка целостности успешной строки.
      reachedWhen: { field: 'hasTx', op: 'eq', value: true },
      atField: 'created_at',
      hasRealTime: true,
    },
  ],
  dataGaps: [
    'x402-challenge-not-logged',
    'x402-verify-failures-not-logged',
    'x402-no-buyer-identity',
  ],
};

export const FUNNEL_DEFINITIONS: readonly FunnelDefinition[] = [
  AEO_FUNNEL,
  SUBSCRIPTION_FUNNEL,
  MARKETPLACE_FUNNEL,
  PROJECT_FUNNEL,
  X402_FUNNEL,
];

export function funnelDefinition(id: string): FunnelDefinition | null {
  return FUNNEL_DEFINITIONS.find((funnel) => funnel.id === id) ?? null;
}
