import {
  CRO_TABS,
  type CroAlert,
  type CroBlocker,
  type CroInput,
  type CroStatus,
  type CroTab,
} from './types';

/**
 * Deterministic CRO rules.
 *
 * This is the part that must be true even when the model is unavailable. It
 * ranks only things that block revenue *today*:
 *   1. money already lost or half-received,
 *   2. work waiting for a human (drafts, HITL),
 *   3. pipeline and MRR gaps,
 *   4. cost drift.
 *
 * Every blocker carries the exact admin path to unblock it. "Improve
 * marketing" is not allowed here; the action must be a button, a tab or a
 * queue item.
 */

type Candidate = CroBlocker & { priority: number };

function usd(value: number): string {
  return `$${Math.round(value)}`;
}

/** Russian pluralization for the blocker titles. */
function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function hoursLabel(hours: number): string {
  const rounded = Math.max(0, Math.round(hours));
  if (rounded < 24) return `${rounded} ч`;
  const days = Math.round((rounded / 24) * 10) / 10;
  return `${days} дн`;
}

function pct(value: number): string {
  return `${Math.round(value)}%`;
}

function severityRank(severity: CroBlocker['severity']): number {
  return severity === 'critical' ? 1 : 0;
}

function buildCandidates(input: CroInput): Candidate[] {
  const candidates: Candidate[] = [];

  if (input.underpaidIntents > 0) {
    candidates.push({
      id: 'underpaid-intents',
      severity: 'critical',
      title: `${input.underpaidIntents} ${plural(input.underpaidIntents, 'счёт', 'счёта', 'счетов')} недоплачен`,
      evidence: `${usd(input.underpaidUsd)} не дошло до тарифа; статус underpaid в payment_intents.`,
      moneyAtRiskUsd: input.underpaidUsd,
      action: `Откройте «Платежи» → «Интенты» и закройте ${input.underpaidIntents} недоплаченных счёта: свяжитесь с клиентом или верните тариф.`,
      actionTab: 'payments',
      priority: 1000 + input.underpaidUsd,
    });
  }

  if (input.expiredAccounts > 0) {
    candidates.push({
      id: 'expired-accounts',
      severity: 'critical',
      title: `${input.expiredAccounts} платных ${plural(input.expiredAccounts, 'аккаунт', 'аккаунта', 'аккаунтов')} просрочены`,
      evidence: 'Срок оплаты истёк; эти аккаунты уже не входят в MRR.',
      moneyAtRiskUsd: null,
      action: `Откройте «Клиенты», активируйте тариф или верните оплату для ${input.expiredAccounts} ${plural(input.expiredAccounts, 'аккаунта', 'аккаунтов', 'аккаунтов')}.`,
      actionTab: 'clients',
      priority: 950,
    });
  }

  if (input.waitingNow > 0) {
    candidates.push({
      id: 'hitl-waiting',
      severity: 'critical',
      title: `${input.waitingNow} ${plural(input.waitingNow, 'посетитель ждёт', 'посетителя ждут', 'посетителей ждут')} менеджера`,
      evidence: 'Очередь HITL: человек уже в диалоге, но ответа нет.',
      moneyAtRiskUsd: null,
      action: `Откройте «Обзор» → «Ждут менеджера» и ответьте ${input.waitingNow} ${plural(input.waitingNow, 'посетителю', 'посетителям', 'посетителям')}.`,
      actionTab: 'overview',
      priority: 930,
    });
  }

  if (input.staleDrafts > 0) {
    const critical = input.staleDrafts >= 3 || input.oldestDraftHours >= 72;
    const agents = input.staleDraftAgents.slice(0, 3).join(', ') || 'агент не указан';
    candidates.push({
      id: 'stale-drafts',
      severity: critical ? 'critical' : 'warning',
      title: `${input.staleDrafts} ${plural(input.staleDrafts, 'черновик ждёт', 'черновика ждут', 'черновиков ждут')} одобрения`,
      evidence: `Самый старый ждёт ${hoursLabel(input.oldestDraftHours)}; агенты: ${agents}.`,
      moneyAtRiskUsd: null,
      action: `Откройте «Очередь действий» и одобрите или отклоните ${input.staleDrafts} ${plural(input.staleDrafts, 'черновик', 'черновика', 'черновиков')}: без этого сообщения клиентам не уходят.`,
      actionTab: 'actions',
      priority: critical ? 920 : 500,
    });
  }

  if (input.leads7 === 0) {
    const critical = input.mrrUsd === 0;
    candidates.push({
      id: 'leads-zero',
      severity: critical ? 'critical' : 'warning',
      title: '0 новых лидов за 7 дней',
      evidence: `За 30 дней: ${input.leads30}; предыдущая неделя: ${input.leadsPrev7}. Воронка пуста.`,
      moneyAtRiskUsd: null,
      action:
        input.mrrUsd === 0
          ? 'Откройте «Лиды» и включите источник заявок: проверьте форму, лендинг и outreach. Пока лидов нет, выручки не будет.'
          : 'Откройте «Лиды» и разберите воронку: без новых заявок текущий MRR — это всё, что есть.',
      actionTab: 'leads',
      priority: critical ? 900 : 700,
    });
  } else if (input.leadsPrev7 > 0 && input.leads7 <= input.leadsPrev7 * 0.5) {
    const drop = Math.round((1 - input.leads7 / input.leadsPrev7) * 100);
    candidates.push({
      id: 'leads-drop',
      severity: 'warning',
      title: `Лиды упали на ${drop}% за неделю`,
      evidence: `7 дней: ${input.leads7}; предыдущие 7 дней: ${input.leadsPrev7}; 30 дней: ${input.leads30}.`,
      moneyAtRiskUsd: null,
      action: 'Откройте «Лиды» и найдите, какой источник замолчал: форма, лендинг или outreach.',
      actionTab: 'leads',
      priority: 650,
    });
  }

  if (input.openStuckIntents > 0) {
    candidates.push({
      id: 'open-intents',
      severity: 'warning',
      title: `${input.openStuckIntents} ${plural(input.openStuckIntents, 'счёт брошен', 'счёта брошены', 'счетов брошены')} после выбора тарифа`,
      evidence: `Открыты больше 30 минут на ${usd(input.openStuckUsd)}; оплата началась и не завершилась.`,
      moneyAtRiskUsd: input.openStuckUsd,
      action: `Откройте «Платежи» → «Интенты» и обработайте ${input.openStuckIntents} ${plural(input.openStuckIntents, 'зависший счёт', 'зависших счёта', 'зависших счетов')}.`,
      actionTab: 'payments',
      priority: 720 + input.openStuckUsd,
    });
  }

  if (input.mrrUsd < input.mrrTargetUsd) {
    const gap = input.mrrTargetUsd - input.mrrUsd;
    candidates.push({
      id: 'mrr-gap',
      severity: 'warning',
      title: `MRR ${usd(input.mrrUsd)} из ${usd(input.mrrTargetUsd)}`,
      evidence: `Платных клиентов ${input.paidClients} из ${input.paidTarget}; разрыв ${usd(gap)} в месяц.`,
      moneyAtRiskUsd: gap,
      action:
        input.paidClients === 0
          ? 'Откройте «Лиды» и доведите первого клиента до оплаты: без платящих MRR не растёт.'
          : `Откройте «Платежи» и активируйте тариф у ${input.paidTarget - input.paidClients} ${plural(input.paidTarget - input.paidClients, 'клиента', 'клиентов', 'клиентов')}.`,
      actionTab: input.paidClients === 0 ? 'leads' : 'payments',
      priority: 450,
    });
  }

  if (input.expiringAccounts > 0) {
    candidates.push({
      id: 'expiring-accounts',
      severity: 'warning',
      title: `${input.expiringAccounts} ${plural(input.expiringAccounts, 'аккаунт истекает', 'аккаунта истекают', 'аккаунтов истекают')} в 7 дней`,
      evidence: 'Продление не подтверждено; после срока эти деньги выпадут из MRR.',
      moneyAtRiskUsd: null,
      action: `Откройте «Клиенты» и продлите ${input.expiringAccounts} ${plural(input.expiringAccounts, 'аккаунт', 'аккаунта', 'аккаунтов')} до истечения срока.`,
      actionTab: 'clients',
      priority: 420,
    });
  }

  const costDrift =
    input.totalTokens30 >= 500_000 ||
    (input.estimatedCostUsd !== null && input.estimatedCostUsd >= 50);
  if (costDrift) {
    const cost =
      input.estimatedCostUsd === null
        ? 'долларовая стоимость не настроена'
        : `${usd(input.estimatedCostUsd)} за 30 дней`;
    candidates.push({
      id: 'api-cost',
      severity: 'warning',
      title: `LLM: ${input.totalTokens30.toLocaleString('ru-RU')} токенов за 30 дней`,
      evidence: `${input.llmRequests30} запросов; ${cost}. Расход растёт отдельно от MRR.`,
      moneyAtRiskUsd: input.estimatedCostUsd,
      action: 'Откройте «Аналитику» → LLM и проверьте провайдера: какой запрос можно убрать или удешевить.',
      actionTab: 'analytics',
      priority: 350,
    });
  }

  return candidates;
}

function dataGapsFor(input: CroInput): string[] {
  const gaps: string[] = [
    'LLM-токены учитывают только вызовы с llm_request (виджет); запуски агентов не сохраняют usage, поэтому реальный расход API может быть выше.',
  ];

  if (input.estimatedCostUsd === null && input.totalTokens30 > 0) {
    gaps.push(
      'Расход API известен только в токенах: цена за 1K токенов не задана (LLM_COST_PER_1K_TOKENS_USD).',
    );
  }
  if (input.storageMode === 'file') {
    gaps.push('Файловый режим: часть очереди и платежей могла не попасть в срез.');
  }
  if (input.paidClients === 0) {
    gaps.push('Платных клиентов нет: MRR = 0, CRO фокусируется на первых оплатах и пайплайне.');
  }
  if (input.leads7 === 0 && input.leads30 === 0) {
    gaps.push('Заявок нет 30 дней: проверьте форму, лендинг и источники трафика — это не нулевой спрос, это нулевой захват.');
  }
  for (const warning of input.warnings) {
    if (gaps.length >= 4) break;
    if (!gaps.includes(warning)) gaps.push(warning);
  }

  return gaps.slice(0, 4);
}

function summaryOf(status: CroStatus, first: CroBlocker | undefined, input: CroInput): string {
  if (status === 'red') {
    return `Выручка заблокирована: ${first?.title.toLowerCase() ?? 'критический блокер'}.`;
  }
  if (status === 'yellow') {
    return `Критический блокер не сработал, но есть риск: ${first?.title.toLowerCase() ?? 'проверьте очередь'}.`;
  }
  return `Критических утечек нет: MRR ${usd(input.mrrUsd)}, лидов за 7 дней ${input.leads7}.`;
}

export function deriveCroAlert(input: CroInput): CroAlert {
  const candidates = buildCandidates(input).sort((left, right) => {
    const severity = severityRank(right.severity) - severityRank(left.severity);
    if (severity !== 0) return severity;
    return right.priority - left.priority;
  });

  const blockers: CroBlocker[] = candidates.slice(0, 3).map(({ priority, ...blocker }) => {
    void priority;
    return blocker;
  });

  const status: CroStatus = candidates.some((candidate) => candidate.severity === 'critical')
    ? 'red'
    : candidates.length > 0
      ? 'yellow'
      : 'green';

  const first = blockers[0];
  return {
    status,
    primaryAction:
      first?.action ??
      'Критических утечек нет: сохраните ритм — проверьте очередь действий и лиды завтра.',
    actionTab: (first?.actionTab ?? 'overview') satisfies CroTab,
    summary: summaryOf(status, first, input),
    blockers,
    dataGaps: dataGapsFor(input),
    source: 'rules',
    runAt: null,
    generatedAt: input.generatedAt,
  };
}

/** Exported for tests: the exact tab allowlist the UI may navigate to. */
export function isCroTab(value: unknown): value is CroTab {
  return typeof value === 'string' && (CRO_TABS as readonly string[]).includes(value);
}
