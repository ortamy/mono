/**
 * Технический стек агента: чем роль отвечает и какие источники читает.
 *
 * Зачем статическая карта, а не таблица в базе. Правда о стеке живёт в коде:
 * провайдерская лестница — в `./llm`, источники данных — ветками `slug` в
 * `buildBasePromptWithLiveData` (`./executive`), запись в очередь одобрения —
 * в `LIFECYCLE_AGENT_SLUGS` (`./action-types`). Колонка в `public.agents` стала
 * бы второй копией, которую не поддерживает ни один из этих модулей, и первая
 * же новая роль разошлась бы с ней молча. Карта рядом с кодом хотя бы честно
 * падает в `DEFAULT_STACK` для незнакомого слага.
 *
 * Модуль изоморфный: ни `node:`, ни Supabase, ни `zod`. Его читает клиентский
 * паспорт агента (`components/admin/agents/passport/stack-tab.tsx`), поэтому
 * импорт `store` или `executive` притащил бы в бандл `node:fs` и весь системный
 * промпт ролей.
 *
 * Копирайт инструментов живёт в словаре админки (`lib/admin-i18n.ts`), а не
 * здесь: у проекта один путь локализации RU/EN, и текст рядом с данными
 * пришлось бы переводить вторым способом.
 */

/** Что модель читает перед ответом. id → копирайт в `t.agents.passport.stack.tools`. */
export const STACK_TOOL_IDS = [
  'site-seo',
  'link-crawl',
  'leads-db',
  'metrics-db',
  'error-corpus',
  'migrations',
  'screenshot',
  'blog-schedule',
  'social-canon',
  'knowledge-files',
  'pricing-canon',
  'cro-briefing',
  'outreach-pipeline',
  'tenant-site',
  'tenant-leads',
  'tenant-metrics',
  'tenant-context',
  'prospect-sites',
  'account-ledger',
  'onboarding-flags',
  'platform-signals',
  'aeo-site',
  'ax-site',
  'ax-repo',
] as const;

export type StackToolId = (typeof STACK_TOOL_IDS)[number];

/**
 * Вид модели: текстовая лестница или vision.
 *
 * Отдельное поле, а не флаг «умеет смотреть сайт»: у vision-ролей другой
 * провайдерский набор (DeepSeek изображений не принимает) и другая цена
 * запуска, и админу это полезно видеть до нажатия «Запустить».
 */
export type AgentModelKind = 'text' | 'vision';

/**
 * Куда уходит результат запуска.
 *
 *   • `report` — отчёт в историю `agent_runs`, читает человек;
 *   • `action` — черновик сообщения в Action Queue: модель ничего не отправляет,
 *     отправку подтверждает человек. Это бизнес-факт, а не техническая деталь,
 *     поэтому он показывается в паспорте отдельной строкой.
 */
export type AgentOutputKind = 'report' | 'action';

export interface AgentStack {
  model: AgentModelKind;
  tools: StackToolId[];
  output: AgentOutputKind;
}

/**
 * Один провайдер лестницы и его модели по умолчанию.
 *
 * `visionModel: null` — провайдер не участвует в vision-лестнице: DeepSeek не
 * принимает изображения. Значения совпадают с дефолтами `./llm` и могут быть
 * переопределены env (`AGENTS_EXEC_MODEL`, `AGENTS_VISION_MODEL`,
 * `DEEPSEEK_MODEL`, `VIBECODE_MODEL`, `VIBECODE_VISION_MODEL`) — паспорт
 * показывает дефолт, а реально ответившую модель пишет аудит запуска.
 */
export interface StackProvider {
  id: string;
  label: string;
  textModel: string;
  visionModel: string | null;
}

/** Порядок тот же, что в лестнице `callAgentText`: первая живая ступень отвечает. */
export const STACK_PROVIDERS: readonly StackProvider[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    textModel: 'deepseek/deepseek-chat',
    visionModel: 'openai/gpt-4o',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    textModel: 'deepseek-chat',
    visionModel: null,
  },
  {
    id: 'vibecode',
    label: 'Vibecode',
    textModel: 'gpt-6-sol',
    visionModel: 'gemini-3-flash-preview',
  },
];

/**
 * Стек роли по умолчанию: текстовая модель, без внешних источников, отчёт.
 *
 * Это не «пустышка»: у половины ростера роль и инструкция задачи — единственный
 * вход, и такой ответ честнее выдуманного списка инструментов.
 */
const DEFAULT_STACK: AgentStack = {
  model: 'text',
  tools: [],
  output: 'report',
};

/**
 * Карта роль → стек.
 *
 * Слаги совпадают с `SEED_AGENTS` в `./store` и строками миграций 008/062/063/
 * 065/067. Ветки источников — `buildBasePromptWithLiveData` и
 * `buildClientAgentPrompt` в `./executive`; визуальные аудиторы идут через
 * `runVisualAgentReport` (Microlink + vision). Заглушки (`STUB_AGENT_SLUGS`)
 * намеренно не перечислены: у них нет рантайма, и паспорт показывает блок
 * «в разработке» вместо выдуманного стека.
 */
const AGENT_STACK: Record<string, AgentStack> = {
  /* ------------------------------- C-suite ------------------------------- */
  'night-shift': { model: 'text', tools: ['metrics-db'], output: 'report' },
  'ceo-strategist': { model: 'text', tools: ['metrics-db'], output: 'report' },
  'cto-architect': { model: 'text', tools: [], output: 'report' },
  'legal-compliance': { model: 'text', tools: [], output: 'report' },
  'sales-closer': { model: 'text', tools: ['leads-db'], output: 'report' },
  'qa-inspector': { model: 'text', tools: [], output: 'report' },
  'finance-controller': { model: 'text', tools: [], output: 'report' },
  'cro-optimizer': { model: 'text', tools: [], output: 'report' },
  'meta-agent': { model: 'text', tools: [], output: 'report' },

  /* ------------------------------- Аудиторы ------------------------------ */
  'seo-auditor': { model: 'text', tools: ['site-seo'], output: 'report' },
  'link-keeper': { model: 'text', tools: ['link-crawl'], output: 'report' },
  // «Зрение»: скриншот Microlink уходит в vision-модель отдельной частью запроса.
  'ui-auditor': { model: 'vision', tools: ['screenshot'], output: 'report' },
  'ux-architect': { model: 'vision', tools: ['screenshot'], output: 'report' },
  'security-auditor': { model: 'text', tools: [], output: 'report' },
  'migration-guardian': { model: 'text', tools: ['migrations'], output: 'report' },
  'system-doctor': { model: 'text', tools: ['error-corpus'], output: 'report' },
  'visual-prompt-smith': { model: 'text', tools: [], output: 'report' },

  /* ------------------------------- Контент ------------------------------- */
  'linkedin-scribe': { model: 'text', tools: [], output: 'report' },
  'content-scheduler': { model: 'text', tools: ['blog-schedule'], output: 'report' },
  'marketing-strategist': {
    model: 'text',
    tools: ['social-canon', 'blog-schedule'],
    output: 'report',
  },
  'competitor-scout': { model: 'text', tools: [], output: 'report' },
  'knowledge-keeper': { model: 'text', tools: [], output: 'report' },
  'value-translator': { model: 'text', tools: [], output: 'report' },

  /* ----------------------------- Разработка ------------------------------ */
  // ТЗ для DSH: читает канон репозитория из файлов промптбука (миграция 060).
  'lead-developer': { model: 'text', tools: ['knowledge-files'], output: 'report' },
  // Промпт для DSH: тот же канон из файлов промптбука + детерминированная карта
  // путей (SYSTEM_MAP), чтобы промпт не ссылался на несуществующие файлы.
  'prompt-architect': { model: 'text', tools: ['knowledge-files'], output: 'report' },
  // Машиночитаемый контракт (078): снимок внешнего сайта и карта внутренней
  // системы. Текстовый вызов, без vision: роль судит о семантике, а не о виде.
  'ax-designer': { model: 'text', tools: ['ax-site', 'ax-repo'], output: 'report' },
  'revenue-scout': { model: 'text', tools: ['pricing-canon'], output: 'report' },
  operator: { model: 'text', tools: [], output: 'report' },

  /* --------------------- Роли Phase 2 (миграция 075) --------------------- */
  // Видео: только текст и факты сайта студии; рендера и публикации нет.
  'video-creator': { model: 'text', tools: ['site-seo'], output: 'report' },
  'video-scripter': { model: 'text', tools: ['site-seo'], output: 'report' },
  // Кейс собирается из фактов владельца и документов, привязанных к роли.
  'case-study-writer': { model: 'text', tools: ['knowledge-files'], output: 'report' },
  'email-hunter': { model: 'text', tools: ['prospect-sites'], output: 'report' },
  'invoice-collector': { model: 'text', tools: ['account-ledger'], output: 'report' },
  'onboarding-specialist': { model: 'text', tools: ['onboarding-flags'], output: 'report' },
  'product-manager': { model: 'text', tools: ['platform-signals'], output: 'report' },
  // Клиентские роли: только данные выбранного клиента, без записи в очередь.
  'client-hr-hunter': { model: 'text', tools: ['tenant-context'], output: 'report' },
  'client-aeo-auditor': { model: 'text', tools: ['aeo-site'], output: 'report' },

  /* ------------------------- Деньги и аутрич ---------------------------- */
  'revenue-guardian': { model: 'text', tools: ['cro-briefing'], output: 'report' },
  // Аутрич — пайплайн с побочными действиями: черновики, а не отчёт.
  'outreach-hunter': { model: 'text', tools: ['outreach-pipeline'], output: 'action' },

  /* ---------------------- Агенты жизненного цикла ----------------------- */
  // Пишут одно сообщение клиенту; отправка — только после одобрения человеком.
  'client-onboarder': { model: 'text', tools: ['tenant-context'], output: 'action' },
  'support-concierge': { model: 'text', tools: ['tenant-context'], output: 'action' },

  /* --------------------------- Клиентские роли --------------------------- */
  'client-reception': { model: 'text', tools: ['tenant-site'], output: 'report' },
  'client-sales': { model: 'text', tools: ['tenant-leads'], output: 'report' },
  'client-insights': { model: 'text', tools: ['tenant-metrics'], output: 'report' },
};

/** Все слаги, для которых стек описан явно. Нужен тесту на полноту карты. */
export const STACK_SLUGS: string[] = Object.keys(AGENT_STACK);

/**
 * Стек агента по слагу.
 *
 * Незнакомый слаг — не ошибка: ростер пополняется миграциями, и новая роль
 * обязана открыть паспорт до того, как кто-то впишет её в карту. Возвращаем
 * `DEFAULT_STACK`, а не бросаем и не прячем вкладку.
 */
export function stackForAgent(slug: string): AgentStack {
  return AGENT_STACK[slug] ?? DEFAULT_STACK;
}

/** Провайдеры, которые реально участвуют в лестнице выбранного вида модели. */
export function providersFor(kind: AgentModelKind): StackProvider[] {
  return STACK_PROVIDERS.filter((provider) =>
    kind === 'vision' ? Boolean(provider.visionModel) : true,
  );
}

/** Модель провайдера для вида вызова; `null` — провайдер в этом виде не участвует. */
export function modelFor(provider: StackProvider, kind: AgentModelKind): string | null {
  return kind === 'vision' ? provider.visionModel : provider.textModel;
}
