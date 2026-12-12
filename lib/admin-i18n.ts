/**
 * Словарь админки (/admin): русский и английский.
 *
 * Устроен так же, как lib/dashboard-i18n.ts: один интерфейс AdminMessages,
 * два полных словаря и функция adminMessages(lang). Пропущенный ключ или
 * функция с другой арностью — ошибка TypeScript, а не русское слово посреди
 * английского экрана.
 *
 * Английская версия — не подстрочник, а текст для владельца продукта:
 * короче, без канцелярита, с теми же смыслами (что требует внимания сегодня,
 * кто из клиентов упёрся в лимит, что показывает воронка).
 *
 * Подписи, которые приходят с сервера (шаги воронки, часть warnings в
 * lib/admin/metrics.ts), сервер не трогает: в словаре лежит EN-карта по
 * известным русским строкам, а неизвестное остаётся как есть — см.
 * metricLabels в конце интерфейса.
 *
 * Интерполяция — функции: плюрализация в русском и английском разная
 * («1 аккаунт» / «2 аккаунта» / «5 аккаунтов» против «1 account» /
 * «2 accounts»), и подстановка вида `{n}` её не решает.
 */

import type { NicheId } from '@/lib/analytics/niches';

import { ADMIN_OPS_EN, ADMIN_OPS_RU, type AdminOpsMessages } from './admin-i18n-ops';
// Developer Mode живёт отдельным словарём: экран связный, а файл уже большой.
import { DEV_MODE_EN, DEV_MODE_RU, type DevModeMessages } from './admin-dev-mode-i18n';
// «Настройки» — по той же причине: один связный экран, свой словарь.
import {
  ADMIN_SETTINGS_EN,
  ADMIN_SETTINGS_RU,
  type AdminSettingsMessages,
} from './admin-settings-i18n';
import {
  CONTENT_CENTER_EN,
  CONTENT_CENTER_RU,
  type ContentCenterMessages,
} from './admin-content-i18n';
import {
  ADMIN_DATASETS_EN,
  ADMIN_DATASETS_RU,
  type AdminDatasetsMessages,
} from './admin-i18n-datasets';
import {
  ADMIN_PIPELINES_EN,
  ADMIN_PIPELINES_RU,
  type AdminPipelinesMessages,
} from './admin-pipelines-i18n';
import {
  ADMIN_AGENTOPS_EN,
  ADMIN_AGENTOPS_RU,
  type AdminAgentOpsMessages,
} from './admin-agentops-i18n';
import type { ActionStatus, ActionType, OutreachChannel } from './agents/action-types';
// Только тип: lib/admin/notifications.ts читает стор и журнал — в бандл нельзя.
import type { NotificationKind, NotificationSeverity } from './admin/notifications';
import type { Language } from './i18n';
import type {
  HealthBand,
  HealthCapId,
  HealthComponentId,
  HealthGroupId,
} from './admin/metrics-types';
import type { PulseConfidence, PulseEffort } from './admin/pulse-actions';
import type { ProjectStatus, ProjectType, RetainerStatus } from './types';
// Только типы: lib/agents/pipeline.ts читает сторы, в клиентский бандл он не идёт.
import type { PipelineRunStatus, PipelineStageId } from './agents/pipeline';
// Только типы: словарь статусов/типов/тегов бэклога, без чтения данных.
import type { BacklogStatus, BacklogTag, BacklogType } from './backlog/types';
// Чистый модуль форматирования: его значения можно импортировать и в браузере.
import type { PipelineDurationUnit } from './agents/pipeline-format';
// Только тип: карта стека изоморфная, словарю нужен лишь союз id инструментов.
import type { StackToolId } from './agents/tech-stack';
import type { ProspectLocale, ProspectStatus } from './outreach/types';
// Только типы: журнал фич — контент, словарю нужны лишь ключи записей.
import type { ChangelogCategory, ChangelogEntryId, ChangelogKind } from '@/data/changelog';

/** Вкладки админки: ключи совпадают с id в components/admin/admin-dashboard.tsx. */
export type AdminTabKey =
  | 'overview'
  | 'notifications'
  | 'leads'
  | 'parser'
  | 'payments'
  | 'agentops'
  | 'funnels'
  | 'dialogs'
  | 'clients'
  | 'projects'
  | 'retainers'
  | 'partners'
  | 'analytics'
  | 'tasks'
  | 'agents'
  | 'pipeline'
  | 'pipelines'
  | 'actions'
  | 'promptbooks'
  | 'roadmap'
  | 'backlog'
  | 'chat'
  | 'competitors'
  | 'datasets'
  | 'blog'
  | 'content'
  | 'education'
  | 'feature-log'
  /** Справочный раздел: живёт в подвале сайдбара, не в TABS (как «Настройки»). */
  | 'docs'
  | 'settings';

/** Ключи тарифов, статусов и способов оплаты — те же union'ы, что в lib/admin/types.ts. */
export type AdminPlanKey =
  | 'free'
  | 'start'
  | 'growth'
  | 'enterprise'
  | 'mindful'
  | 'super-smart'
  | 'agent';
export type AdminStatusKey = 'active' | 'trial' | 'limit' | 'disabled' | 'expired' | 'blocked';
export type AdminPaymentMethodKey = 'bank_transfer' | 'cash' | 'card' | 'crypto' | 'other';

/** Заголовок вкладки, её подпись в навигации и описание в шапке. */
export interface AdminTabCopy {
  label: string;
  title: string;
  description: string;
}

export interface AdminMessages {
  /**
   * Операционные вкладки MVP: платежи, крипто-счета, заявки, диалоги, карточка
   * клиента. Живут отдельным модулем (lib/admin-i18n-ops.ts), чтобы этот файл
   * не превращался в свалку из двух тысяч строк.
   */
  ops: AdminOpsMessages;
  /** Общие кнопки и ссылки, которые повторяются в нескольких панелях. */
  common: {
    refresh: string;
    retry: string;
    cancel: string;
    close: string;
    backToSite: string;
    clientDashboard: string;
    languageLabel: string;
    copy: string;
    subject: string;
    body: string;
  };
  /**
   * Известные ошибки клиентского слоя (lib/admin/client.ts) — он вне зоны
   * правки этой задачи, поэтому переводим на рендере по точному тексту,
   * а незнакомую ошибку показываем как пришла.
   */
  errors: {
    map: (text: string) => string;
  };
  /** Подписи тарифов: серверные константы не меняем, переводим по ключу. */
  plans: Record<AdminPlanKey, string>;
  /** Подписи состояний аккаунта (ADMIN_STATUS_META в lib/admin/types.ts). */
  statuses: Record<AdminStatusKey, string>;
  /** Способы оплаты (ADMIN_PAYMENT_METHODS в lib/admin/types.ts). */
  paymentMethods: Record<AdminPaymentMethodKey, string>;
  /** Относительное время в карточках «Требует внимания». */
  time: {
    justNow: string;
    minutesAgo: (minutes: number) => string;
    hoursAgo: (hours: number) => string;
    daysAgo: (days: number) => string;
  };
  /** Каркас админки: вкладки, top bar, сайдбар, мобильная навигация, подвал. */
  shell: {
    title: string;
    tabs: Record<AdminTabKey, AdminTabCopy>;
    storageSupabase: string;
    storageFile: string;
    storageSupabaseTitle: string;
    storageFileTitle: string;
    access: string;
    leadsHint: string;
    leadsBadge: string;
    sidebarAria: string;
    panelTitle: string;
    panelCaption: string;
    sections: string;
    allSections: string;
    sectionsAria: string;
    sectionsMobileAria: string;
    logout: string;
    logoutAria: string;
    logoutTitle: string;
    footerBrand: string;
    copyright: string;
  };
  /**
   * Баннер состояния миграций над вкладками (миграция 042).
   *
   * Отдельная секция, а не часть `shell`: строки нужны одному компоненту
   * (`components/admin/migrations-banner.tsx`) и меняются вместе с ним.
   */
  migrations: {
    ariaLabel: string;
    alertTitle: string;
    alertHint: string;
    showList: string;
    hideList: string;
    ok: string;
    okTitle: string;
    unknown: string;
  };
  /**
   * Промптбуки (миграция 050): библиотека статических системных промптов.
   *
   * Отдельная секция, а не часть `shell`: строки нужны одной панели
   * (`components/admin/promptbooks-panel.tsx`) и меняются вместе с ней.
   */
  promptbooks: {
    heading: string;
    subtitle: string;
    storageFile: string;
    searchLabel: string;
    searchPlaceholder: string;
    allCategories: string;
    newPrompt: string;
    empty: string;
    emptyHint: string;
    loading: string;
    selectHint: string;
    titleLabel: string;
    titlePlaceholder: string;
    categoryLabel: string;
    categoryPlaceholder: string;
    contentLabel: string;
    contentHint: string;
    contentPlaceholder: string;
    save: string;
    saving: string;
    saved: string;
    copy: string;
    copied: string;
    copyError: string;
    run: string;
    delete: string;
    deleteConfirm: (title: string) => string;
    titleRequired: string;
    contentRequired: string;
    saveError: string;
    deleteError: string;
    deleteNotice: string;
    runTitle: string;
    runSubtitle: string;
    runInputLabel: string;
    runInputPlaceholder: string;
    runSubmit: string;
    running: string;
    runResultLabel: string;
    runProvider: (provider: string) => string;
    runCopy: string;
    runEmpty: string;
    /** Файлы контекста (миграция 060). */
    filesTitle: string;
    filesStorageFile: string;
    filesSaveFirst: string;
    filesEmpty: string;
    dropHint: string;
    upload: string;
    uploading: string;
    uploadFormats: string;
    uploadLimit: string;
    fileLimit: (used: number, total: number) => string;
    fileChars: (value: string) => string;
    fileDeleteConfirm: (name: string) => string;
    fileDeleteError: string;
    fileDeleteNotice: string;
    fileUploadError: string;
    filesLoadError: string;
    fileHint: string;
    agentBindingsLabel: string;
    agentBindingsHint: string;
    agentBindingsSaved: string;
    agentBindingsError: string;
    contextBudgetHint: string;
  };
  /**
   * Готовность базы знаний администратора: обязательные документы контекста.
   *
   * Отдельная секция, а не часть `promptbooks`: строки нужны одному компоненту
   * (`components/admin/knowledge-checklist.tsx`) и меняются вместе с ним.
   */
  knowledgeBase: {
    eyebrow: string;
    title: string;
    note: string;
    scoreUnknown: string;
    loading: string;
    targetLabel: string;
    targetEmpty: string;
    targetCreate: string;
    creating: string;
    created: string;
    createError: string;
    noTarget: string;
    upload: string;
    uploading: string;
    uploadError: string;
    uploaded: string;
    alreadyUploaded: string;
    foundAs: (name: string) => string;
    status: {
      ready: string;
      unbound: string;
      missing: string;
    };
    docs: {
      pricing: { name: string; purpose: string };
      salesPlaybook: { name: string; purpose: string };
      architecture: { name: string; purpose: string };
    };
    storageFile: string;
  };
  /**
   * Очередь действий (Action Layer): черновики агентов до одобрения.
   *
   * Отдельная секция, а не часть `shell`: строки нужны одному компоненту
   * (`components/admin/action-queue.tsx`) и меняются вместе с ним.
   */
  actionQueue: {
    heading: string;
    subtitle: string;
    empty: string;
    emptyHint: string;
    loading: string;
    refresh: string;
    approve: string;
    approveHint: string;
    /**
     * Подсказка кнопки «Одобрить» у черновика финансовой модели: подпись ничего
     * не отправляет, доставку клиенту делает партнёр. Отдельная строка, потому
     * что общая обещает «отправить сейчас» — для этого вида это ложь.
     */
    approveModelHint: string;
    reject: string;
    rejectHint: string;
    /** Правка черновика финансовой модели до Approve (миграция 098). */
    edit: string;
    editHint: string;
    save: string;
    cancel: string;
    saved: string;
    saveFailed: string;
    clientFallback: string;
    agentFallback: string;
    types: Record<ActionType, string>;
    /** Метка шага follow-up в карточке: первое касание не подписываем. */
    followUpStep: (step: number) => string;
    created: (when: string) => string;
    pendingCount: (count: number) => string;
    /**
     * Подтверждение одобрения. Нейтральное «Одобрено», а не «отправлено»:
     * черновик демо-сида закрывается без доставки (`channel: 'demo'`), и
     * обещать отправку в тосте было бы неправдой.
     */
    approveSuccess: string;
    rejectSuccess: string;
    errorFallback: string;
    /**
     * «Battle Card» аутрич-черновика: кто получатель, почему пишем и что
     * копировать. Метки короткие — это надписи над значениями, а не текст.
     */
    battleCard: {
      issue: string;
      revenueLoss: string;
      /**
       * Чип «оценка» рядом с «Потеря выручки»: напоминает оператору, что
       * деньги в карточке — прогноз по категории, а не измерение клиники.
       */
      estimate: string;
      solution: string;
      loyaltyImpact: string;
      channel: string;
      draftLabel: string;
      copy: string;
      copyHint: string;
      copied: string;
      copyFailed: string;
      channels: Record<OutreachChannel, string>;
      /**
       * Скриншоты сайта проспекта. Подписи короткие: это ярлыки под превью, а не
       * инструкции. `missing` — вторая версия не снялась, `failed` — аудит
       * деградировал (сайт не открылся, модель недоступна, Storage молчит).
       */
      visual: {
        heading: string;
        desktop: string;
        mobile: string;
        missing: string;
        failed: string;
      };
    };
  };
  /**
   * «Уведомления»: курируемая лента событий (журнал аудита + отчёты агентов).
   *
   * Заголовок строки собирается здесь, а не на сервере: сервер отдаёт `action`
   * и разрешённый `subject`, клиент подставляет их в функции словаря — поэтому
   * RU и EN выходят вместе, а данные остаются языконезависимыми.
   */
  notifications: {
    heading: string;
    subtitle: string;
    refresh: string;
    loading: string;
    retry: string;
    empty: string;
    emptyHint: string;
    filterEmpty: string;
    filterEmptyHint: string;
    now: string;
    nowHint: string;
    nowLoading: string;
    nowEmpty: string;
    open: string;
    openFeed: string;
    filterAgent: string;
    filterType: string;
    allAgents: string;
    systemAgent: string;
    allTypes: string;
    /** `errors` — не вид, а фильтр по severity: «покажи только ошибки». */
    types: Record<Exclude<NotificationKind, 'error'> | 'errors', string>;
    severities: Record<NotificationSeverity, string>;
    unread: (count: number) => string;
    shown: (visible: number, total: number) => string;
    groups: { today: string; yesterday: string };
    sources: {
      fileMode: string;
      unavailable: (labels: string) => string;
    };
    titles: {
      taskRun: (name: string) => string;
      taskRunFailed: (name: string) => string;
      agentReport: (agent: string) => string;
      agentReportFailed: (agent: string) => string;
      feedbackNegative: (agent: string) => string;
      draftCreated: string;
      actionExecuted: string;
      actionFailed: string;
      actionRejected: string;
      orchestratorAwaiting: (goal: string) => string;
      orchestratorApproved: (goal: string) => string;
      orchestratorRejected: (goal: string) => string;
      hitlEscalation: (client: string) => string;
      hitlReply: string;
      hitlClosed: string;
      llmError: (provider: string) => string;
      llmFallback: (provider: string) => string;
      llmRecovered: (provider: string) => string;
      planActivated: string;
      tierSet: string;
      intelligenceSet: string;
      accountBlocked: (email: string) => string;
      accountUnblocked: (email: string) => string;
      leadUpdated: string;
      partnerPaid: string;
      promptbookRun: string;
      promptbookFileUpload: string;
      promptbookFileDelete: string;
      dunning: string;
      watchdogAlert: string;
      unknown: (action: string) => string;
    };
    fallbacks: {
      agent: string;
      task: string;
      client: string;
      provider: string;
      goal: string;
    };
  };
  /**
   * «Пайплайн» (Hunter): путь одного запуска от проспекта до очереди.
   *
   * Отдельная секция, а не часть `shell`: строки нужны одной панели
   * (`components/admin/pipeline-panel.tsx`) и меняются вместе с ней.
   *
   * `telemetryMissing` — не украшение, а часть контракта: токенов, стоимости и
   * длительности прогона в базе нет, и интерфейс обязан сказать это словами, а
   * не показать ноль.
   */
  pipeline: {
    heading: string;
    subtitle: string;
    refresh: string;
    loading: string;
    unavailable: string;
    errorFallback: string;
    empty: string;
    emptyHint: string;
    /** Четыре стадии: ключи совпадают с `PipelineStageId`. */
    stages: Record<PipelineStageId, { label: string; hint: string }>;
    countLabel: string;
    waitingLabel: string;
    medianLabel: string;
    /** Почему медианы нет: не хватает одной из двух меток времени. */
    medianMissing: string;
    samplesLabel: (count: number) => string;
    /** Единый прочерк для метрики, которой нет: «—». */
    noData: string;
    telemetryTitle: string;
    tokensLabel: string;
    costLabel: string;
    durationLabel: string;
    telemetryMissing: string;
    lastRunTitle: string;
    noRuns: string;
    runValue: string;
    runNoValue: string;
    runStatuses: Record<PipelineRunStatus, string>;
    inspectorTitle: string;
    inspectorHint: string;
    prospectColumns: {
      name: string;
      city: string;
      status: string;
      email: string;
      created: string;
      enriched: string;
      facts: string;
    };
    draftColumns: { company: string; status: string; created: string; llm: string };
    queueColumns: { company: string; status: string; created: string; wait: string };
    draftStatuses: Record<ActionStatus, string>;
    prospectStatuses: Record<ProspectStatus, string>;
    warningSampled: string;
    warningAgentMissing: string;
    units: Record<PipelineDurationUnit, string>;
    emptyRow: string;
  };
  /**
   * Вкладка «Лид-менеджер»: импорт CSV/TSV/JSON, правка и запуск Hunter по
   * отмеченным строкам. Статусы берутся из `pipeline.prospectStatuses`, чтобы
   * один и тот же статус не назывался по-разному на двух соседних экранах.
   */
  leadManager: {
    heading: string;
    subtitle: string;
    refresh: string;
    loading: string;
    empty: string;
    emptyHint: string;
    unavailable: string;
    errorFallback: string;
    uploadTitle: string;
    uploadHint: string;
    chooseFile: string;
    importButton: string;
    importing: string;
    noFile: string;
    fileSelected: (name: string) => string;
    limits: string;
    importSummary: (inserted: number, updated: number, skipped: number, total: number) => string;
    importErrors: (count: number) => string;
    importTruncated: string;
    importErrorLine: (line: number, message: string) => string;
    searchPlaceholder: string;
    searchEmpty: string;
    /** Прочерк для пустого поля в таблице. */
    noData: string;
    columns: { company: string; website: string; phone: string; status: string; actions: string };
    selectAll: string;
    deselectAll: string;
    selectRow: (company: string) => string;
    selectedCount: (count: number) => string;
    editTitle: string;
    editHint: string;
    save: string;
    saving: string;
    cancel: string;
    saved: string;
    deleted: string;
    edit: string;
    delete: string;
    deleteConfirm: (company: string) => string;
    fields: {
      companyName: string;
      campaign: string;
      city: string;
      category: string;
      website: string;
      phone: string;
      email: string;
      instagram: string;
      locale: string;
      status: string;
      notes: string;
    };
    locales: Record<ProspectLocale, string>;
    runHunter: string;
    running: string;
    runHint: string;
    runIneligible: (count: number) => string;
    runResult: (created: number, existing: number, skipped: number, failed: number) => string;
    runFailed: string;
    hunterMissing: string;
    runNotice: (targeted: number) => string;
  };
  /** Заглушка AdminGate. */
  gate: {
    checking: string;
  };
  /** Форма входа /admin/login. */
  login: {
    title: string;
    intro: string;
    loginLabel: string;
    passwordLabel: string;
    showPassword: string;
    hidePassword: string;
    requiredError: string;
    failedDefault: string;
    submit: string;
    submitting: string;
    unavailableBefore: string;
    unavailableCode: string;
    unavailableAfter: string;
    notStaff: string;
    clientCabinetLink: string;
  };
  /** Вкладка «Обзор»: сигналы и KPI. */
  overview: {
    heading: string;
    updated: (time: string) => string;
    fileNoticeBefore: string;
    fileNoticeCode: string;
    fileNoticeAfter: string;
    allCalm: string;
    newRegistrations: { title: string; hint: string; empty: string };
    limitAccounts: { title: string; hint: string; empty: string };
    waitingManager: { title: string; hint: string; empty: string };
    widgetDisabled: { title: string; hint: string; empty: string };
    moreInClients: (count: number) => string;
    clinicNotSet: string;
    visitorWaiting: string;
    plansLine: (names: string) => string;
    allClients: string;
    updating: string;
    /** Баннер CRO: статус выручки и одно точное действие. */
    cro: {
      title: string;
      status: Record<'red' | 'yellow' | 'green', string>;
      nextAction: string;
      blockers: string;
      open: string;
      sourceAgent: (time: string) => string;
      sourceRules: string;
      dataGaps: string;
      moneyAtRisk: (amount: string) => string;
      loading: string;
      error: string;
    };
    /** Баннер Watchdog: три технические проверки и их статус. */
    watchdog: {
      title: string;
      status: Record<'ok' | 'warn' | 'red', string>;
      checkedAt: (time: string) => string;
      open: string;
      allClear: string;
      loading: string;
      error: string;
      dataGaps: string;
      /** Подписи проверок; id приходят из lib/admin/watchdog.ts. */
      checks: Record<
        | 'overdue-tasks'
        | 'stale-queue'
        | 'critical-errors'
        | 'llm-providers'
        | 'agent-downtime',
        string
      >;
      /** Блок «Провайдеры LLM» в строке «Сейчас». */
      providersTitle: string;
      providerStates: Record<
        'ok' | 'degraded' | 'down' | 'unknown' | 'unconfigured',
        string
      >;
      /** Подпись строки простоя агентов. */
      downtime: string;
    };
  };
  /** Верхний ряд KPI (общий для обзора и аналитики). */
  kpi: {
    mrr: string;
    paidClients: string;
    paidGoal: string;
    leads30: string;
    dialogs30: string;
    toPrevMonth: (amount: string) => string;
    toPrev30: string;
    freeToPaid: (percent: string) => string;
    /** Подпись под «Лидами за 30 дней»: сколько демо/тестовых заявок вычтено. */
    excludedDemoLeads: (count: number) => string;
  };
  /**
   * «Пульс продукта»: детерминированная оценка здоровья и правила рекомендаций.
   *
   * Тексты действий живут в `lib/admin/pulse-actions.ts` (Phase 1 — RU, без
   * LLM); здесь только подписи интерфейса и шкал, чтобы переключение RU/EN не
   * ломало каркас.
   */
  pulse: {
    heading: string;
    updated: (time: string) => string;
    refresh: string;
    healthTitle: string;
    scoreSuffix: string;
    bands: Record<HealthBand, string>;
    components: Record<HealthComponentId, string>;
    /** Три группы итоговой оценки. */
    groups: Record<HealthGroupId, string>;
    /** Подписи сработавших caps; аргумент — потолок. */
    caps: Record<HealthCapId, (limit: number) => string>;
    evidence: {
      b2b: (mrr: string, target: string) => string;
      b2a: (revenue: string, target: string, settle: string) => string;
    };
    howCalculated: string;
    formula: string;
    weightLine: (label: string, weight: number, score: number) => string;
    targets: string;
    operationsEvidence: (waiting: number, errors: number, warnings: number) => string;
    insufficientData: string;
    lowConfidence: string;
    lowConfidenceWithWarnings: (count: number) => string;
    metrics: {
      billableClients: string;
      activeConversion: string;
      activeConversionHint: (percent: string) => string;
      activeConversionCount: (paid: number, total: number) => string;
      expired: (count: number) => string;
      expiring: (count: number) => string;
    };
    actions: {
      heading: string;
      why: string;
      impact: string;
      success: string;
      effort: string;
      confidence: string;
      open: string;
      effortLabels: Record<PulseEffort, string>;
      confidenceLabels: Record<PulseConfidence, string>;
      rulesNote: string;
      ruOnlyNote: string;
    };
  };
  /** Ops-панель «Наблюдаемости»: LLM, ошибки API и warnings. */
  opsPanel: {
    heading: string;
    subtitle: string;
    refresh: string;
    noWarnings: string;
    loadError: string;
  };
  /** Общие элементы метрик: дельта, пик на графике. */
  metricsUi: {    noBase: string;
    deltaUp: (percent: string) => string;
    deltaDown: (percent: string) => string;
    peak: (value: string) => string;
    vsPrev: string;
  };
  /**
   * B2A-виджет: агентские платежи через x402 (`x402_payments`, миграция 126).
   *
   * Показывается на «Обзоре» и во вкладке «Аналитика» (переключатель
   * «Все / Люди / Агенты»). Пустая таблица — честное «Нет данных», а не нули:
   * ноль выручки и ноль попыток значат разное.
   */
  b2aWidget: {
    heading: string;
    subtitle: string;
    revenue24h: string;
    calls24h: string;
    settleRate24h: string;
    payers30d: string;
    revenue30d: string;
    failed24h: string;
    repeat: (count: number) => string;
    concentration: (pct: string) => string;
    lastPayment: (amount: string, at: string) => string;
    noPayments: string;
    noPaymentsHint: string;
    /** Прямая формулировка для пустой таблицы (Sprint 0): «Нет данных». */
    noData: string;
    unavailable: string;
    unavailableHint: string;
    truncated: string;
    settleHint: (success: number, failed: number) => string;
    openPayments: string;
    /** Строка инфраструктуры: uptime, Bazaar, 402→settle, ошибки фасилитатора. */
    uptime: string;
    bazaar: string;
    challengeRate: string;
    facilitatorErrors: string;
    noProbes: string;
    latencyP95: string;
    audienceLabel: string;
    audienceAll: string;
    audienceB2b: string;
    audienceB2a: string;
  };

  /** Вкладка «Аналитика». */
  analytics: {
    heading: string;
    subtitle: string;
    /** Подзаголовок в режиме «Агенты»: только B2A, без B2B-лексики. */
    subtitleB2a: string;
    storageSupabase: string;
    storageFile: string;
    emptyTitle: string;
    emptyText: string;
    updating: string;
    conversionFreeToPaid: (percent: string) => string;
    registrationsTitle: string;
    registrationsSubtitle: string;
    registrationsSparkline: string;
    registrationsDelta: string;
    dialogsSparkline: string;
    funnelTitle: string;
    funnelSubtitle: string;
    funnelStart: string;
    funnelNoLoss: string;
    funnelToStep: (label: string) => string;
    widgetTitle: string;
    widgetSubtitle: string;
    noData: string;
    widgetTableNoteBefore: string;
    widgetTableNoteCode: string;
    widgetTableNoteAfter: string;
    widgetOpens: string;
    widgetMessages: string;
    widgetForms: string;
    widgetBookings: string;
    widgetBookingsTotal: string;
    widgetPercentNoteBefore: string;
    widgetPercentNoteCode: string;
    widgetPercentNoteAfter: string;
    openToBooking: string;
    formToBooking: string;
    /** B2A: график успешных/неуспешных попыток x402 по дням. */
    b2aDailyTitle: string;
    b2aDailySubtitle: string;
    b2aSuccess: string;
    b2aFailed: string;
    b2aEmpty: string;
    b2aRangeAria: string;
    b2aRange7: string;
    b2aRange30: string;
    b2aRange90: string;
    llmTitle: string;
    llmSubtitle: string;
    llmRequests: string;
    llmTokens: string;
    llmFallbacks: string;
    llmErrors: string;
    promptCompletion: string;
    hitl30: string;
    waitingNow: string;
    parserTitle: string;
    parserSubtitle: string;
    parserSites: string;
    parserWidgets: string;
    parserScans: string;
    parserByWidget: string;
    parserRecent: string;
    errorsTitle: string;
    errorsSubtitle: string;
    errorsNone: string;
    thTime: string;
    thSource: string;
    thError: string;
    warningsTitle: string;
    snapshot: (date: string, days: number) => string;
    dataSupabase: string;
    dataFiles: string;
    /** Трафик сайта — собственный счётчик (миграция 059). */
    siteViewsTitle: string;
    siteViewsSubtitle: string;
    siteViewsSparkline: string;
    siteViewsDeltaLabel: string;
    siteViewsEmpty: string;
    siteDeviceMobile: string;
    siteDeviceDesktop: string;
    siteDeviceTablet: string;
    siteSourcesTitle: string;
    siteSourcesSubtitle: string;
    siteSourcesEmpty: string;
    siteSourcesRest: (count: string, views: string) => string;
    sitePathsTitle: string;
    sitePathsSubtitle: string;
    sitePathsEmpty: string;
    /** Подпись источника по метке из БД (`direct`, `google`, …). */
    siteSourceName: (id: string) => string;
    siteTableNoteBefore: string;
    siteTableNoteCode: string;
    siteTableNoteAfter: string;
    /**
     * Три глубоких графика внизу вкладки: деньги по агентам, спрос по нишам,
     * маржа AI. Все ключи с префиксом `deep`, чтобы блок не смешивался с
     * верхними метриками.
     */
    deepEyebrow: string;
    deepHeading: string;
    deepSubtitle: (days: number) => string;
    deepLegacyNote: string;
    deepRevenueTitle: string;
    deepRevenueSubtitle: string;
    deepRevenueModeRevenue: string;
    deepRevenueModeRuns: string;
    deepRevenueEmpty: string;
    deepRevenueEmptyHint: string;
    deepRevenueOnlySubscription: string;
    deepRevenueSubscription: string;
    deepRevenueNoSubscription: string;
    deepRevenueRestRevenue: (count: string, money: string) => string;
    deepRevenueRestRuns: (count: string, runs: string) => string;
    deepRevenueRunsDetail: (runs: string, success: string) => string;
    deepRevenueLeader: string;
    deepRevenueUnavailable: string;
    deepRevenueAria: (summary: string) => string;
    deepDemandTitle: string;
    deepDemandSubtitle: string;
    deepNiche: Record<NicheId, string>;
    deepDemandScans: (count: string) => string;
    deepDemandScansShort: string;
    deepDemandSites: (count: string) => string;
    deepDemandRest: (count: string) => string;
    deepDemandSparse: (count: string) => string;
    deepDemandEmpty: string;
    deepDemandEmptyHint: string;
    deepDemandUnavailable: string;
    deepDemandHeuristic: (version: number) => string;
    deepDemandAria: (summary: string) => string;
    deepMarginTitle: string;
    deepMarginSubtitle: string;
    deepMarginRevenue: string;
    deepMarginCost: string;
    deepMarginValue: string;
    deepMarginPositive: (percent: string) => string;
    deepMarginNegative: (percent: string) => string;
    deepMarginCoverage: (priced: string, total: string) => string;
    deepMarginCoverageWarn: (missing: string) => string;
    deepMarginEmpty: string;
    deepMarginNoRevenue: (money: string) => string;
    deepMarginWhere: string;
    deepMarginNone: string;
    deepMarginUnattributed: (money: string) => string;
    deepMarginAria: (summary: string) => string;
    deepMarginUnavailable: string;
  };
  /** Вкладка «Клиенты». */
  clients: {
    heading: string;
    subtitleBefore: string;
    subtitleCode: string;
    subtitleAfter: string;
    accountCount: (count: number) => string;
    searchLabel: string;
    searchPlaceholder: string;
    statusFilterAria: string;
    filters: Record<AdminStatusKey | 'all', string>;
    shownOf: (visible: number, total: number) => string;
    emptyTitle: string;
    emptyText: string;
    notFoundTitle: string;
    notFoundText: string;
    resetFilters: string;
    tableCaption: string;
    /** Первая колонка: компания + email одним блоком. */
    thClient: string;
    thPlan: string;
    /** Уровень агента (Standard / Mindful / Super Smart) — отдельная колонка. */
    thLevel: string;
    /** «Оплачено до» в короткой форме. */
    thPaid: string;
    thDialogs: string;
    thStatus: string;
    thActions: string;
    /** Подпись бейджа под датой, когда подписка истекает на этой неделе. */
    expiringSoon: string;
    /** aria-label и title иконки «активировать тариф». */
    actionPlan: string;
    /** aria-label и title иконки «открыть карточку клиента». */
    actionCard: string;
    since: (date: string) => string;
    clinic: string;
    domain: string;
    unlimited: string;
    activated: (plan: string, email: string) => string;
    activatedTelegram: (plan: string, email: string, error: string) => string;
    telegramUnknown: string;
    updating: string;
  };
  /** Модалка «Активировать тариф». */
  activatePlan: {
    trigger: string;
    title: string;
    subtitle: (name: string, plan: string) => string;
    closeAria: string;
    planLabel: string;
    planOption: (label: string, amount: number) => string;
    amountLabel: string;
    /** Партнёрский продукт: по нему выбирается ставка 20/15/10 (lib/partners/products.ts). */
    productLabel: string;
    productNone: string;
    productOption: (label: string, rate: number) => string;
    dateLabel: string;
    methodLabel: string;
    noteLabel: string;
    noteOptional: string;
    notePlaceholder: string;
    hint: string;
    amountError: string;
    dateError: string;
    submitError: string;
    submitting: string;
    submit: string;
  };
  /** Вкладка «Лиды (Парсер)». */
  leadParser: {
    statuses: Record<'success' | 'empty' | 'error', string>;
    summary: (total: number, found: number, errors: number) => string;
    checked: string;
    withWidget: string;
    withoutWidget: string;
    errors: string;
    formTitle: string;
    formSubtitle: string;
    urlsAria: string;
    hint: string;
    insertExample: string;
    invalidUrls: (preview: string, hasMore: boolean) => string;
    emptyError: string;
    limitError: (max: number) => string;
    checking: (elapsed: string) => string;
    start: string;
    signatures: string;
    results: string;
    inProgress: string;
    siteCount: (count: number) => string;
    clear: string;
    apiUnavailable: (status: number) => string;
    apiError: (status: number) => string;
    cancelled: string;
    failed: string;
    notSaved: (reason: string) => string;
    saveError: string;
    saved: (count: number) => string;
    emptyTitle: string;
    emptyText: string;
    tableCaption: string;
    thUrl: string;
    thWidget: string;
    thStatus: string;
    widget: string;
    underOneSecond: string;
    seconds: (value: string) => string;
  };
  /**
   * Вкладка «Датасеты» (миграция 129): микро-датасеты «AEO Readiness Index».
   * Тексты вынесены в `lib/admin-i18n-datasets.ts`.
   */
  datasets: AdminDatasetsMessages;
  /** Вкладка «Пиплайны»: визуальный конструктор Execution Graph. */
  pipelines: AdminPipelinesMessages;
  /** Вкладка «AgentOps» (Phase 1): дашборд B2A — трафик, identity, отказы, деньги. */
  agentops: AdminAgentOpsMessages;
  /**
   * Вкладка «Конкуренты» (миграция 114): продуктовая разведка.
   *
   * Тексты самого отчёта генерирует модель — здесь только хром: статусы,
   * категории, кнопки и подписи полей.
   */
  competitors: {
    heading: string;
    subtitle: string;
    add: string;
    addTitle: string;
    addDescription: string;
    urlLabel: string;
    urlPlaceholder: string;
    urlHint: string;
    nameLabel: string;
    namePlaceholder: string;
    segmentLabel: string;
    segmentPlaceholder: string;
    tagsLabel: string;
    tagsPlaceholder: string;
    notesLabel: string;
    notesPlaceholder: string;
    submit: string;
    cancel: string;
    launchFailed: string;
    duplicate: string;
    limit: string;
    loading: string;
    error: string;
    retry: string;
    empty: string;
    emptyHint: string;
    emptyFiltered: string;
    searchLabel: string;
    searchPlaceholder: string;
    filters: { all: string; active: string; running: string; archived: string };
    statuses: {
      idle: string;
      running: string;
      done: string;
      failed: string;
      paused: string;
      archived: string;
    };
    score: string;
    ideas: string;
    lastRun: string;
    neverRun: string;
    open: string;
    run: string;
    runAgain: string;
    running: string;
    analyzing: string;
    edit: string;
    save: string;
    saved: string;
    archive: string;
    restore: string;
    delete: string;
    deleteConfirm: string;
    deleteCancel: string;
    progress: {
      title: string;
      phases: Record<'fetch' | 'pages' | 'analyze' | 'build', string>;
      label: (phase: string, done: number, total: number) => string;
      autoRefresh: string;
    };
    report: {
      back: string;
      aeo: string;
      analyzed: string;
      summary: string;
      audience: string;
      theirEdge: string;
      ourAngle: string;
      takeaways: string;
      categories: Record<'feature' | 'content' | 'seo' | 'pricing' | 'ux' | 'gtm', string>;
      all: string;
      what: string;
      why: string;
      how: string;
      source: string;
      copy: string;
      copied: string;
      copyAll: string;
      doNotCopy: string;
      limitations: string;
      tech: string;
      generatedBy: string;
      tokens: (count: number) => string;
      cost: (usd: string) => string;
      disclaimer: string;
      failedTitle: string;
      failedHint: string;
      notReady: string;
      quality: (kept: number, proposed: number) => string;
      languageNote: string;
    };
  };
  /** Вкладка «Агенты» (Agent Command Center). */
  agents: {
    heading: string;
    subtitle: string;
    neverRun: string;
    loading: string;
    empty: string;
    running: string;
    idle: string;
    tasks: string;
    runs: string;
    success: string;
    lastRun: (date: string) => string;
    lastRunLabel: string;
    noRuns: string;
    taskFallback: string;
    runButton: string;
    runStarting: string;
    /** Чип роли-заглушки на карточке: запуска ещё нет. */
    stubBadge: string;
    /** Причина, почему «Запустить» выключена у роли-заглушки. */
    stubRunHint: string;
    value: string;
    reports: (count: number) => string;
    /** Сводка запуска аутрич-пакета (карточка Outreach Agent). */
    outreach: {
      notice: (created: number, skipped: number, failed: number) => string;
      /** Сводка запуска следующего шага: он не создаёт первое касание. */
      followUpNotice: (created: number, awaiting: number, notDue: number, completed: number) => string;
      followUpButton: string;
      followUpHint: string;
      openQueue: string;
    };
    /** Страница Outreach Copywriter — генератор холодных писем для проспектов. */
    outreachCopywriter: {
      title: string;
      description: string;
    };
    /** Форма генерации письма: подписи полей и кнопки. */
    generateEmail: {
      urlLabel: string;
      urlPlaceholder: string;
      targetNameLabel: string;
      targetNamePlaceholder: string;
      languageLabel: string;
      generate: string;
      success: string;
    };
    resultTitle: string;
    resultSubtitle: string;
    resultValue: string;
    resultEmpty: string;
    /** Кнопка печати отчёта: window.print() + печатные стили отчёта. */
    downloadPdf: string;
    /**
     * AEO-Агент: форма запуска, строка последнего аудита и страница отчёта.
     *
     * Отдельный блок, а не поля `agents.*`: у роли своя форма (сайт и
     * конкуренты) и свой жизненный цикл прогона `pending → running → completed|failed`.
     * Карточка при этом живёт на общей метрике «Ценность» и словаре статусов
     * `agents.running` / `agents.idle`.
     */
    aeo: {
      title: string;
      description: string;
      openReport: string;
      scanning: string;
      scanning24: string;
      /** Пока идёт фаза `build`: сканирование закончилось, отчёт собирается. */
      building: string;
      scanningPhase: (phase: string, done: number, total: number) => string;
      phases: Record<'site' | 'competitors' | 'probes' | 'build', string>;
      runTitle: string;
      urlLabel: string;
      urlPlaceholder: string;
      competitorsLabel: string;
      competitorsPlaceholder: string;
      clientLabel: string;
      clientPlaceholder: string;
      /** Lookup по оплаченному заказу: админ не копирует account_id руками. */
      orderIdLabel: string;
      orderIdPlaceholder: string;
      orderIdHint: string;
      orderIdResolving: string;
      orderIdLookupRequired: string;
      orderIdNotFound: string;
      orderIdNotAeo: string;
      orderIdNotPaid: string;
      orderIdNoAccount: string;
      orderIdNoEmail: string;
      orderIdNoSite: string;
      orderIdStatus: (status: string) => string;
      orderIdSiteLocked: string;
      submit: string;
      cancel: string;
      launchFailed: string;
      pageTitle: string;
      back: string;
      statusDone: string;
      statusFailed: string;
      /** Клиентская предвалидация сайта: быстрее, чем ждать 400 от сервера. */
      urlInvalid: string;
      urlPrivate: string;
      urlHttps: string;
      /** Подсказка и причины, по которым чип конкурента блокирует запуск. */
      competitorsHint: string;
      competitorsInvalid: string;
      competitorsPrivate: string;
      competitorsOwnSite: string;
      competitorsDuplicate: string;
      competitorsLimit: string;
      competitorsRemove: (value: string) => string;
      /** Редизайн отчёта: шапка, графики, пустые состояния, план. */
      scoreLabel: string;
      trendLabel: string;
      capNote: (cap: number) => string;
      leader: string;
      competitorMissing: string;
      competitorsCount: (used: number, total: number) => string;
      addCompetitors: string;
      moneyTitle: string;
      moneyModel: string;
      perMonth: string;
      targetPrefix: string;
      targetBenchmark: string;
      targetCompetitor: string;
      targetAbsolute: string;
      moneyUnavailableTitle: string;
      moneyUnavailableBenchmark: string;
      moneyUnavailableCompetitors: string;
      moneyUnavailableHint: string;
      assumptionsSummary: string;
      planDone: string;
      pointsGain: (points: number) => string;
      efforts: Record<'fast' | 'medium' | 'slow', string>;
    };
    /**
     * «Паспорт агента» — модалка-дашборд: обзор, стек и история запусков.
     *
     * Ключи сгруппированы по вкладкам, а не по экрану: подпись живёт там, где
     * её читают, и при правке одной вкладки не приходится листать весь словарь.
     * `tools` — карта id инструмента из `lib/agents/tech-stack.ts`; id, которого
     * нет в словаре, — ошибка TypeScript, а не пустая строка на экране.
     */
    passport: {
      /** aria-label иконки-кнопки ⓘ на карточке агента. */
      open: string;
      title: string;
      subtitle: string;
      roleLabel: string;
      /** Роль в системе: исполнитель или планировщик. */
      roleNames: Record<'worker' | 'orchestrator', string>;
      whatItDoes: string;
      frequencyLabel: string;
      priorityLabel: string;
      categoryLabel: string;
      runButton: string;
      runStarting: string;
      tabs: {
        /** aria-label списка вкладок: скринридеру нужнее смысл, чем три слова. */
        label: string;
        overview: string;
        stack: string;
        history: string;
      };
      overview: {
        reports: string;
        /** Пояснение к числу отчётов: это не запуски, а созданные документы. */
        reportsHint: string;
        lastRun: string;
        success: string;
        /** «4 из 5»: процент без знаменателя админ проверить не может. */
        successHint: (ok: number, total: number) => string;
        tasks: string;
        schedule: string;
        runHint: string;
      };
      stack: {
        modelLabel: string;
        modelText: string;
        modelVision: string;
        chainHint: string;
        toolsLabel: string;
        noTools: string;
        memoryLabel: string;
        memoryText: string;
        approvalLabel: string;
        approvalText: string;
        stubTitle: string;
        stubText: string;
        tools: Record<StackToolId, { label: string; detail: string }>;
      };
      history: {
        heading: string;
        refresh: string;
        loading: string;
        empty: string;
        emptyHint: string;
        error: string;
        retry: string;
        /** aria-label строки: действие плюс дата, иначе строки неразличимы. */
        open: string;
        value: string;
      };
    };
    /** Бриф «Разведчика выручки»: отрасль/город перед запуском. */
    revenueScout: {
      title: string;
      subtitle: string;
      industryLabel: string;
      industryPlaceholder: string;
      cityLabel: string;
      cityPlaceholder: string;
      icpLabel: string;
      icpHint: string;
      noteLabel: string;
      notePlaceholder: string;
      warning: string;
      submit: string;
      cancel: string;
      invalid: string;
      icpInvalid: string;
      defaultIndustry: string;
      defaultCity: string;
    };
    /**
     * Бриф «Ведущего разработчика»: запрос фичи и ограничения перед запуском.
     *
     * `presets` — подсказки-чипы: они заполняют запрос, только пока админ не
     * написал свой текст. `presetAria` озвучивает действие, а не пример:
     * скринридер должен слышать «подставить пример», а не голое название.
     */
    leadDeveloper: {
      title: string;
      subtitle: string;
      requestLabel: string;
      requestPlaceholder: string;
      requestHint: string;
      constraintsLabel: string;
      constraintsPlaceholder: string;
      constraintsHint: string;
      contextHint: string;
      warning: string;
      presets: Record<'marketplace' | 'billing' | 'census', string>;
      presetAria: (name: string) => string;
      submit: string;
      cancel: string;
      invalid: string;
    };
    /**
     * Бриф «Prompt Architect»: сырая идея владельца и ограничения перед запуском.
     *
     * Роль превращает идею в двухфазный промпт для DSH (Phase 1 — разведка,
     * Phase 2 — исполнение с финальным `git push origin main`), поэтому вход —
     * свободная формулировка цели, а не структурированный запрос на фичу.
     *
     * `presets` — подсказки-чипы: они заполняют идею, только пока админ не
     * написал свой текст. `presetAria` озвучивает действие, а не пример:
     * скринридер должен слышать «подставить пример», а не голое название.
     */
    promptArchitect: {
      title: string;
      subtitle: string;
      ideaLabel: string;
      ideaPlaceholder: string;
      ideaHint: string;
      constraintsLabel: string;
      constraintsPlaceholder: string;
      constraintsHint: string;
      contextHint: string;
      warning: string;
      presets: Record<'marketplace' | 'billing' | 'onboarding', string>;
      presetAria: (name: string) => string;
      submit: string;
      cancel: string;
      invalid: string;
    };
    /**
     * Бриф AX-дизайнера: адрес системы и режим запуска.
     *
     * `mode` — не украшение: contract/acceptance читают внешний сайт, а
     * orchestration — карту репозитория. Форма поэтому меняет подпись поля
     * (`target`) и показывает задачу агента только для приёмки.
     */
    axDesigner: {
      title: string;
      subtitle: string;
      warning: string;
      targetLabel: string;
      targetPlaceholder: string;
      targetHint: string;
      modeLabel: string;
      modes: Record<'contract' | 'acceptance' | 'orchestration', { label: string; hint: string }>;
      taskLabel: string;
      taskPlaceholder: string;
      taskHint: string;
      constraintsLabel: string;
      constraintsPlaceholder: string;
      constraintsHint: string;
      submit: string;
      cancel: string;
      invalidTarget: string;
      invalidTask: string;
    };
    /**
     * Бриф «Краулера базы»: поисковый запрос и лимит карточек.
     *
     * `limitHint` объясняет потолок 20 не как каприз, а как следствие времени:
     * одна карточка Maps — 7–12 с, и 20 штук уже упираются в дедлайн запуска.
     */
    crawler: {
      title: string;
      subtitle: string;
      queryLabel: string;
      queryPlaceholder: string;
      limitLabel: string;
      limitHint: string;
      warning: string;
      submit: string;
      cancel: string;
      invalidQuery: string;
      invalidLimit: string;
      defaultQuery: string;
    };
    /**
     * Pre-Flight: единый экран контекста перед запуском.
     *
     * Копия новых ролей (outreach, финансовый аналитик) живёт здесь; уже
     * существующие роли переиспользуют свои блоки (`revenueScout`,
     * `leadDeveloper`, …), чтобы формулировки не дублировались.
     */
    preflight: {
      eyebrow: string;
      required: string;
      optional: string;
      remaining: (labels: string[]) => string;
      ready: string;
      outcomesTitle: string;
      previewTitle: string;
      previewHint: string;
      requiredError: string;
      minError: (min: number) => string;
      maxError: (max: number) => string;
      numberError: (min: number, max: number) => string;
      urlError: string;
      itemsError: (max: number) => string;
      submit: string;
      cancel: string;
      financial: {
        title: string;
        subtitle: string;
        warning: string;
        outcomes: [string, string, string];
        businessLabel: string;
        businessPlaceholder: string;
        businessHint: string;
        numbersLabel: string;
        numbersPlaceholder: string;
        numbersHint: string;
        currencyLabel: string;
        horizonLabel: string;
        horizonHint: string;
        noteLabel: string;
        notePlaceholder: string;
      };
      outreach: {
        title: string;
        subtitle: string;
        warning: string;
        outcomes: [string, string, string];
        urlLabel: string;
        urlPlaceholder: string;
        urlHint: string;
        companyLabel: string;
        companyPlaceholder: string;
        companyHint: string;
        competitorLabel: string;
        competitorPlaceholder: string;
        competitorHint: string;
        languageLabel: string;
        audienceLabel: string;
        audiencePlaceholder: string;
        audienceHint: string;
        noteLabel: string;
        notePlaceholder: string;
      };
      generic: {
        title: string;
        subtitle: string;
        noteLabel: string;
        notePlaceholder: string;
      };
    };
    /**
     * Прогресс запуска агента: модалка со стадиями, пока модель отвечает.
     *
     * Стадии идут по часам на клиенте: сервер отвечает одним JSON в конце и
     * промежуточного состояния не отдаёт. «Done» ставит только реальный ответ,
     * поэтому полоса никогда не доходит до 100% сама.
     */
    runProgress: {
      title: string;
      subtitle: string;
      /** Пять стадий по порядку: пре-флайт → сбор → LLM → черновик → готово. */
      stages: [string, string, string, string, string];
      /** «Этап 2 из 5» — номер текущего этапа, а не число завершённых. */
      stepCounter: (current: number, total: number) => string;
      /** aria-valuetext полосы: какая стадия идёт сейчас. */
      progressAria: (stage: string) => string;
      /** Подпись под полосой, пока ответа нет. */
      waiting: string;
      /** aria-label кнопки «скрыть»: запуск при этом не останавливается. */
      hide: string;
    };
    /** Обратная связь по отчёту: thumbs up/down и причина отказа. */
    feedback: {
      label: string;
      helpful: string;
      notHelpful: string;
      prompt: string;
      placeholder: string;
      submit: string;
      sending: string;
      saved: string;
      savedLesson: string;
      error: string;
    };
    priorityNames: Record<'critical' | 'routine' | 'on-demand', string>;
    /** Категория агента (миграция 041): студия или бизнес клиента. */
    categoryNames: Record<'internal' | 'client', string>;
    categoryLabel: string;
    frequencyLabel: string;
    filterLabel: string;
    filterAll: string;
    filterEmpty: string;
    /** Поиск по каталогу агентов: имя, слаг и описание. */
    searchLabel: string;
    searchPlaceholder: string;
    clearSearch: string;
    /**
     * Панель фильтров: одна кнопка вместо ряда таблеток. Фильтры живут в
     * немодальном поповере и применяются сразу; теги рядом с кнопкой показывают
     * выбор, чтобы он не терялся за закрытой панелью.
     */
    filters: {
      label: string;
      dialogLabel: string;
      reset: string;
      /** aria-label кнопки, когда выбраны параметры: «Фильтры. Выбрано: 3». */
      activeCount: (count: number) => string;
      /** aria-live после применения фильтров: сколько агентов осталось. */
      resultCount: (count: number) => string;
      /** Заголовки групп внутри панели. */
      groups: {
        status: string;
        category: string;
        trigger: string;
        priority: string;
      };
      /** Жизненный цикл и занятость: активен, в разработке, свободен, занят. */
      statusNames: Record<'active' | 'development' | 'free' | 'busy', string>;
      /** Триггер запуска: ежедневно или по потребности. */
      triggerNames: Record<'daily' | 'as-needed', string>;
      /** aria-label крестика на теге выбранного фильтра. */
      removeFilter: (label: string) => string;
    };
    /** Переключатель визуализации: сетка карточек или граф связей. */
    viewModes: {
      label: string;
      grid: string;
      network: string;
    };
    /** Граф «Agent Network»: оркестратор в центре, worker-агенты по кольцу. */
    network: {
      /** Название поля в шапке графа. */
      label: string;
      /** Сколько worker-агентов на кольце (с учётом фильтра приоритета). */
      agentsCount: (count: number) => string;
      /** Роль центрального узла. */
      orchestrator: string;
      /** Имя центра, если в базе нет агента-планировщика. */
      orchestratorFallback: string;
      /** Подпись кнопки-узла: «Запустить агента X». */
      runNode: (name: string) => string;
      /** Подсказка в легенде: клик по узлу запускает агента. */
      runHint: string;
      /** Пустое кольцо: при выбранном приоритете worker-агентов нет. */
      emptyRing: string;
      /** Короткая подпись времени запуска в карточке узла. */
      lastRunShort: string;
      /** Значение «ещё не запускался» в карточке узла. */
      never: string;
      /** Подсказка под графом, пока не наведён ни один узел. */
      descriptionHint: string;
      /** Подписи семи отделов и fallback «Прочее». */
      departments: {
        strategy: string;
        growth: string;
        content: string;
        sales: string;
        engineering: string;
        security: string;
        finance: string;
        other: string;
      };
      /** Сколько агентов в отделе после фильтров. */
      departmentCount: (count: number) => string;
      /** Сколько critical-агентов в отделе. */
      criticalCount: (count: number) => string;
      /** Сколько агентов отдела работает прямо сейчас. */
      runningCount: (count: number) => string;
      /** У скольких агентов последний запуск завершился ошибкой. */
      failedCount: (count: number) => string;
      /** Сколько агентов отдела ещё не запускались. */
      noRunsCount: (count: number) => string;
      /** Кнопка приближения. */
      zoomIn: string;
      /** Кнопка отдаления. */
      zoomOut: string;
      /** Кнопка «вписать граф в экран». */
      fit: string;
      /** Индикатор масштаба. */
      zoomLevel: (percent: number) => string;
      /** Подпись кнопки фокуса на отделе. */
      focusDepartment: (name: string) => string;
      /** Свернуть ветку отдела. */
      collapse: string;
      /** Развернуть ветку отдела. */
      expand: string;
      /** Подсказка про колесо и перетаскивание. */
      panHint: string;
      /** Пустой отдел после фильтров. */
      emptyDepartment: string;
    };
    /** Meta-Orchestrator: цель, план, прогноз и HITL-гейт. */
    orchestrator: {
      heading: string;
      subtitle: string;
      placeholder: string;
      submit: string;
      planning: string;
      planTitle: string;
      /** Крупный заголовок HITL-гейта: «ПРЕДЛОЖЕННЫЙ ПЛАН». */
      proposedPlan: string;
      forecastTitle: string;
      stepsTitle: string;
      impactLabel: string;
      impactNames: Record<'low' | 'medium' | 'high', string>;
      liftLabel: string;
      costLabel: string;
      costTokens: (count: string) => string;
      costTime: (minutes: number) => string;
      costUsd: (usd: number) => string;
      risksLabel: string;
      noRisks: string;
      basisLabel: string;
      approve: string;
      reject: string;
      approving: string;
      awaiting: string;
      executed: string;
      resultsTitle: string;
      noResults: string;
      rejected: string;
      done: string;
      errorFallback: string;
      agentFallback: string;
      /** Экран асинхронного исполнения после одобрения. */
      executionTitle: string;
      executionSubtitle: string;
      /** «Выполняем: шаг 2 из 7» — номер текущего, а не завершённого шага. */
      executingStep: (step: number, total: number) => string;
      executionDone: string;
      executionFailed: string;
      executionHint: string;
      /** Состояния карточки агента в очереди исполнения. */
      statusPending: string;
      statusRunning: string;
      statusCompleted: string;
      statusFailed: string;
      openReport: (agent: string) => string;
      /** Ошибка polling-запроса: исполнение на сервере при этом не остановлено. */
      pollError: string;
    };
    /** Подвкладки внутри «Агентов»: карточки, журнал аудита и лид-менеджер. */
    subTabs: {
      agents: string;
      audit: string;
      leads: string;
    };
    /** Журнал аудита: каждая строка = запись `agent_runs`. */
    audit: {
      heading: string;
      subtitle: string;
      loading: string;
      empty: string;
      refresh: string;
      timestamp: string;
      agent: string;
      action: string;
      status: string;
      /** Действие, выведенное из статуса и ценности прогона. */
      actions: Record<
        'generated_report' | 'completed_run' | 'failed_run' | 'timed_out' | 'running',
        string
      >;
      statuses: Record<'success' | 'failed' | 'running' | 'timeout', string>;
      seedButton: string;
      seeding: string;
      seedHint: string;
      seeded: (agentRuns: number, leads: number) => string;
      seedFailed: string;
      seedDisabled: string;
    };
  };
  /** Вкладка «Задачи». */
  tasks: {
    typeNames: Record<
      | 'content-draft'
      | 'seo-audit'
      | 'link-check'
      | 'competitor-research'
      | 'education-sync'
      | 'manual',
      string
    >;
    scheduleNames: Record<'manual' | 'nightly' | 'weekly', string>;
    runStatuses: Record<'queued' | 'running' | 'success' | 'failed' | 'timeout', string>;
    triggers: Record<'manual' | 'schedule', string>;
    heading: string;
    subtitle: string;
    newTask: string;
    formName: string;
    namePlaceholder: string;
    agent: string;
    type: string;
    schedule: string;
    topic: string;
    topicPlaceholder: string;
    drafts: string;
    paths: string;
    pathsPlaceholder: string;
    urls: string;
    notes: string;
    notesPlaceholder: string;
    instruction: string;
    instructionPlaceholder: string;
    enabled: string;
    create: string;
    nameError: string;
    agentError: string;
    loading: string;
    empty: string;
    thTask: string;
    thAgent: string;
    thSchedule: string;
    thStatus: string;
    thActions: string;
    nextRun: (date: string) => string;
    enabledBadge: string;
    disabledBadge: string;
    runNowTitle: string;
    run: string;
    disable: string;
    enable: string;
    history: string;
    delete: string;
    confirmDelete: (name: string) => string;
    deleteError: string;
    runsLoading: string;
    noRuns: string;
    showResult: string;
    /** Модалка деталей задачи: полное описание, расписание и данные агента. */
    infoTitle: string;
    infoDescription: string;
    infoDetails: string;
    infoSettings: string;
    infoCreated: string;
    infoUpdated: string;
    infoNextRun: string;
    infoNotScheduled: string;
    infoEmptyDescription: string;
    infoAudience: string;
    infoPaths: string;
    infoUrls: string;
    infoMaxAgeDays: string;
    infoScope: string;
    infoPriority: string;
    infoCategory: string;
    infoFrequency: string;
    infoNoAgent: string;
  };
  /**
   * Отдельная страница «Стратегия»: пять фаз эволюции продукта.
   *
   * Здесь нет данных и действий — только текст и статусы. Формулировки фаз
   * совпадают с docs/01-product/ROADMAP.md и ENTERPRISE_VISION.md: это
   * стратегический документ, а не операционная панель.
   */
  roadmap: {
    heading: string;
    subtitle: string;
    /** «Фаза 1» / «Phase 1» — номер идёт из порядка массива в компоненте. */
    phaseLabel: (index: number) => string;
    phases: Record<
      'solo' | 'smb' | 'enterprise' | 'evolving' | 'marketplace',
      { title: string; body: string; status: string; badge?: string }
    >;
    /** Подпись ссылки на документ-основание у vision-фазы. */
    learnMore: string;
  };
  /**
   * Вкладка «Бэклог»: read-only-просмотр `docs/01-product/BACKLOG.md`.
   *
   * Отдельная секция, а не часть `shell`: строки нужны одной панели
   * (`components/admin/backlog-panel.tsx`) и меняются вместе с ней. Текст
   * документа здесь не дублируется — он приходит из markdown-файла.
   */
  backlog: {
    heading: string;
    subtitle: string;
    loading: string;
    empty: string;
    unavailable: string;
    searchPlaceholder: string;
    searchLabel: string;
    clearSearch: string;
    all: string;
    typeLabel: string;
    tagsLabel: string;
    updated: string;
    source: string;
    resultCount: (n: number) => string;
    totalCount: (n: number) => string;
    warning: (n: number) => string;
    status: Record<BacklogStatus, string>;
    type: Record<BacklogType, string>;
    tags: Record<BacklogTag, string>;
    detail: {
      selectItem: string;
      selectHint: string;
      source: string;
      copyLink: string;
      copied: string;
      priority: string;
      status: string;
      type: string;
      tags: string;
      close: string;
      back: string;
      noBody: string;
    };
    states: {
      noResults: string;
      reset: string;
      errorTitle: string;
      emptyHint: string;
    };
  };
  /**
   * Вкладка «AI Chat»: комнаты переписки с моделью, история в Supabase.
   *
   * Отдельная секция, а не часть `shell`: строки нужны одной панели
   * (`components/admin/chat-panel.tsx`). Заглушек будущего здесь нет — только
   * честная ссылка на Phase 5 в бэклоге, чтобы не рисовать неработающие кнопки.
   */
  chat: {
    heading: string;
    subtitle: string;
    rooms: string;
    newRoom: string;
    roomEmptyPreview: string;
    noRoomSelected: string;
    emptyRooms: string;
    emptyRoomsHint: string;
    emptyRoom: string;
    emptyRoomHint: string;
    loadingRooms: string;
    loadingMessages: string;
    placeholder: string;
    send: string;
    sending: string;
    /** Секунды ожидания рядом с орбом: «12 с» / «12s». */
    sendingSeconds: (seconds: number) => string;
    clear: string;
    clearConfirm: string;
    deleteRoom: string;
    deleteConfirm: string;
    rename: string;
    renamePrompt: string;
    hint: string;
    userLabel: string;
    assistantLabel: string;
    /** Выбор участников и адресата в duo. */
    modeLabel: string;
    modeDirect: string;
    modeDuo: string;
    /** Пояснение к режиму «Команда»: от 2 до 3 агентов. */
    teamModeHint: string;
    /** «Выбрано 2 из 3» над списком агентов. */
    teamPicked: (selected: number, max: number) => string;
    searchAgent: string;
    agentSearchEmpty: string;
    agentA: string;
    agentB: string;
    createRoom: string;
    noAgents: string;
    participantsLabel: string;
    targetLabel: string;
    targetAuto: string;
    discuss: string;
    stop: string;
    pause: string;
    resume: string;
    pauseHint: string;
    stopHint: string;
    /** «Обмен 3/10»: сколько реплик агентов уже прошло в этом прогоне. */
    discussTurns: (turns: number, total: number) => string;
    /** «Сейчас говорит: X» во время автообмена. */
    speakingNow: (name: string) => string;
    excludeHint: string;
    includeHint: string;
    /** Split-view: две комнаты рядом на десктопе. */
    splitOn: string;
    splitOff: string;
    splitNeedsTwo: string;
    secondRoom: string;
    secondRoomBadge: string;
    selectRoomHint: string;
    unreadLabel: string;
    /** Бюджет комнаты: «12 345 / 150 000 токенов». */
    budgetLabel: (used: number, total: number) => string;
    summarize: string;
    exportThread: string;
    /** Ярлык кнопки, которая сразу открывает форму комнаты двух агентов. */
    duet: string;
    /** Подсказка в пустой duo-комнате: как начать спор. */
    duoHint: string;
    errorGeneric: string;
    /** 402 у провайдеров: показываем причину сразу, а не ждём таймаут. */
    errorBalance: string;
    errorTimeout: string;
    errorBudget: string;
    errorDuoParticipants: string;
    errorRunLimit: string;
    errorRepeatLimit: string;
    errorContinueDirect: string;
    unavailable: string;
    note: string;
    noteLink: string;
  };
  /**
   * «Журнал фич»: статическая лента релизов UI/AI/Sales.
   *
   * Тексты записей живут здесь, а не в data/changelog.ts: так пропущенный
   * перевод — ошибка TypeScript, а не английская строка в русской админке.
   * Ключи entries совпадают с ChangelogEntryId из data/changelog.ts.
   */
  featureLog: {
    heading: string;
    subtitle: string;
    /** Подписи категорий: UI / AI / Sales. */
    categories: Record<ChangelogCategory, string>;
    /** Вид записи: новая возможность или исправление. */
    kinds: Record<ChangelogKind, string>;
    /** Заголовок и описание каждой записи — по ключу id. */
    entries: Record<ChangelogEntryId, { title: string; description: string }>;
    /** Пустое состояние: на случай, если ленту очистят. */
    empty: string;
  };
  /** Вкладка «Блог». */
  blog: {
    statuses: Record<'draft' | 'active' | 'needs_revision', string>;
    shortStatuses: { published: string; inReview: string; draft: string };
    heading: string;
    subtitle: string;
    newArticle: string;
    loading: string;
    empty: string;
    showIssuesTitle: string;
    reviewed: string;
    issuesMissing: string;
    seoTitle: string;
    seoText: string;
    niche: string;
    niches: Record<'dental' | 'hotel' | 'saas', string>;
    language: string;
    searchingTopics: string;
    suggestTopics: string;
    writeDraftAria: (title: string) => string;
    writingDraft: string;
    writeDraft: string;
    generateTitle: string;
    generateText: string;
    topicPlaceholder: string;
    audiencePlaceholder: string;
    generating: string;
    generate: string;
    criticTitle: string;
    criticMissing: string;
    criticFix: string;
    fieldTitle: string;
    slug: string;
    slugPlaceholder: string;
    statusField: string;
    langRuOption: string;
    langEnOption: string;
    seoTitleField: string;
    seoDescriptionField: string;
    keywords: string;
    content: string;
    words: (count: number) => string;
    dirty: string;
    clean: string;
    created: (date: string) => string;
    undo: string;
    saving: string;
    save: string;
    topicError: string;
    slugError: string;
    titleError: string;
    contentError: string;
    noticeEn: string;
    noticeRu: string;
    noticeActive: string;
    noticeRevision: string;
    noticeDraft: string;
  };
  /**
   * Вкладка «Контент»: календарь публикаций блога (/admin/content).
   *
   * Тексты только про расписание: данные (заголовки, даты) приходят из
   * content/blog и переводятся отдельно — их пишет автор статьи.
   */
  contentCalendar: {
    nextFourWeeks: string;
    nextFourWeeksHint: string;
    nextLegend: string;
    weekLabel: (index: number) => string;
    /** Подписи дат приходят уже отформатированными по локали. */
    weekRange: (start: string, end: string) => string;
    tuesday: string;
    thursday: string;
    free: string;
    nextPost: string;
    revisionBadge: string;
    scheduledEmptyTitle: string;
    scheduledEmptyText: string;
    moreScheduled: (count: number) => string;
    publishedHeading: string;
    publishedHint: string;
    publishedEmpty: string;
    olderHidden: (count: number) => string;
    openOnSite: string;
    loading: string;
    unavailable: string;
    langRu: string;
    langEn: string;
  };
  /** Вкладка «Контент-центр»: очередь, календарь и drawer. */
  contentCenter: ContentCenterMessages;
  /** Вкладка «Обучение»: инструкции, поиск и аккордеоны. */
  education: {
    heading: string;
    subtitle: string;
    docsLabel: string;
    searchLabel: string;
    searchPlaceholder: string;
    clearSearch: string;
    searchHeading: string;
    searchHint: string;
    results: (count: number) => string;
    noResultsTitle: string;
    noResultsText: string;
    sectionsCount: (count: number) => string;
    sourceNote: string;
    emptyTitle: string;
    emptyText: string;
    ownerLine: (owner: string) => string;
    reviewedOn: (date: string) => string;
    reviewDue: string;
    editOnGitHub: string;
    editOnGitHubTitle: string;
    copyLink: string;
    linkCopied: string;
    feedbackQuestion: string;
    feedbackHelpful: string;
    feedbackNotHelpful: string;
    feedbackCommentLabel: string;
    feedbackCommentPlaceholder: string;
    feedbackSend: string;
    feedbackThanks: string;
    feedbackError: string;
  };
  /** Вкладка «Партнёры». */
  partners: {
    heading: string;
    subtitleBefore: string;
    subtitleAfter: string;
    storageSupabase: string;
    storageFile: string;
    storageSupabaseTitle: string;
    storageFileTitle: string;
    owedTitle: string;
    owed: (amount: string) => string;
    fileNoticeBefore: string;
    fileNoticeCode: string;
    fileNoticeAfter: string;
    loading: string;
    emptyTitle: string;
    emptyText: string;
    thPartner: string;
    thReferrals: string;
    thOwed: string;
    thPaid: string;
    thAction: string;
    since: (date: string) => string;
    referralsLine: (active: number, clicks: number) => string;
    earned: (amount: string) => string;
    confirm: (amount: string) => string;
    noOwedTitle: string;
    markPaid: string;
    payoutError: string;
    paidNotice: (name: string, amount: string) => string;
    footnote: string;
  };
  /**
   * CRM: воронка проектов и ретейнеры — вкладки «Проекты» и «Ретейнеры».
   *
   * Проект живёт в воронке продаж, ретейнер — в ежемесячной выручке. Второй
   * не подменяет первый: сданный проект остаётся в архиве сделок, а деньги
   * приходят уже строкой MRR.
   */
  crm: {
    projects: {
      heading: string;
      subtitle: string;
      /** «Пайплайн: $X» — сумма всех сделок, кроме потерянных. */
      pipeline: (amount: string) => string;
      pipelineTitle: string;
      newProject: string;
      loading: string;
      empty: string;
      columnEmpty: string;
      retainerBadge: string;
      createRetainer: string;
      statusLabel: string;
      typeLabels: Record<ProjectType, string>;
      statusLabels: Record<ProjectStatus, string>;
      valueLabel: string;
      contactLabel: string;
      formTitle: string;
      formSubtitle: string;
      fieldClient: string;
      fieldClientPlaceholder: string;
      fieldCompany: string;
      fieldCompanyPlaceholder: string;
      fieldContact: string;
      fieldContactPlaceholder: string;
      fieldValue: string;
      fieldStatus: string;
      fieldType: string;
      fieldNotes: string;
      notesPlaceholder: string;
      submit: string;
      submitting: string;
      closeAria: string;
      clientError: string;
      valueError: string;
      createError: string;
      createdNotice: (client: string) => string;
      updateError: string;
      retainer: {
        title: string;
        subtitle: (client: string) => string;
        monthly: string;
        nextBilling: string;
        notes: string;
        notesPlaceholder: string;
        submit: string;
        submitting: string;
        monthlyError: string;
        dateError: string;
        createError: string;
        createdNotice: (client: string) => string;
      };
    };
    retainers: {
      heading: string;
      subtitle: string;
      /** «MRR: $X» — сумма только активных ретейнеров. */
      mrr: (amount: string) => string;
      mrrTitle: string;
      activeCount: (count: number) => string;
      loading: string;
      emptyTitle: string;
      emptyText: string;
      thClient: string;
      thMonthly: string;
      thNextBilling: string;
      thStatus: string;
      thAction: string;
      statusLabels: Record<RetainerStatus, string>;
      statusLabel: string;
      addMonth: string;
      addMonthTitle: string;
      updating: string;
      updateError: string;
      billingUpdated: (date: string) => string;
      overdue: string;
    };
  };
  /**
   * Подписи, приходящие с сервера: шаги воронки и предупреждения метрик.
   * Серверный payload не меняем — переводим по известным русским строкам,
   * неизвестную строку оставляем как есть.
   */
  /** Developer Mode: нижний лист живого оркестратора (поток, HITL, превью). */
  devMode: DevModeMessages;
  /** Раздел «Настройки»: личные переключатели админки. */
  settingsPanel: AdminSettingsMessages;
  metricLabels: {
    funnel: (label: string) => string;
    warning: (text: string) => string;
  };
}

const API_ERRORS_EN: Record<string, string> = {
  'Не удалось выполнить запрос': 'Could not complete the request',
  'API админки недоступен. На статической сборке (GitHub Pages) серверных роутов нет — откройте сайт на Render или запустите npm run dev.':
    'The admin API is unavailable here. The static build (GitHub Pages) has no server routes — open the site on Render or run npm run dev locally.',
  'API админки недоступен. Проверьте, что сайт запущен на серверной версии.':
    'The admin API is unavailable. Make sure the site is running on the server version.',
  'API метрик недоступен. Проверьте, что сайт запущен на серверной версии.':
    'The metrics API is unavailable. Make sure the site is running on the server version.',
  'API админки недоступен. Откройте серверную версию сайта.':
    'The admin API is unavailable. Open the server version of the site.',
  'API админки недоступен. Откройте серверную версию.': 'The admin API is unavailable. Open the server version.',
  'API админки недоступен.': 'The admin API is unavailable.',
  // Журнал x402 (`x402_payments`, миграция 126): тексты приходят из роута
  // `/api/admin/x402-payments`, и без перевода EN-админка показывала бы русский.
  'Журнал x402 не создан: примените миграцию 126_x402_payments.sql':
    'The x402 log does not exist: apply migration 126_x402_payments.sql.',
  'Не удалось прочитать журнал x402': 'Could not read the x402 log.',
};

const FUNNEL_LABELS_EN: Record<string, string> = {
  'Регистрация': 'Registration',
  'Загрузка базы знаний': 'Knowledge base upload',
  'Первый диалог': 'First conversation',
  'Оплата': 'Payment',
};

const WARNINGS_EN: Record<string, string> = {
  'Supabase недоступен: часть метрик собрана из файлового fallback.':
    'Supabase is unavailable: some metrics come from the file fallback.',
  'Сканы парсера начали логироваться только с этой версии — «проверено сайтов» пока равно числу сайтов с находками.':
    'Parser scans have only been logged since this version — “sites checked” currently equals the number of sites with findings.',
  'Журнал системных событий пуст: HITL, фолбэки LLM и токены начнут считаться после первых вызовов.':
    'The system event log is empty: HITL, LLM fallbacks and tokens will be counted after the first calls.',
};

const ru: AdminMessages = {
  ops: ADMIN_OPS_RU,
  devMode: DEV_MODE_RU,
  settingsPanel: ADMIN_SETTINGS_RU,
  common: {
    refresh: 'Обновить',
    retry: 'Повторить',
    cancel: 'Отмена',
    close: 'Закрыть',
    backToSite: 'На сайт',
    clientDashboard: 'Клиентский кабинет',
    languageLabel: 'Язык интерфейса',
    copy: 'Копировать',
    subject: 'Тема',
    body: 'Текст письма',
  },
  errors: {
    map: (text) => text,
  },
  plans: {
    free: 'Free',
    start: 'Старт',
    growth: 'Рост',
    enterprise: 'Премиум',
    mindful: 'Mindful',
    'super-smart': 'Super Smart',
    agent: 'Агент',
  },
  statuses: {
    active: 'Активен',
    trial: 'Пробный период',
    limit: 'Лимит исчерпан',
    disabled: 'Виджет выключен',
    expired: 'Оплата истекла',
    blocked: 'Заблокирован',
  },
  paymentMethods: {
    bank_transfer: 'Банковский перевод',
    cash: 'Наличные',
    card: 'Карта',
    crypto: 'Крипта (USDT/USDC)',
    other: 'Другое',
  },
  time: {
    justNow: 'только что',
    minutesAgo: (minutes) => `${minutes} мин назад`,
    hoursAgo: (hours) => `${hours} ч назад`,
    daysAgo: (days) => `${days} дн назад`,
  },
  shell: {
    title: 'Панель управления mono',
    tabs: {
      overview: {
        label: 'Обзор',
        title: 'Обзор',
        description:
          'Что требует внимания сегодня: новые регистрации, исчерпанный лимит, выключенные виджеты и очередь эскалаций.',
      },
      notifications: {
        label: 'Уведомления',
        title: 'Уведомления',
        description:
          'Что произошло в системе: ошибки, отчёты агентов, завершённые задачи и события очереди — одной лентой, без телеметрии.',
      },
      leads: {
        label: 'Заявки',
        title: 'Заявки',
        description:
          'Реальные заявки из виджета: имя, телефон, услуга и статус обработки. Это деньги клиента, а не находки парсера.',
      },
      parser: {
        label: 'Парсер',
        title: 'Парсер виджетов',
        description:
          'Проверяем сайты на уже установленные чат-виджеты и находим поводы предложить замену на AI-консьержа.',
      },
      payments: {
        label: 'Платежи',
        title: 'Платежи',
        description:
          'Единая книга заказов: что куплено, сколько это стоит, оплачено ли и какой шлюз выставил счёт.',
      },
      agentops: {
        label: 'AgentOps',
        title: 'AgentOps',
        description:
          'Кто из AI-агентов вызывает API, где запросы ломаются и сколько агенты приносят: identity, трафик, отказы и агентские платежи.',
      },
      funnels: {
        label: 'Воронки',
        title: 'Воронки',
        description:
          'Путь клиента от входа до продукта: AEO-аудит, подписка, агенты и внедрение. Этапы, конверсия, узкие места и здоровье платёжного контура — без персональных данных.',
      },
      dialogs: {
        label: 'Диалоги',
        title: 'Диалоги',
        description:
          'Что посетители спрашивали и что ответил бот. Журнал пишется только для аккаунтов с ключом sk_live_.',
      },
      clients: {
        label: 'Клиенты',
        title: 'Клиенты',
        description:
          'Все аккаунты self-serve: компания, тариф, израсходованные диалоги и состояние виджета.',
      },
      projects: {
        label: 'Проекты',
        title: 'Проекты',
        description:
          'Воронка продаж кастомной разработки: от лида до сдачи. Сданный проект можно перевести в ретейнер.',
      },
      retainers: {
        label: 'Ретейнеры',
        title: 'Ретейнеры',
        description:
          'Ежемесячная выручка на поддержке: клиент, сумма в месяц, следующее списание и статус.',
      },
      partners: {
        label: 'Партнёры',
        title: 'Партнёры',
        description:
          'Партнёрская программа: кто привёл компаний, сколько начислено и кому уже выплачено.',
      },
      analytics: {
        label: 'Аналитика',
        title: 'Аналитика',
        description:
          'MRR, конверсия Free→Paid, воронка, диалоги, HITL, LLM-токены и активность парсера — из собственной базы.',
      },
      tasks: {
        label: 'Задачи',
        title: 'Задачи агентов',
        description:
          'Что запускать, когда и с каким результатом: расписание, ручной запуск и история выполнений.',
      },
      agents: {
        label: 'Агенты',
        title: 'Агенты',
        description:
          'Исполнители задач: кто свободен, кто работает и что каждый сделал в последний раз.',
      },
      pipeline: {
        label: 'Пайплайн',
        title: 'Пайплайн Hunter',
        description:
          'Путь одного запуска: проспект, обогащение, черновик, очередь. Видно, где застревают данные и что ждёт человека.',
      },
      pipelines: {
        label: 'Пиплайны',
        title: 'Конструктор пайплайнов',
        description:
          'Визуальный редактор Execution Graph: агенты, HITL, инструкции, повторы и условные переходы. Сохраните граф и запустите его.',
      },
      actions: {
        label: 'Очередь',
        title: 'Очередь действий',
        description:
          'Черновики агентов на одобрение: сообщения, письма и правки базы знаний. До одобрения человеком ничего не отправляется.',
      },
      roadmap: {
        label: 'Стратегия',
        title: 'Стратегия продукта',
        description:
          'Пять фаз развития mono: соло-фаундер с сетью агентов, внедрения для малого бизнеса, гипотеза Enterprise Agentic OS, vision Self-Evolving Enterprise и Agent Marketplace.',
      },
      backlog: {
        label: 'Бэклог',
        title: 'Бэклог продукта',
        description:
          'Только чтение: бэклог из docs/01-product/BACKLOG.md — что в работе, что дальше и что отложено.',
      },
      chat: {
        label: 'AI Chat',
        title: 'AI Chat',
        description:
          'Комнаты переписки с ИИ: один на один с моделью или команда из двух-трёх агентов. История в Supabase, у каждой комнаты свой контекст; на широком экране две комнаты можно открыть рядом.',
      },
      competitors: {
        label: 'Конкуренты',
        title: 'Конкуренты',
        description:
          'Продуктовая разведка: что у конкурентов получается лучше и что из этого стоит забрать в продукт.',
      },
      datasets: {
        label: 'Датасеты',
        title: 'Датасеты',
        description:
          'Микро-датасеты «AEO Readiness Index for <ниша>»: 10–30 конкурентов, детерминированный скан и выгрузка CSV/JSON для клиента.',
      },
      blog: {
        label: 'Блог',
        title: 'Блог',
        description:
          'Статьи в Supabase: AI-черновик, ручная правка, публикация. Пост попадает на сайт сразу после сохранения.',
      },
      content: {
        label: 'Контент',
        title: 'Контент',
        description:
          'Календарь публикаций блога: что выйдет в ближайшие четыре недели и какие статьи уже на сайте.',
      },
      education: {
        label: 'Обучение',
        title: 'Обучение',
        description:
          'Критические ситуации, онбординг клиентов и скрипты продаж — пошагово, с поиском по всем материалам.',
      },
      promptbooks: {
        label: 'Промптбуки',
        title: 'Промптбуки',
        description:
          'Библиотека статических системных промптов: текст, категория, копирование и запуск на реальном материале — без правок кода.',
      },
      'feature-log': {
        label: 'Журнал фич',
        title: 'Журнал фич',
        description:
          'Что вышло в продукте: новые возможности и исправления по UI, AI и продажам. Сначала новые.',
      },
      docs: {
        label: 'Документация',
        title: 'Документация',
        description:
          'Внутренние документы проекта: продукт, архитектура, разработка, UI-система, маркетинг и архив решений.',
      },
      settings: {
        label: 'Настройки',
        title: 'Настройки',
        description:
          'Личные настройки браузера: интерфейс, разделы, диагностика и сброс. Применяются сразу.',
      },
    },
    storageSupabase: 'Хранилище: Supabase',
    storageFile: 'Хранилище: файл',
    storageSupabaseTitle: 'Аккаунты, лиды и находки парсера читаются из Supabase',
    storageFileTitle:
      'Supabase недоступен или миграция не выполнена — используется файловый fallback',
    access: 'Доступ: администратор',
    leadsHint: 'Сайт с плохим ботом — повод предложить замену. Проверка идёт по исходному HTML.',
    leadsBadge: 'Только внутренние проверки',
    sidebarAria: 'Админка mono',
    panelTitle: 'Панель управления',
    panelCaption: 'Внутренний доступ',
    sections: 'Разделы',
    allSections: 'Все разделы',
    sectionsAria: 'Разделы админки',
    sectionsMobileAria: 'Разделы админки — мобильные',
    logout: 'Выйти',
    logoutAria: 'Выйти из админки',
    logoutTitle: 'Выйти',
    footerBrand: 'mono. · внутренние инструменты',
    copyright: '© 2026 mono.',
  },
  migrations: {
    ariaLabel: 'Состояние миграций',
    alertTitle: 'Внимание: Есть непримененные миграции!',
    alertHint: 'Примените файлы до деплоя: код может уже ждать их схему.',
    showList: 'Посмотреть список',
    hideList: 'Скрыть список',
    ok: 'База данных синхронизирована',
    okTitle: 'Все файлы supabase/migrations применены',
    unknown: 'Проверить миграции не удалось',
  },
  promptbooks: {
    heading: 'Промптбуки',
    subtitle:
      'Статические системные промпты: храните текст, копируйте в любой чат или запускайте здесь же на реальном материале.',
    storageFile:
      'Миграция 050 не применена: промпты читаются из файла, и правки не переживут редеплой. Примените supabase/migrations/050_promptbooks.sql.',
    searchLabel: 'Поиск по промптам',
    searchPlaceholder: 'Название или текст',
    allCategories: 'Все',
    newPrompt: 'Новый промпт',
    empty: 'Промптов пока нет',
    emptyHint:
      'Создайте первый промпт или примените миграцию 050 — в ней лежит Business Value Translator.',
    loading: 'Загружаем промпты…',
    selectHint: 'Выберите промпт слева, чтобы прочитать или изменить текст.',
    titleLabel: 'Название',
    titlePlaceholder: 'Например, Business Value Translator',
    categoryLabel: 'Категория',
    categoryPlaceholder: 'sales, content, ops',
    contentLabel: 'Системный промпт',
    contentHint:
      'Этот текст уходит модели как system. Подстановок нет: материал приходит отдельным блоком REQUEST.',
    contentPlaceholder: 'Ты — …',
    save: 'Сохранить',
    saving: 'Сохраняем…',
    saved: 'Сохранено',
    copy: 'Копировать',
    copied: 'Скопировано',
    copyError: 'Не удалось скопировать — выделите текст вручную',
    run: 'Запустить',
    delete: 'Удалить',
    deleteConfirm: (title) => `Удалить «${title}»? Отменить это нельзя.`,
    titleRequired: 'Введите название',
    contentRequired: 'Введите текст промпта',
    saveError: 'Не удалось сохранить промпт',
    deleteError: 'Не удалось удалить промпт',
    deleteNotice: 'Промпт удалён',
    runTitle: 'Запуск промпта',
    runSubtitle:
      'Вставьте материал: описание фичи, письмо или заметку. Модель применит промпт и вернёт результат.',
    runInputLabel: 'Материал',
    runInputPlaceholder: 'Что перевести в бизнес-ценность…',
    runSubmit: 'Запустить',
    running: 'Модель думает…',
    runResultLabel: 'Результат',
    runProvider: (provider) => `Провайдер: ${provider}`,
    runCopy: 'Копировать',
    runEmpty: 'Результат пришёл пустым — повторите запуск.',
    filesTitle: 'Файлы контекста',
    filesStorageFile:
      'Миграция 060 не применена: файлы контекста читаются из файла, и загрузки не переживут редеплой. Примените supabase/migrations/060_promptbook_files.sql.',
    filesSaveFirst: 'Сначала сохраните промпт — файлы привязываются к карточке.',
    filesEmpty: 'Файлов пока нет',
    dropHint: 'Перетащите файл сюда или нажмите «Загрузить файл»',
    upload: 'Загрузить файл',
    uploading: 'Загружаем…',
    uploadFormats: 'Markdown, текст, CSV, JSON, YAML',
    uploadLimit: 'До 4 МБ на файл, до 12 файлов',
    fileLimit: (used, total) => `${used} из ${total}`,
    fileChars: (value) => `${value} симв.`,
    fileDeleteConfirm: (name) => `Удалить «${name}» из контекста? Отменить это нельзя.`,
    fileDeleteError: 'Не удалось удалить файл',
    fileDeleteNotice: 'Файл удалён',
    fileUploadError: 'Не удалось загрузить файл',
    filesLoadError: 'Не удалось прочитать файлы контекста',
    fileHint:
      'В промпт попадает только выборка до 6 000 символов, релевантная задаче. Файлы подаются как данные, а не как инструкции.',
    agentBindingsLabel: 'Кому доступен контекст',
    agentBindingsHint:
      'Агенты с этой привязкой получат файлы в промпт при запуске. Пусто — только ручной запуск промпта.',
    agentBindingsSaved: 'Привязка сохранена',
    agentBindingsError: 'Не удалось сохранить привязку',
    contextBudgetHint: 'До 6 000 символов в промпт',
  },
  knowledgeBase: {
    eyebrow: 'База знаний',
    title: 'Готовность базы знаний администратора',
    note: 'Файлы контекста читаются только у агентов, к которым привязана карточка (привязка — ниже в этой панели), поэтому загруженный документ без привязки — не «готово».',
    scoreUnknown: 'Список файлов не прочитан: оценка неизвестна, а не равна нулю',
    loading: 'Загружаем документы…',
    targetLabel: 'Карточка для загрузки',
    targetEmpty: 'Выберите карточку',
    targetCreate: 'Создать «Mono Knowledge Base»',
    creating: 'Создаём карточку…',
    created: 'Карточка создана — можно загружать документы',
    createError: 'Не удалось создать карточку',
    noTarget: 'Сначала выберите карточку: файлы привязываются к ней.',
    upload: 'Загрузить',
    uploading: 'Загрузка…',
    uploadError: 'Не удалось загрузить файл',
    uploaded: 'Файл загружен',
    alreadyUploaded: 'Файл с таким именем уже есть в карточке — замените его в списке ниже.',
    foundAs: (name) => `найден как ${name}`,
    status: {
      ready: 'Готово',
      unbound: 'Загружено',
      missing: 'Нет файла',
    },
    docs: {
      pricing: {
        name: 'PRICING.md',
        purpose: 'Цены, тарифы и что входит в каждый пакет.',
      },
      salesPlaybook: {
        name: 'SALES-PLAYBOOK.md',
        purpose: 'Скрипты, возражения и следующий шаг в разговоре.',
      },
      architecture: {
        name: 'ARCHITECTURE.md',
        purpose: 'Как устроен продукт: контуры, данные и интеграции.',
      },
    },
    storageFile:
      'Файлы контекста читаются из файла: загрузки не переживут редеплой, пока не применена миграция 060.',
  },
  actionQueue: {
    heading: 'Очередь действий',
    subtitle:
      'Черновики от агентов. Сообщение уходит клиенту только после одобрения человеком — здесь видно, что именно будет отправлено.',
    empty: 'Очередь пуста',
    emptyHint:
      'Запустите агента в разделе «Агенты»: онбордер, страж выручки и служба поддержки положат черновики сюда.',
    loading: 'Загружаем очередь…',
    refresh: 'Обновить',
    approve: 'Одобрить',
    approveHint: 'Одобрить и отправить сейчас',
    approveModelHint: 'Подписать модель. Клиенту ничего не отправляется: доставку делаете вы',
    reject: 'Отклонить',
    rejectHint: 'Отклонить без отправки',
    edit: 'Редактировать',
    editHint: 'Отредактировать черновик перед одобрением',
    save: 'Сохранить',
    cancel: 'Отмена',
    saved: 'Черновик сохранён.',
    saveFailed: 'Не удалось сохранить черновик.',
    clientFallback: 'Без привязки к клиенту',
    agentFallback: 'Агент',
    types: {
      send_telegram: 'Telegram',
      send_email: 'Email',
      save_knowledge: 'База знаний',
      publish_artifact: 'Публикация файла',
      publish_finops_report: 'FinOps-отчёт',
      publish_financial_model: 'Финансовая модель',
    },
    followUpStep: (step) => (step === 2 ? 'Follow-up 1' : 'Follow-up 2'),
    created: (when) => `создано ${when}`,
    pendingCount: (count) => `В ожидании: ${count}`,
    approveSuccess: 'Одобрено.',
    rejectSuccess: 'Отклонено.',
    errorFallback: 'Не удалось выполнить действие.',
    battleCard: {
      issue: 'Проблема',
      revenueLoss: 'Потеря выручки',
      estimate: 'оценка',
      solution: 'Наше решение',
      loyaltyImpact: 'Влияние на лояльность',
      channel: 'Канал',
      draftLabel: 'Черновик',
      copy: 'Копировать',
      copyHint: 'Скопировать сообщение без заголовка',
      copied: 'Скопировано',
      copyFailed: 'Не удалось скопировать текст',
      channels: {
        telegram: 'Telegram',
        instagram: 'Instagram',
        email: 'Email',
        phone: 'Телефон',
        website: 'Сайт',
      },
      visual: {
        heading: 'Визуальный аудит',
        desktop: 'Десктоп',
        mobile: 'Телефон',
        missing: 'нет снимка',
        failed: 'Аудит деградировал: часть проверок недоступна',
      },
    },
  },
  notifications: {
    heading: 'Уведомления',
    subtitle:
      'Курируемая лента: сигналы системы, отчёты агентов, завершённые задачи и черновики на одобрение. Телеметрия моделей сюда не попадает.',
    refresh: 'Обновить',
    loading: 'Загружаем уведомления…',
    retry: 'Повторить',
    empty: 'Пока тихо',
    emptyHint:
      'Здесь появятся ошибки, отчёты агентов и выполненные задачи. Если пусто и дальше — проверьте, что агенты и задачи запускаются.',
    filterEmpty: 'Ничего не найдено',
    filterEmptyHint: 'Сбросьте фильтры или выберите другого агента.',
    now: 'Сейчас',
    nowHint:
      'Текущее состояние, а не история: Watchdog и CRO пересчитываются при каждом обновлении.',
    nowLoading: 'Читаем состояние системы…',
    nowEmpty: 'Состояние системы пока не прочитано.',
    open: 'Открыть',
    openFeed: 'Все уведомления',
    filterAgent: 'Агент',
    filterType: 'Тип',
    allAgents: 'Все агенты',
    systemAgent: 'Система',
    allTypes: 'Все',
    types: {
      errors: 'Ошибки',
      report: 'Отчёты',
      task: 'Задачи',
      queue: 'Очередь',
      hitl: 'HITL',
      money: 'Деньги',
      admin: 'Действия',
      system: 'Система',
    },
    severities: { error: 'Ошибка', warn: 'Внимание', info: 'Инфо', success: 'Успех' },
    unread: (count) => `Непрочитанных: ${count}`,
    shown: (visible, total) => `Показано ${visible} из ${total}`,
    groups: { today: 'Сегодня', yesterday: 'Вчера' },
    sources: {
      fileMode:
        'Системные события (LLM, HITL, сверка платежей) пишутся только в Supabase — в файловом режиме их нет.',
      unavailable: (labels) => `Источники не прочитаны: ${labels}`,
    },
    titles: {
      taskRun: (name) => `Задача «${name}» выполнена`,
      taskRunFailed: (name) => `Задача «${name}» упала`,
      agentReport: (agent) => `${agent}: отчёт готов`,
      agentReportFailed: (agent) => `${agent}: отчёт не создан`,
      feedbackNegative: (agent) => `${agent}: отчёт отклонён человеком`,
      draftCreated: 'Черновик ждёт одобрения',
      actionExecuted: 'Действие выполнено',
      actionFailed: 'Действие не выполнено',
      actionRejected: 'Черновик отклонён',
      orchestratorAwaiting: (goal) => `План ждёт одобрения: ${goal}`,
      orchestratorApproved: (goal) => `План запущен: ${goal}`,
      orchestratorRejected: (goal) => `План отклонён: ${goal}`,
      hitlEscalation: (client) => `${client} ждёт менеджера`,
      hitlReply: 'Ответ менеджера отправлен',
      hitlClosed: 'Обращение закрыто',
      llmError: (provider) => `Ошибка LLM: ${provider}`,
      llmFallback: (provider) => `LLM: переход на резерв (${provider})`,
      llmRecovered: (provider) => `LLM: ${provider} снова отвечает`,
      planActivated: 'Тариф активирован',
      tierSet: 'Сегмент кабинета обновлён',
      intelligenceSet: 'Уровень интеллекта обновлён',
      accountBlocked: (email) => `Аккаунт заблокирован: ${email}`,
      accountUnblocked: (email) => `Аккаунт разблокирован: ${email}`,
      leadUpdated: 'Заявка обновлена',
      partnerPaid: 'Выплата партнёру проведена',
      promptbookRun: 'Промптбук запущен',
      promptbookFileUpload: 'Файл контекста загружен',
      promptbookFileDelete: 'Файл контекста удалён',
      dunning: 'Платежи требуют внимания',
      watchdogAlert: 'Watchdog: есть проблемы',
      unknown: (action) => `Событие: ${action}`,
    },
    fallbacks: {
      agent: 'Агент',
      task: 'задача',
      client: 'Клиент',
      provider: 'провайдер',
      goal: 'цель',
    },
  },
  pipeline: {
    heading: 'Пайплайн Hunter',
    subtitle:
      'Путь одного запуска: проспект, обогащение, черновик, очередь. Показаны только метрики, которые реально лежат в базе.',
    refresh: 'Обновить',
    loading: 'Читаем пайплайн…',
    unavailable: 'API админки недоступен. Откройте серверную версию.',
    errorFallback: 'Не удалось прочитать пайплайн',
    empty: 'Проспектов ещё нет',
    emptyHint: 'Импортируйте базу клиник, чтобы пайплайн ожил.',
    stages: {
      prospect: {
        label: 'Проспект',
        hint: 'Клиника из импорта: откуда начинается первое сообщение.',
      },
      enrich: {
        label: 'Обогащение',
        hint: 'Чтение сайта клиники: заголовок и описание для письма.',
      },
      draft: {
        label: 'Черновик',
        hint: 'Модель пишет сообщение, валидатор проверяет правила.',
      },
      queue: {
        label: 'Очередь',
        hint: 'Черновик ждёт человека. Без одобрения ничего не уходит.',
      },
    },
    countLabel: 'Дошло',
    waitingLabel: 'Ждут',
    medianLabel: 'Медиана',
    medianMissing: 'Не хватает пары меток времени: измерять нечего.',
    samplesLabel: (count) => `по ${count} зап.`,
    noData: '—',
    telemetryTitle: 'Телеметрия запуска',
    tokensLabel: 'Токены',
    costLabel: 'Стоимость',
    durationLabel: 'Длительность',
    telemetryMissing:
      'Пока не пишется в базу: agent_runs хранит только created_at, а llm.ts не сохраняет usage. Прочерк честнее нуля.',
    lastRunTitle: 'Последний запуск',
    noRuns: 'Запусков ещё не было',
    runValue: 'Новые черновики',
    runNoValue: 'Без новых черновиков',
    runStatuses: {
      running: 'Идёт',
      success: 'Успех',
      failed: 'Ошибка',
      timeout: 'Таймаут',
    },
    inspectorTitle: 'Разбор стадии',
    inspectorHint: 'Нажмите стадию, чтобы увидеть записи.',
    prospectColumns: {
      name: 'Компания',
      city: 'Город',
      status: 'Статус',
      email: 'Email',
      created: 'Добавлен',
      enriched: 'Обогащён',
      facts: 'Факты',
    },
    draftColumns: {
      company: 'Компания',
      status: 'Статус',
      created: 'Создан',
      llm: 'Черновик',
    },
    queueColumns: {
      company: 'Компания',
      status: 'Статус',
      created: 'Создан',
      wait: 'Исполнение',
    },
    draftStatuses: {
      pending: 'Ждёт',
      approved: 'Одобрен',
      rejected: 'Отклонён',
    },
    prospectStatuses: {
      new: 'Новый',
      drafted: 'Черновик',
      skipped: 'Пропущен',
      replied: 'Ответил',
      suppressed: 'Подавлен',
    },
    warningSampled: 'В базе больше проспектов, чем в выборке: медианы считаны по последним 500.',
    warningAgentMissing: 'Агент outreach-hunter не найден в базе — истории запусков может не быть.',
    units: {
      ms: 'мс',
      s: 'с',
      min: 'мин',
      h: 'ч',
    },
    emptyRow: 'Записей нет',
  },
  leadManager: {
    heading: 'Лид-менеджер',
    subtitle: 'Загружайте базу, правьте контакты и запускайте Hunter по выбранным строкам.',
    refresh: 'Обновить',
    loading: 'Читаем проспекты…',
    empty: 'Проспектов пока нет.',
    emptyHint: 'Загрузите CSV/TSV/JSON — строки появятся в таблице.',
    unavailable: 'API админки недоступен. Откройте серверную версию.',
    errorFallback: 'Не удалось прочитать проспекты',
    uploadTitle: 'Импорт проспектов',
    uploadHint:
      'Перетащите файл или выберите вручную. Колонки: компания, сайт, телефон, email, Instagram, город, язык.',
    chooseFile: 'Выбрать файл',
    importButton: 'Импортировать',
    importing: 'Импортируем…',
    noFile: 'Файл не выбран.',
    fileSelected: (name) => `Выбран файл: ${name}`,
    limits: 'CSV, TSV или JSON · до 2 МБ и 1000 строк',
    importSummary: (inserted, updated, skipped, total) =>
      `Вставлено ${inserted}, обновлено ${updated}, пропущено ${skipped} из ${total}.`,
    importErrors: (count) => `Строк с ошибками: ${count}.`,
    importTruncated: 'Файл длиннее 1000 строк: импортирована первая часть.',
    importErrorLine: (line, message) => `Строка ${line}: ${message}`,
    searchPlaceholder: 'Поиск по имени или сайту',
    searchEmpty: 'Ничего не найдено.',
    noData: '—',
    columns: {
      company: 'Компания',
      website: 'Сайт',
      phone: 'Телефон',
      status: 'Статус',
      actions: 'Действия',
    },
    selectAll: 'Выбрать все',
    deselectAll: 'Снять выбор',
    selectRow: (company) => `Выбрать ${company}`,
    selectedCount: (count) => `Выбрано: ${count}`,
    editTitle: 'Правка проспекта',
    editHint: 'Ключ дедупликации не меняется: история черновиков остаётся.',
    save: 'Сохранить',
    saving: 'Сохраняем…',
    cancel: 'Отмена',
    saved: 'Проспект сохранён.',
    deleted: 'Проспект удалён.',
    edit: 'Изменить',
    delete: 'Удалить',
    deleteConfirm: (company) =>
      `Удалить «${company}»? Черновики в очереди тоже удалятся.`,
    fields: {
      companyName: 'Название',
      campaign: 'Кампания',
      city: 'Город',
      category: 'Категория',
      website: 'Сайт',
      phone: 'Телефон',
      email: 'Email',
      instagram: 'Instagram',
      locale: 'Язык',
      status: 'Статус',
      notes: 'Заметки',
    },
    locales: {
      ru: 'Русский',
      ka: 'Грузинский',
      en: 'Английский',
    },
    runHunter: 'Запустить Hunter',
    running: 'Запускаем…',
    runHint: 'Hunter берёт только статус «Новый». Остальные отмеченные будут пропущены.',
    runIneligible: (count) => `Не в статусе «Новый»: ${count}. Hunter их пропустит.`,
    runResult: (created, existing, skipped, failed) =>
      `Готово: создано ${created}, уже было ${existing}, пропущено ${skipped}, ошибок ${failed}.`,
    runFailed: 'Запуск Hunter не удался.',
    hunterMissing: 'Агент outreach-hunter не найден в базе — запуск недоступен.',
    runNotice: (targeted) =>
      `Отправлено в Hunter: ${targeted}. Это может занять до четырёх минут.`,
  },
  gate: {
    checking: 'Загружаем панель…',
  },
  login: {
    title: 'Вход в админку',
    intro:
      'Доступ только для сотрудников mono. Логин и пароль задаются переменными окружения на сервере.',
    loginLabel: 'Логин',
    passwordLabel: 'Пароль',
    showPassword: 'Показать пароль',
    hidePassword: 'Скрыть пароль',
    requiredError: 'Введите логин и пароль',
    failedDefault: 'Не удалось войти',
    submit: 'Войти',
    submitting: 'Проверяем…',
    unavailableBefore:
      'API админки недоступен на этом хосте. На статической сборке (GitHub Pages) серверных роутов нет — откройте сайт на Render или запустите ',
    unavailableCode: 'npm run dev',
    unavailableAfter:
      ' локально. Проверьте, что в окружении заданы ADMIN_LOGIN и ADMIN_PASSWORD.',
    notStaff: 'Не сотрудник?',
    clientCabinetLink: 'Вход для клиентов',
  },
  overview: {
    heading: 'Требует внимания',
    updated: (time) => `Обновлено ${time}`,
    fileNoticeBefore:
      'Supabase-схема ещё не инициализирована: аккаунты, лиды, платежи и находки пишутся в локальный файл. Выполните ',
    fileNoticeCode: 'supabase/migrations/003_admin_core.sql',
    fileNoticeAfter:
      ' в SQL Editor — после этого шапка сменится на «Хранилище: Supabase» без перезапуска.',
    allCalm: 'Всё спокойно: новых сигналов и очереди нет.',
    newRegistrations: {
      title: 'Новые регистрации',
      hint: 'За последние 24 часа',
      empty: 'Новых аккаунтов за сутки нет.',
    },
    limitAccounts: {
      title: 'Лимит исчерпан',
      hint: 'Пора предложить тариф',
      empty: 'Никто не упёрся в бесплатный лимит.',
    },
    waitingManager: {
      title: 'Ждут менеджера',
      hint: 'HITL-очередь',
      empty: 'Очередь эскалаций пуста.',
    },
    widgetDisabled: {
      title: 'Виджет выключен',
      hint: 'Клиент не получает ответы',
      empty: 'Все виджеты включены.',
    },
    moreInClients: (count) => `Ещё ${count} в клиентах`,
    clinicNotSet: 'Компания не указана',
    visitorWaiting: 'Посетитель ждёт ответа',
    plansLine: (names) =>
      `Тарифы: ${names}. Активация — в карточке «Лимит исчерпан» или во вкладке «Клиенты».`,
    allClients: 'Все клиенты',
    updating: 'Обновляем сигналы…',
    cro: {
      title: 'CRO: ежедневный план',
      status: { red: 'Критично', yellow: 'Риск', green: 'Норма' },
      nextAction: 'Следующее действие',
      blockers: 'Что блокирует выручку',
      open: 'Открыть',
      sourceAgent: (time) => `План из запуска CRO ${time}`,
      sourceRules: 'Рассчитано по правилам, без модели',
      dataGaps: 'Дыры в данных',
      moneyAtRisk: (amount) => `Под риском: ${amount}`,
      loading: 'CRO считает выручку…',
      error: 'CRO временно недоступен: остальные сигналы показаны.',
    },
    watchdog: {
      title: 'Watchdog',
      status: { ok: 'Норма', warn: 'Внимание', red: 'Критично' },
      checkedAt: (time) => `Проверено ${time}`,
      open: 'Открыть',
      allClear: 'Все три проверки чистые: задачи, очередь и ошибки.',
      loading: 'Watchdog проверяет задачи, очередь и ошибки…',
      error: 'Watchdog временно недоступен: остальные сигналы показаны.',
      dataGaps: 'Данные неполные',
      checks: {
        'overdue-tasks': 'Задачи',
        'stale-queue': 'Очередь',
        'critical-errors': 'Ошибки',
        'llm-providers': 'Провайдеры LLM',
        'agent-downtime': 'Простой агентов',
      },
      providersTitle: 'Провайдеры LLM',
      providerStates: {
        ok: 'отвечает',
        degraded: 'сбои',
        down: 'не отвечает',
        unknown: 'нет вызовов',
        unconfigured: 'не настроен',
      },
      downtime: 'Простой',
    },
  },
  kpi: {
    mrr: 'MRR',
    paidClients: 'Платные клиенты',
    paidGoal: 'Цель 10 клиентов',
    leads30: 'Лиды за 30 дней',
    dialogs30: 'Диалоги за 30 дней',
    toPrevMonth: (amount) => `к началу месяца · ${amount}`,
    toPrev30: 'к прошлым 30 дням',
    freeToPaid: (percent) => `Free→Paid: ${percent}`,
    excludedDemoLeads: (count) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      const phrase =
        mod10 === 1 && mod100 !== 11
          ? 'тестовая заявка исключена'
          : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
            ? 'тестовые заявки исключены'
            : 'тестовых заявок исключено';
      return `${count} ${phrase} из метрик`;
    },
  },
  pulse: {
    heading: 'Пульс продукта',
    updated: (time) => `Обновлено ${time}`,
    refresh: 'Обновить пульс',
    healthTitle: 'Здоровье продукта',
    scoreSuffix: 'из 100',
    bands: {
      critical: 'Критично',
      watch: 'Внимание',
      stable: 'Стабильно',
      strong: 'Сильно',
    },
    components: {
      revenue: 'Выручка',
      conversion: 'Конверсия',
      retention: 'Удержание',
      engagement: 'Вовлечённость',
      growth: 'Рост',
    },
    groups: {
      b2b: 'Люди (B2B)',
      b2a: 'Агенты (B2A)',
      ops: 'Ops',
    },
    caps: {
      'x402-disabled': (limit) =>
        `x402 выключен: оценка B2A и итог ограничены ${limit} (нет приёма платежей).`,
      'settle-rate': (limit) => `Settle rate ниже 80%: B2A ограничен ${limit}.`,
      'no-settle-72h': (limit) => `Нет успешного settle 72 ч: B2A ограничен ${limit}.`,
    },
    evidence: {
      b2b: (mrr, target) => `MRR ${mrr} / ${target}`,
      b2a: (revenue, target, settle) => `USDC ${revenue} / ${target} · settle ${settle}`,
    },
    howCalculated: 'Как считается',
    formula:
      'Итог — взвешенная сумма трёх групп: люди 35%, агенты 45%, ops 20%. Сверху действуют жёсткие ограничения.',
    weightLine: (label, weight, score) => `${label} (${weight}%): ${score}/100`,
    targets:
      'Цели: 10 платных клиентов и $290 MRR (SKU $29), конверсия 20%, удержание 90%; B2A — 100 вызовов и $100 USDC за 30 дней, settle 95%, 3 плательщика. MRR считается только в USD.',
    operationsEvidence: (waiting, errors, warnings) =>
      `HITL: ${waiting} · ошибок: ${errors} · предупреждений: ${warnings}`,
    insufficientData: 'Нет базы сравнения — компонент получил нейтральные 50.',
    lowConfidence: 'Неполные данные: оценка приблизительная.',
    lowConfidenceWithWarnings: (count) => `Неполные данные: предупреждений в метриках — ${count}.`,
    metrics: {
      billableClients: 'Платные',
      activeConversion: 'Free → Paid (активные)',
      activeConversionHint: (percent) => `${percent} от всех аккаунтов`,
      activeConversionCount: (paid, total) => `${paid} из ${total} аккаунтов`,
      expired: (count) => `Просрочено: ${count}`,
      expiring: (count) => `Истекает: ${count}`,
    },
    actions: {
      heading: 'Что делать на этой неделе',
      why: 'Почему',
      impact: 'Эффект',
      success: 'Метрика успеха',
      effort: 'Усилие',
      confidence: 'Уверенность',
      open: 'Открыть',
      effortLabels: { S: 'S · быстро', M: 'M · средне', L: 'L · долго' },
      confidenceLabels: { low: 'низкая', medium: 'средняя', high: 'высокая' },
      rulesNote: 'Рекомендации детерминированные: правила по health score, без LLM.',
      ruOnlyNote: 'Тексты рекомендаций — RU (Phase 1).',
    },
  },
  opsPanel: {
    heading: 'Ops · LLM, ошибки и предупреждения',
    subtitle:
      'Технический контур продукта: токены и фолбэки моделей, ошибки API и источники, которые не прочитались. Бизнес-метрики живут в «Аналитике».',
    refresh: 'Обновить Ops',
    noWarnings: 'Предупреждений нет: все источники прочитаны.',
    loadError: 'Не удалось загрузить Ops-метрики.',
  },
  metricsUi: {
    noBase: 'нет базы',
    deltaUp: (percent) => `Рост на ${percent}`,
    deltaDown: (percent) => `Снижение на ${percent}`,
    peak: (value) => `пик ${value}`,
    vsPrev: 'к прошлому периоду',
  },
  b2aWidget: {
    heading: 'B2A · агентские платежи',
    subtitle:
      'USDC на Base: вызовы, успешные settle и плательщики. Отдельно от B2B — у агентов другая единица учёта, не MRR.',
    revenue24h: 'USDC за 24 ч',
    calls24h: 'Вызовов 24 ч',
    settleRate24h: 'Settle 24 ч',
    payers30d: 'Плательщики 30 дн.',
    revenue30d: 'За 30 дней',
    failed24h: 'Сбои 24 ч',
    repeat: (count) => `повторных: ${count}`,
    concentration: (pct) => `топ-1: ${pct} выручки`,
    lastPayment: (amount, at) => `Последний: ${amount} · ${at}`,
    noPayments: 'Оплат ещё не было',
    noPaymentsHint: '402-челленджи пока не логируются — верх воронки появится на этапе 3.',
    noData: 'Нет данных',
    unavailable: 'Журнал x402 недоступен',
    unavailableHint: 'Проверьте Supabase и миграцию 126_x402_payments.sql — нули здесь были бы враньём.',
    truncated: 'Выборка 500 строк — суммы могут быть занижены.',
    settleHint: (success, failed) => `${success} успешных · ${failed} отказов за 30 дней`,
    openPayments: 'Открыть платежи',
    uptime: 'Uptime',
    bazaar: 'Bazaar',
    challengeRate: '402 → settle',
    facilitatorErrors: 'Ошибки фасилитатора',
    noProbes: 'проб нет',
    latencyP95: 'p95',
    audienceLabel: 'Аудитория',
    audienceAll: 'Все',
    audienceB2b: 'Люди (B2B)',
    audienceB2a: 'Агенты (B2A)',
  },
  analytics: {
    heading: 'Аналитика',
    subtitle:
      'Внутренние метрики из Supabase: деньги, воронка, диалоги, HITL и системные события. Без внешних счётчиков.',
    subtitleB2a:
      'Только агентский поток: USDC, settle rate, плательщики и 402→settle. B2B-метрики скрыты — переключите «Люди» или «Все».',
    storageSupabase: 'Supabase',
    storageFile: 'Файловый fallback',
    emptyTitle: 'Метрик пока нет',
    emptyText:
      'API вернул пустой ответ. Проверьте, что сайт запущен на серверной версии, а миграция 003 выполнена в Supabase.',
    updating: 'Обновляем метрики…',
    conversionFreeToPaid: (percent) => `Конверсия Free→Paid: ${percent}`,
    registrationsTitle: 'Регистрации',
    registrationsSubtitle: 'Новые аккаунты за последние 30 дней',
    registrationsSparkline: 'График регистраций за 30 дней',
    registrationsDelta: 'в прошлых 30 днях',
    dialogsSparkline: 'Динамика диалогов за 30 дней',
    funnelTitle: 'Воронка',
    funnelSubtitle: 'Регистрация → база знаний → первый диалог → оплата',
    funnelStart: 'начало воронки',
    funnelNoLoss: 'потерь нет',
    funnelToStep: (label) => `к шагу «${label}»`,
    widgetTitle: 'Конверсия виджета',
    widgetSubtitle: 'Открытие → сообщение → форма → заявка',
    noData: 'нет данных',
    widgetTableNoteBefore: 'Таблица ',
    widgetTableNoteCode: 'widget_events',
    widgetTableNoteAfter: ' ещё не создана — показан файловый счётчик. Выполните миграцию 007.',
    widgetOpens: 'Открытия',
    widgetMessages: 'Сообщения',
    widgetForms: 'Формы',
    widgetBookings: 'Заявки',
    widgetBookingsTotal: 'Заявки (накоп.)',
    widgetPercentNoteBefore: 'Проценты появятся после миграции ',
    widgetPercentNoteCode: '007_analytics.sql',
    widgetPercentNoteAfter:
      ': старый файловый счётчик накопительный и не делит открытия по периодам.',
    openToBooking: 'Из открытия в заявку:',
    formToBooking: 'Из формы в заявку:',
    b2aDailyTitle: 'x402: успешные и неуспешные вызовы',
    b2aDailySubtitle:
      'Оплата вызовов агентами по дням. Успех — деньги списаны; отказ — settle не прошёл или обработчик упал.',
    b2aSuccess: 'Успешные',
    b2aFailed: 'Отказы',
    b2aEmpty: 'За окно нет попыток оплаты.',
    b2aRangeAria: 'Период графика x402',
    b2aRange7: '7 дней',
    b2aRange30: '30 дней',
    b2aRange90: '90 дней',
    llmTitle: 'LLM и HITL',
    llmSubtitle: 'Запросы к модели, токены и эскалации менеджеру',
    llmRequests: 'Запросов',
    llmTokens: 'Токенов',
    llmFallbacks: 'Фолбэков 402',
    llmErrors: 'Ошибок API',
    promptCompletion: 'prompt / completion',
    hitl30: 'HITL за 30 дней:',
    waitingNow: 'Ждут сейчас:',
    parserTitle: 'Активность парсера',
    parserSubtitle: 'Проверено сайтов и найдено чужих виджетов',
    parserSites: 'Сайтов',
    parserWidgets: 'Виджетов',
    parserScans: 'Сканов',
    parserByWidget: 'По типам виджетов',
    parserRecent: 'Последние находки',
    errorsTitle: 'Последние ошибки API',
    errorsSubtitle: 'LLM и системные сбои из журнала admin_actions',
    errorsNone: 'Ошибок за период нет.',
    thTime: 'Время',
    thSource: 'Источник',
    thError: 'Ошибка',
    warningsTitle: 'Что стоит знать',
    snapshot: (date, days) => `Снимок: ${date} · период ${days} дней`,
    dataSupabase: 'Данные из Supabase',
    dataFiles: 'Часть данных из файлов',
    siteViewsTitle: 'Просмотры',
    siteViewsSubtitle: 'Просмотры страниц за 30 дней',
    siteViewsSparkline: 'График просмотров за 30 дней',
    siteViewsDeltaLabel: 'к прошлым 30 дням',
    siteViewsEmpty: 'Просмотров пока нет',
    siteDeviceMobile: 'С телефона',
    siteDeviceDesktop: 'С компьютера',
    siteDeviceTablet: 'Планшеты',
    siteSourcesTitle: 'Источники трафика',
    siteSourcesSubtitle: 'Топ-5 за 30 дней',
    siteSourcesEmpty: 'Данных пока нет — переходы появятся после первых визитов.',
    siteSourcesRest: (count, views) => `ещё источников: ${count} · просмотров: ${views}`,
    sitePathsTitle: 'Популярные страницы',
    sitePathsSubtitle: 'Топ-5 за 30 дней',
    sitePathsEmpty: 'Страниц пока нет.',
    siteSourceName: (id) =>
      (
        {
          direct: 'Прямые',
          google: 'Google',
          yandex: 'Яндекс',
          telegram: 'Telegram',
          linkedin: 'LinkedIn',
          facebook: 'Facebook',
          instagram: 'Instagram',
          email: 'E-mail',
          other: 'Другое',
        } as Record<string, string>
      )[id] ?? 'Другое',
    siteTableNoteBefore: 'Таблица ',
    siteTableNoteCode: 'site_analytics',
    siteTableNoteAfter:
      ' ещё не создана — счётчик просмотров не пишет. Выполните миграцию 059.',
    deepEyebrow: 'Деньги и спрос',
    deepHeading: 'Куда идут деньги и что сканирует рынок',
    deepSubtitle: (days) => `Период ${days} дней · USD · Тбилиси`,
    deepLegacyNote:
      'Графики считаются по книге заказов; верхние KPI — по живым подпискам. Это разные величины.',
    deepRevenueTitle: 'Деньги по агентам',
    deepRevenueSubtitle: 'Оплачено за период',
    deepRevenueModeRevenue: 'Выручка',
    deepRevenueModeRuns: 'Запуски',
    deepRevenueEmpty: 'Продаж пока нет',
    deepRevenueEmptyHint: 'Показаны запуски: карточка станет денежной после первого оплаченного заказа.',
    deepRevenueOnlySubscription:
      'Продан только доступ Agent OS — агентов пока не покупали. Подписка учтена отдельно.',
    deepRevenueSubscription: 'Подписка Agent OS',
    deepRevenueNoSubscription: 'Подписка не продавалась',
    deepRevenueRestRevenue: (count, money) => `Остальные (${count}) · ${money}`,
    deepRevenueRestRuns: (count, runs) => `Остальные (${count}) · ${runs} запусков`,
    deepRevenueRunsDetail: (runs, success) => `${runs} запусков · успешных ${success}`,
    deepRevenueLeader: 'лидер',
    deepRevenueUnavailable: 'Книга заказов недоступна — примените миграцию 106.',
    deepRevenueAria: (summary) => `Деньги по агентам: ${summary}.`,
    deepDemandTitle: 'Спрос по нишам',
    deepDemandSubtitle: 'Сканирования AEO за период',
    deepNiche: {
      dental: 'Клиники',
      medical: 'Медицина',
      ecommerce: 'E-commerce',
      hotel: 'Отели',
      legal: 'Юр. услуги',
      realestate: 'Недвижимость',
      education: 'Образование',
      agency: 'Агентства',
      saas: 'SaaS',
      other: 'Прочее',
      unknown: 'Не определено',
    },
    deepDemandScans: (count) => `сканов: ${count}`,
    deepDemandScansShort: 'сканов',
    deepDemandSites: (count) => `сайтов: ${count}`,
    deepDemandRest: (count) => `ещё ниш: ${count}`,
    deepDemandSparse: (count) => `Мало данных: ${count} сканов`,
    deepDemandEmpty: 'Сканов AEO пока нет',
    deepDemandEmptyHint: 'Запустите AEO-агента — распределение появится после первых сканирований.',
    deepDemandUnavailable: 'Сканы AEO недоступны — примените миграцию 101.',
    deepDemandHeuristic: (version) =>
      `Ниша определена по домену — эвристика v${version}. «Не определено» не выброшено.`,
    deepDemandAria: (summary) => `Спрос по нишам: ${summary}.`,
    deepMarginTitle: 'Маржа AI',
    deepMarginSubtitle: 'Расход на токены против выручки',
    deepMarginRevenue: 'Выручка',
    deepMarginCost: 'Расход',
    deepMarginValue: 'Маржа',
    deepMarginPositive: (percent) => `Маржа +${percent}`,
    deepMarginNegative: (percent) => `Убыток ${percent}`,
    deepMarginCoverage: (priced, total) => `Покрытие телеметрии ${priced} из ${total}`,
    deepMarginCoverageWarn: (missing) =>
      `Расход — это минимум: у ${missing} прогонов нет цены. Виджет, аутрич и краулер не пишут стоимость вовсе.`,
    deepMarginEmpty: 'Нет ни выручки, ни расхода за период',
    deepMarginNoRevenue: (money) => `Расход без выручки: −${money}`,
    deepMarginWhere: 'Где в минусе',
    deepMarginNone: 'Убыточных товаров нет',
    deepMarginUnattributed: (money) => `Не атрибутировано: ${money} расхода`,
    deepMarginAria: (summary) => `Маржа AI: ${summary}.`,
    deepMarginUnavailable: 'Нет данных о заказах и прогонах — график не построен.',
  },
  clients: {
    heading: 'Клиенты',
    subtitleBefore: 'Аккаунты из ',
    subtitleCode: 'data/accounts.json',
    subtitleAfter: '. Пароли и ключи в таблицу не попадают.',
    accountCount: (count) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      if (mod10 === 1 && mod100 !== 11) return `${count} аккаунт`;
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} аккаунта`;
      return `${count} аккаунтов`;
    },
    searchLabel: 'Поиск по email, компании или домену',
    searchPlaceholder: 'Поиск по email, компании или домену',
    statusFilterAria: 'Фильтр по статусу',
    filters: {
      all: 'Все статусы',
      active: 'Активные',
      trial: 'Пробные',
      limit: 'Лимит исчерпан',
      disabled: 'Виджет выключен',
      expired: 'Оплата истекла',
      blocked: 'Заблокированные',
    },
    shownOf: (visible, total) => `${visible} из ${total}`,
    emptyTitle: 'Аккаунтов пока нет',
    emptyText:
      'Как только клиент зарегистрируется, его аккаунт появится в этой таблице — с тарифом и расходом диалогов.',
    notFoundTitle: 'Ничего не найдено',
    notFoundText:
      'По этому запросу и статусу аккаунтов нет. Сбросьте фильтры, чтобы увидеть весь список.',
    resetFilters: 'Сбросить фильтры',
    tableCaption: 'Список аккаунтов клиентов',
    thClient: 'Клиент',
    thPlan: 'Тариф',
    thLevel: 'Уровень',
    thPaid: 'Оплата',
    thDialogs: 'Диалоги',
    thStatus: 'Статус',
    thActions: 'Действия',
    expiringSoon: 'Истекает',
    actionPlan: 'Активировать тариф',
    actionCard: 'Открыть карточку',
    since: (date) => `с ${date}`,
    clinic: 'Компания',
    domain: 'Домен',
    unlimited: 'без лимита',
    activated: (plan, email) => `Тариф «${plan}» активирован для ${email}.`,
    activatedTelegram: (plan, email, error) =>
      `Тариф «${plan}» активирован для ${email}. Уведомление в Telegram не ушло: ${error}.`,
    telegramUnknown: 'неизвестная ошибка',
    updating: 'Обновляем список…',
  },
  activatePlan: {
    trigger: 'Тариф',
    title: 'Активировать тариф',
    subtitle: (name, plan) => `${name} · сейчас ${plan}`,
    closeAria: 'Закрыть',
    planLabel: 'Тариф',
    planOption: (label, amount) => `${label} — $${amount} / месяц`,
    amountLabel: 'Сумма, USD',
    productLabel: 'Партнёрский продукт',
    productNone: 'Без продукта — 20%',
    productOption: (label, rate) => `${label} — ${rate}% партнёру`,
    dateLabel: 'Дата оплаты',
    methodLabel: 'Способ оплаты',
    noteLabel: 'Заметка',
    noteOptional: '— необязательно',
    notePlaceholder: 'Например: оплата за ноябрь, счёт №14',
    hint: 'Тариф изменится сразу. Платёж попадёт в журнал, а в Telegram уйдёт уведомление с суммой и способом оплаты.',
    amountError: 'Укажите корректную сумму',
    dateError: 'Укажите дату оплаты',
    submitError: 'Не удалось активировать тариф',
    submitting: 'Активируем…',
    submit: 'Активировать тариф',
  },
  leadParser: {
    statuses: {
      success: 'Успех',
      empty: 'Без виджета',
      error: 'Ошибка',
    },
    summary: (total, found, errors) =>
      `Проверка завершена: сайтов ${total}, с виджетом ${found}, ошибок ${errors}.`,
    checked: 'Проверено',
    withWidget: 'С виджетом',
    withoutWidget: 'Без виджета',
    errors: 'Ошибки',
    formTitle: 'Сайты для проверки',
    formSubtitle: 'По одному URL в строке. Проверяем только HTML страницы.',
    urlsAria: 'Список URL — каждый с новой строки',
    hint: 'Таймаут 10 с · пауза 1 с между сайтами',
    insertExample: 'Вставить пример',
    invalidUrls: (preview, hasMore) => `Не удалось распознать URL: ${preview}${hasMore ? ' и ещё…' : ''}`,
    emptyError: 'Добавьте хотя бы один URL — по одному в строке.',
    limitError: (max) => `За один запуск можно проверить не больше ${max} сайтов.`,
    checking: (elapsed) => `Проверяю… ${elapsed}`,
    start: 'Начать поиск',
    signatures: 'Сигнатуры: JivoSite, Intercom, Crisp, Chatra, Bitrix24, Tawk.to, LiveChat, Zendesk.',
    results: 'Результаты',
    inProgress: 'Идёт проверка…',
    siteCount: (count) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      if (mod10 === 1 && mod100 !== 11) return `${count} сайт`;
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} сайта`;
      return `${count} сайтов`;
    },
    clear: 'Очистить',
    apiUnavailable: (status) =>
      `API парсера недоступен (HTTP ${status}). На статическом стенде серверные роуты не работают.`,
    apiError: (status) => `Ошибка API (HTTP ${status})`,
    cancelled: 'Поиск отменён. Запросы, которые уже ушли на сайты, допишутся в файл.',
    failed: 'Не удалось выполнить поиск',
    notSaved: (reason) => `Результаты не сохранены: ${reason}`,
    saveError: 'ошибка записи файла',
    saved: (count) => `Найденные виджеты сохранены в data/found-chats.json (+${count}).`,
    emptyTitle: 'Пока пусто',
    emptyText:
      'Вставьте список сайтов слева и запустите проверку. Найденные виджеты появятся здесь и сохранятся в data/found-chats.json.',
    tableCaption: 'Результаты проверки сайтов на чат-виджеты',
    thUrl: 'URL',
    thWidget: 'Найденный виджет',
    thStatus: 'Статус',
    widget: 'Виджет',
    underOneSecond: '<1 с',
    seconds: (value) => `${value} с`,
  },
  datasets: ADMIN_DATASETS_RU,
  pipelines: ADMIN_PIPELINES_RU,
  agentops: ADMIN_AGENTOPS_RU,
  competitors: {
    heading: 'Конкуренты',
    subtitle:
      'Кого смотрим и что можно забрать в продукт: фичи, форматы контента, SEO-ходы и упаковка цены.',
    add: 'Добавить',
    addTitle: 'Новый конкурент',
    addDescription: 'Вставьте адрес сайта — анализ запустится сразу после добавления.',
    urlLabel: 'Адрес сайта',
    urlPlaceholder: 'competitor.ge',
    urlHint: 'Домен достаточно: схему и путь добавим сами.',
    nameLabel: 'Название',
    namePlaceholder: 'Подставим из сайта',
    segmentLabel: 'Сегмент',
    segmentPlaceholder: 'AI-агентства',
    tagsLabel: 'Теги',
    tagsPlaceholder: 'aeo, widgets',
    notesLabel: 'Заметка',
    notesPlaceholder: 'Почему смотрим',
    submit: 'Добавить',
    cancel: 'Отмена',
    launchFailed: 'Не удалось добавить конкурента',
    duplicate: 'Этот конкурент уже добавлен',
    limit: 'В MVP можно добавить не больше 50 конкурентов',
    loading: 'Загружаем конкурентов…',
    error: 'Не удалось загрузить конкурентов',
    retry: 'Повторить',
    empty: 'Пока никого',
    emptyHint: 'Добавьте первого конкурента — покажем, что у него получается лучше.',
    emptyFiltered: 'Никого нет по этому фильтру',
    searchLabel: 'Поиск',
    searchPlaceholder: 'Имя или домен',
    filters: { all: 'Все', active: 'Активные', running: 'В работе', archived: 'Архив' },
    statuses: {
      idle: 'Не анализировался',
      running: 'В работе',
      done: 'Готово',
      failed: 'Ошибка',
      paused: 'Пауза',
      archived: 'Архив',
    },
    score: 'AEO-балл',
    ideas: 'Идей',
    lastRun: 'Анализ',
    neverRun: 'не запускался',
    open: 'Открыть',
    run: 'Запустить',
    runAgain: 'Повторить',
    running: 'Идёт анализ',
    analyzing: 'Анализируем…',
    edit: 'Изменить',
    save: 'Сохранить',
    saved: 'Сохранено',
    archive: 'В архив',
    restore: 'Вернуть',
    delete: 'Удалить',
    deleteConfirm: 'Удалить конкурента и все его отчёты?',
    deleteCancel: 'Отмена',
    progress: {
      title: 'Анализируем конкурента',
      phases: {
        fetch: 'Читаем сайт',
        pages: 'Страницы',
        analyze: 'Сравниваем',
        build: 'Собираем отчёт',
      },
      label: (phase, done, total) => `${phase} · ${done}/${total}`,
      autoRefresh: 'Страница обновится сама',
    },
    report: {
      back: 'К конкурентам',
      aeo: 'AEO-балл',
      analyzed: 'Анализ',
      summary: 'Сводка',
      audience: 'Кому',
      theirEdge: 'Их край',
      ourAngle: 'Наш угол',
      takeaways: 'Что забрать в продукт',
      categories: {
        feature: 'Фича',
        content: 'Контент',
        seo: 'SEO',
        pricing: 'Цены',
        ux: 'UX',
        gtm: 'Рынок',
      },
      all: 'Все',
      what: 'Что у них',
      why: 'Почему нам',
      how: 'Как повторить',
      source: 'Источник',
      copy: 'Скопировать',
      copied: 'Скопировано',
      copyAll: 'Скопировать всё',
      doNotCopy: 'Не копировать',
      limitations: 'Ограничения',
      tech: 'Детали анализа',
      generatedBy: 'Сгенерировано',
      tokens: (count) => `${count} токенов`,
      cost: (usd) => `$${usd}`,
      disclaimer:
        'Отчёт — мнение модели по прочитанным страницам, а не факт. Не копируйте бренд, логотипы и тексты дословно: это чужой контент.',
      failedTitle: 'Анализ не удался',
      failedHint: 'Сайт не прочитан или модель не ответила. Проверьте адрес и повторите.',
      notReady: 'Отчёт ещё не готов',
      quality: (kept, proposed) => `Подтверждено ${kept} из ${proposed}`,
      languageNote: 'Отчёт сгенерирован на другом языке',
    },
  },
  agents: {
    heading: 'Агенты',
    subtitle: 'Командный центр: запускайте агентов прямо из карточки, читайте отчёт модели и следите за ценностью.',
    neverRun: 'ещё не запускался',
    loading: 'Загружаем агентов…',
    empty: 'Агентов нет. Выполните миграцию 008 или создайте файл data/agents.json.',
    running: 'работает',
    idle: 'свободен',
    tasks: 'Задач',
    runs: 'Запусков',
    success: 'Успех',
    lastRun: (date) => `Последний запуск: ${date}`,
    lastRunLabel: 'Последний запуск',
    noRuns: 'Запусков ещё не было.',
    taskFallback: 'Задача',
    runButton: 'Запустить',
    runStarting: 'Запускаем…',
    stubBadge: 'В разработке',
    stubRunHint: 'Агент в разработке — запуск ещё недоступен.',
    value: 'Ценность',
    reports: (count) => `Отчётов: ${count}`,
    outreach: {
      notice: (created, skipped, failed) =>
        `Черновиков создано: ${created}, пропущено: ${skipped}, ошибок: ${failed}.`,
      followUpNotice: (created, awaiting, notDue, completed) =>
        `Follow-up: создано ${created}. Ждут первого одобрения: ${awaiting}, ещё не по сроку: ${notDue}, финал уже одобрен: ${completed}.`,
      followUpButton: 'Follow-up',
      followUpHint: 'Следующий шаг для уже одобренных проспектов. Нужен уровень Super Smart.',
      openQueue: 'Открыть очередь',
    },
    outreachCopywriter: {
      title: 'Outreach Copywriter',
      description: 'Генерирует персонализированные холодные письма на основе AEO-аудита сайта.',
    },
    generateEmail: {
      urlLabel: 'URL сайта',
      urlPlaceholder: 'Введите адрес сайта',
      targetNameLabel: 'Название компании',
      targetNamePlaceholder: 'Введите название компании',
      languageLabel: 'Язык',
      generate: 'Сгенерировать',
      success: 'Письмо успешно сгенерировано',
    },
    resultTitle: 'Отчёт агента',
    resultSubtitle: 'Ответ модели по роли и задаче агента. Сохранён в истории запусков.',
    resultValue: 'Ценность создана',
    resultEmpty: 'Модель не вернула текст. Попробуйте запустить ещё раз.',
    downloadPdf: 'Скачать PDF',
    aeo: {
      title: 'AEO-Агент',
      description: 'Полный аудит: 24 проверки, до трёх конкурентов и опрос моделей.',
      openReport: 'Открыть отчёт',
      scanning: 'Сканируем',
      scanning24: 'Сканируем 24 параметра',
      building: 'Собираем отчёт…',
      scanningPhase: (phase, done, total) => `Сканируем: ${phase} ${done}/${total}`,
      phases: {
        site: 'Сайт',
        competitors: 'Конкуренты',
        probes: 'Ответы ИИ',
        build: 'Сборка',
      },
      runTitle: 'Новый аудит',
      urlLabel: 'Адрес сайта',
      urlPlaceholder: 'clinic.ge',
      competitorsLabel: 'Конкуренты',
      competitorsPlaceholder: 'a-clinic.ge, b-dental.ge',
      clientLabel: 'Название клиента',
      clientPlaceholder: 'Клиника «Смайл»',
      orderIdLabel: 'ID заказа (необязательно)',
      orderIdPlaceholder: 'UUID заказа из Telegram',
      orderIdHint: 'Вставьте ID заказа — аккаунт, email и сайт подтянутся сами.',
      orderIdResolving: 'Ищем заказ…',
      orderIdLookupRequired: 'Проверьте заказ: нажмите Enter или выйдите из поля',
      orderIdNotFound: 'Заказ не найден',
      orderIdNotAeo: 'Этот заказ не на аудит',
      orderIdNotPaid: 'Заказ ещё не оплачен — запуск запрещён',
      orderIdNoAccount: 'Аккаунт заказа не найден',
      orderIdNoEmail: 'Email не указан',
      orderIdNoSite: 'сайт не сохранён',
      orderIdStatus: (status) => `Заказ: ${status}`,
      orderIdSiteLocked: 'Сайт взят из заказа: под этим заказом сканируем только его.',
      submit: 'Запустить',
      cancel: 'Отмена',
      launchFailed: 'Не удалось запустить аудит',
      pageTitle: 'AEO-отчёт',
      back: 'К агентам',
      statusDone: 'Готово',
      statusFailed: 'Ошибка',
      urlInvalid: 'Укажите домен, например clinic.ge',
      urlPrivate: 'Внутренние адреса и частные сети запрещены',
      urlHttps: 'Нужен https:// — по http данные идут открытым текстом',
      competitorsHint: 'Домен, а не бренд: semrush.com. До трёх, через запятую или Enter',
      competitorsInvalid: 'Не похоже на домен',
      competitorsPrivate: 'Внутренний адрес',
      competitorsOwnSite: 'Это сайт аудита',
      competitorsDuplicate: 'Уже добавлен',
      competitorsLimit: 'Больше трёх не учитываем',
      competitorsRemove: (value) => `Удалить конкурента ${value}`,
      scoreLabel: 'Балл',
      trendLabel: 'Динамика · 30 дней',
      capNote: (cap) =>
        `Балл ограничен потолком рубрики (${cap}): сайт закрыт от AI-краулеров или от индексации. Сначала верните доступ, потом исправляйте остальное.`,
      leader: 'лидер',
      competitorMissing: 'Конкурент не задан',
      competitorsCount: (used, total) => `${used} из ${total}`,
      addCompetitors: 'Добавить конкурентов',
      moneyTitle: 'Бизнес-влияние',
      moneyModel: 'модель',
      perMonth: '/ мес',
      targetPrefix: 'Разрыв с',
      targetBenchmark: 'верхним квартилем базы',
      targetCompetitor: 'лучшим конкурентом',
      targetAbsolute: 'потенциалом при исправлении всех провалов',
      moneyUnavailableTitle: 'Деньги пока не считаем',
      moneyUnavailableBenchmark: 'Мало завершённых аудитов — нет базы для перцентиля (нужно 20+)',
      moneyUnavailableCompetitors: 'Конкуренты не прочитаны — не с чем сравнивать',
      moneyUnavailableHint: 'Баллы и план правок ниже всё равно рабочие.',
      assumptionsSummary: 'Допущения расчёта',
      planDone: 'Все 24 проверки пройдены',
      pointsGain: (points) => {
        const mod10 = points % 10;
        const mod100 = points % 100;
        const word =
          mod10 === 1 && mod100 !== 11
            ? 'балл'
            : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
              ? 'балла'
              : 'баллов';
        return `+${points} ${word}`;
      },
      efforts: { fast: 'быстро', medium: 'средне', slow: 'долго' },
    },
    passport: {
      open: 'Паспорт агента',
      title: 'Паспорт агента',
      subtitle: 'Роль, регламент и история. Запуск отсюда — тот же, что с карточки.',
      roleLabel: 'Роль',
      roleNames: {
        worker: 'Исполнитель',
        orchestrator: 'Планировщик',
      },
      whatItDoes: 'Что делает',
      frequencyLabel: 'Частота',
      priorityLabel: 'Приоритет',
      categoryLabel: 'Категория',
      runButton: 'Запустить',
      runStarting: 'Запускаем…',
      tabs: {
        label: 'Разделы паспорта',
        overview: 'Обзор',
        stack: 'Стек',
        history: 'История',
      },
      overview: {
        reports: 'Отчёты',
        reportsHint: 'создано моделью',
        lastRun: 'Последний запуск',
        success: 'Успех',
        successHint: (ok, total) => `${ok} из ${total}`,
        tasks: 'Задач',
        schedule: 'Регламент',
        runHint:
          'Запуск отсюда — тот же обработчик, что на карточке: отчёт появится в истории.',
      },
      stack: {
        modelLabel: 'Модель',
        modelText: 'Текстовая',
        modelVision: 'Vision',
        chainHint:
          'Отвечает первая доступная ступень, следующая — резерв на ошибки провайдера. Реально ответившая модель пишется в аудит запуска.',
        toolsLabel: 'Данные и инструменты',
        noTools: 'Внешних источников нет: роль работает по описанию и инструкции задачи.',
        memoryLabel: 'Память',
        memoryText:
          'Последние пять уроков из отклонённых отчётов подмешиваются в промпт — роль не повторяет одну и ту же ошибку.',
        approvalLabel: 'Требует одобрения',
        approvalText: 'Модель ничего не отправляет. Черновик ждёт решения человека в очереди действий.',
        stubTitle: 'Рантайма ещё нет',
        stubText:
          'У роли нет промпта и инструментов — стек появится вместе с запуском. Кнопка «Запустить» заблокирована.',
        tools: {
          'site-seo': {
            label: 'Сайт студии',
            detail: 'Sitemap и мета-теги getmono.site читаются перед запуском.',
          },
          'link-crawl': {
            label: 'Обход ссылок',
            detail: 'Живой обход внутренних ссылок; битые попадают в отчёт как факт.',
          },
          'leads-db': {
            label: 'База заявок',
            detail: 'Последние заявки из landing_leads с датами и источниками.',
          },
          'metrics-db': {
            label: 'Бизнес-метрики',
            detail: 'Лиды, задачи и оплаты из Supabase — без выдуманных цифр.',
          },
          'error-corpus': {
            label: 'Журнал ошибок',
            detail: 'Сбои из admin_actions, agent_runs, task_runs и action_queue.',
          },
          migrations: {
            label: 'Журнал миграций',
            detail: 'Сверка supabase/migrations с applied_migrations.',
          },
          screenshot: {
            label: 'Скриншот страницы',
            detail: 'Microlink снимает страницу, модель смотрит её как изображение.',
          },
          'blog-schedule': {
            label: 'График блога',
            detail: 'Даты и заголовки публикаций из content/blog/.',
          },
          'social-canon': {
            label: 'Канон соцсетей',
            detail: 'Стратегия и ритм публикаций из промптбука роли.',
          },
          'knowledge-files': {
            label: 'Файлы канона',
            detail: 'ARCHITECTURE.md, HANDOFF.md и привязанные документы репозитория.',
          },
          'pricing-canon': {
            label: 'Канон цен',
            detail: 'Тарифы из data/offers.ts — те же, что видит клиент на сайте.',
          },
          'cro-briefing': {
            label: 'Срез выручки',
            detail: 'MRR, очередь действий, лиды, счета и расход API.',
          },
          'outreach-pipeline': {
            label: 'Аутрич-пайплайн',
            detail: 'Проспекты и дедупликация в Supabase; на выходе — черновики в очереди.',
          },
          'tenant-site': {
            label: 'Сайт клиента',
            detail: 'Публичные страницы сайта клиента по его account_id.',
          },
          'tenant-leads': {
            label: 'Заявки клиента',
            detail: 'Заявки только этого клиента.',
          },
          'tenant-metrics': {
            label: 'Метрики клиента',
            detail: 'Лиды и оплаты только этого клиента.',
          },
          'tenant-context': {
            label: 'Данные клиента',
            detail: 'Название, домен и показатели получателя сообщения.',
          },
          'prospect-sites': {
            label: 'Сайты проспектов',
            detail: 'Публичные страницы проспектов без email; адреса извлекаются без SMTP.',
          },
          'account-ledger': {
            label: 'Книга клиентов',
            detail: 'Тариф, срок оплаты и последний платёж; сумма долга не хранится.',
          },
          'onboarding-flags': {
            label: 'Флаги онбординга',
            detail: 'Название, база знаний и сниппет плюс число диалогов.',
          },
          'platform-signals': {
            label: 'Сигналы платформы',
            detail: 'Оценки отчётов, упавшие прогоны и уроки агентов.',
          },
          'aeo-site': {
            label: 'AEO-снимок сайта',
            detail: 'JSON-LD, llms.txt, robots.txt, sitemap и FAQ-вопросы.',
          },
          'ax-site': {
            label: 'AX-снимок сайта',
            detail: 'DOM-семантика, формы, ARIA, JSON-LD, llms.txt и sitemap — факты для контракта.',
          },
          'ax-repo': {
            label: 'Карта системы',
            detail: 'Роуты API, типы действий и allowlist инструментов — контракт внутренних ролей.',
          },
        },
      },
      history: {
        heading: 'Последние запуски',
        refresh: 'Обновить',
        loading: 'Читаем историю…',
        empty: 'Запусков ещё не было',
        emptyHint: 'Запустите агента — отчёт появится здесь, и его можно будет открыть целиком.',
        error: 'Не удалось прочитать историю',
        retry: 'Повторить',
        open: 'Открыть отчёт',
        value: 'Ценность',
      },
    },
    revenueScout: {
      title: 'Разведка рынка',
      subtitle: 'Отрасль и город. Оценки LLM — проверьте до отправки клиенту.',
      industryLabel: 'Отрасль',
      industryPlaceholder: 'Стоматологии',
      cityLabel: 'Город',
      cityPlaceholder: 'Тбилиси',
      icpLabel: 'Клиентов известно',
      icpHint: 'Если считали вручную — введите. Иначе агент даст диапазон.',
      noteLabel: 'Заметка',
      notePlaceholder: 'Источник данных или что учесть',
      warning: 'Оценки основаны на знаниях LLM. Проверьте цифры до отправки клиенту.',
      submit: 'Запустить',
      cancel: 'Отмена',
      invalid: 'Проверьте отрасль и город',
      icpInvalid: 'Число клиентов — целое от 0',
      defaultIndustry: 'Стоматологии',
      defaultCity: 'Тбилиси',
    },
    leadDeveloper: {
      title: 'Техническое задание',
      subtitle:
        'Опишите фичу — агент вернёт ТЗ для DSH. Скопируйте его до закрытия окна: открыть прошлый запуск нельзя.',
      requestLabel: 'Что построить',
      requestPlaceholder:
        'Например: Agent Marketplace — витрина внутренних агентов с карточками и запуском в один клик',
      requestHint:
        'Минимум 10 символов. Что построить, для кого и зачем — архитектуру агент выведет сам.',
      constraintsLabel: 'Ограничения',
      constraintsPlaceholder: 'Что не трогать, какие зависимости запрещены, какой тариф',
      constraintsHint: 'Необязательно. Уходит в ТЗ как рамки, а не как задача.',
      contextHint:
        'Ответ — Markdown-ТЗ для DSH: файлы, миграции, API, UI и критерии приёмки. Код агент не пишет.',
      warning:
        'ТЗ может опираться на устаревший снимок репозитория. Проверьте пути и миграции до запуска.',
      presets: {
        marketplace: 'Agent Marketplace',
        billing: 'Self-serve биллинг',
        census: 'Архитектурная перепись',
      },
      presetAria: (name) => `Подставить пример: ${name}`,
      submit: 'Составить ТЗ',
      cancel: 'Отмена',
      invalid: 'Опишите фичу: минимум 10 символов',
    },
    promptArchitect: {
      title: 'Двухфазный промпт',
      subtitle:
        'Опишите идею — агент вернёт промпт для DSH. Скопируйте его до закрытия окна: открыть прошлый запуск нельзя.',
      ideaLabel: 'Идея',
      ideaPlaceholder:
        'Например: витрина внутренних агентов с подпиской — карточки, тарифы и запуск в один клик',
      ideaHint:
        'Минимум 10 символов. Что получить и зачем — двумя-тремя предложениями, технические детали агент выведет сам.',
      constraintsLabel: 'Ограничения',
      constraintsPlaceholder: 'Что не трогать, какие зависимости запрещены, какой тариф',
      constraintsHint: 'Необязательно. Уходит в промпт как рамки, а не как задача.',
      contextHint:
        'Ответ — двухфазный промпт для DSH: Phase 1 — разведка по канону репозитория, Phase 2 — исполнение с проверками и финальной строкой git push origin main. Код агент не пишет.',
      warning:
        'Промпт может опираться на устаревший снимок репозитория. Проверьте пути и миграции до запуска в DSH.',
      presets: {
        marketplace: 'Витрина агентов с подпиской',
        billing: 'Самоподключение и оплата картой',
        onboarding: 'Онбординг клиента без менеджера',
      },
      presetAria: (name) => `Подставить пример: ${name}`,
      submit: 'Составить промпт',
      cancel: 'Отмена',
      invalid: 'Опишите идею: минимум 10 символов',
    },
    axDesigner: {
      title: 'AX-контракт системы',
      subtitle:
        'Агент проверит, сможет ли внешний AI-агент выполнить действие: найдёт формы и подписи, соберёт карту намерений и черновики файлов.',
      warning:
        'Пакет файлов не публикуется сам: JSON-LD, llms.txt и манифест попадут в очередь на одобрение. Внешние движки и авторизация не проверяются.',
      targetLabel: 'Адрес системы',
      targetPlaceholder: 'https://clinic.example или Agent OS',
      targetHint:
        'Сайт клиента для contract/acceptance или имя внутренней системы для orchestration. Один запуск — один адрес.',
      modeLabel: 'Режим',
      modes: {
        contract: {
          label: 'Контракт до дизайна',
          hint: 'Заложить машиночитаемую структуру до UX/UI: действия, состояния, разметка.',
        },
        acceptance: {
          label: 'Приёмка',
          hint: 'Проверить, выполняет ли внешний агент задачу на собранном сайте.',
        },
        orchestration: {
          label: 'Внутренняя система',
          hint: 'Спроектировать tool-контракт и handoff для ролей Agent OS.',
        },
      },
      taskLabel: 'Задача агента',
      taskPlaceholder: 'Например: записаться на чистку зубов в четверг и получить подтверждение',
      taskHint: 'Обязательна для приёмки: без задачи проверять нечего.',
      constraintsLabel: 'Ограничения',
      constraintsPlaceholder: 'Что не трогать, какая CMS, бюджет страниц',
      constraintsHint: 'Необязательно. Уходит в бриф как рамки.',
      submit: 'Собрать контракт',
      cancel: 'Отмена',
      invalidTarget: 'Укажите адрес: минимум 5 символов; для сайта — http(s)-ссылку',
      invalidTask: 'Опишите задачу агента: минимум 10 символов',
    },
    crawler: {
      title: 'Сбор базы клиник',
      subtitle:
        'Краулер пройдёт по выдаче карт и вытащит телефон, сайт и почту. Новые клиники попадут в базу, знакомые — дозаполнятся без дублей.',
      queryLabel: 'Поисковый запрос',
      queryPlaceholder: 'Например: стоматология Тбилиси',
      limitLabel: 'Сколько карточек разобрать',
      limitHint:
        'Максимум 20: одна карточка занимает 7–12 секунд, и 20 — это потолок одного запуска.',
      warning:
        'Прогон занимает минуты и поднимает браузер в контейнере на 512 МБ. Нужен CRAWLER_ENABLED=1 на сервере.',
      submit: 'Запустить сбор',
      cancel: 'Отмена',
      invalidQuery: 'Опишите запрос: минимум 3 символа',
      invalidLimit: 'Лимит — целое число от 1 до 20',
      defaultQuery: 'стоматология Тбилиси',
    },
    preflight: {
      eyebrow: 'Контекст запуска',
      required: 'Обязательно',
      optional: 'Необязательно',
      remaining: (labels) => `Осталось: ${labels.join(', ')}`,
      ready: 'Готово',
      outcomesTitle: 'Что он сделает',
      previewTitle: 'Что увидит агент',
      previewHint: 'Этот блок уйдёт в промпт. Ничего скрытого.',
      requiredError: 'Заполните поле',
      minError: (min) => `Минимум ${min} символов`,
      maxError: (max) => `Не больше ${max} символов`,
      numberError: (min, max) => `Целое число от ${min} до ${max}`,
      urlError: 'Нужна http(s)-ссылка',
      itemsError: (max) => `Не больше ${max} значений`,
      submit: 'Запустить',
      cancel: 'Отмена',
      financial: {
        title: 'Финансовая модель',
        subtitle:
          'Описание бизнеса и текущие цифры. Без них агент вернёт вопросы, а не модель.',
        warning:
          'Черновик проверяет экономист-партнёр: агент не отправляет модель клиенту.',
        outcomes: ['P&L и Cash Flow', 'Unit economics', 'Резюме для инвестора'],
        businessLabel: 'Описание бизнеса',
        businessPlaceholder: 'Чем занимается бизнес, кому и за что платит',
        businessHint: 'Минимум 20 символов.',
        numbersLabel: 'Текущие цифры',
        numbersPlaceholder: 'MRR 12k, burn 8k, CAC 300, churn 4%',
        numbersHint: 'Выручка, затраты, CAC, churn, burn, cash. Минимум 10 символов.',
        currencyLabel: 'Валюта',
        horizonLabel: 'Горизонт, мес.',
        horizonHint: 'От 3 до 24 месяцев.',
        noteLabel: 'Контекст',
        notePlaceholder: 'Раунд, цель модели, ограничения клиента',
      },
      outreach: {
        title: 'Письмо для проспекта',
        subtitle:
          'URL и компания — чтобы агент написал письмо по фактам, а не просил данные.',
        warning:
          'Проверьте факты с сайта перед отправкой: письмо уйдёт клиенту вручную.',
        outcomes: ['AEO-аудит сайта', 'Три боли и оффер', 'Письмо до 150 слов'],
        urlLabel: 'Сайт проспекта',
        urlPlaceholder: 'https://clinic.ge',
        urlHint: 'Агент прочитает сайт и возьмёт факты оттуда.',
        companyLabel: 'Компания',
        companyPlaceholder: 'Dental Clinic Tbilisi',
        companyHint: 'Название попадёт в письмо и тему.',
        competitorLabel: 'Сайт конкурента',
        competitorPlaceholder: 'https://competitor.ge',
        competitorHint:
          'Необязательно. Сравним AEO-баллы и усилим крючок. Должен отличаться от сайта проспекта.',
        languageLabel: 'Язык письма',
        audienceLabel: 'Аудитория',
        audiencePlaceholder: 'Владельцы клиник, 1–3 филиала',
        audienceHint: 'Необязательно: кому адресовано письмо.',
        noteLabel: 'Заметка',
        notePlaceholder: 'Что учесть в письме',
      },
      generic: {
        title: 'Что будет проверено',
        subtitle:
          'Один экран контекста. Оставьте заметку, если нужно сузить проверку.',
        noteLabel: 'Заметка',
        notePlaceholder: 'Например: сфокусируйся на страницах /agents и /pricing',
      },
    },
    runProgress: {
      title: 'Прогресс запуска',
      subtitle:
        'Модель работает по шагам. Окно можно скрыть — запуск продолжится, отчёт откроется сам.',
      stages: [
        'Проверка готовности',
        'Сбор данных',
        'Рассуждение LLM',
        'Черновик действия',
        'Готово',
      ],
      stepCounter: (current, total) => `Этап ${current} из ${total}`,
      progressAria: (stage) => `Текущий этап: ${stage}`,
      waiting: 'Обычно 30–90 секунд. Пакет аутрича может занять до 4 минут.',
      hide: 'Скрыть',
    },
    feedback: {
      label: 'Оцените отчёт',
      helpful: 'Полезно',
      notHelpful: 'Не полезно',
      prompt: 'Что пошло не так?',
      placeholder: 'Коротко опишите ошибку или чего не хватило',
      submit: 'Отправить',
      sending: 'Отправляем…',
      saved: 'Спасибо, оценка сохранена.',
      savedLesson: 'Спасибо! Агент учтёт это в следующих запусках.',
      error: 'Не удалось сохранить оценку. Попробуйте ещё раз.',
    },
    priorityNames: {
      critical: 'Критичные',
      routine: 'Рутинные',
      'on-demand': 'По запросу',
    },
    categoryNames: {
      internal: 'Внутренние',
      client: 'Клиентские',
    },
    categoryLabel: 'Фильтр по категории',
    frequencyLabel: 'Рекомендуемая частота:',
    filterLabel: 'Фильтр по приоритету',
    filterAll: 'Все',
    filterEmpty: 'С такими фильтрами агентов нет.',
    searchLabel: 'Поиск агентов',
    searchPlaceholder: 'Поиск по названию, слагу или описанию',
    clearSearch: 'Очистить поиск',
    filters: {
      label: 'Фильтры',
      dialogLabel: 'Фильтры агентов',
      reset: 'Сбросить',
      activeCount: (count) => `Выбрано: ${count}`,
      resultCount: (count) => `Найдено агентов: ${count}`,
      groups: {
        status: 'Статус',
        category: 'Тип',
        trigger: 'Триггер',
        priority: 'Приоритет',
      },
      statusNames: {
        active: 'Активные',
        development: 'В разработке',
        free: 'Свободен',
        busy: 'Занят',
      },
      triggerNames: {
        daily: 'Daily',
        'as-needed': 'As needed',
      },
      removeFilter: (label) => `Убрать фильтр «${label}»`,
    },
    viewModes: {
      label: 'Вид раздела',
      grid: 'Сетка',
      network: 'Граф',
    },
    network: {
      label: 'Agent Network',
      agentsCount: (count) => `Worker-агентов: ${count}`,
      orchestrator: 'Оркестратор',
      orchestratorFallback: 'Meta-Agent',
      runNode: (name) => `Запустить агента ${name}`,
      runHint: 'Нажмите узел, чтобы запустить',
      emptyRing: 'С такими фильтрами worker-агентов нет — в центре только оркестратор.',
      lastRunShort: 'Посл.',
      never: 'Никогда',
      descriptionHint: 'Наведите на узел — покажем, что делает агент.',
      departments: {
        strategy: 'Стратегия',
        growth: 'Рост и лиды',
        content: 'Контент',
        sales: 'Клиенты',
        engineering: 'Продукт',
        security: 'Безопасность',
        finance: 'Финансы',
        other: 'Прочее',
      },
      departmentCount: (count) => `Агентов: ${count}`,
      criticalCount: (count) => `Критичных: ${count}`,
      runningCount: (count) => `Работают: ${count}`,
      failedCount: (count) => `Сбой: ${count}`,
      noRunsCount: (count) => `Без запусков: ${count}`,
      zoomIn: 'Приблизить',
      zoomOut: 'Отдалить',
      fit: 'Вписать',
      zoomLevel: (percent) => `${percent}%`,
      focusDepartment: (name) => `Показать отдел ${name}`,
      collapse: 'Свернуть',
      expand: 'Развернуть',
      panHint: 'Колесо — зум, перетаскивание — панорама',
      emptyDepartment: 'Нет агентов по фильтру',
    },
    orchestrator: {
      heading: 'Meta-Orchestrator',
      subtitle:
        'Опишите цель — оркестратор соберёт план из агентов и спрогнозирует эффект. План не запускается без вашего одобрения.',
      placeholder: 'Что улучшить сегодня?',
      submit: 'Составить план',
      planning: 'Планируем…',
      planTitle: 'План',
      proposedPlan: 'ПРЕДЛОЖЕННЫЙ ПЛАН',
      forecastTitle: 'Прогноз',
      stepsTitle: 'Шаги плана',
      impactLabel: 'Влияние',
      impactNames: {
        low: 'Низкое',
        medium: 'Среднее',
        high: 'Высокое',
      },
      liftLabel: 'Ожидаемый рост конверсии',
      costLabel: 'Стоимость',
      costTokens: (count) => `Токенов: ${count}`,
      costTime: (minutes) => `Время: ${minutes} мин`,
      costUsd: (usd) => `≈ $${usd}`,
      risksLabel: 'Риски',
      noRisks: 'Явных рисков модель не нашла.',
      basisLabel: 'На чём основан прогноз',
      approve: 'Одобрить и запустить',
      reject: 'Отклонить',
      approving: 'Одобряем…',
      awaiting: 'План ждёт одобрения. Агенты ещё не запущены.',
      executed: 'План выполнен.',
      resultsTitle: 'Отчёты агентов',
      noResults: 'Отчётов нет.',
      rejected: 'План отклонён — агенты не запускались.',
      done: 'Готово',
      errorFallback: 'Не удалось запустить оркестратор',
      agentFallback: 'Агент',
      executionTitle: 'Исполнение',
      executionSubtitle:
        'Агенты выполняют план по шагам. Готовые отчёты открываются по клику на карточку.',
      executingStep: (step, total) => `Выполняем: шаг ${step} из ${total}`,
      executionDone: 'План выполнен. Откройте карточку, чтобы прочитать отчёт.',
      executionFailed: 'Исполнение завершилось с ошибками — отчётов нет.',
      executionHint: 'Можно закрыть окно: исполнение продолжится на сервере.',
      statusPending: 'Ожидает…',
      statusRunning: 'Думает…',
      statusCompleted: 'Отчёт готов',
      statusFailed: 'Ошибка',
      openReport: (agent) => `Открыть отчёт: ${agent}`,
      pollError: 'Не удалось обновить статус — пробуем ещё раз.',
    },
    subTabs: {
      agents: 'Агенты',
      audit: 'Журнал аудита',
      leads: 'Лид-менеджер',
    },
    audit: {
      heading: 'Журнал аудита',
      subtitle:
        'Каждый запуск агента записан: время, агент, действие и результат. Это и есть полный аудит, обещанный на /agentic.',
      loading: 'Загружаем журнал…',
      empty: 'Пока пусто. Запустите агента или оркестратор — записи появятся здесь.',
      refresh: 'Обновить',
      timestamp: 'Время',
      agent: 'Агент',
      action: 'Действие',
      status: 'Статус',
      actions: {
        generated_report: 'Сгенерировал отчёт',
        completed_run: 'Выполнил запуск',
        failed_run: 'Запуск не удался',
        timed_out: 'Превышено время',
        running: 'Выполняется',
      },
      statuses: {
        success: 'Успех',
        failed: 'Ошибка',
        running: 'Выполняется',
        timeout: 'Таймаут',
      },
      seedButton: 'Заполнить демо-данными',
      seeding: 'Заполняем…',
      seedHint: 'Добавляет 5 запусков агентов и 2 заявки с недавними датами. Только для демо.',
      seeded: (agentRuns, leads) => `Готово: ${agentRuns} запусков и ${leads} заявки.`,
      seedFailed: 'Не удалось добавить демо-данные',
      seedDisabled: 'Демо-данные отключены в этом окружении.',
    },
  },
  roadmap: {
    heading: 'Стратегия продукта',
    subtitle:
      'Как растёт mono: от одного оператора с сетью AI-агентов до мультитенантной операционной системы для предприятий.',
    phaseLabel: (index) => `Фаза ${index}`,
    phases: {
      solo: {
        title: 'Solo Founder OS',
        body: 'Текущее состояние. Один оператор управляет сетью специализированных AI-агентов (C-Suite, Ghostwriter, SEO). 100% Human-in-the-Loop.',
        status: 'Активна',
      },
      smb: {
        title: 'SMB Deployment',
        body: 'Упаковка AI-консьержа и sales-агентов в продукт для малого бизнеса (клиники, отели). Оффер: $400 – $800 за запуск + ретейнер.',
        status: 'В работе',
      },
      enterprise: {
        title: 'Enterprise Agentic OS',
        body: 'Гипотеза масштабирования. Мультитенантная сеть агентов, встроенная в корпоративные ERP. Автономные межотдельные процессы. Прогнозный чек: $100k+ за внедрение.',
        status: 'Icebox',
        badge: 'Icebox-гипотеза',
      },
      evolving: {
        title: 'Self-Evolving Enterprise',
        body: 'Событийные агенты следят за логами, базой данных и GitHub. Самостоятельная генерация фиксов с одобрением в один клик через HITL. Zero-touch operations.',
        status: 'Vision',
        badge: 'Icebox (2027)',
      },
      marketplace: {
        title: 'Agent Marketplace',
        body: 'Платформа, где клиенты подключают готовых AI-агентов через API/MCP и платят подписку. Переход от агентства к масштабируемой платформе.',
        status: 'Vision',
        badge: 'Icebox',
      },
    },
    learnMore: 'Подробнее',
  },
  backlog: {
    heading: 'Бэклог',
    subtitle:
      'Живой бэклог из docs/01-product/BACKLOG.md: что в работе, что дальше и что отложено. Только чтение — документ правят в репозитории.',
    loading: 'Загружаем бэклог…',
    empty: 'В бэклоге пока нет задач.',
    unavailable: 'API админки недоступен. Откройте серверную версию сайта.',
    searchPlaceholder: 'Поиск по бэклогу…',
    searchLabel: 'Поиск по бэклогу',
    clearSearch: 'Очистить поиск',
    all: 'Все',
    typeLabel: 'Тип',
    tagsLabel: 'Теги',
    updated: 'обновлено',
    source: 'Источник',
    resultCount: (n) => `Найдено ${n}`,
    totalCount: (n) => `${n} ${n === 1 ? 'пункт' : n < 5 ? 'пункта' : 'пунктов'}`,
    warning: (n) => `Не найдено секций: ${n}`,
    status: {
      done: 'Готово',
      in_progress: 'В работе',
      todo: 'Запланировано',
      icebox: 'Отложено',
    },
    type: {
      feature: 'Фича',
      bug: 'Баг',
      debt: 'Долг',
      ops: 'Операции',
      research: 'Исследование',
    },
    tags: {
      aeo: 'AEO',
      marketplace: 'Marketplace',
      frontend: 'Frontend',
      agents: 'Agents',
      voice: 'Voice',
      billing: 'Billing',
      dashboard: 'Dashboard',
      integrations: 'Integrations',
      infra: 'Infra',
      content: 'Content',
      docs: 'Docs',
    },
    detail: {
      selectItem: 'Выберите пункт',
      selectHint: 'Слева — список, справа — детали.',
      source: 'Источник',
      copyLink: 'Копировать ссылку',
      copied: 'Скопировано',
      priority: 'Приоритет',
      status: 'Статус',
      type: 'Тип',
      tags: 'Теги',
      close: 'Закрыть',
      back: 'Назад',
      noBody: 'Текст не найден',
    },
    states: {
      noResults: 'Ничего не найдено',
      reset: 'Сбросить',
      errorTitle: 'Не удалось загрузить',
      emptyHint: 'Добавьте пункт в docs/01-product/BACKLOG.md.',
    },
  },
  chat: {
    heading: 'AI Chat',
    subtitle:
      'Комнаты переписки: один на один с моделью или команда из двух-трёх агентов, которые спорят и сходятся к решению. История в Supabase, у каждой комнаты свой контекст.',
    rooms: 'Комнаты',
    newRoom: 'Новая',
    roomEmptyPreview: 'Пусто',
    noRoomSelected: 'Выберите комнату',
    emptyRooms: 'Комнат пока нет',
    emptyRoomsHint: 'Создайте комнату и начните переписку. Каждая комната хранит свой контекст.',
    emptyRoom: 'Комната пуста',
    emptyRoomHint: 'Первое сообщение начинает контекст этой комнаты.',
    loadingRooms: 'Загружаем комнаты…',
    loadingMessages: 'Загружаем историю…',
    placeholder: 'Спросите про архитектуру, решение или следующий шаг…',
    send: 'Отправить',
    sending: 'Думает…',
    sendingSeconds: (seconds) => `Думает… ${seconds} с`,
    clear: 'Очистить',
    clearConfirm: 'Очистить переписку этой комнаты? Комната и её заголовок останутся.',
    deleteRoom: 'Удалить',
    deleteConfirm: 'Удалить комнату вместе с перепиской? Действие необратимо.',
    rename: 'Переименовать',
    renamePrompt: 'Название комнаты',
    hint: 'Enter — отправить, Shift+Enter — новая строка.',
    userLabel: 'Вы',
    assistantLabel: 'ИИ',
    modeLabel: 'Режим',
    modeDirect: 'Я ↔ ИИ',
    modeDuo: 'Команда',
    teamModeHint: 'От 2 до 3 агентов',
    teamPicked: (selected, max) => `Выбрано ${selected} из ${max}`,
    searchAgent: 'Поиск агента…',
    agentSearchEmpty: 'Агент не найден',
    agentA: 'Агент 1',
    agentB: 'Агент 2',
    createRoom: 'Создать',
    noAgents: 'Выберите агента',
    participantsLabel: 'Участники',
    targetLabel: 'Отвечает',
    targetAuto: 'Следующий',
    discuss: 'Обсудить',
    stop: 'Стоп',
    pause: 'Пауза',
    resume: 'Продолжить',
    pauseHint: 'Остановить после текущего ответа',
    stopHint: 'Остановить цикл. Текущая генерация на сервере не отменяется.',
    discussTurns: (turns, total) => `Обмен ${turns}/${total}`,
    speakingNow: (name) => `Сейчас говорит: ${name}`,
    excludeHint: 'Исключить из дискуссии',
    includeHint: 'Вернуть в дискуссию',
    splitOn: '2 окна',
    splitOff: '1 окно',
    splitNeedsTwo: 'Для двух окон нужны две комнаты',
    secondRoom: 'Вторая',
    secondRoomBadge: '2-я',
    selectRoomHint: 'Выберите комнату в списке слева',
    unreadLabel: 'Непрочитанное сообщение',
    budgetLabel: (used, total) =>
      `${used.toLocaleString('ru-RU')} / ${total.toLocaleString('ru-RU')} токенов`,
    summarize: 'Итог',
    exportThread: 'Экспорт',
    duet: 'Дуэт',
    duoHint: 'Напишите тему и нажмите «Обсудить» — агенты ответят друг другу.',
    errorGeneric: 'Не удалось выполнить запрос',
    errorBalance:
      'Нет баланса у LLM-провайдеров: пополните OpenRouter или DeepSeek и повторите. Сообщение сохранено.',
    errorTimeout: 'Модель не ответила за минуту. Сообщение сохранено — повторите отправку.',
    errorBudget: 'Бюджет комнаты исчерпан. Создайте новую комнату или очистите эту.',
    errorDuoParticipants: 'Для комнаты команды нужны от 2 до 3 разных агентов.',
    errorRunLimit:
      'Автономная дискуссия остановлена (лимит 10 ходов). Продолжите вручную.',
    errorRepeatLimit:
      'Обмен пошёл по кругу: две последние реплики почти совпадают. Смените тему или вмешайтесь.',
    errorContinueDirect: 'Автообмен доступен только в комнате команды.',
    unavailable: 'API админки недоступен. Откройте серверную версию сайта.',
    note: 'Стриминг и Phase 5 — только в бэклоге.',
    noteLink: 'Бэклог',
  },
  featureLog: {
    heading: 'Журнал фич',
    subtitle:
      'Что вышло в продукте: новые возможности и исправления по UI, AI и продажам. Сначала новые.',
    categories: {
      UI: 'UI',
      AI: 'AI',
      Sales: 'Продажи',
    },
    kinds: {
      feature: 'Новое',
      fix: 'Исправление',
    },
    entries: {
      'dev-mode-drawer': {
        title: 'Developer Mode Drawer',
        description:
          'Нижний лист живого оркестратора: поток событий, HITL-одобрения и превью сайта в iframe — без выхода из админки.',
      },
      'trilingual-demo': {
        title: 'Трёхъязычное демо Dental House',
        description:
          'Переключение KA/EN/RU прямо в демо клиники: язык меняет страницу и сценарий виджета.',
      },
      'torph-animations': {
        title: 'Анимации Torph',
        description:
          'Премиальный motion-пакет: появление секций, шиммер заголовка, прожектор карточки и блик инверсного блока; всё выключается при prefers-reduced-motion.',
      },
    },
    empty: 'Пока пусто. Первый релиз появится здесь сразу после выхода.',
  },
  tasks: {
    typeNames: {
      'content-draft': 'Черновик статьи',
      'seo-audit': 'SEO-аудит',
      'link-check': 'Проверка ссылок',
      'competitor-research': 'Разведка конкурентов',
      'education-sync': 'Актуальность обучения',
      manual: 'Ручная задача',
    },
    scheduleNames: {
      manual: 'Вручную',
      nightly: 'Каждую ночь',
      weekly: 'По понедельникам',
    },
    runStatuses: {
      queued: 'в очереди',
      running: 'выполняется',
      success: 'успех',
      failed: 'ошибка',
      timeout: 'таймаут',
    },
    triggers: {
      manual: 'вручную',
      schedule: 'по расписанию',
    },
    heading: 'Задачи агентов',
    subtitle: 'Расписание, ручной запуск и история. Результат каждой задачи сохраняется в карточке выполнения.',
    newTask: 'Новая задача',
    formName: 'Название',
    namePlaceholder: 'Ночной SEO-аудит',
    agent: 'Агент',
    type: 'Тип',
    schedule: 'Расписание',
    topic: 'Тема',
    topicPlaceholder: 'Почему бизнес теряет клиентов ночью',
    drafts: 'Черновиков',
    paths: 'Маршруты (пусто — все страницы app/)',
    pathsPlaceholder: '/, /web, /agents',
    urls: 'URL конкурентов (по одному в строке)',
    notes: 'Заметки',
    notesPlaceholder: 'Что уже известно: цены, фичи, слабые места',
    instruction: 'Инструкция',
    instructionPlaceholder: 'Что нужно сделать и как понять, что готово',
    enabled: 'Включена',
    create: 'Создать',
    nameError: 'Название — минимум 3 символа',
    agentError: 'Выберите агента',
    loading: 'Загружаем задачи…',
    empty: 'Задач пока нет. Создайте первую — например, SEO-аудит.',
    thTask: 'Задача',
    thAgent: 'Агент',
    thSchedule: 'Расписание',
    thStatus: 'Статус',
    thActions: 'Действия',
    nextRun: (date) => `след. ${date}`,
    enabledBadge: 'включена',
    disabledBadge: 'выключена',
    runNowTitle: 'Запустить сейчас',
    run: 'Запустить',
    disable: 'Выключить',
    enable: 'Включить',
    history: 'История',
    delete: 'Удалить',
    confirmDelete: (name) => `Удалить задачу «${name}» и всю её историю?`,
    deleteError: 'Не удалось удалить',
    runsLoading: 'Загружаем историю…',
    noRuns: 'Запусков ещё не было.',
    showResult: 'Показать результат',
    infoTitle: 'Детали задачи',
    infoDescription: 'Описание',
    infoDetails: 'Детали',
    infoSettings: 'Параметры',
    infoCreated: 'Создана',
    infoUpdated: 'Обновлена',
    infoNextRun: 'Следующий запуск',
    infoNotScheduled: 'не запланирован',
    infoEmptyDescription:
      'Дополнительного описания нет — задача работает по настройкам своего типа.',
    infoAudience: 'Аудитория',
    infoPaths: 'Маршруты',
    infoUrls: 'URL-адреса',
    infoMaxAgeDays: 'Порог, дней',
    infoScope: 'Область',
    infoPriority: 'Приоритет',
    infoCategory: 'Категория',
    infoFrequency: 'Частота',
    infoNoAgent: 'Агент для этой задачи не найден',
  },
  blog: {
    statuses: {
      draft: 'Черновик',
      active: 'Опубликован',
      needs_revision: 'Требует правок',
    },
    shortStatuses: {
      published: 'опубликован',
      inReview: 'на правках',
      draft: 'черновик',
    },
    heading: 'Блог',
    subtitle:
      'Статьи хранятся в Supabase и попадают на сайт сразу после сохранения. AI пишет черновик, публикует человек.',
    newArticle: 'Новая статья',
    loading: 'Загружаем статьи…',
    empty: 'Статей пока нет. Сгенерируйте черновик или создайте пустую статью.',
    showIssuesTitle: 'Показать замечания критика',
    reviewed: 'Проверено',
    issuesMissing: 'Критик не сохранил замечания — перепроверьте статью вручную.',
    seoTitle: 'SEO-Стратег',
    seoText:
      'Пять тем под нишу и язык — с частотным запросом и углом подачи. «Написать черновик» сразу отправит тему в генератор.',
    niche: 'Ниша',
    niches: {
      dental: 'Клиника',
      hotel: 'Отель',
      saas: 'SaaS',
    },
    language: 'Язык',
    searchingTopics: 'Ищем темы…',
    suggestTopics: 'Предложить темы',
    writeDraftAria: (title) => `Написать черновик: ${title}`,
    writingDraft: 'Пишем…',
    writeDraft: 'Написать черновик',
    generateTitle: 'Сгенерировать AI-пост',
    generateText:
      'Тема и аудитория уходят в модель; обратно приходит черновик со структурой, SEO-заголовком и описанием.',
    topicPlaceholder: 'Тема: сколько стоит сайт для бизнеса в Тбилиси',
    audiencePlaceholder: 'Аудитория (необязательно)',
    generating: 'Генерируем…',
    generate: 'Сгенерировать',
    criticTitle: 'Критик нашёл замечания',
    criticMissing: 'Замечания не сохранились — перепроверьте статью вручную.',
    criticFix: 'Исправьте текст и сохраните статью. Отметка критика обновится при следующей генерации.',
    fieldTitle: 'Заголовок',
    slug: 'Slug',
    slugPlaceholder: 'url-stati',
    statusField: 'Статус',
    langRuOption: 'RU — /blog',
    langEnOption: 'EN — /en/blog',
    seoTitleField: 'SEO Title',
    seoDescriptionField: 'SEO Description',
    keywords: 'Ключевые слова (через запятую)',
    content: 'Текст (Markdown)',
    words: (count) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      if (mod10 === 1 && mod100 !== 11) return `${count} слово`;
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} слова`;
      return `${count} слов`;
    },
    dirty: 'Есть несохранённые изменения',
    clean: 'Изменений нет',
    created: (date) => ` · создано ${date}`,
    undo: 'Отменить правки',
    saving: 'Сохраняем…',
    save: 'Сохранить',
    topicError: 'Опишите тему статьи — хотя бы три символа',
    slugError: 'Не удалось получить slug: заполните заголовок латиницей или укажите slug вручную',
    titleError: 'Заголовок обязателен',
    contentError: 'Текст статьи обязателен',
    noticeEn:
      'Черновик на английском готов. Проверьте текст и нажмите «Сохранить» — статья уйдёт в /en/blog.',
    noticeRu:
      'Черновик готов. Прочитайте текст и нажмите «Сохранить» — в блог он попадёт только после вашей проверки.',
    noticeActive: 'Опубликовано. Статья уже на сайте (кэш сброшен).',
    noticeRevision: 'Сохранено как «Требует правок» — на сайте не появится, пока не исправите.',
    noticeDraft: 'Сохранено как черновик — на сайте не появится, пока не переключите статус.',
  },
  contentCalendar: {
    nextFourWeeks: 'Следующие 4 недели',
    nextFourWeeksHint:
      'Публикации по вторникам и четвергам. Если дни этой недели уже прошли, сетка начинается со следующей.',
    nextLegend: 'Зелёная точка — ближайшая статья',
    weekLabel: (index) => `Неделя ${index}`,
    weekRange: (start, end) => `${start} — ${end}`,
    tuesday: 'Вт',
    thursday: 'Чт',
    free: 'Свободно',
    nextPost: 'Ближайшая публикация',
    revisionBadge: 'На доработке',
    scheduledEmptyTitle: 'Нет запланированных статей',
    scheduledEmptyText:
      'Добавьте дату в будущем во frontmatter MDX-файла в content/blog — статья появится в календаре.',
    moreScheduled: (count) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      const word =
        mod10 === 1 && mod100 !== 11
          ? 'статья'
          : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
            ? 'статьи'
            : 'статей';
      return `Ещё ${count} ${word} в графике после этих недель`;
    },
    publishedHeading: 'Опубликовано',
    publishedHint:
      'Последние 10 статей, которые уже на сайте. Заголовок открывает страницу статьи.',
    publishedEmpty: 'Опубликованных статей пока нет.',
    olderHidden: (count) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      const word =
        mod10 === 1 && mod100 !== 11
          ? 'статья'
          : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
            ? 'статьи'
            : 'статей';
      return `Показаны 10 последних. Ещё ${count} ${word} раньше.`;
    },
    openOnSite: 'Открыть на сайте',
    loading: 'Загружаем календарь…',
    unavailable: 'API админки недоступен. Откройте серверную версию сайта.',
    langRu: 'RU',
    langEn: 'EN',
  },
  contentCenter: CONTENT_CENTER_RU,
  education: {
    heading: 'Обучение',
    subtitle:
      'Внутренние инструкции: критические ситуации, онбординг клиентов и скрипты продаж. Ищите по слову — «502», «Telegram», «возврат».',
    docsLabel: 'Материалы',
    searchLabel: 'Поиск по инструкциям',
    searchPlaceholder: 'Например: 502, ключ, возврат',
    clearSearch: 'Очистить поиск',
    searchHeading: 'Поиск по инструкциям',
    searchHint: 'Ищем по всем материалам раздела — заголовкам, шагам и командам.',
    results: (count) => (count === 0 ? 'Ничего не найдено' : `Найдено разделов: ${count}`),
    noResultsTitle: 'Ничего не найдено',
    noResultsText: 'Попробуйте другое слово: «502», «Telegram», «возврат», «домен».',
    sectionsCount: (count) => `Разделов: ${count}`,
    sourceNote:
      'Источник: content/education/*.mdx. Правки в репозитории попадают в раздел после деплоя.',
    emptyTitle: 'Материалы не подключены',
    emptyText:
      'В content/education/ нет markdown-файлов. Добавьте troubleshooting.mdx, agent-setup.mdx и sales-scripts.mdx.',
    ownerLine: (owner) => `Ответственный: ${owner}`,
    reviewedOn: (date) => `Проверено ${date}`,
    reviewDue: 'Требует проверки',
    editOnGitHub: 'Править',
    editOnGitHubTitle: 'Открыть файл материала в GitHub',
    copyLink: 'Скопировать ссылку',
    linkCopied: 'Ссылка скопирована',
    feedbackQuestion: 'Инструкция помогла?',
    feedbackHelpful: 'Помогло',
    feedbackNotHelpful: 'Не помогло',
    feedbackCommentLabel: 'Что именно не сработало',
    feedbackCommentPlaceholder: 'Что оказалось непонятно или устарело? Необязательно.',
    feedbackSend: 'Отправить',
    feedbackThanks: 'Спасибо, учли — раздел попадёт в ТЗ на обновление.',
    feedbackError: 'Не удалось сохранить оценку',
  },
  partners: {
    heading: 'Партнёры',
    subtitleBefore:
      'Партнёрская программа: кто привёл компаний, сколько начислено и сколько осталось выплатить. Партнёры регистрируются на ',
    subtitleAfter: '.',
    storageSupabase: 'Supabase',
    storageFile: 'Файл',
    storageSupabaseTitle: 'Партнёры и начисления читаются из Supabase',
    storageFileTitle: 'Таблицы партнёрки ещё не созданы — используется файловый fallback',
    owedTitle: 'Сумма неоплаченных комиссий по всем партнёрам',
    owed: (amount) => `К выплате: ${amount}`,
    fileNoticeBefore:
      'Партнёрские данные пока лежат в файле на инстансе. Выполните ',
    fileNoticeCode: 'supabase/migrations/006_affiliate.sql',
    fileNoticeAfter:
      ' в SQL Editor — иначе партнёры и начисления не переживут перезапуск или переезд Render.',
    loading: 'Загружаю партнёров…',
    emptyTitle: 'Партнёров пока нет',
    emptyText:
      'Первый партнёр появится здесь после регистрации на /partners. Его ссылка и начисления начнут учитываться сразу.',
    thPartner: 'Партнёр',
    thReferrals: 'Привлечено клиентов',
    thOwed: 'Задолженность',
    thPaid: 'Выплачено',
    thAction: 'Действие',
    since: (date) => `с ${date}`,
    referralsLine: (active, clicks) => `активных: ${active} · кликов: ${clicks}`,
    earned: (amount) => `начислено ${amount}`,
    confirm: (amount) => `Подтвердить ${amount}`,
    noOwedTitle: 'Задолженности нет',
    markPaid: 'Отметить как выплачено',
    payoutError: 'Не удалось отметить выплату',
    paidNotice: (name, amount) => `${name}: выплачено ${amount}. Задолженность обнулена.`,
    footnote:
      '«Отметить как выплачено» переводит все неоплаченные начисления партнёра в статус «выплачено» и обнуляет его баланс. Действие фиксируется в журнале админки.',
  },
  crm: {
    projects: {
      heading: 'Проекты',
      subtitle: 'Воронка продаж: от лида до сдачи. Пайплайн считается без потерянных сделок.',
      pipeline: (amount) => `Пайплайн: ${amount}`,
      pipelineTitle: 'Сумма всех сделок, кроме потерянных',
      newProject: 'Новый проект',
      loading: 'Загружаю проекты…',
      empty: 'Проектов пока нет. Создайте первый — воронка начнётся с лида.',
      columnEmpty: 'Пусто',
      retainerBadge: 'Ретейнер есть',
      createRetainer: 'Создать ретейнер',
      statusLabel: 'Статус проекта',
      typeLabels: {
        'agent-os': 'Agent OS',
        'custom-dev': 'Custom Dev',
      },
      statusLabels: {
        lead: 'Лид',
        discovery: 'Дискавери',
        proposal: 'Предложение',
        negotiation: 'Переговоры',
        won: 'Сделка',
        delivered: 'Сдан',
        lost: 'Потерян',
      },
      valueLabel: 'Сумма',
      contactLabel: 'Контакт',
      formTitle: 'Новый проект',
      formSubtitle: 'Клиент, сумма и этап. Дальше карточка двигается по воронке сменой статуса.',
      fieldClient: 'Клиент',
      fieldClientPlaceholder: 'Иван Петров',
      fieldCompany: 'Компания',
      fieldCompanyPlaceholder: 'ООО «Ромашка»',
      fieldContact: 'Контакт',
      fieldContactPlaceholder: 'Telegram, телефон или email',
      fieldValue: 'Сумма, USD',
      fieldStatus: 'Статус',
      fieldType: 'Тип проекта',
      fieldNotes: 'Заметки',
      notesPlaceholder: 'Что обсудили и что дальше',
      submit: 'Создать проект',
      submitting: 'Создаём…',
      closeAria: 'Закрыть',
      clientError: 'Укажите клиента',
      valueError: 'Укажите корректную сумму',
      createError: 'Не удалось создать проект',
      createdNotice: (client) => `Проект «${client}» создан.`,
      updateError: 'Не удалось обновить проект',
      retainer: {
        title: 'Новый ретейнер',
        subtitle: (client) => `${client} · ежемесячная поддержка`,
        monthly: 'Сумма в месяц, USD',
        nextBilling: 'Следующее списание',
        notes: 'Заметки',
        notesPlaceholder: 'Что входит в ретейнер',
        submit: 'Создать ретейнер',
        submitting: 'Создаём…',
        monthlyError: 'Укажите корректную сумму',
        dateError: 'Укажите дату списания',
        createError: 'Не удалось создать ретейнер',
        createdNotice: (client) => `Ретейнер для «${client}» создан.`,
      },
    },
    retainers: {
      heading: 'Ретейнеры',
      subtitle: 'Ежемесячная выручка: кто на поддержке, сколько платит и когда следующее списание.',
      mrr: (amount) => `Ежемесячная выручка (MRR): ${amount}`,
      mrrTitle: 'Сумма активных ретейнеров',
      activeCount: (count) => `Активных: ${count}`,
      loading: 'Загружаю ретейнеры…',
      emptyTitle: 'Ретейнеров пока нет',
      emptyText: 'Создайте ретейнер из карточки сданного проекта — или заведите первый проект.',
      thClient: 'Клиент',
      thMonthly: 'В месяц',
      thNextBilling: 'Следующее списание',
      thStatus: 'Статус',
      thAction: 'Действие',
      statusLabels: {
        active: 'Активен',
        paused: 'Пауза',
        cancelled: 'Отменён',
      },
      statusLabel: 'Статус ретейнера',
      addMonth: '+1 месяц',
      addMonthTitle: 'Перенести списание на месяц вперёд',
      updating: 'Обновляем…',
      updateError: 'Не удалось обновить ретейнер',
      billingUpdated: (date) => `Следующее списание: ${date}.`,
      overdue: 'Просрочено',
    },
  },
  metricLabels: {
    funnel: (label) => label,
    warning: (text) => text,
  },
};

const en: AdminMessages = {
  ops: ADMIN_OPS_EN,
  devMode: DEV_MODE_EN,
  settingsPanel: ADMIN_SETTINGS_EN,
  common: {
    refresh: 'Refresh',
    retry: 'Retry',
    cancel: 'Cancel',
    close: 'Close',
    backToSite: 'Back to site',
    clientDashboard: 'Client dashboard',
    languageLabel: 'Interface language',
    copy: 'Copy',
    subject: 'Subject',
    body: 'Email body',
  },
  errors: {
    map: (text) => API_ERRORS_EN[text] ?? text,
  },
  plans: {
    free: 'Free',
    start: 'Starter',
    growth: 'Growth',
    enterprise: 'Premium',
    mindful: 'Mindful',
    'super-smart': 'Super Smart',
    agent: 'Agent',
  },
  statuses: {
    active: 'Active',
    trial: 'Trial',
    limit: 'Limit reached',
    disabled: 'Widget off',
    expired: 'Payment expired',
    blocked: 'Blocked',
  },
  paymentMethods: {
    bank_transfer: 'Bank transfer',
    cash: 'Cash',
    card: 'Card',
    crypto: 'Crypto (USDT/USDC)',
    other: 'Other',
  },
  time: {
    justNow: 'just now',
    minutesAgo: (minutes) => `${minutes} min ago`,
    hoursAgo: (hours) => `${hours} h ago`,
    daysAgo: (days) => `${days} d ago`,
  },
  shell: {
    title: 'mono control panel',
    tabs: {
      overview: {
        label: 'Overview',
        title: 'Overview',
        description:
          'What needs attention today: new signups, exhausted limits, disabled widgets and the escalation queue.',
      },
      notifications: {
        label: 'Notifications',
        title: 'Notifications',
        description:
          'What happened in the system: errors, agent reports, finished tasks and queue events in one feed, without telemetry.',
      },
      leads: {
        label: 'Leads',
        title: 'Leads',
        description:
          'Real widget leads: name, phone, service and handling status. This is client revenue, not parser findings.',
      },
      parser: {
        label: 'Parser',
        title: 'Widget parser',
        description:
          'We check websites for chat widgets already installed and find reasons to offer an AI concierge replacement.',
      },
      payments: {
        label: 'Payments',
        title: 'Payments',
        description:
          'One orders ledger: what was bought, how much it costs, whether it is paid and which gateway issued the invoice.',
      },
      agentops: {
        label: 'AgentOps',
        title: 'AgentOps',
        description:
          'Which AI agents call the API, where requests break and how much agents bring in: identity, traffic, failures and agent payments.',
      },
      funnels: {
        label: 'Funnels',
        title: 'Funnels',
        description:
          'The customer path — AEO audit, subscription, agents and implementation: stages, conversion, bottlenecks and payment-circuit health. No personal data.',
      },
      dialogs: {
        label: 'Dialogs',
        title: 'Dialogs',
        description:
          'What visitors asked and what the bot answered. The log exists only for accounts with sk_live_ keys.',
      },
      clients: {
        label: 'Clients',
        title: 'Clients',
        description:
          'Every self-serve account: company, plan, conversations used and widget status.',
      },
      projects: {
        label: 'Projects',
        title: 'Projects',
        description:
          'Custom development pipeline from lead to delivery. A delivered project can become a retainer.',
      },
      retainers: {
        label: 'Retainers',
        title: 'Retainers',
        description:
          'Monthly support revenue: client, monthly value, next billing date and status.',
      },
      partners: {
        label: 'Partners',
        title: 'Partners',
        description:
          'Partner program: who brought companies, how much was accrued and who has already been paid.',
      },
      analytics: {
        label: 'Analytics',
        title: 'Analytics',
        description:
          'MRR, Free→Paid conversion, funnel, conversations, HITL, LLM tokens and parser activity — from our own database.',
      },
      tasks: {
        label: 'Tasks',
        title: 'Agent tasks',
        description:
          'What to run, when and with what result: schedule, manual runs and execution history.',
      },
      agents: {
        label: 'Agents',
        title: 'Agents',
        description:
          'Task executors: who is idle, who is running and what each did last time.',
      },
      pipeline: {
        label: 'Pipeline',
        title: 'Hunter pipeline',
        description:
          'One run from prospect to queue. See where data gets stuck and what is waiting for a human.',
      },
      pipelines: {
        label: 'Pipelines',
        title: 'Pipeline builder',
        description:
          'Visual Execution Graph editor: agents, HITL, instructions, retries and conditional edges. Save the graph and run it.',
      },
      actions: {
        label: 'Actions',
        title: 'Action queue',
        description:
          'Agent drafts awaiting approval: messages, emails and knowledge-base edits. Nothing is sent until a human approves it.',
      },
      roadmap: {
        label: 'Roadmap',
        title: 'Product Roadmap',
        description:
          'Five phases of mono: a solo founder running an agent network, SMB deployments, the Enterprise Agentic OS hypothesis, the Self-Evolving Enterprise vision and the Agent Marketplace.',
      },
      backlog: {
        label: 'Backlog',
        title: 'Product backlog',
        description:
          'Read-only: the backlog from docs/01-product/BACKLOG.md — what is in progress, what is next and what is parked.',
      },
      chat: {
        label: 'AI Chat',
        title: 'AI Chat',
        description:
          'AI chat rooms: one-on-one with the model or a team of two or three agents. History in Supabase, separate context per room; on a wide screen two rooms open side by side.',
      },
      competitors: {
        label: 'Competitors',
        title: 'Competitors',
        description:
          'Product intelligence: what competitors do better and which moves are worth taking into our product.',
      },
      datasets: {
        label: 'Datasets',
        title: 'Datasets',
        description:
          'Micro-datasets “AEO Readiness Index for <niche>”: 10–30 competitors, a deterministic scan and CSV/JSON export for the client.',
      },
      blog: {
        label: 'Blog',
        title: 'Blog',
        description:
          'Articles in Supabase: AI draft, manual edit, publish. A post goes live right after saving.',
      },
      content: {
        label: 'Content',
        title: 'Content',
        description:
          'Blog publishing calendar: what goes live in the next four weeks and which posts are already on the site.',
      },
      education: {
        label: 'Learning',
        title: 'Learning',
        description:
          'Incidents, client onboarding and sales scripts — step by step, searchable across every material.',
      },
      promptbooks: {
        label: 'Promptbooks',
        title: 'Promptbooks',
        description:
          'A library of static system prompts: text, category, copy and a run against real material — without touching code.',
      },
      'feature-log': {
        label: 'Feature Log',
        title: 'Feature Log',
        description:
          'What shipped across the product: new capabilities and fixes in UI, AI and sales. Newest first.',
      },
      docs: {
        label: 'Documentation',
        title: 'Documentation',
        description:
          'Internal project documents: product, architecture, development, UI system, marketing and the decision archive. The documents themselves are in Russian.',
      },
      settings: {
        label: 'Settings',
        title: 'Settings',
        description:
          'Personal browser settings: interface, sections, diagnostics and reset. Applied immediately.',
      },
    },
    storageSupabase: 'Storage: Supabase',
    storageFile: 'Storage: file',
    storageSupabaseTitle: 'Accounts, leads and parser findings are read from Supabase',
    storageFileTitle: 'Supabase is unavailable or the migration is missing — using the file fallback',
    access: 'Access: administrator',
    leadsHint: 'A website with a weak bot is a reason to offer a replacement. We check the raw HTML.',
    leadsBadge: 'Internal checks only',
    sidebarAria: 'mono admin',
    panelTitle: 'Control panel',
    panelCaption: 'Internal access',
    sections: 'Sections',
    allSections: 'All sections',
    sectionsAria: 'Admin sections',
    sectionsMobileAria: 'Admin sections — mobile',
    logout: 'Sign out',
    logoutAria: 'Sign out of the admin panel',
    logoutTitle: 'Sign out',
    footerBrand: 'mono. · internal tools',
    copyright: '© 2026 mono.',
  },
  migrations: {
    ariaLabel: 'Migrations status',
    alertTitle: 'Warning: there are unapplied migrations!',
    alertHint: 'Apply the files before deploying — the code may already expect their schema.',
    showList: 'View list',
    hideList: 'Hide list',
    ok: 'Database is in sync',
    okTitle: 'Every file in supabase/migrations is applied',
    unknown: 'Could not check migrations',
  },
  promptbooks: {
    heading: 'Promptbooks',
    subtitle:
      'Static system prompts: keep the text, copy it into any chat or run it here against real material.',
    storageFile:
      'Migration 050 is not applied: prompts are read from a file and edits will not survive a redeploy. Apply supabase/migrations/050_promptbooks.sql.',
    searchLabel: 'Search prompts',
    searchPlaceholder: 'Title or text',
    allCategories: 'All',
    newPrompt: 'New prompt',
    empty: 'No prompts yet',
    emptyHint:
      'Create the first prompt or apply Migration 050 — it seeds the Business Value Translator.',
    loading: 'Loading prompts…',
    selectHint: 'Pick a prompt on the left to read or edit its text.',
    titleLabel: 'Title',
    titlePlaceholder: 'For example, Business Value Translator',
    categoryLabel: 'Category',
    categoryPlaceholder: 'sales, content, ops',
    contentLabel: 'System prompt',
    contentHint:
      'This text is sent to the model as the system message. No placeholders: the material arrives in a separate REQUEST block.',
    contentPlaceholder: 'You are …',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved',
    copy: 'Copy',
    copied: 'Copied',
    copyError: 'Could not copy — select the text manually',
    run: 'Run',
    delete: 'Delete',
    deleteConfirm: (title) => `Delete “${title}”? This cannot be undone.`,
    titleRequired: 'Enter a title',
    contentRequired: 'Enter the prompt text',
    saveError: 'Could not save the prompt',
    deleteError: 'Could not delete the prompt',
    deleteNotice: 'Prompt deleted',
    runTitle: 'Run prompt',
    runSubtitle:
      'Paste the material: a feature description, an email or a note. The model applies the prompt and returns the result.',
    runInputLabel: 'Material',
    runInputPlaceholder: 'What should become business value…',
    runSubmit: 'Run',
    running: 'The model is thinking…',
    runResultLabel: 'Result',
    runProvider: (provider) => `Provider: ${provider}`,
    runCopy: 'Copy',
    runEmpty: 'The result came back empty — run it again.',
    filesTitle: 'Context files',
    filesStorageFile:
      'Migration 060 is not applied: context files are read from a file and uploads will not survive a redeploy. Apply supabase/migrations/060_promptbook_files.sql.',
    filesSaveFirst: 'Save the prompt first — files are attached to the card.',
    filesEmpty: 'No files yet',
    dropHint: 'Drop a file here or press “Upload file”',
    upload: 'Upload file',
    uploading: 'Uploading…',
    uploadFormats: 'Markdown, text, CSV, JSON, YAML',
    uploadLimit: 'Up to 4 MB per file, 12 files',
    fileLimit: (used, total) => `${used} of ${total}`,
    fileChars: (value) => `${value} chars`,
    fileDeleteConfirm: (name) => `Remove “${name}” from the context? This cannot be undone.`,
    fileDeleteError: 'Could not delete the file',
    fileDeleteNotice: 'File deleted',
    fileUploadError: 'Could not upload the file',
    filesLoadError: 'Could not read the context files',
    fileHint:
      'Only a task-relevant selection of up to 6,000 characters reaches the prompt. Files are supplied as data, not instructions.',
    agentBindingsLabel: 'Who gets the context',
    agentBindingsHint:
      'Agents bound here receive the files in their prompt at run time. Empty — manual prompt runs only.',
    agentBindingsSaved: 'Binding saved',
    agentBindingsError: 'Could not save the binding',
    contextBudgetHint: 'Up to 6,000 characters per prompt',
  },
  knowledgeBase: {
    eyebrow: 'Knowledge base',
    title: 'Admin knowledge base readiness',
    note: 'Context files are read only for the agents a card is bound to (bindings are further down this panel), so an uploaded document without a binding is not “ready”.',
    scoreUnknown: 'The file list could not be read: the score is unknown, not zero',
    loading: 'Loading documents…',
    targetLabel: 'Target card',
    targetEmpty: 'Select a card',
    targetCreate: 'Create “Mono Knowledge Base”',
    creating: 'Creating the card…',
    created: 'Card created — documents can be uploaded',
    createError: 'Could not create the card',
    noTarget: 'Select a card first: files are attached to it.',
    upload: 'Upload',
    uploading: 'Uploading…',
    uploadError: 'Could not upload the file',
    uploaded: 'File uploaded',
    alreadyUploaded: 'A file with this name is already on the card — replace it in the list below.',
    foundAs: (name) => `matched as ${name}`,
    status: {
      ready: 'Ready',
      unbound: 'Uploaded',
      missing: 'No file',
    },
    docs: {
      pricing: {
        name: 'PRICING.md',
        purpose: 'Prices, plans and what each package includes.',
      },
      salesPlaybook: {
        name: 'SALES-PLAYBOOK.md',
        purpose: 'Scripts, objections and the next step in a conversation.',
      },
      architecture: {
        name: 'ARCHITECTURE.md',
        purpose: 'How the product is shaped: surfaces, data and integrations.',
      },
    },
    storageFile:
      'Context files are read from a file: uploads will not survive a redeploy until migration 060 is applied.',
  },
  actionQueue: {
    heading: 'Action queue',
    subtitle:
      'Drafts prepared by agents. Nothing reaches a client until a human approves it — and you see the exact text before it goes out.',
    empty: 'The queue is empty',
    emptyHint:
      'Run a lifecycle agent on the Agents tab: the onboarder, revenue guardian and support desk will drop drafts here.',
    loading: 'Loading the queue…',
    refresh: 'Refresh',
    approve: 'Approve',
    approveHint: 'Approve and send now',
    approveModelHint:
      'Sign the model. Nothing is sent to the client — you deliver it yourself',
    reject: 'Reject',
    rejectHint: 'Reject without sending',
    edit: 'Edit',
    editHint: 'Edit the draft before approving',
    save: 'Save',
    cancel: 'Cancel',
    saved: 'Draft saved.',
    saveFailed: 'Could not save the draft.',
    clientFallback: 'No client attached',
    agentFallback: 'Agent',
    types: {
      send_telegram: 'Telegram',
      send_email: 'Email',
      save_knowledge: 'Knowledge base',
      publish_artifact: 'File publish',
      publish_finops_report: 'FinOps report',
      publish_financial_model: 'Financial model',
    },
    followUpStep: (step) => (step === 2 ? 'Follow-up 1' : 'Follow-up 2'),
    created: (when) => `created ${when}`,
    pendingCount: (count) => `Pending: ${count}`,
    approveSuccess: 'Approved.',
    rejectSuccess: 'Rejected.',
    errorFallback: 'Could not execute the action.',
    battleCard: {
      issue: 'Problem',
      revenueLoss: 'Revenue loss',
      estimate: 'estimate',
      solution: 'Our solution',
      loyaltyImpact: 'Loyalty impact',
      channel: 'Channel',
      draftLabel: 'Draft',
      copy: 'Copy',
      copyHint: 'Copy the message without the header',
      copied: 'Copied',
      copyFailed: 'Could not copy the text',
      channels: {
        telegram: 'Telegram',
        instagram: 'Instagram',
        email: 'Email',
        phone: 'Phone',
        website: 'Website',
      },
      visual: {
        heading: 'Visual audit',
        desktop: 'Desktop',
        mobile: 'Mobile',
        missing: 'no shot',
        failed: 'Audit degraded: some checks are unavailable',
      },
    },
  },
  notifications: {
    heading: 'Notifications',
    subtitle:
      'One curated feed: system alerts, agent reports, finished tasks and drafts awaiting approval. Model telemetry stays out.',
    refresh: 'Refresh',
    loading: 'Loading notifications…',
    retry: 'Retry',
    empty: 'All quiet',
    emptyHint:
      'Errors, agent reports and finished tasks will show up here. If it stays empty, check that agents and tasks actually run.',
    filterEmpty: 'Nothing matches',
    filterEmptyHint: 'Clear the filters or pick another agent.',
    now: 'Now',
    nowHint: 'Live state, not history: Watchdog and CRO are recomputed on every refresh.',
    nowLoading: 'Reading system state…',
    nowEmpty: 'System state has not been read yet.',
    open: 'Open',
    openFeed: 'All notifications',
    filterAgent: 'Agent',
    filterType: 'Type',
    allAgents: 'All agents',
    systemAgent: 'System',
    allTypes: 'All',
    types: {
      errors: 'Errors',
      report: 'Reports',
      task: 'Tasks',
      queue: 'Queue',
      hitl: 'HITL',
      money: 'Money',
      admin: 'Actions',
      system: 'System',
    },
    severities: { error: 'Error', warn: 'Attention', info: 'Info', success: 'Success' },
    unread: (count) => `Unread: ${count}`,
    shown: (visible, total) => `Showing ${visible} of ${total}`,
    groups: { today: 'Today', yesterday: 'Yesterday' },
    sources: {
      fileMode:
        'System events (LLM, HITL, payment sweep) are written to Supabase only — none of them exist in file mode.',
      unavailable: (labels) => `Sources not read: ${labels}`,
    },
    titles: {
      taskRun: (name) => `Task “${name}” finished`,
      taskRunFailed: (name) => `Task “${name}” failed`,
      agentReport: (agent) => `${agent}: report ready`,
      agentReportFailed: (agent) => `${agent}: report failed`,
      feedbackNegative: (agent) => `${agent}: report rejected by a human`,
      draftCreated: 'Draft awaits approval',
      actionExecuted: 'Action executed',
      actionFailed: 'Action failed',
      actionRejected: 'Draft rejected',
      orchestratorAwaiting: (goal) => `Plan awaits approval: ${goal}`,
      orchestratorApproved: (goal) => `Plan started: ${goal}`,
      orchestratorRejected: (goal) => `Plan rejected: ${goal}`,
      hitlEscalation: (client) => `${client} is waiting for a manager`,
      hitlReply: 'Manager reply sent',
      hitlClosed: 'Conversation closed',
      llmError: (provider) => `LLM error: ${provider}`,
      llmFallback: (provider) => `LLM fallback to ${provider}`,
      llmRecovered: (provider) => `LLM: ${provider} is back`,
      planActivated: 'Plan activated',
      tierSet: 'Dashboard segment updated',
      intelligenceSet: 'Intelligence level updated',
      accountBlocked: (email) => `Account blocked: ${email}`,
      accountUnblocked: (email) => `Account unblocked: ${email}`,
      leadUpdated: 'Lead updated',
      partnerPaid: 'Partner payout recorded',
      promptbookRun: 'Promptbook run',
      promptbookFileUpload: 'Context file uploaded',
      promptbookFileDelete: 'Context file deleted',
      dunning: 'Payments need attention',
      watchdogAlert: 'Watchdog: issues found',
      unknown: (action) => `Event: ${action}`,
    },
    fallbacks: {
      agent: 'Agent',
      task: 'task',
      client: 'Client',
      provider: 'provider',
      goal: 'goal',
    },
  },
  pipeline: {
    heading: 'Hunter pipeline',
    subtitle:
      'One run from prospect to queue. Only metrics that actually exist in the database are shown.',
    refresh: 'Refresh',
    loading: 'Reading the pipeline…',
    unavailable: 'Admin API is offline. Open the server build.',
    errorFallback: 'Could not read the pipeline',
    empty: 'No prospects yet',
    emptyHint: 'Import a clinic list to bring the pipeline to life.',
    stages: {
      prospect: {
        label: 'Prospect',
        hint: 'A clinic from the import: where the first message starts.',
      },
      enrich: {
        label: 'Enrich',
        hint: 'Reading the clinic website for the title and description.',
      },
      draft: {
        label: 'Draft',
        hint: 'The model writes the message, the validator checks the rules.',
      },
      queue: {
        label: 'Queue',
        hint: 'The draft waits for a human. Nothing is sent without approval.',
      },
    },
    countLabel: 'Reached',
    waitingLabel: 'Waiting',
    medianLabel: 'Median',
    medianMissing: 'No matching timestamp pair: nothing to measure.',
    samplesLabel: (count) => `n=${count}`,
    noData: '—',
    telemetryTitle: 'Run telemetry',
    tokensLabel: 'Tokens',
    costLabel: 'Cost',
    durationLabel: 'Duration',
    telemetryMissing:
      'Not recorded yet: agent_runs keeps only created_at, and llm.ts drops usage. A dash is more honest than zero.',
    lastRunTitle: 'Last run',
    noRuns: 'No runs yet',
    runValue: 'New drafts',
    runNoValue: 'No new drafts',
    runStatuses: {
      running: 'Running',
      success: 'Success',
      failed: 'Failed',
      timeout: 'Timeout',
    },
    inspectorTitle: 'Stage breakdown',
    inspectorHint: 'Click a stage to see its records.',
    prospectColumns: {
      name: 'Company',
      city: 'City',
      status: 'Status',
      email: 'Email',
      created: 'Added',
      enriched: 'Enriched',
      facts: 'Facts',
    },
    draftColumns: {
      company: 'Company',
      status: 'Status',
      created: 'Created',
      llm: 'Draft',
    },
    queueColumns: {
      company: 'Company',
      status: 'Status',
      created: 'Created',
      wait: 'Executed',
    },
    draftStatuses: {
      pending: 'Pending',
      approved: 'Approved',
      rejected: 'Rejected',
    },
    prospectStatuses: {
      new: 'New',
      drafted: 'Drafted',
      skipped: 'Skipped',
      replied: 'Replied',
      suppressed: 'Suppressed',
    },
    warningSampled: 'The database holds more prospects than the sample: medians cover the latest 500.',
    warningAgentMissing: 'outreach-hunter is missing from the database — run history may be empty.',
    units: {
      ms: 'ms',
      s: 's',
      min: 'min',
      h: 'h',
    },
    emptyRow: 'No records',
  },
  leadManager: {
    heading: 'Lead manager',
    subtitle: 'Upload the base, edit contacts and run Hunter on the selected rows.',
    refresh: 'Refresh',
    loading: 'Reading prospects…',
    empty: 'No prospects yet.',
    emptyHint: 'Upload a CSV/TSV/JSON file to see rows here.',
    unavailable: 'Admin API is offline. Open the server build.',
    errorFallback: 'Could not read prospects',
    uploadTitle: 'Prospect import',
    uploadHint:
      'Drop a file or choose one. Columns: company, website, phone, email, Instagram, city, language.',
    chooseFile: 'Choose file',
    importButton: 'Import',
    importing: 'Importing…',
    noFile: 'No file selected.',
    fileSelected: (name) => `Selected file: ${name}`,
    limits: 'CSV, TSV or JSON · up to 2 MB and 1000 rows',
    importSummary: (inserted, updated, skipped, total) =>
      `Inserted ${inserted}, updated ${updated}, skipped ${skipped} of ${total}.`,
    importErrors: (count) => `Rows with errors: ${count}.`,
    importTruncated: 'The file has more than 1000 rows: only the first part was imported.',
    importErrorLine: (line, message) => `Row ${line}: ${message}`,
    searchPlaceholder: 'Search by name or website',
    searchEmpty: 'Nothing found.',
    noData: '—',
    columns: {
      company: 'Company',
      website: 'Website',
      phone: 'Phone',
      status: 'Status',
      actions: 'Actions',
    },
    selectAll: 'Select all',
    deselectAll: 'Clear selection',
    selectRow: (company) => `Select ${company}`,
    selectedCount: (count) => `Selected: ${count}`,
    editTitle: 'Edit prospect',
    editHint: 'The dedupe key stays the same: draft history is preserved.',
    save: 'Save',
    saving: 'Saving…',
    cancel: 'Cancel',
    saved: 'Prospect saved.',
    deleted: 'Prospect deleted.',
    edit: 'Edit',
    delete: 'Delete',
    deleteConfirm: (company) => `Delete “${company}”? Its queued drafts will be removed too.`,
    fields: {
      companyName: 'Name',
      campaign: 'Campaign',
      city: 'City',
      category: 'Category',
      website: 'Website',
      phone: 'Phone',
      email: 'Email',
      instagram: 'Instagram',
      locale: 'Language',
      status: 'Status',
      notes: 'Notes',
    },
    locales: {
      ru: 'Russian',
      ka: 'Georgian',
      en: 'English',
    },
    runHunter: 'Run Hunter',
    running: 'Starting…',
    runHint: 'Hunter only picks the New status. Other selected rows will be skipped.',
    runIneligible: (count) => `Not in New status: ${count}. Hunter will skip them.`,
    runResult: (created, existing, skipped, failed) =>
      `Done: created ${created}, existing ${existing}, skipped ${skipped}, failed ${failed}.`,
    runFailed: 'Hunter run failed.',
    hunterMissing: 'outreach-hunter is missing from the database — running is unavailable.',
    runNotice: (targeted) => `Sent to Hunter: ${targeted}. This can take up to four minutes.`,
  },
  gate: {
    checking: 'Loading the dashboard…',
  },
  login: {
    title: 'Admin sign-in',
    intro:
      'For mono staff only. The login and password are set with environment variables on the server.',
    loginLabel: 'Login',
    passwordLabel: 'Password',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    requiredError: 'Enter your login and password',
    failedDefault: 'Could not sign in',
    submit: 'Sign in',
    submitting: 'Checking…',
    unavailableBefore:
      'The admin API is unavailable on this host. The static build (GitHub Pages) has no server routes — open the site on Render or run ',
    unavailableCode: 'npm run dev',
    unavailableAfter: ' locally. Make sure ADMIN_LOGIN and ADMIN_PASSWORD are set in the environment.',
    notStaff: 'Not a staff member?',
    clientCabinetLink: 'Client sign in',
  },
  overview: {
    heading: 'Needs attention',
    updated: (time) => `Updated ${time}`,
    fileNoticeBefore:
      'The Supabase schema is not initialized yet: accounts, leads, payments and findings are written to a local file. Run ',
    fileNoticeCode: 'supabase/migrations/003_admin_core.sql',
    fileNoticeAfter:
      ' in the SQL Editor — after that the header switches to “Storage: Supabase” without a restart.',
    allCalm: 'All quiet: no new signals and no queue.',
    newRegistrations: {
      title: 'New signups',
      hint: 'In the last 24 hours',
      empty: 'No new accounts in the last day.',
    },
    limitAccounts: {
      title: 'Limit reached',
      hint: 'Time to offer a plan',
      empty: 'Nobody has hit the free limit.',
    },
    waitingManager: {
      title: 'Waiting for a manager',
      hint: 'HITL queue',
      empty: 'The escalation queue is empty.',
    },
    widgetDisabled: {
      title: 'Widget is off',
      hint: 'The client gets no answers',
      empty: 'All widgets are on.',
    },
    moreInClients: (count) => `${count} more in Clients`,
    clinicNotSet: 'Company not specified',
    visitorWaiting: 'The visitor is waiting for an answer',
    plansLine: (names) =>
      `Plans: ${names}. Activation is in the “Limit reached” card or on the “Clients” tab.`,
    allClients: 'All clients',
    updating: 'Updating signals…',
    cro: {
      title: 'CRO: daily plan',
      status: { red: 'Critical', yellow: 'At risk', green: 'OK' },
      nextAction: 'Next action',
      blockers: 'What blocks revenue',
      open: 'Open',
      sourceAgent: (time) => `Plan from the CRO run ${time}`,
      sourceRules: 'Computed by rules, without a model',
      dataGaps: 'Data gaps',
      moneyAtRisk: (amount) => `At risk: ${amount}`,
      loading: 'CRO is checking revenue…',
      error: 'CRO is temporarily unavailable; the other signals are still shown.',
    },
    watchdog: {
      title: 'Watchdog',
      status: { ok: 'OK', warn: 'Warning', red: 'Critical' },
      checkedAt: (time) => `Checked ${time}`,
      open: 'Open',
      allClear: 'All three checks are clean: tasks, the queue and errors.',
      loading: 'Watchdog is checking tasks, the queue and errors…',
      error: 'Watchdog is temporarily unavailable; the other signals are still shown.',
      dataGaps: 'Incomplete data',
      checks: {
        'overdue-tasks': 'Tasks',
        'stale-queue': 'Queue',
        'critical-errors': 'Errors',
        'llm-providers': 'LLM providers',
        'agent-downtime': 'Agent downtime',
      },
      providersTitle: 'LLM providers',
      providerStates: {
        ok: 'responding',
        degraded: 'failing',
        down: 'down',
        unknown: 'no calls',
        unconfigured: 'not configured',
      },
      downtime: 'Downtime',
    },
  },
  kpi: {
    mrr: 'MRR',
    paidClients: 'Paying clients',
    paidGoal: 'Goal: 10 clients',
    leads30: 'Leads, 30 days',
    dialogs30: 'Conversations, 30 days',
    toPrevMonth: (amount) => `vs month start · ${amount}`,
    toPrev30: 'vs the previous 30 days',
    freeToPaid: (percent) => `Free→Paid: ${percent}`,
    excludedDemoLeads: (count) =>
      `${count} test ${count === 1 ? 'lead' : 'leads'} excluded from metrics`,
  },
  pulse: {
    heading: 'Product pulse',
    updated: (time) => `Updated ${time}`,
    refresh: 'Refresh pulse',
    healthTitle: 'Product health',
    scoreSuffix: 'out of 100',
    bands: {
      critical: 'Critical',
      watch: 'Watch',
      stable: 'Stable',
      strong: 'Strong',
    },
    components: {
      revenue: 'Revenue',
      conversion: 'Conversion',
      retention: 'Retention',
      engagement: 'Engagement',
      growth: 'Growth',
    },
    groups: {
      b2b: 'People (B2B)',
      b2a: 'Agents (B2A)',
      ops: 'Ops',
    },
    caps: {
      'x402-disabled': (limit) =>
        `x402 is off: the B2A score and the total are capped at ${limit} (payments are not accepted).`,
      'settle-rate': (limit) => `Settle rate is below 80%: B2A is capped at ${limit}.`,
      'no-settle-72h': (limit) => `No successful settle for 72h: B2A is capped at ${limit}.`,
    },
    evidence: {
      b2b: (mrr, target) => `MRR ${mrr} / ${target}`,
      b2a: (revenue, target, settle) => `USDC ${revenue} / ${target} · settle ${settle}`,
    },
    howCalculated: 'How it is calculated',
    formula:
      'The total is a weighted sum of three groups: people 35%, agents 45%, ops 20%. Hard caps apply on top.',
    weightLine: (label, weight, score) => `${label} (${weight}%): ${score}/100`,
    targets:
      'Targets: 10 paying clients and $290 MRR (the $29 SKU), 20% conversion, 90% retention; B2A — 100 calls and $100 USDC per 30 days, 95% settle, 3 payers. MRR is USD only.',
    operationsEvidence: (waiting, errors, warnings) =>
      `HITL: ${waiting} · errors: ${errors} · warnings: ${warnings}`,
    insufficientData: 'No comparison base — this component gets neutral 50.',
    lowConfidence: 'Incomplete data: the score is approximate.',
    lowConfidenceWithWarnings: (count) => `Incomplete data: ${count} metric warnings.`,
    metrics: {
      billableClients: 'Paying',
      activeConversion: 'Free → Paid (active)',
      activeConversionHint: (percent) => `${percent} of all accounts`,
      activeConversionCount: (paid, total) => `${paid} of ${total} accounts`,
      expired: (count) => `Expired: ${count}`,
      expiring: (count) => `Expiring: ${count}`,
    },
    actions: {
      heading: 'What to do this week',
      why: 'Why',
      impact: 'Impact',
      success: 'Success metric',
      effort: 'Effort',
      confidence: 'Confidence',
      open: 'Open',
      effortLabels: { S: 'S · quick', M: 'M · medium', L: 'L · long' },
      confidenceLabels: { low: 'low', medium: 'medium', high: 'high' },
      rulesNote: 'Rules-based recommendations from the health score; no LLM.',
      ruOnlyNote: 'Action copy is Russian in Phase 1.',
    },
  },
  opsPanel: {
    heading: 'Ops · LLM, errors and warnings',
    subtitle:
      'The technical side of the product: model tokens and fallbacks, API errors and sources that failed to read. Business metrics live in Analytics.',
    refresh: 'Refresh Ops',
    noWarnings: 'No warnings: all sources were read.',
    loadError: 'Could not load Ops metrics.',
  },
  metricsUi: {
    noBase: 'no base',
    deltaUp: (percent) => `Up ${percent}`,
    deltaDown: (percent) => `Down ${percent}`,
    peak: (value) => `peak ${value}`,
    vsPrev: 'vs the previous period',
  },
  b2aWidget: {
    heading: 'B2A · agent payments',
    subtitle:
      'USDC on Base: calls, settled share and payers. Separate from B2B — agents have a different unit of account, not MRR.',
    revenue24h: 'USDC last 24h',
    calls24h: 'Calls 24h',
    settleRate24h: 'Settle 24h',
    payers30d: 'Payers 30d',
    revenue30d: 'Last 30 days',
    failed24h: 'Failures 24h',
    repeat: (count) => `repeat: ${count}`,
    concentration: (pct) => `top-1: ${pct} of revenue`,
    lastPayment: (amount, at) => `Last: ${amount} · ${at}`,
    noPayments: 'No payments yet',
    noPaymentsHint: '402 challenges are not logged yet — the top of the funnel arrives in stage 3.',
    noData: 'No data',
    unavailable: 'The x402 journal is unavailable',
    unavailableHint: 'Check Supabase and migration 126_x402_payments.sql — zeros here would be a lie.',
    truncated: 'Sample capped at 500 rows — totals may be understated.',
    settleHint: (success, failed) => `${success} settled · ${failed} failed in 30 days`,
    openPayments: 'Open payments',
    uptime: 'Uptime',
    bazaar: 'Bazaar',
    challengeRate: '402 → settle',
    facilitatorErrors: 'Facilitator errors',
    noProbes: 'no probes',
    latencyP95: 'p95',
    audienceLabel: 'Audience',
    audienceAll: 'All',
    audienceB2b: 'People (B2B)',
    audienceB2a: 'Agents (B2A)',
  },
  analytics: {
    heading: 'Analytics',
    subtitle:
      'Internal metrics from Supabase: money, funnel, conversations, HITL and system events. No external counters.',
    subtitleB2a:
      'Agent flow only: USDC, settle rate, payers and 402→settle. B2B metrics are hidden — switch to People or All.',
    storageSupabase: 'Supabase',
    storageFile: 'File fallback',
    emptyTitle: 'No metrics yet',
    emptyText:
      'The API returned an empty response. Check that the site runs on the server version and migration 003 is applied in Supabase.',
    updating: 'Updating metrics…',
    conversionFreeToPaid: (percent) => `Free→Paid conversion: ${percent}`,
    registrationsTitle: 'Signups',
    registrationsSubtitle: 'New accounts in the last 30 days',
    registrationsSparkline: 'Signups chart, 30 days',
    registrationsDelta: 'in the previous 30 days',
    dialogsSparkline: 'Conversations trend, 30 days',
    funnelTitle: 'Funnel',
    funnelSubtitle: 'Signup → knowledge base → first conversation → payment',
    funnelStart: 'start of the funnel',
    funnelNoLoss: 'no loss',
    funnelToStep: (label) => `to the “${label}” step`,
    widgetTitle: 'Widget conversion',
    widgetSubtitle: 'Open → message → form → lead',
    noData: 'no data',
    widgetTableNoteBefore: 'The ',
    widgetTableNoteCode: 'widget_events',
    widgetTableNoteAfter: ' table does not exist yet — showing the file counter. Run migration 007.',
    widgetOpens: 'Opens',
    widgetMessages: 'Messages',
    widgetForms: 'Forms',
    widgetBookings: 'Leads',
    widgetBookingsTotal: 'Leads (total)',
    widgetPercentNoteBefore: 'Percentages appear after migration ',
    widgetPercentNoteCode: '007_analytics.sql',
    widgetPercentNoteAfter:
      ': the old file counter is cumulative and does not split opens by period.',
    openToBooking: 'From open to lead:',
    formToBooking: 'From form to lead:',
    b2aDailyTitle: 'x402: settled vs failed calls',
    b2aDailySubtitle:
      'Agent-paid calls by day. Settled means money was charged; failed means settle or the handler failed.',
    b2aSuccess: 'Settled',
    b2aFailed: 'Failed',
    b2aEmpty: 'No payment attempts in the window.',
    b2aRangeAria: 'x402 chart range',
    b2aRange7: '7 days',
    b2aRange30: '30 days',
    b2aRange90: '90 days',
    llmTitle: 'LLM and HITL',
    llmSubtitle: 'Model requests, tokens and escalations to a manager',
    llmRequests: 'Requests',
    llmTokens: 'Tokens',
    llmFallbacks: '402 fallbacks',
    llmErrors: 'API errors',
    promptCompletion: 'prompt / completion',
    hitl30: 'HITL, 30 days:',
    waitingNow: 'Waiting now:',
    parserTitle: 'Parser activity',
    parserSites: 'Sites',
    parserWidgets: 'Widgets',
    parserScans: 'Scans',
    parserSubtitle: 'Sites checked and third-party widgets found',
    parserByWidget: 'By widget type',
    parserRecent: 'Latest findings',
    errorsTitle: 'Latest API errors',
    errorsSubtitle: 'LLM and system failures from the admin_actions log',
    errorsNone: 'No errors in this period.',
    thTime: 'Time',
    thSource: 'Source',
    thError: 'Error',
    warningsTitle: 'Worth knowing',
    snapshot: (date, days) => `Snapshot: ${date} · ${days}-day period`,
    dataSupabase: 'Data from Supabase',
    dataFiles: 'Some data from files',
    siteViewsTitle: 'Page views',
    siteViewsSubtitle: 'Page views in the last 30 days',
    siteViewsSparkline: 'Page views chart, 30 days',
    siteViewsDeltaLabel: 'vs the previous 30 days',
    siteViewsEmpty: 'No views yet',
    siteDeviceMobile: 'Mobile',
    siteDeviceDesktop: 'Desktop',
    siteDeviceTablet: 'Tablets',
    siteSourcesTitle: 'Traffic sources',
    siteSourcesSubtitle: 'Top 5 in 30 days',
    siteSourcesEmpty: 'No data yet — sources appear after the first visits.',
    siteSourcesRest: (count, views) => `more sources: ${count} · views: ${views}`,
    sitePathsTitle: 'Top pages',
    sitePathsSubtitle: 'Top 5 in 30 days',
    sitePathsEmpty: 'No pages yet.',
    siteSourceName: (id) =>
      (
        {
          direct: 'Direct',
          google: 'Google',
          yandex: 'Yandex',
          telegram: 'Telegram',
          linkedin: 'LinkedIn',
          facebook: 'Facebook',
          instagram: 'Instagram',
          email: 'E-mail',
          other: 'Other',
        } as Record<string, string>
      )[id] ?? 'Other',
    siteTableNoteBefore: 'The ',
    siteTableNoteCode: 'site_analytics',
    siteTableNoteAfter:
      ' table does not exist yet — page views are not recorded. Run migration 059.',
    deepEyebrow: 'Money and demand',
    deepHeading: 'Where the money goes and what the market scans',
    deepSubtitle: (days) => `${days}-day window · USD · Tbilisi`,
    deepLegacyNote:
      'The charts read the orders book; the top KPIs read live subscriptions. They are different quantities.',
    deepRevenueTitle: 'Revenue by agent',
    deepRevenueSubtitle: 'Paid in the period',
    deepRevenueModeRevenue: 'Revenue',
    deepRevenueModeRuns: 'Runs',
    deepRevenueEmpty: 'No sales yet',
    deepRevenueEmptyHint: 'Showing runs: the card turns into money after the first paid order.',
    deepRevenueOnlySubscription:
      'Only Agent OS access was sold — no agents yet. The subscription is counted separately.',
    deepRevenueSubscription: 'Agent OS subscription',
    deepRevenueNoSubscription: 'No subscription sold',
    deepRevenueRestRevenue: (count, money) => `Others (${count}) · ${money}`,
    deepRevenueRestRuns: (count, runs) => `Others (${count}) · ${runs} runs`,
    deepRevenueRunsDetail: (runs, success) => `${runs} runs · ${success} successful`,
    deepRevenueLeader: 'leader',
    deepRevenueUnavailable: 'The orders book is unavailable — run migration 106.',
    deepRevenueAria: (summary) => `Revenue by agent: ${summary}.`,
    deepDemandTitle: 'Demand by niche',
    deepDemandSubtitle: 'AEO scans in the period',
    deepNiche: {
      dental: 'Dental clinics',
      medical: 'Medical',
      ecommerce: 'E-commerce',
      hotel: 'Hotels',
      legal: 'Legal',
      realestate: 'Real estate',
      education: 'Education',
      agency: 'Agencies',
      saas: 'SaaS',
      other: 'Other',
      unknown: 'Undefined',
    },
    deepDemandScans: (count) => `scans: ${count}`,
    deepDemandScansShort: 'scans',
    deepDemandSites: (count) => `sites: ${count}`,
    deepDemandRest: (count) => `more niches: ${count}`,
    deepDemandSparse: (count) => `Not enough data: ${count} scans`,
    deepDemandEmpty: 'No AEO scans yet',
    deepDemandEmptyHint: 'Run the AEO agent — the split appears after the first scans.',
    deepDemandUnavailable: 'AEO scans are unavailable — run migration 101.',
    deepDemandHeuristic: (version) =>
      `Niche is inferred from the domain — heuristic v${version}. “Undefined” is kept, not dropped.`,
    deepDemandAria: (summary) => `Demand by niche: ${summary}.`,
    deepMarginTitle: 'AI margin',
    deepMarginSubtitle: 'Token spend against revenue',
    deepMarginRevenue: 'Revenue',
    deepMarginCost: 'Spend',
    deepMarginValue: 'Margin',
    deepMarginPositive: (percent) => `Margin +${percent}`,
    deepMarginNegative: (percent) => `Loss ${percent}`,
    deepMarginCoverage: (priced, total) => `Telemetry coverage ${priced} of ${total}`,
    deepMarginCoverageWarn: (missing) =>
      `Spend is a minimum: ${missing} runs are unpriced. The widget, outreach and crawler never write cost at all.`,
    deepMarginEmpty: 'No revenue and no spend in the period',
    deepMarginNoRevenue: (money) => `Spend without revenue: −${money}`,
    deepMarginWhere: 'Where we lose money',
    deepMarginNone: 'No unprofitable products',
    deepMarginUnattributed: (money) => `Unattributed: ${money} of spend`,
    deepMarginAria: (summary) => `AI margin: ${summary}.`,
    deepMarginUnavailable: 'No orders or runs — the chart cannot be built.',
  },
  clients: {
    heading: 'Clients',
    subtitleBefore: 'Accounts from ',
    subtitleCode: 'data/accounts.json',
    subtitleAfter: '. Passwords and keys never reach this table.',
    accountCount: (count) => (count === 1 ? '1 account' : `${count} accounts`),
    searchLabel: 'Search by email, company or domain',
    searchPlaceholder: 'Search by email, company or domain',
    statusFilterAria: 'Filter by status',
    filters: {
      all: 'All statuses',
      active: 'Active',
      trial: 'Trial',
      limit: 'Limit reached',
      disabled: 'Widget off',
      expired: 'Payment expired',
      blocked: 'Blocked',
    },
    shownOf: (visible, total) => `${visible} of ${total}`,
    emptyTitle: 'No accounts yet',
    emptyText:
      'As soon as a client signs up, the account appears in this table with its plan and conversation usage.',
    notFoundTitle: 'Nothing found',
    notFoundText:
      'No accounts match this query and status. Reset the filters to see the full list.',
    resetFilters: 'Reset filters',
    tableCaption: 'Client accounts list',
    thClient: 'Client',
    thPlan: 'Plan',
    thLevel: 'Level',
    thPaid: 'Paid',
    thDialogs: 'Dialogs',
    thStatus: 'Status',
    thActions: 'Actions',
    expiringSoon: 'Expiring',
    actionPlan: 'Activate plan',
    actionCard: 'Open card',
    since: (date) => `since ${date}`,
    clinic: 'Company',
    domain: 'Domain',
    unlimited: 'unlimited',
    activated: (plan, email) => `The “${plan}” plan is now active for ${email}.`,
    activatedTelegram: (plan, email, error) =>
      `The “${plan}” plan is now active for ${email}. The Telegram notification failed: ${error}.`,
    telegramUnknown: 'unknown error',
    updating: 'Updating the list…',
  },
  activatePlan: {
    trigger: 'Plan',
    title: 'Activate a plan',
    subtitle: (name, plan) => `${name} · currently ${plan}`,
    closeAria: 'Close',
    planLabel: 'Plan',
    planOption: (label, amount) => `${label} — $${amount} / month`,
    amountLabel: 'Amount, USD',
    productLabel: 'Partner product',
    productNone: 'No product — 20%',
    productOption: (label, rate) => `${label} — ${rate}% to the partner`,
    dateLabel: 'Payment date',
    methodLabel: 'Payment method',
    noteLabel: 'Note',
    noteOptional: '— optional',
    notePlaceholder: 'For example: November payment, invoice #14',
    hint: 'The plan changes immediately. The payment is logged and a Telegram notification with the amount and payment method is sent.',
    amountError: 'Enter a valid amount',
    dateError: 'Enter the payment date',
    submitError: 'Could not activate the plan',
    submitting: 'Activating…',
    submit: 'Activate plan',
  },
  leadParser: {
    statuses: {
      success: 'Success',
      empty: 'No widget',
      error: 'Error',
    },
    summary: (total, found, errors) =>
      `Check complete: ${total} sites, ${found} with a widget, ${errors} errors.`,
    checked: 'Checked',
    withWidget: 'With a widget',
    withoutWidget: 'Without a widget',
    errors: 'Errors',
    formTitle: 'Sites to check',
    formSubtitle: 'One URL per line. We only check the page HTML.',
    urlsAria: 'URL list — one per line',
    hint: '10 s timeout · 1 s pause between sites',
    insertExample: 'Insert an example',
    invalidUrls: (preview, hasMore) => `Could not recognise the URL: ${preview}${hasMore ? ' and more…' : ''}`,
    emptyError: 'Add at least one URL — one per line.',
    limitError: (max) => `One run can check at most ${max} sites.`,
    checking: (elapsed) => `Checking… ${elapsed}`,
    start: 'Start search',
    signatures: 'Signatures: JivoSite, Intercom, Crisp, Chatra, Bitrix24, Tawk.to, LiveChat, Zendesk.',
    results: 'Results',
    inProgress: 'Check in progress…',
    siteCount: (count) => (count === 1 ? '1 site' : `${count} sites`),
    clear: 'Clear',
    apiUnavailable: (status) =>
      `The parser API is unavailable (HTTP ${status}). Server routes do not work on the static stand.`,
    apiError: (status) => `API error (HTTP ${status})`,
    cancelled: 'The search was cancelled. Requests already sent to sites will still be written to the file.',
    failed: 'Could not run the search',
    notSaved: (reason) => `Results were not saved: ${reason}`,
    saveError: 'file write error',
    saved: (count) => `Found widgets saved to data/found-chats.json (+${count}).`,
    emptyTitle: 'Nothing here yet',
    emptyText:
      'Paste a list of sites on the left and start the check. Found widgets will appear here and be saved to data/found-chats.json.',
    tableCaption: 'Results of checking sites for chat widgets',
    thUrl: 'URL',
    thWidget: 'Widget found',
    thStatus: 'Status',
    widget: 'Widget',
    underOneSecond: '<1 s',
    seconds: (value) => `${value} s`,
  },
  datasets: ADMIN_DATASETS_EN,
  pipelines: ADMIN_PIPELINES_EN,
  agentops: ADMIN_AGENTOPS_EN,
  competitors: {
    heading: 'Competitors',
    subtitle:
      'Who we watch and what we can take into the product: features, content formats, SEO moves and pricing.',
    add: 'Add',
    addTitle: 'New competitor',
    addDescription: 'Paste a site URL — the analysis starts right after adding.',
    urlLabel: 'Site URL',
    urlPlaceholder: 'competitor.com',
    urlHint: 'A domain is enough: we add the scheme and path.',
    nameLabel: 'Name',
    namePlaceholder: 'We will take it from the site',
    segmentLabel: 'Segment',
    segmentPlaceholder: 'AI agencies',
    tagsLabel: 'Tags',
    tagsPlaceholder: 'aeo, widgets',
    notesLabel: 'Note',
    notesPlaceholder: 'Why we watch it',
    submit: 'Add',
    cancel: 'Cancel',
    launchFailed: 'Could not add the competitor',
    duplicate: 'This competitor is already added',
    limit: 'The MVP allows up to 50 competitors',
    loading: 'Loading competitors…',
    error: 'Could not load competitors',
    retry: 'Retry',
    empty: 'Nothing here yet',
    emptyHint: 'Add the first competitor — we will show what they do better.',
    emptyFiltered: 'Nobody matches this filter',
    searchLabel: 'Search',
    searchPlaceholder: 'Name or domain',
    filters: { all: 'All', active: 'Active', running: 'Running', archived: 'Archived' },
    statuses: {
      idle: 'Not analyzed',
      running: 'Running',
      done: 'Done',
      failed: 'Failed',
      paused: 'Paused',
      archived: 'Archived',
    },
    score: 'AEO score',
    ideas: 'Ideas',
    lastRun: 'Analyzed',
    neverRun: 'never run',
    open: 'Open',
    run: 'Run',
    runAgain: 'Retry',
    running: 'Analysis running',
    analyzing: 'Analyzing…',
    edit: 'Edit',
    save: 'Save',
    saved: 'Saved',
    archive: 'Archive',
    restore: 'Restore',
    delete: 'Delete',
    deleteConfirm: 'Delete the competitor and all its reports?',
    deleteCancel: 'Cancel',
    progress: {
      title: 'Analyzing the competitor',
      phases: {
        fetch: 'Reading the site',
        pages: 'Pages',
        analyze: 'Comparing',
        build: 'Building the report',
      },
      label: (phase, done, total) => `${phase} · ${done}/${total}`,
      autoRefresh: 'The page updates itself',
    },
    report: {
      back: 'Back to competitors',
      aeo: 'AEO score',
      analyzed: 'Analyzed',
      summary: 'Summary',
      audience: 'Audience',
      theirEdge: 'Their edge',
      ourAngle: 'Our angle',
      takeaways: 'What to take into the product',
      categories: {
        feature: 'Feature',
        content: 'Content',
        seo: 'SEO',
        pricing: 'Pricing',
        ux: 'UX',
        gtm: 'Go-to-market',
      },
      all: 'All',
      what: 'What they do',
      why: 'Why for us',
      how: 'How to repeat',
      source: 'Source',
      copy: 'Copy',
      copied: 'Copied',
      copyAll: 'Copy all',
      doNotCopy: 'Do not copy',
      limitations: 'Limitations',
      tech: 'Analysis details',
      generatedBy: 'Generated by',
      tokens: (count) => `${count} tokens`,
      cost: (usd) => `$${usd}`,
      disclaimer:
        'The report is the model’s opinion over the pages it read, not a fact. Do not copy brands, logos or texts verbatim: that is someone else’s content.',
      failedTitle: 'Analysis failed',
      failedHint: 'The site was not read or the model did not answer. Check the URL and retry.',
      notReady: 'The report is not ready yet',
      quality: (kept, proposed) => `Verified ${kept} of ${proposed}`,
      languageNote: 'The report was generated in another language',
    },
  },
  agents: {
    heading: 'Agents',
    subtitle: 'Command center: run agents straight from their card, read the model report and track value.',
    neverRun: 'never run',
    loading: 'Loading agents…',
    empty: 'No agents. Run migration 008 or create data/agents.json.',
    running: 'running',
    idle: 'idle',
    tasks: 'Tasks',
    runs: 'Runs',
    success: 'Success',
    lastRun: (date) => `Last run: ${date}`,
    lastRunLabel: 'Last run',
    noRuns: 'No runs yet.',
    taskFallback: 'Task',
    runButton: 'Run agent',
    runStarting: 'Running…',
    stubBadge: 'In development',
    stubRunHint: 'This agent is in development — running is not available yet.',
    value: 'Value',
    reports: (count) => `Reports: ${count}`,
    outreach: {
      notice: (created, skipped, failed) =>
        `Drafts created: ${created}, skipped: ${skipped}, errors: ${failed}.`,
      followUpNotice: (created, awaiting, notDue, completed) =>
        `Follow-up: ${created} created. Awaiting first approval: ${awaiting}, not due yet: ${notDue}, sequence complete: ${completed}.`,
      followUpButton: 'Follow-up',
      followUpHint: 'Next step for already approved prospects. Requires Super Smart.',
      openQueue: 'Open queue',
    },
    outreachCopywriter: {
      title: 'Outreach Copywriter',
      description: 'Generates personalized cold emails based on AEO audit of a website.',
    },
    generateEmail: {
      urlLabel: 'Website URL',
      urlPlaceholder: 'Enter website URL',
      targetNameLabel: 'Company Name',
      targetNamePlaceholder: 'Enter company name',
      languageLabel: 'Language',
      generate: 'Generate',
      success: 'Email generated successfully',
    },
    resultTitle: 'Agent report',
    resultSubtitle: 'The model output for this agent role and task. Saved to the run history.',
    resultValue: 'Value generated',
    resultEmpty: 'The model returned no text. Try running it again.',
    downloadPdf: 'Download PDF',
    aeo: {
      title: 'AEO Agent',
      description: 'Full audit: 24 checks, up to three competitors and model probes.',
      openReport: 'Open report',
      scanning: 'Scanning',
      scanning24: 'Scanning 24 parameters',
      building: 'Building the report…',
      scanningPhase: (phase, done, total) => `Scanning: ${phase} ${done}/${total}`,
      phases: {
        site: 'Site',
        competitors: 'Competitors',
        probes: 'Model answers',
        build: 'Assembly',
      },
      runTitle: 'New audit',
      urlLabel: 'Website address',
      urlPlaceholder: 'clinic.ge',
      competitorsLabel: 'Competitors',
      competitorsPlaceholder: 'a-clinic.ge, b-dental.ge',
      clientLabel: 'Client name',
      clientPlaceholder: 'Smile Clinic',
      orderIdLabel: 'Order ID (optional)',
      orderIdPlaceholder: 'Order UUID from Telegram',
      orderIdHint: 'Paste the order ID — account, email and site are resolved automatically.',
      orderIdResolving: 'Looking up the order…',
      orderIdLookupRequired: 'Check the order: press Enter or leave the field',
      orderIdNotFound: 'Order not found',
      orderIdNotAeo: 'This order is not for an audit',
      orderIdNotPaid: 'The order is not paid — launch is blocked',
      orderIdNoAccount: 'Order account not found',
      orderIdNoEmail: 'Email is missing',
      orderIdNoSite: 'site is not saved',
      orderIdStatus: (status) => `Order: ${status}`,
      orderIdSiteLocked: 'The site comes from the order: only that site can be scanned under it.',
      submit: 'Run',
      cancel: 'Cancel',
      launchFailed: 'Could not start the audit',
      pageTitle: 'AEO report',
      back: 'To agents',
      statusDone: 'Done',
      statusFailed: 'Error',
      urlInvalid: 'Enter a domain, e.g. clinic.ge',
      urlPrivate: 'Internal addresses are not allowed',
      urlHttps: 'Use https:// — plain http sends data in clear text',
      competitorsHint: 'A domain, not a brand: semrush.com. Up to three, comma or Enter',
      competitorsInvalid: 'Not a domain',
      competitorsPrivate: 'Internal address',
      competitorsOwnSite: 'This is the audited site',
      competitorsDuplicate: 'Already added',
      competitorsLimit: 'Only the first three count',
      competitorsRemove: (value) => `Remove competitor ${value}`,
      scoreLabel: 'Score',
      trendLabel: 'Trend · 30 days',
      capNote: (cap) =>
        `Score is capped at ${cap}: the site blocks AI crawlers or is not indexable. Restore access first.`,
      leader: 'leader',
      competitorMissing: 'No competitor',
      competitorsCount: (used, total) => `${used} of ${total}`,
      addCompetitors: 'Add competitors',
      moneyTitle: 'Business impact',
      moneyModel: 'model',
      perMonth: '/ mo',
      targetPrefix: 'Gap to',
      targetBenchmark: 'the top quartile',
      targetCompetitor: 'the best competitor',
      targetAbsolute: 'the potential with all issues fixed',
      moneyUnavailableTitle: 'No money estimate yet',
      moneyUnavailableBenchmark: 'Not enough completed audits for a percentile (20+ needed)',
      moneyUnavailableCompetitors: 'No competitors read — nothing to compare with',
      moneyUnavailableHint: 'Scores and the action plan are still valid.',
      assumptionsSummary: 'Calculation assumptions',
      planDone: 'All 24 checks passed',
      pointsGain: (points) => `+${points} pts`,
      efforts: { fast: 'fast', medium: 'medium', slow: 'slow' },
    },
    passport: {
      open: 'Agent passport',
      title: 'Agent passport',
      subtitle: 'Role, schedule and history. Starting here is the same run as the card button.',
      roleLabel: 'Role',
      roleNames: {
        worker: 'Worker',
        orchestrator: 'Orchestrator',
      },
      whatItDoes: 'What it does',
      frequencyLabel: 'Frequency',
      priorityLabel: 'Priority',
      categoryLabel: 'Category',
      runButton: 'Run agent',
      runStarting: 'Running…',
      tabs: {
        label: 'Passport sections',
        overview: 'Overview',
        stack: 'Stack',
        history: 'History',
      },
      overview: {
        reports: 'Reports',
        reportsHint: 'written by the model',
        lastRun: 'Last run',
        success: 'Success',
        successHint: (ok, total) => `${ok} of ${total}`,
        tasks: 'Tasks',
        schedule: 'Schedule',
        runHint: 'Running here uses the same handler as the card: the report lands in history.',
      },
      stack: {
        modelLabel: 'Model',
        modelText: 'Text',
        modelVision: 'Vision',
        chainHint:
          'The first available step answers; the next one is a fallback for provider errors. The model that actually answered is written to the run audit.',
        toolsLabel: 'Data & tools',
        noTools: 'No external sources: the role works from its description and task instruction.',
        memoryLabel: 'Memory',
        memoryText:
          'The last five lessons from rejected reports are injected into the prompt, so the role stops repeating the same mistake.',
        approvalLabel: 'Needs approval',
        approvalText: 'The model sends nothing. The draft waits for a human decision in the action queue.',
        stubTitle: 'No runtime yet',
        stubText:
          'This role has no prompt or tools yet — the stack ships with the runtime. The Run button is disabled.',
        tools: {
          'site-seo': {
            label: 'Studio site',
            detail: 'Reads the getmono.site sitemap and meta tags before the run.',
          },
          'link-crawl': {
            label: 'Link crawl',
            detail: 'Live crawl of internal links; broken ones reach the report as facts.',
          },
          'leads-db': {
            label: 'Leads database',
            detail: 'Latest landing_leads with dates and sources.',
          },
          'metrics-db': {
            label: 'Business metrics',
            detail: 'Leads, tasks and payments from Supabase — no invented numbers.',
          },
          'error-corpus': {
            label: 'Error log',
            detail: 'Failures from admin_actions, agent_runs, task_runs and action_queue.',
          },
          migrations: {
            label: 'Migration journal',
            detail: 'Compares supabase/migrations with applied_migrations.',
          },
          screenshot: {
            label: 'Page screenshot',
            detail: 'Microlink captures the page; the model reads it as an image.',
          },
          'blog-schedule': {
            label: 'Blog schedule',
            detail: 'Publish dates and titles from content/blog/.',
          },
          'social-canon': {
            label: 'Social canon',
            detail: 'Strategy and posting rhythm from the role promptbook.',
          },
          'knowledge-files': {
            label: 'Canon files',
            detail: 'ARCHITECTURE.md, HANDOFF.md and bound repository documents.',
          },
          'pricing-canon': {
            label: 'Price canon',
            detail: 'Plans from data/offers.ts — the same ones clients see on the site.',
          },
          'cro-briefing': {
            label: 'Revenue briefing',
            detail: 'MRR, action queue, leads, invoices and API spend.',
          },
          'outreach-pipeline': {
            label: 'Outreach pipeline',
            detail: 'Prospects and dedupe in Supabase; drafts leave through the queue.',
          },
          'tenant-site': {
            label: 'Client website',
            detail: 'Public pages of the client site for its account_id.',
          },
          'tenant-leads': {
            label: 'Client leads',
            detail: 'Leads of this client only.',
          },
          'tenant-metrics': {
            label: 'Client metrics',
            detail: 'Leads and payments of this client only.',
          },
          'tenant-context': {
            label: 'Client context',
            detail: 'Name, domain and figures of the message recipient.',
          },
          'prospect-sites': {
            label: 'Prospect websites',
            detail: 'Public prospect pages without email; addresses extracted without SMTP.',
          },
          'account-ledger': {
            label: 'Client ledger',
            detail: 'Plan, billing date and last payment; the amount due is not stored.',
          },
          'onboarding-flags': {
            label: 'Onboarding flags',
            detail: 'Name, knowledge base and snippet, plus dialog count.',
          },
          'platform-signals': {
            label: 'Platform signals',
            detail: 'Report ratings, failed runs and agent lessons.',
          },
          'aeo-site': {
            label: 'AEO site snapshot',
            detail: 'JSON-LD, llms.txt, robots.txt, sitemap and FAQ headings.',
          },
          'ax-site': {
            label: 'AX site snapshot',
            detail: 'DOM semantics, forms, ARIA, JSON-LD, llms.txt and sitemap as contract facts.',
          },
          'ax-repo': {
            label: 'System map',
            detail: 'API routes, action types and tool allowlist of internal roles.',
          },
        },
      },
      history: {
        heading: 'Recent runs',
        refresh: 'Refresh',
        loading: 'Reading history…',
        empty: 'No runs yet',
        emptyHint: 'Run the agent once — the report will show up here and can be opened in full.',
        error: 'Could not read history',
        retry: 'Retry',
        open: 'Open report',
        value: 'Value',
      },
    },
    revenueScout: {
      title: 'Market reconnaissance',
      subtitle: 'Industry and city. LLM estimates — verify before sending to a client.',
      industryLabel: 'Industry',
      industryPlaceholder: 'Dental clinics',
      cityLabel: 'City',
      cityPlaceholder: 'Tbilisi',
      icpLabel: 'Known clients',
      icpHint: 'Enter a manually counted number. Otherwise the agent gives a range.',
      noteLabel: 'Note',
      notePlaceholder: 'Data source or what to consider',
      warning: 'Estimates are based on LLM knowledge. Verify the numbers before sending to a client.',
      submit: 'Run agent',
      cancel: 'Cancel',
      invalid: 'Check industry and city',
      icpInvalid: 'Client count must be a whole number',
      defaultIndustry: 'Dental clinics',
      defaultCity: 'Tbilisi',
    },
    leadDeveloper: {
      title: 'Build specification',
      subtitle:
        'Describe the feature — the agent returns a spec for DSH. Copy it before closing this window: a past run cannot be reopened.',
      requestLabel: 'What to build',
      requestPlaceholder:
        'For example: Agent Marketplace — a catalogue of internal agents with cards and one-click runs',
      requestHint:
        'At least 10 characters. What to build, for whom and why — the agent derives the architecture itself.',
      constraintsLabel: 'Constraints',
      constraintsPlaceholder: 'What not to touch, banned dependencies, which plan',
      constraintsHint: 'Optional. Goes into the spec as a boundary, not as a task.',
      contextHint:
        'The answer is a Markdown spec for DSH: files, migrations, API, UI and acceptance criteria. The agent writes no code.',
      warning:
        'The spec may rely on an outdated snapshot of the repository. Verify paths and migrations before running it.',
      presets: {
        marketplace: 'Agent Marketplace',
        billing: 'Self-serve billing',
        census: 'Architecture census',
      },
      presetAria: (name) => `Insert example: ${name}`,
      submit: 'Build spec',
      cancel: 'Cancel',
      invalid: 'Describe the feature: at least 10 characters',
    },
    promptArchitect: {
      title: 'Two-phase prompt',
      subtitle:
        'Describe the idea — the agent returns a prompt for DSH. Copy it before closing this window: a past run cannot be reopened.',
      ideaLabel: 'Idea',
      ideaPlaceholder:
        'For example: an internal agent marketplace with subscriptions — cards, plans and one-click runs',
      ideaHint:
        'At least 10 characters. What to get and why in two or three sentences — the agent derives the technical detail itself.',
      constraintsLabel: 'Constraints',
      constraintsPlaceholder: 'What not to touch, banned dependencies, which plan',
      constraintsHint: 'Optional. Goes into the prompt as a boundary, not as a task.',
      contextHint:
        'The answer is a two-phase prompt for DSH: Phase 1 — investigation against the repository canon, Phase 2 — execution with checks and a final git push origin main. The agent writes no code.',
      warning:
        'The prompt may rely on an outdated snapshot of the repository. Verify paths and migrations before running it in DSH.',
      presets: {
        marketplace: 'Agent marketplace with subscriptions',
        billing: 'Self-serve signup and card payment',
        onboarding: 'Client onboarding without a manager',
      },
      presetAria: (name) => `Insert example: ${name}`,
      submit: 'Build prompt',
      cancel: 'Cancel',
      invalid: 'Describe the idea: at least 10 characters',
    },
    axDesigner: {
      title: 'AX system contract',
      subtitle:
        'The agent checks whether an external AI agent can complete an action: it finds forms and labels, builds an intent map and drafts machine-readable files.',
      warning:
        'The file pack is not published automatically: JSON-LD, llms.txt and the manifest go to the approval queue. External engines and auth are not checked.',
      targetLabel: 'System address',
      targetPlaceholder: 'https://clinic.example or Agent OS',
      targetHint:
        'A client website for contract/acceptance, or an internal system name for orchestration. One run — one address.',
      modeLabel: 'Mode',
      modes: {
        contract: {
          label: 'Contract before design',
          hint: 'Define the machine-readable structure before UX/UI: actions, states, markup.',
        },
        acceptance: {
          label: 'Acceptance',
          hint: 'Check whether an external agent completes a task on the built site.',
        },
        orchestration: {
          label: 'Internal system',
          hint: 'Design the tool contract and handoff for Agent OS roles.',
        },
      },
      taskLabel: 'Agent task',
      taskPlaceholder: 'For example: book a dental cleaning on Thursday and get a confirmation',
      taskHint: 'Required for acceptance: without a task there is nothing to verify.',
      constraintsLabel: 'Constraints',
      constraintsPlaceholder: 'What not to touch, which CMS, page budget',
      constraintsHint: 'Optional. Goes into the brief as boundaries.',
      submit: 'Build contract',
      cancel: 'Cancel',
      invalidTarget: 'Enter an address: at least 5 characters; for a website an http(s) link',
      invalidTask: 'Describe the agent task: at least 10 characters',
    },
    crawler: {
      title: 'Prospect collection',
      subtitle:
        'The crawler walks the map results and pulls phone, website and email. New clinics are inserted, known ones are filled in without duplicates.',
      queryLabel: 'Search query',
      queryPlaceholder: 'For example: dental clinic Tbilisi',
      limitLabel: 'How many cards to process',
      limitHint:
        'At most 20: a single card takes 7–12 seconds, so 20 is the ceiling for one run.',
      warning:
        'A run takes minutes and starts a browser inside a 512 MB container. Requires CRAWLER_ENABLED=1 on the server.',
      submit: 'Start collection',
      cancel: 'Cancel',
      invalidQuery: 'Describe the query: at least 3 characters',
      invalidLimit: 'Limit must be a whole number from 1 to 20',
      defaultQuery: 'стоматология Тбилиси',
    },
    preflight: {
      eyebrow: 'Launch context',
      required: 'Required',
      optional: 'Optional',
      remaining: (labels) => `Still needed: ${labels.join(', ')}`,
      ready: 'Ready',
      outcomesTitle: 'What it will do',
      previewTitle: 'What the agent sees',
      previewHint: 'This block goes into the prompt. Nothing hidden.',
      requiredError: 'Fill in this field',
      minError: (min) => `At least ${min} characters`,
      maxError: (max) => `No more than ${max} characters`,
      numberError: (min, max) => `Whole number from ${min} to ${max}`,
      urlError: 'Use an http(s) URL',
      itemsError: (max) => `No more than ${max} values`,
      submit: 'Launch',
      cancel: 'Cancel',
      financial: {
        title: 'Financial model',
        subtitle:
          'Business description and current numbers. Without them the agent returns questions, not a model.',
        warning: 'A partner economist reviews the draft: the agent never sends it to the client.',
        outcomes: ['P&L and cash flow', 'Unit economics', 'Investor summary'],
        businessLabel: 'Business description',
        businessPlaceholder: 'What the business does, for whom and what they pay for',
        businessHint: 'At least 20 characters.',
        numbersLabel: 'Current numbers',
        numbersPlaceholder: 'MRR 12k, burn 8k, CAC 300, churn 4%',
        numbersHint: 'Revenue, costs, CAC, churn, burn, cash. At least 10 characters.',
        currencyLabel: 'Currency',
        horizonLabel: 'Horizon, months',
        horizonHint: 'From 3 to 24 months.',
        noteLabel: 'Context',
        notePlaceholder: 'Round, model goal, client constraints',
      },
      outreach: {
        title: 'Prospect email',
        subtitle:
          'URL and company — so the agent writes from facts instead of asking for data.',
        warning: 'Check the facts from the site before sending: the email goes out manually.',
        outcomes: ['AEO site audit', 'Three pains and an offer', 'Email up to 150 words'],
        urlLabel: 'Prospect website',
        urlPlaceholder: 'https://clinic.ge',
        urlHint: 'The agent reads the site and takes facts from it.',
        companyLabel: 'Company',
        companyPlaceholder: 'Dental Clinic Tbilisi',
        companyHint: 'The name goes into the email and subject.',
        competitorLabel: 'Competitor website',
        competitorPlaceholder: 'https://competitor.ge',
        competitorHint:
          'Optional. Compares AEO scores and sharpens the hook. Must differ from the prospect site.',
        languageLabel: 'Email language',
        audienceLabel: 'Audience',
        audiencePlaceholder: 'Clinic owners, 1–3 locations',
        audienceHint: 'Optional: who the email is addressed to.',
        noteLabel: 'Note',
        notePlaceholder: 'What to consider in the email',
      },
      generic: {
        title: 'What will run',
        subtitle: 'One context screen. Add a note if the check should be narrower.',
        noteLabel: 'Note',
        notePlaceholder: 'For example: focus on /agents and /pricing',
      },
    },
    runProgress: {
      title: 'Run progress',
      subtitle:
        'The model works step by step. You can hide this window — the run continues and the report opens by itself.',
      stages: [
        'Pre-flight Check',
        'Data Gathering',
        'LLM Reasoning',
        'Drafting Action',
        'Done',
      ],
      stepCounter: (current, total) => `Step ${current} of ${total}`,
      progressAria: (stage) => `Current step: ${stage}`,
      waiting: 'Usually 30–90 seconds. The outreach batch can take up to 4 minutes.',
      hide: 'Hide',
    },
    feedback: {
      label: 'Rate this report',
      helpful: 'Helpful',
      notHelpful: 'Not helpful',
      prompt: 'What went wrong?',
      placeholder: 'Briefly describe the problem or what was missing',
      submit: 'Send',
      sending: 'Sending…',
      saved: 'Thanks, your rating was saved.',
      savedLesson: 'Thanks! The agent will learn from this.',
      error: 'Could not save your rating. Try again.',
    },
    priorityNames: {
      critical: 'Critical',
      routine: 'Routine',
      'on-demand': 'On-Demand',
    },
    categoryNames: {
      internal: 'Internal',
      client: 'Client',
    },
    categoryLabel: 'Filter by category',
    frequencyLabel: 'Recommended frequency:',
    filterLabel: 'Filter by priority',
    filterAll: 'All',
    filterEmpty: 'No agents match these filters.',
    searchLabel: 'Search agents',
    searchPlaceholder: 'Search by name, slug or description',
    clearSearch: 'Clear search',
    filters: {
      label: 'Filters',
      dialogLabel: 'Agent filters',
      reset: 'Reset',
      activeCount: (count) => `Selected: ${count}`,
      resultCount: (count) => `Agents found: ${count}`,
      groups: {
        status: 'Status',
        category: 'Type',
        trigger: 'Trigger',
        priority: 'Priority',
      },
      statusNames: {
        active: 'Active',
        development: 'In development',
        free: 'Free',
        busy: 'Busy',
      },
      triggerNames: {
        daily: 'Daily',
        'as-needed': 'As needed',
      },
      removeFilter: (label) => `Remove ${label} filter`,
    },
    viewModes: {
      label: 'View mode',
      grid: 'Grid',
      network: 'Network',
    },
    network: {
      label: 'Agent Network',
      agentsCount: (count) => `Worker agents: ${count}`,
      orchestrator: 'Orchestrator',
      orchestratorFallback: 'Meta-Agent',
      runNode: (name) => `Run agent ${name}`,
      runHint: 'Click a node to run',
      emptyRing: 'No worker agents match these filters — only the orchestrator is shown.',
      lastRunShort: 'Last',
      never: 'Never',
      descriptionHint: 'Hover a node to see what the agent does.',
      departments: {
        strategy: 'Strategy',
        growth: 'Growth',
        content: 'Content',
        sales: 'Clients',
        engineering: 'Product',
        security: 'Security',
        finance: 'Finance',
        other: 'Other',
      },
      departmentCount: (count) => `Agents: ${count}`,
      criticalCount: (count) => `Critical: ${count}`,
      runningCount: (count) => `Running: ${count}`,
      failedCount: (count) => `Failed: ${count}`,
      noRunsCount: (count) => `No runs: ${count}`,
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      fit: 'Fit',
      zoomLevel: (percent) => `${percent}%`,
      focusDepartment: (name) => `Focus ${name}`,
      collapse: 'Collapse',
      expand: 'Expand',
      panHint: 'Wheel to zoom, drag to pan',
      emptyDepartment: 'No agents match the filter',
    },
    orchestrator: {
      heading: 'Meta-Orchestrator',
      subtitle:
        'Describe a goal — the orchestrator builds a plan from agents and forecasts the impact. Nothing runs without your approval.',
      placeholder: 'What should we improve today?',
      submit: 'Build plan',
      planning: 'Planning…',
      planTitle: 'Plan',
      proposedPlan: 'PROPOSED PLAN',
      forecastTitle: 'Forecast',
      stepsTitle: 'Plan steps',
      impactLabel: 'Impact',
      impactNames: {
        low: 'Low',
        medium: 'Medium',
        high: 'High',
      },
      liftLabel: 'Expected conversion lift',
      costLabel: 'Cost',
      costTokens: (count) => `Tokens: ${count}`,
      costTime: (minutes) => `Time: ${minutes} min`,
      costUsd: (usd) => `≈ $${usd}`,
      risksLabel: 'Risks',
      noRisks: 'The model found no explicit risks.',
      basisLabel: 'Forecast basis',
      approve: 'Approve & Run',
      reject: 'Reject',
      approving: 'Approving…',
      awaiting: 'The plan is waiting for approval. No agents have run yet.',
      executed: 'Plan executed.',
      resultsTitle: 'Agent reports',
      noResults: 'No reports.',
      rejected: 'Plan rejected — no agents were run.',
      done: 'Done',
      errorFallback: 'Could not start the orchestrator',
      agentFallback: 'Agent',
      executionTitle: 'Execution',
      executionSubtitle:
        'Agents execute the plan step by step. Click a completed card to read its report.',
      executingStep: (step, total) => `Executing: step ${step} of ${total}`,
      executionDone: 'Plan completed. Open a card to read its report.',
      executionFailed: 'Execution finished with errors — no reports were produced.',
      executionHint: 'You can close this window: execution continues on the server.',
      statusPending: 'Waiting…',
      statusRunning: 'Thinking…',
      statusCompleted: 'Report ready',
      statusFailed: 'Failed',
      openReport: (agent) => `Open report: ${agent}`,
      pollError: 'Could not refresh the status — retrying.',
    },
    subTabs: {
      agents: 'Agents',
      audit: 'Audit Log',
      leads: 'Lead manager',
    },
    audit: {
      heading: 'Audit Log',
      subtitle:
        'Every agent run is recorded: time, agent, action and outcome. This is the full audit trail promised on /agentic.',
      loading: 'Loading the audit log…',
      empty: 'Nothing yet. Run an agent or the orchestrator and entries will appear here.',
      refresh: 'Refresh',
      timestamp: 'Timestamp',
      agent: 'Agent',
      action: 'Action',
      status: 'Status',
      actions: {
        generated_report: 'Generated Report',
        completed_run: 'Completed Run',
        failed_run: 'Run Failed',
        timed_out: 'Run Timed Out',
        running: 'Running',
      },
      statuses: {
        success: 'Success',
        failed: 'Failed',
        running: 'Running',
        timeout: 'Timed out',
      },
      seedButton: 'Seed Demo Data',
      seeding: 'Seeding…',
      seedHint: 'Adds 5 agent runs and 2 leads with recent timestamps. Demo only.',
      seeded: (agentRuns, leads) => `Done: ${agentRuns} runs and ${leads} leads added.`,
      seedFailed: 'Could not add demo data',
      seedDisabled: 'Demo data is disabled in this environment.',
    },
  },
  roadmap: {
    heading: 'Product Roadmap',
    subtitle:
      'How mono grows: from a single operator running a network of AI agents to a multi-tenant operating system for enterprises.',
    phaseLabel: (index) => `Phase ${index}`,
    phases: {
      solo: {
        title: 'Solo Founder OS',
        body: 'The current state. A single operator managing a network of specialized AI agents (C-Suite, Ghostwriter, SEO). 100% Human-in-the-Loop.',
        status: 'Active',
      },
      smb: {
        title: 'SMB Deployment',
        body: 'Productizing the AI Concierge and Sales Agents for small businesses (clinics, hotels). Offer: $400 - $800 setup + retainer.',
        status: 'In progress',
      },
      enterprise: {
        title: 'Enterprise Agentic OS',
        body: 'The scaling hypothesis. A multi-tenant web of agents integrated into corporate ERPs. Autonomous cross-department workflows. Forecast pricing: $100k+ implementation.',
        status: 'Icebox',
        badge: 'Icebox Hypothesis',
      },
      evolving: {
        title: 'Self-Evolving Enterprise',
        body: 'Event-driven agents that monitor logs, DB, and GitHub. Autonomous fix generation with 1-click HITL approval. Zero-touch operations.',
        status: 'Vision',
        badge: 'Icebox (2027)',
      },
      marketplace: {
        title: 'Agent Marketplace',
        body: 'A platform where clients connect ready-made AI agents via API/MCP and pay a subscription. The shift from agency to a scalable platform.',
        status: 'Vision',
        badge: 'Icebox',
      },
    },
    learnMore: 'Learn more',
  },
  backlog: {
    heading: 'Backlog',
    subtitle:
      'The live backlog from docs/01-product/BACKLOG.md: what is in progress, what is next and what is parked. Read-only — the document is edited in the repository.',
    loading: 'Loading backlog…',
    empty: 'The backlog has no tasks yet.',
    unavailable: 'Admin API is unavailable. Open the server build of the site.',
    searchPlaceholder: 'Search backlog…',
    searchLabel: 'Search backlog',
    clearSearch: 'Clear search',
    all: 'All',
    typeLabel: 'Type',
    tagsLabel: 'Tags',
    updated: 'updated',
    source: 'Source',
    resultCount: (n) => `${n} found`,
    totalCount: (n) => `${n} items`,
    warning: (n) => `Sections not found: ${n}`,
    status: {
      done: 'Done',
      in_progress: 'In progress',
      todo: 'Planned',
      icebox: 'Icebox',
    },
    type: {
      feature: 'Feature',
      bug: 'Bug',
      debt: 'Debt',
      ops: 'Ops',
      research: 'Research',
    },
    tags: {
      aeo: 'AEO',
      marketplace: 'Marketplace',
      frontend: 'Frontend',
      agents: 'Agents',
      voice: 'Voice',
      billing: 'Billing',
      dashboard: 'Dashboard',
      integrations: 'Integrations',
      infra: 'Infra',
      content: 'Content',
      docs: 'Docs',
    },
    detail: {
      selectItem: 'Select an item',
      selectHint: 'Pick an item on the left.',
      source: 'Source',
      copyLink: 'Copy link',
      copied: 'Copied',
      priority: 'Priority',
      status: 'Status',
      type: 'Type',
      tags: 'Tags',
      close: 'Close',
      back: 'Back',
      noBody: 'Text not found',
    },
    states: {
      noResults: 'No results',
      reset: 'Reset',
      errorTitle: 'Could not load',
      emptyHint: 'Add an item to docs/01-product/BACKLOG.md.',
    },
  },
  chat: {
    heading: 'AI Chat',
    subtitle:
      'Chat rooms: one-on-one with the model, or a team of two or three catalog agents who debate and converge. History in Supabase, separate context per room.',
    rooms: 'Rooms',
    newRoom: 'New',
    roomEmptyPreview: 'Empty',
    noRoomSelected: 'Select a room',
    emptyRooms: 'No rooms yet',
    emptyRoomsHint: 'Create a room and start talking. Each room keeps its own context.',
    emptyRoom: 'Room is empty',
    emptyRoomHint: 'The first message starts this room’s context.',
    loadingRooms: 'Loading rooms…',
    loadingMessages: 'Loading history…',
    placeholder: 'Ask about architecture, a decision or the next step…',
    send: 'Send',
    sending: 'Thinking…',
    sendingSeconds: (seconds) => `Thinking… ${seconds}s`,
    clear: 'Clear',
    clearConfirm: 'Clear this room’s conversation? The room and its title stay.',
    deleteRoom: 'Delete',
    deleteConfirm: 'Delete the room together with its conversation? This cannot be undone.',
    rename: 'Rename',
    renamePrompt: 'Room title',
    hint: 'Enter — send, Shift+Enter — new line.',
    userLabel: 'You',
    assistantLabel: 'AI',
    modeLabel: 'Mode',
    modeDirect: 'Me ↔ AI',
    modeDuo: 'Team',
    teamModeHint: '2 to 3 agents',
    teamPicked: (selected, max) => `${selected} of ${max} selected`,
    searchAgent: 'Search agent…',
    agentSearchEmpty: 'No agent found',
    agentA: 'Agent 1',
    agentB: 'Agent 2',
    createRoom: 'Create',
    noAgents: 'Select an agent',
    participantsLabel: 'Participants',
    targetLabel: 'Replying',
    targetAuto: 'Next',
    discuss: 'Discuss',
    stop: 'Stop',
    pause: 'Pause',
    resume: 'Resume',
    pauseHint: 'Stop after the current reply',
    stopHint: 'Stop the loop. Generation already running on the server is not cancelled.',
    discussTurns: (turns, total) => `Exchange ${turns}/${total}`,
    speakingNow: (name) => `Speaking: ${name}`,
    excludeHint: 'Exclude from discussion',
    includeHint: 'Include back in discussion',
    splitOn: '2 panes',
    splitOff: '1 pane',
    splitNeedsTwo: 'Two rooms are needed for two panes',
    secondRoom: 'Second',
    secondRoomBadge: '2nd',
    selectRoomHint: 'Pick a room on the left',
    unreadLabel: 'Unread message',
    budgetLabel: (used, total) =>
      `${used.toLocaleString('en-US')} / ${total.toLocaleString('en-US')} tokens`,
    summarize: 'Summary',
    exportThread: 'Export',
    duet: 'Duet',
    duoHint: 'Set a topic and press Discuss — the agents will answer each other.',
    errorGeneric: 'Could not complete the request',
    errorBalance:
      'LLM providers are out of credits. Top up OpenRouter or DeepSeek and retry. The message is saved.',
    errorTimeout: 'The model did not answer within a minute. The message is saved — send it again.',
    errorBudget: 'This room’s budget is exhausted. Create a new room or clear this one.',
    errorDuoParticipants: 'A team room needs two or three different agents.',
    errorRunLimit:
      'Autonomous discussion stopped (limit 10 turns). Continue manually.',
    errorRepeatLimit:
      'The exchange is going in circles: the last two replies are almost identical. Change the topic or step in.',
    errorContinueDirect: 'Auto-exchange is available only in a team room.',
    unavailable: 'Admin API is unavailable. Open the server version of the site.',
    note: 'Streaming and Phase 5 — backlog only.',
    noteLink: 'Backlog',
  },
  featureLog: {
    heading: 'Feature Log',
    subtitle:
      'What shipped across the product: new capabilities and fixes in UI, AI and sales. Newest first.',
    categories: {
      UI: 'UI',
      AI: 'AI',
      Sales: 'Sales',
    },
    kinds: {
      feature: 'New',
      fix: 'Fix',
    },
    entries: {
      'dev-mode-drawer': {
        title: 'Developer Mode drawer',
        description:
          'A live orchestrator sheet with an event stream, HITL approvals and an iframe site preview — without leaving the admin.',
      },
      'trilingual-demo': {
        title: 'Trilingual Dental House demo',
        description:
          'KA/EN/RU switching inside the clinic demo: the language changes both the page and the widget scenario.',
      },
      'torph-animations': {
        title: 'Torph animations',
        description:
          'A premium motion pack: section reveals, a title shimmer, a spotlight card and an inverse beam sweep; everything turns off under prefers-reduced-motion.',
      },
    },
    empty: 'Nothing here yet. The first release will show up right after it ships.',
  },
  tasks: {
    typeNames: {
      'content-draft': 'Article draft',
      'seo-audit': 'SEO audit',
      'link-check': 'Link check',
      'competitor-research': 'Competitor research',
      'education-sync': 'Education freshness',
      manual: 'Manual task',
    },
    scheduleNames: {
      manual: 'Manual',
      nightly: 'Every night',
      weekly: 'Every Monday',
    },
    runStatuses: {
      queued: 'queued',
      running: 'running',
      success: 'success',
      failed: 'failed',
      timeout: 'timeout',
    },
    triggers: {
      manual: 'manually',
      schedule: 'on schedule',
    },
    heading: 'Agent tasks',
    subtitle: 'Schedule, manual runs and history. Each task result is kept in the run card.',
    newTask: 'New task',
    formName: 'Name',
    namePlaceholder: 'Nightly SEO audit',
    agent: 'Agent',
    type: 'Type',
    schedule: 'Schedule',
    topic: 'Topic',
    topicPlaceholder: 'Why businesses lose clients at night',
    drafts: 'Drafts',
    paths: 'Paths (empty — all app/ pages)',
    pathsPlaceholder: '/, /web, /agents',
    urls: 'Competitor URLs (one per line)',
    notes: 'Notes',
    notesPlaceholder: 'What is already known: prices, features, weak spots',
    instruction: 'Instruction',
    instructionPlaceholder: 'What to do and how to tell it is done',
    enabled: 'Enabled',
    create: 'Create',
    nameError: 'The name needs at least 3 characters',
    agentError: 'Choose an agent',
    loading: 'Loading tasks…',
    empty: 'No tasks yet. Create the first one — an SEO audit, for example.',
    thTask: 'Task',
    thAgent: 'Agent',
    thSchedule: 'Schedule',
    thStatus: 'Status',
    thActions: 'Actions',
    nextRun: (date) => `next ${date}`,
    enabledBadge: 'enabled',
    disabledBadge: 'disabled',
    runNowTitle: 'Run now',
    run: 'Run',
    disable: 'Disable',
    enable: 'Enable',
    history: 'History',
    delete: 'Delete',
    confirmDelete: (name) => `Delete the task “${name}” and its entire history?`,
    deleteError: 'Could not delete the task',
    runsLoading: 'Loading history…',
    noRuns: 'No runs yet.',
    showResult: 'Show the result',
    infoTitle: 'Task details',
    infoDescription: 'Description',
    infoDetails: 'Details',
    infoSettings: 'Settings',
    infoCreated: 'Created',
    infoUpdated: 'Updated',
    infoNextRun: 'Next run',
    infoNotScheduled: 'not scheduled',
    infoEmptyDescription:
      'There is no extra description — the task runs with the defaults of its type.',
    infoAudience: 'Audience',
    infoPaths: 'Paths',
    infoUrls: 'URLs',
    infoMaxAgeDays: 'Max age, days',
    infoScope: 'Scope',
    infoPriority: 'Priority',
    infoCategory: 'Category',
    infoFrequency: 'Frequency',
    infoNoAgent: 'No agent was found for this task',
  },
  blog: {
    statuses: {
      draft: 'Draft',
      active: 'Published',
      needs_revision: 'Needs revision',
    },
    shortStatuses: {
      published: 'published',
      inReview: 'in review',
      draft: 'draft',
    },
    heading: 'Blog',
    subtitle:
      'Articles live in Supabase and go live right after saving. AI writes the draft, a human publishes it.',
    newArticle: 'New article',
    loading: 'Loading articles…',
    empty: 'No articles yet. Generate a draft or create an empty article.',
    showIssuesTitle: 'Show the reviewer’s notes',
    reviewed: 'Reviewed',
    issuesMissing: 'The reviewer did not save any notes — double-check the article manually.',
    seoTitle: 'SEO strategist',
    seoText:
      'Five topics for a niche and language, each with a search query and an angle. “Write a draft” sends the topic to the generator right away.',
    niche: 'Niche',
    niches: {
      dental: 'Clinic',
      hotel: 'Hotel',
      saas: 'SaaS',
    },
    language: 'Language',
    searchingTopics: 'Looking for topics…',
    suggestTopics: 'Suggest topics',
    writeDraftAria: (title) => `Write a draft: ${title}`,
    writingDraft: 'Writing…',
    writeDraft: 'Write a draft',
    generateTitle: 'Generate an AI post',
    generateText:
      'The topic and audience go to the model; a draft comes back with structure, an SEO title and a description.',
    topicPlaceholder: 'Topic: how much a business website costs in Tbilisi',
    audiencePlaceholder: 'Audience (optional)',
    generating: 'Generating…',
    generate: 'Generate',
    criticTitle: 'The reviewer found issues',
    criticMissing: 'The notes were not saved — double-check the article manually.',
    criticFix: 'Fix the text and save the article. The reviewer mark updates on the next generation.',
    fieldTitle: 'Title',
    slug: 'Slug',
    slugPlaceholder: 'article-url',
    statusField: 'Status',
    langRuOption: 'RU — /blog',
    langEnOption: 'EN — /en/blog',
    seoTitleField: 'SEO Title',
    seoDescriptionField: 'SEO Description',
    keywords: 'Keywords (comma-separated)',
    content: 'Text (Markdown)',
    words: (count) => (count === 1 ? '1 word' : `${count} words`),
    dirty: 'Unsaved changes',
    clean: 'No changes',
    created: (date) => ` · created ${date}`,
    undo: 'Undo changes',
    saving: 'Saving…',
    save: 'Save',
    topicError: 'Describe the topic — at least three characters',
    slugError: 'Could not build a slug: add a Latin title or enter the slug manually',
    titleError: 'The title is required',
    contentError: 'The article text is required',
    noticeEn:
      'The English draft is ready. Review it and hit “Save” — the article goes to /en/blog.',
    noticeRu:
      'The draft is ready. Read it and hit “Save” — it reaches the blog only after your review.',
    noticeActive: 'Published. The article is already on the site (cache cleared).',
    noticeRevision: 'Saved as “Needs revision” — it will not appear on the site until you fix it.',
    noticeDraft: 'Saved as a draft — it will not appear on the site until you change the status.',
  },
  contentCalendar: {
    nextFourWeeks: 'Next 4 weeks',
    nextFourWeeksHint:
      'Posts go out on Tuesdays and Thursdays. If this week’s slots have passed, the grid starts next week.',
    nextLegend: 'Green dot marks the next post',
    weekLabel: (index) => `Week ${index}`,
    weekRange: (start, end) => `${start} – ${end}`,
    tuesday: 'Tue',
    thursday: 'Thu',
    free: 'Free',
    nextPost: 'Next post',
    revisionBadge: 'Needs revision',
    scheduledEmptyTitle: 'No posts scheduled',
    scheduledEmptyText:
      'Add a future date to an MDX frontmatter in content/blog and the post will appear on the calendar.',
    moreScheduled: (count) =>
      count === 1 ? '1 more post on the schedule' : `${count} more posts on the schedule`,
    publishedHeading: 'Published',
    publishedHint: 'The last 10 posts already live on the site. A title opens the post page.',
    publishedEmpty: 'No posts published yet.',
    olderHidden: (count) =>
      count === 1 ? '1 older post not shown' : `${count} older posts not shown`,
    openOnSite: 'Open on the site',
    loading: 'Loading the calendar…',
    unavailable: 'The admin API is unavailable. Open the server version of the site.',
    langRu: 'RU',
    langEn: 'EN',
  },
  contentCenter: CONTENT_CENTER_EN,
  education: {
    heading: 'Learning',
    subtitle:
      'Internal instructions: incidents, client onboarding and sales scripts. Search by a single word — “502”, “Telegram”, “refund”.',
    docsLabel: 'Materials',
    searchLabel: 'Search the instructions',
    searchPlaceholder: 'e.g. 502, key, refund',
    clearSearch: 'Clear search',
    searchHeading: 'Search the instructions',
    searchHint: 'Searching across every material: headings, steps and commands.',
    results: (count) => (count === 0 ? 'Nothing found' : `Sections found: ${count}`),
    noResultsTitle: 'Nothing found',
    noResultsText: 'Try another word: “502”, “Telegram”, “refund”, “domain”.',
    sectionsCount: (count) => `Sections: ${count}`,
    sourceNote:
      'Source: content/education/*.mdx. Repository edits appear after deploy. Instructions are in Russian.',
    emptyTitle: 'No materials',
    emptyText:
      'content/education/ has no markdown files. Add troubleshooting.mdx, agent-setup.mdx and sales-scripts.mdx.',
    ownerLine: (owner) => `Owner: ${owner}`,
    reviewedOn: (date) => `Reviewed ${date}`,
    reviewDue: 'Needs review',
    editOnGitHub: 'Edit',
    editOnGitHubTitle: 'Open the material file on GitHub',
    copyLink: 'Copy link',
    linkCopied: 'Link copied',
    feedbackQuestion: 'Did this help?',
    feedbackHelpful: 'Helpful',
    feedbackNotHelpful: 'Not helpful',
    feedbackCommentLabel: 'What went wrong',
    feedbackCommentPlaceholder: 'What was unclear or outdated? Optional.',
    feedbackSend: 'Send',
    feedbackThanks: 'Thanks — this section goes to the update backlog.',
    feedbackError: 'Could not save your feedback',
  },
  partners: {
    heading: 'Partners',
    subtitleBefore:
      'Partner program: who brought companies, how much was accrued and how much is left to pay. Partners sign up at ',
    subtitleAfter: '.',
    storageSupabase: 'Supabase',
    storageFile: 'File',
    storageSupabaseTitle: 'Partners and accruals are read from Supabase',
    storageFileTitle: 'Partner tables are not created yet — using the file fallback',
    owedTitle: 'Total unpaid commissions across all partners',
    owed: (amount) => `Owed: ${amount}`,
    fileNoticeBefore:
      'Partner data still lives in a file on the instance. Run ',
    fileNoticeCode: 'supabase/migrations/006_affiliate.sql',
    fileNoticeAfter:
      ' in the SQL Editor — otherwise partners and accruals will not survive a restart or a Render move.',
    loading: 'Loading partners…',
    emptyTitle: 'No partners yet',
    emptyText:
      'The first partner appears here after signing up at /partners. Their link and accruals start counting immediately.',
    thPartner: 'Partner',
    thReferrals: 'Clients brought',
    thOwed: 'Owed',
    thPaid: 'Paid out',
    thAction: 'Action',
    since: (date) => `since ${date}`,
    referralsLine: (active, clicks) => `active: ${active} · clicks: ${clicks}`,
    earned: (amount) => `earned ${amount}`,
    confirm: (amount) => `Confirm ${amount}`,
    noOwedTitle: 'Nothing owed',
    markPaid: 'Mark as paid',
    payoutError: 'Could not mark the payout',
    paidNotice: (name, amount) => `${name}: paid ${amount}. Balance cleared.`,
    footnote:
      '“Mark as paid” moves all unpaid accruals of the partner to “paid” and resets the balance. The action is recorded in the admin log.',
  },
  crm: {
    projects: {
      heading: 'Projects',
      subtitle: 'Sales pipeline from lead to delivery. Total pipeline excludes lost deals.',
      pipeline: (amount) => `Total pipeline: ${amount}`,
      pipelineTitle: 'Sum of all deals except lost',
      newProject: 'New project',
      loading: 'Loading projects…',
      empty: 'No projects yet. Create the first one — the pipeline starts as a lead.',
      columnEmpty: 'Empty',
      retainerBadge: 'Retainer active',
      createRetainer: 'Create retainer',
      statusLabel: 'Project status',
      typeLabels: {
        'agent-os': 'Agent OS',
        'custom-dev': 'Custom Dev',
      },
      statusLabels: {
        lead: 'Lead',
        discovery: 'Discovery',
        proposal: 'Proposal',
        negotiation: 'Negotiation',
        won: 'Won',
        delivered: 'Delivered',
        lost: 'Lost',
      },
      valueLabel: 'Value',
      contactLabel: 'Contact',
      formTitle: 'New project',
      formSubtitle: 'Client, value and stage. The card moves across the pipeline by changing its status.',
      fieldClient: 'Client',
      fieldClientPlaceholder: 'Jane Doe',
      fieldCompany: 'Company',
      fieldCompanyPlaceholder: 'Acme Inc.',
      fieldContact: 'Contact',
      fieldContactPlaceholder: 'Telegram, phone or email',
      fieldValue: 'Value, USD',
      fieldStatus: 'Status',
      fieldType: 'Project type',
      fieldNotes: 'Notes',
      notesPlaceholder: 'What was discussed and what comes next',
      submit: 'Create project',
      submitting: 'Creating…',
      closeAria: 'Close',
      clientError: 'Enter the client name',
      valueError: 'Enter a valid value',
      createError: 'Could not create the project',
      createdNotice: (client) => `Project “${client}” created.`,
      updateError: 'Could not update the project',
      retainer: {
        title: 'New retainer',
        subtitle: (client) => `${client} · monthly support`,
        monthly: 'Monthly value, USD',
        nextBilling: 'Next billing date',
        notes: 'Notes',
        notesPlaceholder: 'What the retainer covers',
        submit: 'Create retainer',
        submitting: 'Creating…',
        monthlyError: 'Enter a valid amount',
        dateError: 'Pick the billing date',
        createError: 'Could not create the retainer',
        createdNotice: (client) => `Retainer for “${client}” created.`,
      },
    },
    retainers: {
      heading: 'Retainers',
      subtitle: 'Monthly revenue: who is on support, how much they pay and when the next charge is due.',
      mrr: (amount) => `Monthly Recurring Revenue (MRR): ${amount}`,
      mrrTitle: 'Sum of active retainers',
      activeCount: (count) => `Active: ${count}`,
      loading: 'Loading retainers…',
      emptyTitle: 'No retainers yet',
      emptyText: 'Create a retainer from a delivered project card — or add the first project.',
      thClient: 'Client',
      thMonthly: 'Monthly',
      thNextBilling: 'Next billing',
      thStatus: 'Status',
      thAction: 'Action',
      statusLabels: {
        active: 'Active',
        paused: 'Paused',
        cancelled: 'Cancelled',
      },
      statusLabel: 'Retainer status',
      addMonth: '+1 month',
      addMonthTitle: 'Move the billing date one month forward',
      updating: 'Updating…',
      updateError: 'Could not update the retainer',
      billingUpdated: (date) => `Next billing date: ${date}.`,
      overdue: 'Overdue',
    },
  },
  metricLabels: {
    funnel: (label) => FUNNEL_LABELS_EN[label] ?? label,
    warning: (text) => WARNINGS_EN[text] ?? text,
  },
};

/** Словарь админки для выбранного языка. */
export const adminMessages = (lang: Language): AdminMessages => (lang === 'en' ? en : ru);
