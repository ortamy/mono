/**
 * Подписи панели FinOps (`components/admin/finops-panel.tsx`) и подтабов
 * «Трейсы / FinOps» (`components/admin/observability-surface.tsx`).
 *
 * Почему отдельным модулем, а не в `lib/admin-i18n.ts`: тот файл уже вырос до
 * нескольких тысяч строк, а здесь один связный блок — «деньги на агентов».
 * Правила те же, что в `lib/admin-i18n-ops.ts`: один интерфейс, два полных
 * словаря, интерполяция функциями (не `{n}`), подписи кнопок — не длиннее двух
 * слов (docs/ui/RULES.md §1).
 *
 * Ни одна строка здесь не выдумывает число: суммы, проценты, токены и пороги
 * приходят из расчёта и передаются в словарь аргументами.
 */

export interface AdminFinopsMessages {
  /** Подтабы раздела `/admin/observability`. */
  surface: {
    aria: string;
    traces: string;
    finops: string;
    ops: string;
  };
  heading: string;
  subtitle: string;
  refresh: string;
  loading: string;
  errorFallback: string;
  /** Прочерк честнее нуля: значения нет — так и показываем. */
  noData: string;
  /** Баннер, когда прогонов с токенами меньше минимальной выборки. */
  insufficientData: string;
  footNote: string;
  kpi: {
    total: string;
    totalHint: (pricedRuns: number, runs: number, windowDays: number) => string;
    perRun: string;
    perRunHint: (pricedRuns: number) => string;
    tokens: string;
    tokensHint: string;
    coverage: string;
    coverageHint: (pct: string) => string;
    coverageWarning: (missing: number) => string;
  };
  daily: {
    title: string;
    hint: (windowDays: number) => string;
    aria: string;
    empty: string;
  };
  agents: {
    title: string;
    hint: string;
    empty: string;
    thName: string;
    thRuns: string;
    thPriced: string;
    thTotal: string;
    thAvg: string;
  };
  anomalies: {
    title: string;
    count: (count: number) => string;
    insufficient: (minSample: number) => string;
    none: string;
    baseline: (median: string, p95: string) => string;
    thresholdLabel: (value: string) => string;
    thDate: string;
    thAgent: string;
    thModel: string;
    thPrompt: string;
    thExcess: string;
  };
  suggestions: {
    title: string;
    hint: string;
    empty: string;
    estimate: string;
    savings: (amount: string) => string;
    risks: Record<'low' | 'medium' | 'high', string>;
    evidence: string;
  };
  blind: {
    title: string;
    hint: string;
    empty: string;
  };
  report: {
    title: string;
    none: string;
    noAgent: string;
    generate: string;
    generating: string;
    approve: string;
    approving: string;
    statuses: Record<'pending' | 'approved', string>;
    created: (date: string) => string;
    window: (days: number) => string;
    total: (amount: string) => string;
    anomalies: (count: number) => string;
    suggestions: (count: number) => string;
    emptyText: string;
    runError: string;
    approveError: string;
    approvedNotice: string;
    generatedNotice: string;
  };
}

export const ADMIN_FINOPS_RU: AdminFinopsMessages = {
  surface: {
    aria: 'Разделы наблюдаемости',
    traces: 'Трейсы',
    finops: 'FinOps',
    ops: 'Ops',
  },
  heading: 'FinOps',
  subtitle:
    'Себестоимость прогонов агентов: расход, покрытие телеметрией и предложения по экономии. Сумма — расчёт по прайсу, а не счёт провайдера.',
  refresh: 'Обновить',
  loading: 'Считаем расход…',
  errorFallback: 'Не удалось прочитать данные FinOps. Повторите запрос.',
  noData: '—',
  insufficientData:
    'Данных пока мало: прогонов с токенами меньше минимальной выборки. Считайте цифры ориентиром, а не статистикой.',
  footNote:
    'Стоимость считается по прайсу `lib/agents/pricing.ts`. Если модель неизвестна или провайдер не вернул usage, стоимость остаётся прочерком, а не нулём.',
  kpi: {
    total: 'Расход',
    totalHint: (pricedRuns, runs, windowDays) =>
      `окно ${windowDays} дн.; с ценой ${pricedRuns} из ${runs} прогонов`,
    perRun: 'На прогон',
    perRunHint: (pricedRuns) => `по ${pricedRuns} прогонам с ценой`,
    tokens: 'Токены',
    tokensHint: 'вход / выход',
    coverage: 'Покрытие',
    coverageHint: (pct) => `доля прогонов с ценой: ${pct}`,
    coverageWarning: (missing) =>
      `Цена неизвестна у ${missing} прогонов: сумма — минимум, а не полный расход.`,
  },
  daily: {
    title: 'Расход по дням',
    hint: (windowDays) => `источник \`agent_runs\`, окно ${windowDays} дн.`,
    aria: 'График расхода по дням',
    empty: 'Данных по дням нет',
  },
  agents: {
    title: 'Топ по расходу',
    hint: 'Пять агентов с наибольшей известной стоимостью. Непокрытые прогоны в рейтинг не попадают.',
    empty: 'Прогонов с ценой нет',
    thName: 'Агент',
    thRuns: 'Прогонов',
    thPriced: 'С ценой',
    thTotal: 'Расход',
    thAvg: '$ / прогон',
  },
  anomalies: {
    title: 'Аномалии контекста',
    count: (count) => `найдено: ${count}`,
    insufficient: (minSample) =>
      `Недостаточно данных: нужно минимум ${minSample} прогонов с токенами, иначе порог — шум.`,
    none: 'Аномалий нет',
    baseline: (median, p95) => `медиана ${median}, p95 ${p95}`,
    thresholdLabel: (value) => `порог ${value} токенов`,
    thDate: 'Дата',
    thAgent: 'Агент',
    thModel: 'Модель',
    thPrompt: 'Вход',
    thExcess: 'Перерасход',
  },
  suggestions: {
    title: 'Предложения по экономии',
    hint: 'Автоматически ничего не применяется: смена модели — релиз, а не настройка.',
    empty: 'Предложений нет',
    estimate: 'оценка',
    savings: (amount) => `${amount}/мес`,
    risks: {
      low: 'риск низкий',
      medium: 'риск средний',
      high: 'риск высокий',
    },
    evidence: 'Основание',
  },
  blind: {
    title: 'Что не видно',
    hint: 'Честные оговорки к цифрам выше: аутрич, краулер и упавшие прогоны денег не пишут.',
    empty: 'Оговорок нет',
  },
  report: {
    title: 'Отчёт агента',
    none: 'Готового отчёта нет. Сгенерируйте его: агент соберёт те же цифры и предложит правки.',
    noAgent: 'Агент ещё не засижен. Примените миграцию сида, чтобы запускать отчёт.',
    generate: 'Сгенерировать отчёт',
    generating: 'Генерируем…',
    approve: 'Одобрить',
    approving: 'Одобряем…',
    statuses: {
      pending: 'Ждёт одобрения',
      approved: 'Одобрен',
    },
    created: (date) => `создан ${date}`,
    window: (days) => `окно ${days} дн.`,
    total: (amount) => `расход ${amount}`,
    anomalies: (count) => `аномалий ${count}`,
    suggestions: (count) => `предложений ${count}`,
    emptyText: 'Текст отчёта пуст',
    runError: 'Не удалось запустить агента',
    approveError: 'Не удалось одобрить отчёт',
    approvedNotice: 'Отчёт одобрен',
    generatedNotice: 'Отчёт готов',
  },
};

export const ADMIN_FINOPS_EN: AdminFinopsMessages = {
  surface: {
    aria: 'Observability sections',
    traces: 'Traces',
    finops: 'FinOps',
    ops: 'Ops',
  },
  heading: 'FinOps',
  subtitle:
    'Cost of agent runs: spend, telemetry coverage and savings suggestions. Amounts are price-list estimates, not a provider invoice.',
  refresh: 'Refresh',
  loading: 'Calculating spend…',
  errorFallback: 'Could not read FinOps data. Try again.',
  noData: '—',
  insufficientData:
    'Not enough data yet: fewer runs with tokens than the minimum sample. Treat the numbers as a hint, not statistics.',
  footNote:
    'Cost comes from the `lib/agents/pricing.ts` price list. When the model is unknown or the provider returned no usage, cost stays a dash, not zero.',
  kpi: {
    total: 'Spend',
    totalHint: (pricedRuns, runs, windowDays) =>
      `${windowDays}-day window; priced ${pricedRuns} of ${runs} runs`,
    perRun: 'Per run',
    perRunHint: (pricedRuns) => `across ${pricedRuns} priced runs`,
    tokens: 'Tokens',
    tokensHint: 'input / output',
    coverage: 'Coverage',
    coverageHint: (pct) => `share of priced runs: ${pct}`,
    coverageWarning: (missing) => `Price is unknown for ${missing} runs: the total is a minimum, not full spend.`,
  },
  daily: {
    title: 'Spend by day',
    hint: (windowDays) => `source \`agent_runs\`, ${windowDays}-day window`,
    aria: 'Daily spend chart',
    empty: 'No daily data',
  },
  agents: {
    title: 'Top spend',
    hint: 'Five agents with the highest known cost. Unpriced runs never enter the ranking.',
    empty: 'No priced runs',
    thName: 'Agent',
    thRuns: 'Runs',
    thPriced: 'Priced',
    thTotal: 'Spend',
    thAvg: '$ / run',
  },
  anomalies: {
    title: 'Context anomalies',
    count: (count) => `found: ${count}`,
    insufficient: (minSample) => `Not enough data: at least ${minSample} runs with tokens, otherwise the threshold is noise.`,
    none: 'No anomalies',
    baseline: (median, p95) => `median ${median}, p95 ${p95}`,
    thresholdLabel: (value) => `threshold ${value} tokens`,
    thDate: 'Date',
    thAgent: 'Agent',
    thModel: 'Model',
    thPrompt: 'Input',
    thExcess: 'Excess',
  },
  suggestions: {
    title: 'Savings suggestions',
    hint: 'Nothing is applied automatically: switching a model is a release, not a setting.',
    empty: 'No suggestions',
    estimate: 'estimate',
    savings: (amount) => `${amount}/mo`,
    risks: {
      low: 'low risk',
      medium: 'medium risk',
      high: 'high risk',
    },
    evidence: 'Evidence',
  },
  blind: {
    title: 'What is not visible',
    hint: 'Honest caveats for the numbers above: outreach, the crawler and failed runs write no cost.',
    empty: 'No caveats',
  },
  report: {
    title: 'Agent report',
    none: 'No report yet. Generate one: the agent collects the same numbers and proposes edits.',
    noAgent: 'The agent is not seeded yet. Apply the seed migration to run the report.',
    generate: 'Generate report',
    generating: 'Generating…',
    approve: 'Approve',
    approving: 'Approving…',
    statuses: {
      pending: 'Pending approval',
      approved: 'Approved',
    },
    created: (date) => `created ${date}`,
    window: (days) => `${days}-day window`,
    total: (amount) => `spend ${amount}`,
    anomalies: (count) => `anomalies ${count}`,
    suggestions: (count) => `suggestions ${count}`,
    emptyText: 'The report text is empty',
    runError: 'Could not start the agent',
    approveError: 'Could not approve the report',
    approvedNotice: 'Report approved',
    generatedNotice: 'Report is ready',
  },
};
