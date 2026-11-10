/**
 * Словарь кабинета клиента (/dashboard): русский и английский.
 *
 * Английская версия — не подстрочник, а текст для владельца бизнеса:
 * короче, без канцелярита, с теми же смыслами (что делает агент, где взять
 * скрипт, сколько диалогов осталось, что виджет выключен).
 *
 * Тип `DashboardMessages` описан один раз, а оба словаря объявлены им:
 * пропущенный ключ или функция с другой арностью — ошибка TypeScript, а не
 * русское слово посреди английского экрана.
 *
 * Интерполяция — функции в словаре (`remaining: (n) => ...`): плюрализация
 * в русском и английском разная (`1 диалог` / `2 диалога` / `5 диалогов`
 * против `1 dialog` / `2 dialogs`), и подстановка вида `{n}` её не решает.
 */

import type { GettingStartedStepId } from './accounts/types';
import type { KnowledgeSectionId } from './knowledge-health';
import type { Language } from './i18n';
import type {
  EnterpriseAgentSlug,
  EnterpriseAgentStatus,
  EnterpriseApprovalId,
  EnterprisePolicyId,
  EnterpriseProjectId,
  EnterpriseProjectPhase,
  EnterpriseRisk,
} from './enterprise-dashboard-mock';

/** Две цифры для минут: «9:5» в подписи таймера выглядело бы опечаткой. */
const twoDigits = (value: number): string => String(value).padStart(2, '0');

/** Кусок текста инструкции: обычный текст, инлайн-код или выделение. */
export type GuideToken = { kind: 'text' | 'code' | 'strong'; value: string };

/** Сценарий установки для одной CMS (текст живёт в словаре, разметка — в компоненте). */
export interface GuideCopy {
  name: string;
  steps: GuideToken[][];
  note?: GuideToken[];
}

export interface DashboardMessages {
  /** Шапка, навигация и подвал кабинета. */
  nav: {
    overview: string;
    knowledge: string;
    dialogs: string;
    leads: string;
    integrations: string;
    settings: string;
    /** Enterprise-навигация: в SMB-режиме эти пункты не рендерятся. */
    'control-plane': string;
    agents: string;
    projects: string;
    /** Mid-Market-навигация: одобрения и результаты автоматизации. */
    approvals: string;
    outcomes: string;
    /** Партнёрский демо-вид: клиенты и выплаты. */
    'my-clients': string;
    payouts: string;
    setupWizard: string;
    /** Ссылка на историю прогонов агентов Marketplace. */
    history: string;
    support: string;
    backToSite: string;
    cabinet: string;
    cabinetCaption: string;
    cabinetAria: string;
    sectionsAria: string;
    sectionsMobileAria: string;
    accountFallback: string;
    plan: (plan: string) => string;
    footerBrand: string;
    footerSupport: string;
    demoModeTitle: string;
    demoModeText: string;
    demoAccountTitle: string;
    demoAccountText: string;
    languageLabel: string;
    languageRu: string;
    languageEn: string;
    languageSwitched: (label: string) => string;
    /** Подписи переключателя темы: aria-label кнопки-иконки. */
    themeDark: string;
    themeLight: string;
  };
  /** Верхняя полоса с заголовком вкладки. */
  header: {
    kicker: string;
    badgeUnlimited: string;
    badgeExhausted: string;
    badgeRemaining: (remaining: number) => string;
    /** Dev-переключатель вида: видимая метка и названия сегментов. */
    simPlanLabel: string;
    /** Названия сегментов и демо-вида партнёрства в переключателе. */
    simPlanSmb: string;
    simPlanMid: string;
    simPlanEnterprise: string;
    simPlanPartner: string;
  };
  /**
   * Демо-вид партнёрского кабинета из переключателя вида.
   *
   * Настоящий кабинет (`/partners/dashboard`) живёт за отдельной сессией
   * `mono_partner`, поэтому здесь только мок с честной плашкой и ссылками на
   * настоящий вход и программу. Тексты — на обоих языках: кабинет клиента
   * переключает язык целиком, и демо-вид не исключение.
   */
  partner: {
    title: string;
    description: string;
    demoNote: string;
    referralLabel: string;
    code: (code: string) => string;
    copy: string;
    linkNote: string;
    clicks: string;
    clicksHint: string;
    referrals: string;
    referralsHint: (active: number) => string;
    earned: string;
    earnedHint: string;
    unpaid: string;
    unpaidHint: (paid: string) => string;
    companiesTitle: string;
    companiesText: string;
    thCompany: string;
    thStatus: string;
    thRate: string;
    thDate: string;
    statusActive: string;
    statusPending: string;
    ratesLabel: string;
    openCabinet: string;
    openProgram: string;
    realNote: string;
    /** Разделы «Мои клиенты» и «Выплаты»: пока пустые состояния. */
    clientsTitle: string;
    clientsText: string;
    payoutsTitle: string;
    payoutsText: string;
    /** Метка-заглушка на пустом разделе партнёрского демо-вида. */
    comingSoon: string;
  };
  /** Описание активной вкладки (заголовок берётся из nav). */
  tabs: {
    overview: string;
    knowledge: string;
    dialogs: string;
    leads: string;
    integrations: string;
    settings: string;
    'control-plane': string;
    agents: string;
    projects: string;
    /** Mid-Market: очередь одобрений и результаты автоматизации. */
    approvals: string;
    outcomes: string;
    /** Партнёрский демо-вид: клиенты и выплаты. */
    'my-clients': string;
    payouts: string;
  };
  /** Пустые состояния вкладок. */
  empty: {
    dialogsTitle: string;
    dialogsText: string;
    leadsTitle: string;
    leadsText: string;
  };
  overview: {
    planNames: { free: string; start: string; growth: string; enterprise: string };
    planLabel: string;
    dialogsLimitLabel: string;
    apiKeyLabel: string;
    siteLabel: string;
    siteNotSet: string;
    noEmail: string;
    widgetOff: string;
    online: string;
    avgResponse: string;
    statsSrTitle: string;
    last30days: string;
    monthLabel: string;
    dialogsThisMonth: string;
    leadsCollected: string;
    /** SMB-обзор: реальные записи, спасённые диалоги и качество ответов. */
    bookingsThisMonth: string;
    bookingsUpcoming: (count: number) => string;
    savedHandoffs: string;
    savedHandoffsHint: (shown: number) => string;
    feedbackLabel: string;
    feedbackValue: (up: number, total: number) => string;
    feedbackNone: string;
    /** SMB: доля заявок от диалогов за 30 дней. */
    leadsFromDialogs: (pct: number) => string;
    metricsLoading: string;
    metricsError: string;
    metricsRetry: string;
    chartAria: string;
    unlimitedByPlan: string;
    limitExhausted: string;
    remainingOf: (remaining: number, limit: number) => string;
    leadsShare: string;
    leadsAfterFirst: string;
    leadsPending: string;
    statsFootnote: string;
    installTitle: string;
    installSubtitle: string;
    installStepCopy: string;
    installStepPasteBefore: string;
    installStepPasteAfter: string;
    installStepDone: string;
    copySnippet: string;
    domainBound: (domain: string) => string;
    domainAny: string;
    widgetSettings: string;
    helpTitle: string;
    helpText: string;
    telegram: string;
    showKeyAria: string;
    hideKeyAria: string;
    showKey: string;
    hideKey: string;
  };
  /** Карточка бесплатных сообщений. */
  trial: {
    titlePaid: string;
    titleFree: string;
    textPaid: string;
    textFree: string;
    eyebrowPaid: string;
    eyebrowFree: string;
    usedPaid: (used: number) => string;
    usedOfFree: (used: number, limit: number) => string;
    unlimited: string;
    paidNote: string;
    progressAria: string;
    limitReached: string;
    left: (left: number) => string;
    connectTitle: string;
    connectText: string;
    connectButton: (price: string) => string;
    overLimit: string;
  };
  /**
   * Оплата криптой (BlockBee). Отдельная секция, а не часть `trial`: тексты
   * касаются денег и сети, и в английской версии они не должны собираться из
   * русских обрывков.
   */
  crypto: {
    button: string;
    title: string;
    subtitle: (plan: string, price: string) => string;
    amountLabel: string;
    /** Подпись над переключателем тарифов в модалке. */
    planLabel: string;
    addressLabel: string;
    networkLabel: string;
    qrAlt: string;
    copy: string;
    copied: string;
    waiting: string;
    /** Платёж подтверждён и тариф включён сервером. */
    paid: string;
    polling: string;
    error: string;
    notConfigured: string;
    /** Без сессии оплатить нельзя: показываем вход, а не «не удалось». */
    loginTitle: string;
    loginCta: string;
    close: string;
    expire: (minutes: number) => string;
    warning: string;
    /** Оплата аддона интеллекта: та же касса, но без переключателя тарифов. */
    addonButton: string;
    addonTitle: string;
    addonSubtitle: (level: string) => string;
    addonPaid: string;
  };
  knowledge: {
    title: string;
    subtitle: string;
    dirty: string;
    saved: string;
    textLabel: string;
    placeholder: string;
    hint: string;
    savedAt: (time: string) => string;
    notSavedYet: string;
    chars: (count: number) => string;
    upload: string;
    save: string;
    saving: string;
    saveButton: string;
    savedButton: string;
    tips: string[];
    checkEyebrow: string;
    checkTitle: string;
    noAnswer: string;
    toastSaved: string;
    toastSaveError: string;
    toastTooBig: string;
    toastPdf: string;
    toastEmpty: string;
    toastLoaded: (name: string, size: string) => string;
    toastReadError: string;
    closeToast: string;
    /** Размер загруженного файла: «2,4 КБ» / «2.4 KB». */
    fileSize: (bytes: number) => string;

    /* Редактор по разделам и карточка готовности. */
    /** Подпись группы переключателя «По разделам / Текст». */
    modeAria: string;
    modeSections: string;
    modeText: string;
    sectionsLabel: string;
    sectionLabels: Record<KnowledgeSectionId, string>;
    sectionPlaceholders: Record<KnowledgeSectionId, string>;
    sectionHints: Record<KnowledgeSectionId, string>;
    extraLabel: string;
    extraPlaceholder: string;
    extraHint: string;
    /** Заголовок и подпись оценки: «Готовность базы знаний». */
    healthAria: string;
    healthProgress: (done: number, total: number) => string;
    statusFilled: string;
    statusDetected: string;
    statusMissing: string;
    /** Почему раздел «найден», а не «заполнен». */
    detectedHint: string;
    /** Объяснение потолка, пока пусты контакты. */
    capNote: string;
    fillAction: string;
    splitAction: string;
    splitHint: string;
    splitDone: string;
  };
  dialogs: {
    statusBooked: string;
    statusQuestion: string;
    statusLost: string;
    summaryDialogs: string;
    summaryDialogsHint: string;
    summaryBooked: string;
    summaryBookedHint: string;
    summaryQuestions: string;
    summaryQuestionsHint: string;
    searchLabel: string;
    searchPlaceholder: string;
    listAria: string;
    emptySearch: string;
    foundOf: (found: number, total: number) => string;
    shownOf: (shown: number, total: number) => string;
    exportLabel: string;
    bookingForm: string;
    roleAgent: string;
    roleClient: string;
    dialogFrom: (domain: string) => string;
    configure: string;
    notSelected: string;
    notSelectedHint: string;
    csvDate: string;
    csvRole: string;
    csvMessage: string;
  };
  leads: {
    statusNew: string;
    statusProcessed: string;
    statusBooked: string;
    filterAll: string;
    filterNew: string;
    filterProcessed: string;
    filterBooked: string;
    title: string;
    subtitle: (domain: string) => string;
    export: string;
    searchLabel: string;
    searchPlaceholder: string;
    filterAria: string;
    tableCaption: string;
    thName: string;
    thPhone: string;
    thSource: string;
    thDate: string;
    thStatus: string;
    empty: string;
    foundOf: (found: number, total: number) => string;
    shownOf: (shown: number, total: number) => string;
    updatedNow: string;
    csvName: string;
  };
  integrations: {
    webhookEyebrow: string;
    webhookTitle: string;
    webhookStatus: string;
    webhookText: string;
    webhookLabel: string;
    webhookPlaceholder: string;
    webhookHint: string;
    webhookSaved: string;
    webhookTest: string;
    telegramEyebrow: string;
    telegramTitle: string;
    telegramStatus: string;
    telegramNotSet: string;
    telegramText: string;
    telegramLabel: string;
    telegramPlaceholder: string;
    telegramHint: string;
    telegramSaved: string;
    icsEyebrow: string;
    icsTitle: string;
    icsStatus: string;
    icsText: string;
    icsLabel: string;
    icsPlaceholder: string;
    icsHint: string;
    icsSaved: string;
    icsCheck: string;
    icsCheckEmpty: string;
    icsCheckOk: (events: number, days: number) => string;
    icsCheckFail: (detail: string) => string;
    stubsTitle: string;
    stubsText: string;
    stubStatus: string;
    stubRequest: string;
    modalTitle: string;
    modalText: (name: string) => string;
    modalTelegram: string;
    modalClose: string;
    save: string;
    saving: string;
    saved: string;
    saveError: (detail: string) => string;
    needUrl: string;
    testOk: string;
    testFail: (detail: string) => string;
    testing: string;
    checking: string;
    /** Текст ошибки, когда сервер не прислал детали. */
    unknownError: string;
    /** Проверка интеграций работает только на серверной сборке. */
    checkOnProd: string;
    /** Подсказка под кнопкой проверки ICS-календаря. */
    icsBusyHint: string;
  };
  settings: {
    profileEyebrow: string;
    profileTitle: string;
    profileText: string;
    clinicLabel: string;
    clinicPlaceholder: string;
    saveButton: string;
    nameSaved: string;
    domainLabel: string;
    domainPlaceholder: string;
    domainSaved: string;
    domainHint: string;
    widgetOnTitle: string;
    widgetOnText: string;
    widgetToggleAria: string;
    widgetOnToast: string;
    widgetOffToast: string;
    widgetEyebrow: string;
    widgetTitle: string;
    widgetText: string;
    previewWelcomeFallback: string;
    previewMessage: string;
    primaryColor: string;
    primaryColorHint: string;
    bgColor: string;
    bgColorHint: string;
    textColor: string;
    textColorHint: string;
    colorPaletteAria: (label: string) => string;
    colorHexAria: (label: string) => string;
    logoLabel: string;
    logoPlaceholder: string;
    logoHint: string;
    logoPreviewAlt: string;
    welcomeLabel: string;
    welcomeHint: string;
    welcomePlaceholder: string;
    widgetLangLabel: string;
    widgetLangHint: string;
    widgetLangNames: { ru: string; ka: string; en: string };
    quickRepliesTitle: string;
    quickRepliesHint: string;
    quickReplyAria: (index: number) => string;
    quickReplyDeleteAria: (text: string, index: number) => string;
    addButton: string;
    newReplyPlaceholder: string;
    saveAppearance: string;
    saving: string;
    dirtyNotice: string;
    demoNote: string;
    apiKeyEyebrow: string;
    apiKeyTitle: string;
    showKeyAria: string;
    hideKeyAria: string;
    copyKey: string;
    keyNote: string;
    plansLink: string;
    supportLink: string;
    regenerate: string;
    regenerateConfirm: string;
    regenerateShort: string;
    cancel: string;
    keyRotated: string;
    keyRotateFailed: string;
    accountTitle: string;
    intelligenceEyebrow: string;
    intelligenceTitle: string;
    intelligenceNow: string;
    intelligenceStandard: string;
    intelligenceMindful: string;
    intelligenceSuper: string;
    intelligenceUntil: (date: string) => string;
    intelligenceExpired: (date: string) => string;
    intelligenceNoExpiry: string;
    intelligenceArtifactsTitle: string;
    intelligenceAudit: string;
    intelligenceAuditEmpty: string;
    intelligenceAuditLocked: string;
    intelligenceFindings: string;
    intelligenceSignals: string;
    intelligenceCompetitors: string;
    intelligenceCompetitorsEmpty: string;
    intelligenceCompetitorsLocked: string;
    intelligenceArtifactsUnavailable: string;
    intelligenceArtifactsError: string;
    intelligenceNote: string;
    intelligenceCta: string;
    intelligenceBuy: string;
    intelligenceRenew: string;
    intelligenceOfferPrice: (price: string, days: number) => string;
    intelligenceOfferNote: string;
    intelligenceOfferError: string;
    freePlanLine: (dialogs: number) => string;
    paidPlanLine: (plan: string) => string;
    signOut: string;
    saveFailed: string;
    colorFormat: (label: string) => string;
    logoUrlError: string;
    welcomeEmpty: string;
    appearanceSaved: string;
  };
  onboarding: {
    kicker: string;
    stepOf: (step: number, total: number) => string;
    backToCabinet: string;
    progressAria: string;
    stepTitles: { clinicName: string; knowledge: string; snippet: string };
    loading: string;
    noSession: string;
    noSessionText: string;
    step1Eyebrow: string;
    step1Title: string;
    step1Text: string;
    nameLabel: string;
    namePlaceholder: string;
    example: (name: string) => string;
    continueButton: string;
    saving: string;
    back: string;
    step2Eyebrow: string;
    step2Title: string;
    step2Text: string;
    uploadButton: string;
    orPaste: string;
    knowledgeAria: string;
    knowledgePlaceholder: string;
    charsOf: (current: string, total: string) => string;
    step3Eyebrow: string;
    step3Title: string;
    step3Text: string;
    apiKey: string;
    rotate: string;
    keyNote: string;
    freeDialogsNote: (dialogs: number) => string;
    finish: string;
    loadAccountError: string;
    nameRequired: string;
    nameSaveError: string;
    knowledgeRequired: string;
    knowledgeSaveError: string;
    finishError: string;
    keyError: string;
    fileTooBig: string;
    fileReadError: string;
  };
  gettingStarted: {
    eyebrow: string;
    title: string;
    text: string;
    progress: (done: number, total: number) => string;
    progressAria: string;
    steps: Record<GettingStartedStepId, { title: string; text: string; action: string }>;
    /** Текст кнопки после копирования: подпись действия, не длиннее двух слов. */
    copiedSnippet: string;
    telegramNote: string;
    telegramLink: string;
  };
  installGuide: {
    trigger: string;
    title: string;
    description: string;
    closeAria: string;
    copySnippet: string;
    otherCmsBefore: string;
    otherCmsAfter: string;
    guides: GuideCopy[];
  };
  copy: {
    copied: string;
    failed: string;
    announceCopied: string;
    announceFailed: string;
  };
  /**
   * Enterprise-режим кабинета (`plan === 'enterprise'`).
   *
   * Проза живёт здесь, цифры — в `lib/enterprise-dashboard-mock.ts`. Словари
   * ссылаются на закрытые union'ы мок-данных, поэтому новый агент, политика
   * или проект без перевода — ошибка TypeScript, а не английская строка
   * посреди русского экрана.
   */
  enterprise: {
    /** Честная плашка: агенты ещё не подключены к аккаунту. */
    mockNote: string;
    controlPlane: {
      windowTitle: string;
      live: string;
      syncLabel: string;
      kernel: {
        title: string;
        subtitle: string;
        statusActive: string;
        version: string;
        load: string;
        queue: string;
        uptime: string;
        p95: string;
        tasks: string;
      };
      resources: {
        title: string;
        subtitle: string;
        cpu: string;
        memory: string;
        tokens: string;
        regions: string;
      };
      policy: {
        title: string;
        labels: Record<EnterprisePolicyId, string>;
        enforced: string;
        disabled: string;
      };
      hitl: {
        title: string;
        subtitle: string;
        pending: (count: number) => string;
        approve: string;
        reject: string;
        approved: string;
        rejected: string;
        emptyTitle: string;
        emptyText: string;
        risk: Record<EnterpriseRisk, string>;
        waiting: (minutes: number) => string;
        items: Record<EnterpriseApprovalId, { title: string; detail: string }>;
      };
      terminal: {
        title: string;
        subtitle: string;
        live: string;
        aria: string;
      };
    };
    overview: {
      /** Описание вкладки в шапке: общее `tabs.overview` — про консьержа. */
      description: string;
      metrics: {
        tasks: string;
        approvals: string;
        agents: string;
        uptime: string;
        p95: string;
        automations: string;
      };
      agentsTitle: string;
      agentsText: string;
      openConsole: string;
      hoursSaved: (hours: number) => string;
    };
    agents: {
      roles: Record<EnterpriseAgentSlug, string>;
      status: Record<EnterpriseAgentStatus, string>;
      load: string;
      tasks: string;
      success: string;
      lastRun: string;
      /**
       * Кнопка «Запустить» на карточке клиентского агента. Пока она есть только
       * у HR-охотника: запуск демо-симуляция, поэтому `done` говорит об этом
       * прямо, а не выдаёт подготовленный черновик за работу модели.
       */
      run: {
        button: string;
        running: string;
        done: string;
        error: string;
      };
      /** Состояние загрузки списка из `GET /api/dashboard/agents`. */
      loading: string;
      /** Ошибка загрузки, если сервер не прислал свой текст. */
      error: string;
      /** Агентов с `category === 'client'` у аккаунта ещё нет. */
      empty: string;
      /** Подпись под списком: это настоящие агенты, а не демо-данные. */
      realNote: string;
    };
    projects: {
      names: Record<EnterpriseProjectId, { name: string; scope: string }>;
      phases: Record<EnterpriseProjectPhase, string>;
      progress: string;
      retainer: string;
      perMonth: string;
      milestone: (days: number) => string;
      nextMilestone: string;
      milestoneDone: string;
    };
  };
  /**
   * Mid-Market-кабинет (Agent OS). Отдельно от enterprise: у Mid другой
   * продукт — очередь одобрений и результаты, а не Control Plane и SLA.
   */
  midmarket: {
    overview: {
      kicker: string;
      /** Описание вкладки в шапке: общее `tabs.overview` — про консьержа. */
      description: string;
      pendingApprovals: string;
      activeAgents: string;
      executed: string;
      outcomes: string;
      openApprovals: string;
      openAgents: string;
      openOutcomes: string;
      loading: string;
      error: string;
      emptyApprovals: string;
      hint: string;
      approvalsBadge: (count: number) => string;
    };
    approvals: {
      title: string;
      text: string;
      loading: string;
      error: string;
      retry: string;
      emptyTitle: string;
      emptyText: string;
      approve: string;
      reject: string;
      approved: string;
      rejected: string;
      failed: string;
      pending: string;
      agentFallback: string;
      actions: {
        send_telegram: string;
        send_email: string;
        save_knowledge: string;
        publish_artifact: string;
        publish_finops_report: string;
        /*
         * Черновик финансовой модели (098) в кабинет клиента не попадает —
         * подписывает партнёр студии. Подпись всё равно нужна: словарь типизирован
         * по `ActionType`, и пропущенный ключ сломал бы исчерпывающую проверку.
         */
        publish_financial_model: string;
      };
      noText: string;
      /**
       * Свежесть черновика: срок интерфейса — 36 ч. Подписи принимают часы и
       * минуты, а не готовую строку: «12 ч 05 мин» собирает словарь, а не
       * компонент, иначе формат уехал бы в разметку.
       */
      freshness: {
        left: (hours: number, minutes: number) => string;
        expired: (hours: number, minutes: number) => string;
      };
      /** Окно отправки: будни и суббота, 09:00–11:00 по времени клиники. */
      sendWindow: {
        open: string;
        at: (day: string, time: string) => string;
        today: string;
        tomorrow: string;
        hint: string;
      };
      /**
       * Battle Card клиентского аутрича: три блока, которые владелец бизнеса
       * читает перед одобрением. Язык карточки — язык кабинета, а не язык
       * сообщения: текст черновика остаётся таким, каким его написал агент.
       */
      battleCard: {
        pain: string;
        angle: string;
        draft: string;
        copy: string;
        channels: {
          telegram: string;
          instagram: string;
          email: string;
          phone: string;
          website: string;
        };
      };
    };
    outcomes: {
      title: string;
      text: string;
      loading: string;
      error: string;
      bookings: string;
      leads: string;
      dialogs: string;
      handoffs: string;
      conversion: string;
      conversionValue: (pct: number) => string;
      quality: string;
      qualityValue: (up: number, total: number) => string;
      noQuality: string;
      chartAria: string;
      footnote: string;
    };
  };
  ui: {
    statusActive: string;
  };
  auth: {
    loading: string;
  };
}

const ru: DashboardMessages = {
  nav: {
    overview: 'Обзор',
    knowledge: 'База знаний',
    dialogs: 'Диалоги',
    leads: 'Лиды',
    integrations: 'Интеграции',
    settings: 'Настройки',
    'control-plane': 'Панель управления',
    agents: 'Агенты',
    projects: 'Проекты',
    approvals: 'Одобрения',
    outcomes: 'Результаты',
    'my-clients': 'Мои клиенты',
    payouts: 'Выплаты',
    setupWizard: 'Мастер настройки',
    history: 'История прогонов',
    support: 'Поддержка',
    backToSite: 'На сайт',
    cabinet: 'Кабинет',
    cabinetCaption: '/ кабинет',
    cabinetAria: 'Кабинет клиента',
    sectionsAria: 'Разделы кабинета',
    sectionsMobileAria: 'Разделы кабинета — мобильные',
    accountFallback: 'Ваша компания',
    plan: (plan) => {
      const labels: Record<string, string> = {
        free: 'Free',
        start: 'Старт',
        growth: 'Рост',
        enterprise: 'Крупный бизнес',
        smb: 'Малый бизнес',
        mid: 'Средний бизнес',
      };
      return `Тариф: ${labels[plan] ?? plan}`;
    },
    footerBrand: 'mono. · кабинет клиента',
    footerSupport: 'Поддержка ↗',
    demoModeTitle: 'Демо-режим витрины.',
    demoModeText:
      'Аккаунт, база знаний и ключ хранятся в этом браузере, а не на сервере — поэтому виджет на вашем сайте пока не отвечает. На рабочем домене (Render) тот же флоу создаёт настоящий аккаунт, и скрипт начинает работать.',
    demoAccountTitle: 'Демо-аккаунт.',
    demoAccountText:
      'Диалоги и заявки ниже — вымышленные данные для показа интерфейса (Dental House, «Анна Ковалёва», +995 595 12 34 56). Реальных клиентов в них нет: это не ваш кабинет и не данные других клиентов.',
    languageLabel: 'Язык интерфейса',
    languageRu: 'Русский',
    languageEn: 'English',
    languageSwitched: (label) => `Язык интерфейса: ${label}`,
    themeDark: 'Включить тёмную тему',
    themeLight: 'Включить светлую тему',
  },
  header: {
    kicker: 'Кабинет клиента',
    badgeUnlimited: 'Безлимит',
    badgeExhausted: 'Лимит диалогов исчерпан',
    badgeRemaining: (remaining) => `Осталось ${remaining} диалогов`,
    simPlanLabel: 'демо',
    simPlanSmb: 'Малый бизнес',
    simPlanMid: 'Средний бизнес',
    simPlanEnterprise: 'Крупный бизнес',
    simPlanPartner: 'Партнёрство',
  },
  partner: {
    title: 'Партнёрство',
    description:
      'Демо-вид партнёрского кабинета: ссылка, привлечённые компании и начисления. Настоящий кабинет открывается отдельным входом для партнёров.',
    demoNote:
      'Демо-данные: суммы, компании и код вымышлены. Настоящий кабинет открывается отдельным входом для партнёров и читает данные из своей сессии.',
    referralLabel: 'Ваша реферальная ссылка',
    code: (code) => `Код: ${code}`,
    copy: 'Копировать',
    linkNote:
      'Клиент, который перейдёт по ссылке, закрепляется за вами на 30 дней. Вознаграждение начисляется с каждого подтверждённого платежа.',
    clicks: 'Клики',
    clicksHint: 'переходы по ссылке',
    referrals: 'Привлечено компаний',
    referralsHint: (active) => `активных: ${active}`,
    earned: 'Заработано',
    earnedHint: 'всего начислено',
    unpaid: 'Ожидает выплаты',
    unpaidHint: (paid) => `выплачено: ${paid}`,
    companiesTitle: 'Привлечённые компании',
    companiesText: 'Демо-примеры: в настоящем кабинете здесь компании, закреплённые за вами.',
    thCompany: 'Компания',
    thStatus: 'Статус',
    thRate: 'Ставка',
    thDate: 'Дата',
    statusActive: 'Активен',
    statusPending: 'Ожидает',
    ratesLabel: 'Ставки',
    openCabinet: 'Кабинет партнёра',
    openProgram: 'Программа',
    realNote:
      'Партнёрский кабинет — отдельный продукт: у него собственный вход, а данные клиента и партнёра не смешиваются.',
    clientsTitle: 'Мои клиенты',
    clientsText:
      'Здесь появятся компании, которые пришли по вашей ссылке. В демо-виде список пуст: настоящий кабинет читает его из партнёрской сессии.',
    payoutsTitle: 'Выплаты',
    payoutsText:
      'Здесь будут начисления и история выплат. В демо-виде данных нет: суммы появятся, когда откроется настоящий партнёрский кабинет.',
    comingSoon: 'Скоро',
  },
  tabs: {
    overview: 'Сводка по AI-консьержу: сколько диалогов он провёл и сколько заявок собрал за месяц.',
    knowledge:
      'Текст, на который опирается агент. Обновите прайс и правила — ответы изменятся после сохранения.',
    dialogs: 'Последние сообщения из виджета на сайте — от клиентов и от агента.',
    leads: 'Заявки из виджета: имя, телефон и статус — от первого контакта до записи.',
    integrations:
      'Вебхук для заявок и календарь занятости. Сложные системы подключаем по запросу.',
    settings: 'Реквизиты аккаунта, API-ключ и параметры виджета.',
    'control-plane': 'Ядро, агенты и очередь одобрений: всё, что делает ваш оркестратор, на одном экране.',
    agents: 'Агенты этого аккаунта: кто они, что делают и как часто запускаются.',
    projects: 'Разработка под вас: этапы, готовность и ежемесячные ретейнеры.',
    approvals: 'Что агенты предлагают сделать: одобрите или отклоните — до решения ничего не отправляется.',
    outcomes: 'Что автоматизация поймала за 30 дней: записи, заявки и спасённые диалоги.',
    'my-clients':
      'Компании, привлечённые по вашей ссылке: статус, ставка и дата подключения. В демо-виде раздел пока пуст.',
    payouts: 'Начисления и выплаты: сколько заработано, что ожидает выплаты и когда придёт перевод.',
  },
  empty: {
    dialogsTitle: 'Список диалогов пока недоступен',
    dialogsText:
      'Счётчик диалогов виден в «Обзоре». Переписку в кабинете мы пока не показываем: так чужие данные не попадут на экран. Скрипт установки — на вкладке «Обзор».',
    leadsTitle: 'Список заявок пока недоступен',
    leadsText:
      'Заявки из виджета приходят в Telegram администратора. Здесь список появится, когда подключим его к API — вымышленные заявки не показываем.',
  },
  overview: {
    planNames: {
      free: 'Free',
      start: 'Старт',
      growth: 'Рост',
      enterprise: 'Крупный бизнес',
    },
    planLabel: 'Тариф',
    dialogsLimitLabel: 'Лимит диалогов',
    apiKeyLabel: 'API-ключ',
    siteLabel: 'Сайт',
    siteNotSet: 'не указан',
    noEmail: 'аккаунт без email',
    widgetOff: 'Виджет выключен',
    online: 'Онлайн',
    avgResponse: 'Средний ответ: 8 сек',
    statsSrTitle: 'Статистика за месяц',
    last30days: 'За последние 30 дней',
    monthLabel: 'окт. 2026',
    dialogsThisMonth: 'Диалогов за месяц',
    leadsCollected: 'Лидов собрано',
    bookingsThisMonth: 'Записей за 30 дней',
    bookingsUpcoming: (count) => `Ближайших: ${count}`,
    savedHandoffs: 'Спасённых диалогов',
    savedHandoffsHint: (shown) => `Передано человеку: ${shown}`,
    feedbackLabel: 'Оценка ответов',
    feedbackValue: (up, total) => `${up} из ${total} 👍`,
    feedbackNone: 'Оценок пока нет',
    leadsFromDialogs: (pct) => `${pct}% от диалогов`,
    metricsLoading: 'Загружаем цифры…',
    metricsError: 'Не удалось загрузить цифры — обновите страницу.',
    metricsRetry: 'Повторить',
    chartAria: 'Диалоги по дням за 30 дней',
    unlimitedByPlan: 'Безлимит по тарифу',
    limitExhausted: 'Лимит исчерпан',
    remainingOf: (remaining, limit) => `Осталось ${remaining} из ${limit}`,
    leadsShare: '8,5% от диалогов',
    leadsAfterFirst: 'Появятся после первых диалогов',
    leadsPending: 'Учёт заявок скоро',
    statsFootnote: 'По данным виджета, без тестовых сообщений',
    installTitle: 'Скрипт для установки',
    installSubtitle: 'Три шага — и виджет начнёт принимать заявки на сайте.',
    installStepCopy: 'Скопируйте код ниже.',
    installStepPasteBefore: 'Вставьте его перед закрывающим тегом',
    installStepPasteAfter: 'на каждой странице сайта.',
    installStepDone: 'Готово! Виджет появится в правом нижнем углу.',
    copySnippet: 'Скопировать код',
    domainBound: (domain) => `Ключ привязан к домену ${domain}.`,
    domainAny: 'Домен не задан: виджет работает на любом сайте.',
    widgetSettings: 'Настройки виджета',
    helpTitle: 'Нужна помощь?',
    helpText:
      'Подключим виджет к сайту, проверим заявки и покажем, как обновлять базу знаний. Обычно это занимает 15 минут.',
    telegram: 'Telegram',
    showKeyAria: 'Показать API-ключ',
    hideKeyAria: 'Скрыть API-ключ',
    showKey: 'Показать',
    hideKey: 'Скрыть',
  },
  trial: {
    titlePaid: 'Диалоги',
    titleFree: 'Бесплатные диалоги',
    textPaid: 'Тариф активен: пробный лимит больше не применяется.',
    textFree: '200 бесплатных диалогов без карты — платить начинаете после лимита.',
    eyebrowPaid: 'Тариф подключён',
    eyebrowFree: 'Freemium',
    usedPaid: (used) => `Использовано ${used} диалогов`,
    usedOfFree: (used, limit) => `Использовано ${used} из ${limit} бесплатных диалогов`,
    unlimited: 'Безлимит',
    paidNote:
      'Диалоги не ограничены пробным лимитом — счёт идёт по тарифу, а не по 200 бесплатным.',
    progressAria: 'Использование бесплатных диалогов',
    limitReached: 'Лимит исчерпан',
    left: (left) => `Осталось ${left}`,
    connectTitle: 'Подключите тариф',
    connectText: ' — консьерж перестанет отвечать новым посетителям на сайте.',
    connectButton: (price) => `Подключить · ${price}/мес`,
    overLimit: 'Бесплатный лимит исчерпан. Подключите тариф — консьерж продолжит отвечать.',
  },
  crypto: {
    button: 'Оплатить криптой',
    title: 'Оплата криптой',
    subtitle: (plan, price) =>
      `Тариф «${plan}» — ${price} в USDT или USDC. Деньги идут напрямую на кошелёк проекта.`,
    amountLabel: 'К оплате',
    planLabel: 'Тариф',
    addressLabel: 'Адрес кошелька',
    networkLabel: 'Сеть и актив',
    qrAlt: 'QR-код адреса для оплаты',
    copy: 'Скопировать адрес',
    copied: 'Адрес скопирован',
    waiting: 'Отправьте точную сумму на адрес выше — тариф включится сам, как только сеть подтвердит перевод.',
    paid: 'Оплата прошла: тариф подключён. Обновите страницу, если статус в кабинете ещё прежний.',
    polling: 'Проверяем блокчейн…',
    error: 'Не удалось создать счёт. Попробуйте ещё раз.',
    notConfigured: 'Оплата криптой пока не настроена — напишите в поддержку.',
    loginTitle: 'Чтобы оплатить тариф, войдите в кабинет или создайте аккаунт — платёж привязывается к нему.',
    loginCta: 'Войти и оплатить',
    close: 'Закрыть',
    expire: (minutes) => `Адрес действует ${minutes} минут.`,
    warning: 'Отправляйте только в указанной сети: перевод в другой сети дойдёт до чужого адреса.',
    addonButton: 'Подключить',
    addonTitle: 'Оплата уровня',
    addonSubtitle: (level) =>
      `Уровень ${level} — оплата в USDT или USDC. Срок добавится сразу после подтверждения сети.`,
    addonPaid: 'Оплата прошла: уровень подключён. Обновите страницу, если срок ещё не виден.',
  },
  knowledge: {
    title: 'Прайс-лист и правила',
    subtitle: 'Агент отвечает клиентам только по этому тексту — без домыслов и придуманных цен.',
    dirty: 'Есть несохранённые изменения',
    saved: 'Все изменения сохранены',
    textLabel: 'Текст базы знаний',
    placeholder: 'Услуги, цены, режим работы, адрес и правила записи…',
    hint: 'Пишите короткими блоками: агент цитирует их почти дословно.',
    savedAt: (time) => `Сохранено в ${time}`,
    notSavedYet: 'Изменения сохраняются в аккаунт компании',
    chars: (count) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      if (mod10 === 1 && mod100 !== 11) return `${count} символ`;
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} символа`;
      return `${count} символов`;
    },
    upload: 'Загрузить TXT',
    save: 'Сохранить изменения',
    saving: 'Сохраняем…',
    saveButton: 'Сохранить изменения',
    savedButton: 'Сохранено',
    tips: [
      'Цены и границы «от» по каждой услуге',
      'Часы работы, выходные и адрес',
      'Способы записи: телефон, WhatsApp, форма',
      'Правила переноса и отмены записи',
    ],
    checkEyebrow: 'Готовность',
    checkTitle: 'Готовность базы знаний',
    noAnswer:
      'Если ответа нет в тексте, агент честно скажет об этом и предложит оставить телефон.',
    toastSaved: 'Сохранено',
    toastSaveError: 'Ошибка сохранения. Проверьте связь и попробуйте ещё раз.',
    toastTooBig: 'Файл больше 2 МБ — уменьшите его и попробуйте снова.',
    toastPdf: 'PDF пока не разбирается автоматически: сохраните текст как TXT или вставьте его вручную.',
    toastEmpty: 'Файл пустой — добавьте текст и попробуйте снова.',
    toastLoaded: (name, size) => `Загружен файл «${name}» (${size}). Проверьте текст и сохраните.`,
    toastReadError: 'Не удалось прочитать файл. Попробуйте TXT в кодировке UTF-8.',
    closeToast: 'Закрыть уведомление',
    fileSize: (bytes) =>
      bytes < 1024 ? `${bytes} Б` : `${(bytes / 1024).toFixed(1).replace('.', ',')} КБ`,

    modeAria: 'Режим редактирования',
    modeSections: 'По разделам',
    modeText: 'Текст',
    sectionsLabel: 'Разделы базы знаний',
    sectionLabels: {
      services: 'Услуги',
      prices: 'Цены',
      hours: 'Часы работы',
      contacts: 'Контакты',
    },
    sectionPlaceholders: {
      services: 'Стрижка, окрашивание, укладка — что вы делаете',
      prices: 'Стрижка — 40 ₾, окрашивание — от 120 ₾',
      hours: 'Пн–Сб 10:00–20:00, Вс — выходной, адрес',
      contacts: '+995 595 12 34 56, Telegram @studio',
    },
    sectionHints: {
      services: 'Агент называет только те услуги, что перечислены здесь',
      prices: 'Цены и границы «от»: без выдуманных скидок',
      hours: 'Режим работы и выходные',
      contacts: 'Как записаться: телефон, WhatsApp, форма',
    },
    extraLabel: 'Дополнительно',
    extraPlaceholder: 'Правила переноса и отмены, гарантии, всё, что не вошло в разделы',
    extraHint: 'Сюда же попадает старый текст без заголовков',
    healthAria: 'Готовность базы знаний',
    healthProgress: (done, total) => `Разделов готово: ${done} из ${total}`,
    statusFilled: 'Готово',
    statusDetected: 'Найдено',
    statusMissing: 'Не хватает',
    detectedHint: 'Данные есть в свободном тексте — вынесите их в раздел',
    capNote: 'Пока пусты «Контакты», готовность не выше 69%: без телефона заявка не дойдёт.',
    fillAction: 'Заполнить',
    splitAction: 'Разбить текст',
    splitHint: 'Разложим старый текст по разделам по заголовкам и ключевым словам.',
    splitDone: 'Текст разложен по разделам. Проверьте и сохраните.',
  },
  dialogs: {
    statusBooked: 'Записан',
    statusQuestion: 'Вопрос',
    statusLost: 'Потерян',
    summaryDialogs: 'Всего диалогов',
    summaryDialogsHint: 'за последние 30 дней',
    summaryBooked: 'Записались',
    summaryBookedHint: 'отправили форму записи',
    summaryQuestions: 'Вопросов без записи',
    summaryQuestionsHint: 'не отправили форму записи',
    searchLabel: 'Поиск по имени или телефону',
    searchPlaceholder: 'Имя или телефон',
    listAria: 'Диалоги',
    emptySearch: 'Ничего не нашлось. Проверьте имя или телефон.',
    foundOf: (found, total) => `Найдено: ${found} из ${total}`,
    shownOf: (shown, total) => `Показаны ${shown} из ${total} диалогов`,
    exportLabel: 'Экспорт',
    bookingForm: 'Заявка на запись отправлена',
    roleAgent: 'Агент',
    roleClient: 'Клиент',
    dialogFrom: (domain) => `Диалог из виджета на ${domain}.`,
    configure: 'Настроить ответы',
    notSelected: 'Диалог не выбран',
    notSelectedHint: 'Найдите клиента в списке или измените запрос поиска.',
    csvDate: 'Дата',
    csvRole: 'Роль',
    csvMessage: 'Сообщение',
  },
  leads: {
    statusNew: 'Новый',
    statusProcessed: 'Обработан',
    statusBooked: 'Записан',
    filterAll: 'Все',
    filterNew: 'Новые',
    filterProcessed: 'Обработанные',
    filterBooked: 'Записанные',
    title: 'Заявки',
    subtitle: (domain) => `Последние заявки из виджета на ${domain}.`,
    export: 'Экспорт CSV',
    searchLabel: 'Поиск по имени или телефону',
    searchPlaceholder: 'Имя или телефон',
    filterAria: 'Фильтр по статусу',
    tableCaption: 'Заявки из виджета: имя, телефон, источник, дата и статус',
    thName: 'Имя',
    thPhone: 'Телефон',
    thSource: 'Источник',
    thDate: 'Дата',
    thStatus: 'Статус',
    empty: 'Ничего не нашлось. Измените запрос или сбросьте фильтр по статусу.',
    foundOf: (found, total) => `Найдено: ${found} из ${total}`,
    shownOf: (shown, total) => `Показаны ${shown} последних из ${total} заявок за месяц.`,
    updatedNow: 'Обновлено только что',
    csvName: 'Имя',
  },
  integrations: {
    webhookEyebrow: 'Webhook',
    webhookTitle: 'Заявки в вашу систему',
    webhookStatus: 'Работает',
    webhookText:
      'При каждой новой заявке из виджета mono. отправляет POST с JSON: имя, телефон, дата, время и услуга.',
    webhookLabel: 'URL для заявок (Webhook)',
    webhookPlaceholder: 'https://api.company.ge/mono/leads',
    webhookHint:
      'Нужен https://. Пустое поле — вебхук выключен. Заявка всё равно сохраняется в кабинете и уходит в Telegram — вебхук лишь дублирует её в вашу систему.',
    webhookSaved: 'Webhook сохранён.',
    webhookTest: 'Отправить тестовую заявку',
    telegramEyebrow: 'Telegram',
    telegramTitle: 'Заявки в ваш чат',
    telegramStatus: 'Подключён',
    telegramNotSet: 'Не задан',
    telegramText:
      'Куда присылать заявки из виджета. Без своего чата заявка уходит в общий чат студии — так нельзя для платного клиента.',
    telegramLabel: 'Telegram chat ID клиники',
    telegramPlaceholder: '-1001234567890 или @clinic_chat',
    telegramHint:
      'Числовой id (можно отрицательный для группы) или @username. Добавьте нашего бота в чат клиники и возьмите chat.id; пустое поле — общий чат студии.',
    telegramSaved: 'Telegram-чат сохранён.',
    icsEyebrow: 'Календарь',
    icsTitle: 'Google Calendar / iCal',
    icsStatus: 'Работает',
    icsText:
      'Читаем занятость из вашего календаря и не предлагаем клиентам уже занятое время.',
    icsLabel: 'Ссылка на ваш календарь (ICS)',
    icsPlaceholder: 'https://calendar.google.com/calendar/ical/…/basic.ics',
    icsHint:
      'В Google Calendar: «Настройки календаря» → «Секретный адрес в формате iCal». Ссылка работает как пароль — храните её как пароль.',
    icsSaved: 'Ссылка на календарь сохранена.',
    icsCheck: 'Проверить календарь',
    icsCheckEmpty: 'Календарь прочитан: в ближайшие две недели занятых событий нет.',
    icsCheckOk: (events, days) => `Календарь прочитан: событий ${events}, занятых дней ${days}.`,
    icsCheckFail: (detail) => `Не удалось прочитать календарь: ${detail}`,
    stubsTitle: 'Сложные системы — по запросу',
    stubsText:
      'Подключаем индивидуально под ваш процесс. Оставьте заявку — ответим в Telegram.',
    stubStatus: 'По запросу',
    stubRequest: 'Запросить подключение',
    modalTitle: 'Подключение интеграции',
    modalText: (name) =>
      `Мы подключим ${name} за 5 дней. Стоимость — $199. Напишите нам в Telegram`,
    modalTelegram: '@mono_supporty',
    modalClose: 'Закрыть',
    save: 'Сохранить',
    saving: 'Сохраняем…',
    saved: 'Сохранено.',
    saveError: (detail) => `Не удалось сохранить: ${detail}`,
    needUrl: 'Сначала сохраните ссылку.',
    testOk: 'Получатель принял тестовую заявку.',
    testFail: (detail) => `Не удалось доставить: ${detail}`,
    testing: 'Проверяем…',
    checking: 'Читаем календарь…',
    unknownError: 'неизвестная ошибка',
    checkOnProd: 'Проверка доступна на рабочем домене.',
    icsBusyHint: 'Занятые слоты исчезают из предложений бота автоматически.',
  },
  settings: {
    profileEyebrow: 'Профиль',
    profileTitle: 'Компания и домен',
    profileText:
      'Название попадает в приветствие консьержа, домен ограничивает, откуда виджет принимает запросы.',
    clinicLabel: 'Название компании',
    clinicPlaceholder: 'Barbershop / Hotel / Dental',
    saveButton: 'Сохранить',
    nameSaved: 'Название сохранено.',
    domainLabel: 'Домен сайта',
    domainPlaceholder: 'company.example.com',
    domainSaved: 'Домен сохранён.',
    domainHint: 'Пустое поле — виджет работает на любом сайте. Домен без https:// и пути.',
    widgetOnTitle: 'Виджет включён',
    widgetOnText: 'Выключение скрывает окно чата на сайте, ключ при этом остаётся действительным.',
    widgetToggleAria: 'Включить виджет',
    widgetOnToast: 'Виджет включён.',
    widgetOffToast: 'Виджет выключен.',
    widgetEyebrow: 'Виджет',
    widgetTitle: 'Цвета, логотип и тексты',
    widgetText:
      'White-label: виджет на сайте компании берёт отсюда цвета, логотип, приветствие и кнопки. Сохранение применяется сразу после перезагрузки страницы с виджетом.',
    previewWelcomeFallback: 'Здесь появится приветствие консьержа.',
    previewMessage: 'Сообщение',
    primaryColor: 'Основной цвет',
    primaryColorHint: 'Шапка, кнопка отправки',
    bgColor: 'Фон окна',
    bgColorHint: 'Подложка чата',
    textColor: 'Цвет текста',
    textColorHint: 'Сообщения и подписи',
    colorPaletteAria: (label) => `${label}: палитра`,
    colorHexAria: (label) => `${label}: hex`,
    logoLabel: 'Логотип компании (URL)',
    logoPlaceholder: 'https://company.ge/logo.png',
    logoHint:
      'Ссылка http(s):// или путь от корня сайта, например /logo.png. Пусто — в шапке будет зелёная точка «онлайн».',
    logoPreviewAlt: 'Предпросмотр логотипа',
    welcomeLabel: 'Приветствие',
    welcomeHint: 'Первое сообщение в чате. Пишите на языке ваших клиентов — он же задан ниже.',
    welcomePlaceholder: 'Здравствуйте! Я AI-консьерж компании. Чем могу помочь?',
    widgetLangLabel: 'Язык интерфейса',
    widgetLangHint:
      'Подписи формы, placeholder\u2019ы и aria-label. Ответы консьержа — на языке вопроса.',
    widgetLangNames: {
      ru: 'Русский',
      ka: 'ქართული (грузинский)',
      en: 'English',
    },
    quickRepliesTitle: 'Быстрые кнопки',
    quickRepliesHint: 'Показываются под приветствием. Словами клиента: «Записаться», «Цены», «Адрес».',
    quickReplyAria: (index) => `Текст кнопки ${index}`,
    quickReplyDeleteAria: (text, index) => `Удалить кнопку ${text || index}`,
    addButton: 'Добавить',
    newReplyPlaceholder: 'Новая кнопка',
    saveAppearance: 'Сохранить оформление',
    saving: 'Сохраняем…',
    dirtyNotice: 'Есть несохранённые изменения',
    demoNote:
      'В демо-режиме витрины настройки сохраняются в localStorage браузера; на сервере — в конфиг клиента через API и попадают в /api/widget/config.',
    apiKeyEyebrow: 'Ключ API',
    apiKeyTitle: 'Доступ к виджету',
    showKeyAria: 'Показать ключ',
    hideKeyAria: 'Скрыть ключ',
    copyKey: 'Копировать ключ',
    keyNote:
      'Ключ подставляется в скрипт установки автоматически. Перевыпуск меняет ключ везде: сайт снова заработает только после замены скрипта.',
    plansLink: 'Тарифы и оплата',
    supportLink: 'Поддержка',
    regenerate: 'Перевыпустить ключ',
    regenerateConfirm: 'Виджет на сайте перестанет работать до замены скрипта. Продолжить?',
    regenerateShort: 'Перевыпустить',
    cancel: 'Отмена',
    keyRotated: 'Ключ перевыпущен — старый больше не работает.',
    keyRotateFailed: 'Не удалось перевыпустить ключ.',
    accountTitle: 'Аккаунт',
    intelligenceEyebrow: 'Интеллект агентов',
    intelligenceTitle: 'Глубина анализа',
    intelligenceNow: 'Ваш уровень',
    intelligenceStandard: 'Standard — короткий разбор: одна боль и AI-видимость.',
    intelligenceMindful: 'Mindful — детальный разбор с визуальным аудитом сайта.',
    intelligenceSuper: 'Super Smart — конкуренты и план следующего касания.',
    intelligenceUntil: (date) => `Активно до ${date}`,
    intelligenceExpired: (date) => `Срок истёк ${date} — действует уровень сегмента`,
    intelligenceNoExpiry: 'Бессрочно',
    intelligenceArtifactsTitle: 'Материалы анализа',
    intelligenceAudit: 'Аудит сайта',
    intelligenceAuditEmpty: 'Аудита пока нет — студия запустит его после подключения уровня.',
    intelligenceAuditLocked: 'Аудит сайта входит в Mindful.',
    intelligenceFindings: 'Наблюдения',
    intelligenceSignals: 'Сигналы',
    intelligenceCompetitors: 'Конкуренты в AI-поиске',
    intelligenceCompetitorsEmpty: 'Заметок о конкурентах пока нет.',
    intelligenceCompetitorsLocked: 'Конкурентный разбор входит в Super Smart.',
    intelligenceArtifactsUnavailable: 'Материалы станут доступны после обновления кабинета.',
    intelligenceArtifactsError: 'Не удалось загрузить материалы анализа.',
    intelligenceNote:
      'Уровень не меняет тариф. Mindful и Super Smart можно подключить здесь: если аддон доступен аккаунту, ниже появятся цена и срок. Оплата криптой, сложности — через поддержку.',
    intelligenceCta: 'Уровни',
    intelligenceBuy: 'Подключить',
    intelligenceRenew: 'Продлить',
    intelligenceOfferPrice: (price, days) => `${price} / ${days} дн.`,
    intelligenceOfferNote:
      'Оплата криптой. Срок добавляется сразу после подтверждения сети, тариф и сегмент не меняются.',
    intelligenceOfferError: 'Не удалось загрузить условия подключения.',
    freePlanLine: (dialogs) => `бесплатный тариф, ${dialogs} диалогов`,
    paidPlanLine: (plan) => `тариф ${plan}`,
    signOut: 'Выйти',
    saveFailed: 'Не удалось сохранить изменения.',
    colorFormat: (label) => `${label}: нужен цвет в формате #RRGGBB.`,
    logoUrlError: 'Логотип: ссылка http(s):// или путь от корня сайта, например /logo.png.',
    welcomeEmpty: 'Приветствие не может быть пустым.',
    appearanceSaved: 'Оформление виджета сохранено.',
  },
  onboarding: {
    kicker: 'Настройка кабинета',
    stepOf: (step, total) => `Шаг ${step} из ${total}`,
    backToCabinet: 'В кабинет',
    progressAria: 'Прогресс настройки',
    stepTitles: {
      clinicName: 'Название компании',
      knowledge: 'База знаний',
      snippet: 'Скрипт на сайт',
    },
    loading: 'Загружаем аккаунт…',
    noSession: 'Сессия не найдена',
    noSessionText: 'Войдите в кабинет заново — настройка продолжится с того же шага.',
    step1Eyebrow: 'Шаг 1',
    step1Title: 'Как называется компания?',
    step1Text:
      'Название попадёт в приветствие консьержа, поэтому пишите так, как компания представляется клиентам.',
    nameLabel: 'Название',
    namePlaceholder: 'Barbershop / Hotel / Dental',
    example: (name) => `Пример ответа: «Здравствуйте! Меня зовут ${name} — я AI-консьерж. Чем помочь?»`,
    continueButton: 'Продолжить',
    saving: 'Сохраняем…',
    back: 'Назад',
    step2Eyebrow: 'Шаг 2',
    step2Title: 'Загрузите базу знаний',
    step2Text:
      'Услуги, цены, режим работы, адрес и правила записи. Агент отвечает только по этому тексту — чем конкретнее, тем меньше выдумок.',
    uploadButton: 'Загрузить файл',
    orPaste: 'или вставьте текст ниже',
    knowledgeAria: 'База знаний',
    knowledgePlaceholder:
      'Например:\nУслуги и цены\n— Стрижка — от 50 GEL\n— Окрашивание — от 120 GEL\n\nРежим работы\nЕжедневно с 10:00 до 20:00.',
    charsOf: (current, total) => `${current} / ${total} символов`,
    step3Eyebrow: 'Шаг 3',
    step3Title: 'Скопируйте скрипт на сайт',
    step3Text:
      'Один тег перед закрывающим </body>. Ключ уже подставлен — он привязан к вашей компании и считает диалоги автоматически.',
    apiKey: 'API-ключ',
    rotate: 'Перевыпустить',
    keyNote:
      'Ключ — пароль виджета. Если он попал в чужие руки, перевыпустите: старый сразу перестанет работать.',
    freeDialogsNote: (dialogs) =>
      `На бесплатном тарифе доступно ${dialogs} диалогов. Счётчик и остаток будут видны на вкладке «Обзор».`,
    finish: 'Скрипт скопирован — в кабинет',
    loadAccountError: 'Не удалось загрузить аккаунт. Обновите страницу.',
    nameRequired: 'Введите название компании — оно попадёт в приветствие консьержа.',
    nameSaveError: 'Не удалось сохранить название.',
    knowledgeRequired: 'Вставьте текст базы знаний — без него консьерж не сможет отвечать.',
    knowledgeSaveError: 'Не удалось сохранить базу знаний.',
    finishError: 'Не удалось завершить онбординг.',
    keyError: 'Не удалось перевыпустить ключ.',
    fileTooBig: 'Файл больше 2 МБ — вставьте нужную часть текста вручную.',
    fileReadError: 'Не удалось прочитать файл.',
  },
  gettingStarted: {
    eyebrow: 'Начало работы',
    title: 'Запустите консьержа',
    text: 'Четыре шага — и виджет начнёт принимать заявки на вашем сайте.',
    progress: (done, total) => `Готово ${done} из ${total}`,
    progressAria: 'Прогресс настройки',
    steps: {
      clinicName: {
        title: 'Название компании',
        text: 'Попадает в приветствие консьержа и в шапку кабинета.',
        action: 'Изменить',
      },
      knowledge: {
        title: 'База знаний',
        text: 'Услуги, цены и правила записи — консьерж отвечает только по этому тексту.',
        action: 'Заполнить',
      },
      snippet: {
        title: 'Скрипт на сайт',
        text: 'Скопируйте код и вставьте его перед закрывающим тегом </body>.',
        action: 'Скопировать код',
      },
      firstDialog: {
        title: 'Первый диалог',
        text: 'Напишите боту на сайте — диалог появится во вкладке «Диалоги».',
        action: 'Диалоги',
      },
    },
    copiedSnippet: 'Код скопирован',
    telegramNote: 'Нужен Telegram или другая интеграция? Подключим по запросу.',
    telegramLink: 'Написать',
  },
  installGuide: {
    trigger: 'Инструкция для WordPress / Tilda / Shopify',
    title: 'Как вставить скрипт',
    description: 'Выберите CMS — в каждом случае это 2–3 шага без правок вёрстки.',
    closeAria: 'Закрыть инструкцию',
    copySnippet: 'Скопировать скрипт',
    otherCmsBefore: 'Другая CMS или самописный сайт — вставьте код в шаблон перед',
    otherCmsAfter:
      '. Скрипт дождётся загрузки страницы, ошибок в консоли не будет.',
    guides: [
      {
        name: 'WordPress',
        steps: [
          [
            { kind: 'text', value: 'Установите плагин ' },
            { kind: 'strong', value: 'WPCode' },
            { kind: 'text', value: ' (подойдёт и «Insert Headers and Footers»).' },
          ],
          [
            { kind: 'text', value: 'Добавьте сниппет типа ' },
            { kind: 'code', value: 'HTML' },
            { kind: 'text', value: ' и выберите размещение в футере — ' },
            { kind: 'code', value: 'Footer' },
            { kind: 'text', value: '.' },
          ],
          [{ kind: 'text', value: 'Вставьте код, включите сниппет и сохраните. Правки темы не нужны.' }],
        ],
        note: [
          { kind: 'text', value: 'Без плагина: «Внешний вид» → «Редактор темы» → ' },
          { kind: 'code', value: 'footer.php' },
          { kind: 'text', value: ', вставить перед ' },
          { kind: 'code', value: '</body>' },
          { kind: 'text', value: '.' },
        ],
      },
      {
        name: 'Tilda',
        steps: [
          [
            { kind: 'text', value: 'Откройте «Настройки сайта» → «Ещё» → «HTML-код для вставки внутрь ' },
            { kind: 'code', value: 'HEAD' },
            { kind: 'text', value: '».' },
          ],
          [{ kind: 'text', value: 'Вставьте код в поле и нажмите «Сохранить».' }],
          [{ kind: 'text', value: 'Опубликуйте сайт — виджет появится на всех страницах.' }],
        ],
        note: [
          { kind: 'text', value: 'Нужен виджет только на одной странице — используйте блок ' },
          { kind: 'code', value: 'T123' },
          { kind: 'text', value: ' (HTML-код). Скрипт сам дождётся загрузки страницы, поэтому ' },
          { kind: 'code', value: 'HEAD' },
          { kind: 'text', value: ' безопасен.' },
        ],
      },
      {
        name: 'Shopify',
        steps: [
          [{ kind: 'text', value: '«Онлайн-магазин» → «Темы» → у активной темы «⋯» → «Редактировать код».' }],
          [
            { kind: 'text', value: 'В папке ' },
            { kind: 'code', value: 'Layout' },
            { kind: 'text', value: ' откройте ' },
            { kind: 'code', value: 'theme.liquid' },
            { kind: 'text', value: '.' },
          ],
          [
            { kind: 'text', value: 'Вставьте код перед ' },
            { kind: 'code', value: '</body>' },
            { kind: 'text', value: ' и нажмите «Сохранить».' },
          ],
        ],
        note: [{ kind: 'text', value: 'Код заработает на всех страницах магазина, включая оформление заказа.' }],
      },
    ],
  },
  copy: {
    copied: 'Скопировано',
    failed: 'Не удалось скопировать',
    announceCopied: 'Скопировано в буфер обмена',
    announceFailed: 'Копирование недоступно — выделите текст вручную',
  },
  enterprise: {
    mockNote:
      'Демо-данные: агенты ещё не подключены к аккаунту. Цифры показывают, как будет выглядеть ваша консоль.',
    controlPlane: {
      windowTitle: 'mono.control-plane',
      live: 'в эфире',
      syncLabel: 'обновлено 12 сек назад',
      kernel: {
        title: 'Ядро',
        subtitle: 'Meta-Orchestrator',
        statusActive: 'Активно',
        version: 'версия',
        load: 'Нагрузка',
        queue: 'Очередь',
        uptime: 'Аптайм',
        p95: 'p95 ответа',
        tasks: 'Задач сегодня',
      },
      resources: {
        title: 'Ресурсы и политика',
        subtitle: 'Контур клиента',
        cpu: 'CPU',
        memory: 'Память',
        tokens: 'Токены сегодня',
        regions: 'Регионы',
      },
      policy: {
        title: 'Политики',
        labels: {
          confidence: 'Порог уверенности',
          writes: 'Запись с одобрения',
          pii: 'PII в логах',
          budget: 'Лимит бюджета',
        },
        enforced: 'включено',
        disabled: 'выключено',
      },
      hitl: {
        title: 'HITL Gate',
        subtitle: 'Одобрения от ваших агентов',
        pending: (count) => `Ждут ${count}`,
        approve: 'Одобрить',
        reject: 'Отклонить',
        approved: 'Одобрено',
        rejected: 'Отклонено',
        emptyTitle: 'Очередь пуста',
        emptyText: 'Все действия агентов одобрены или не требуют человека.',
        risk: { low: 'низкий', medium: 'средний', high: 'высокий' },
        waiting: (minutes) => `Ждёт ${minutes} мин`,
        items: {
          'apr-2041': {
            title: 'Отправить коммерческое предложение',
            detail: 'sales-closer · Northwind Systems · $48 000',
          },
          'apr-2042': {
            title: 'Вернуть средства по спору',
            detail: 'support-concierge · заказ #8841 · $120',
          },
          'apr-2043': {
            title: 'Записать лид в CRM',
            detail: 'intake-router · Anna K. · источник: виджет',
          },
        },
      },
      terminal: {
        title: 'Терминал',
        subtitle: 'Ваши агенты, живой журнал',
        live: 'live',
        aria: 'Журнал выполнения агентов',
      },
    },
    overview: {
      description:
        'Метрики контура, агенты и очередь одобрений: сводка по вашему Enterprise-кабинету.',
      metrics: {
        tasks: 'Задач сегодня',
        approvals: 'Ждут одобрения',
        agents: 'Агенты онлайн',
        uptime: 'Аптайм',
        p95: 'p95 ответа',
        automations: 'Автоматизаций за месяц',
      },
      agentsTitle: 'Активные агенты',
      agentsText: 'Что сейчас делают агенты вашего контура.',
      openConsole: 'Открыть консоль',
      hoursSaved: (hours) => `Сэкономлено ${hours} ч ручной работы за месяц`,
    },
    agents: {
      roles: {
        'meta-orchestrator': 'Планирует задачи и распределяет их по агентам',
        'intake-router': 'Принимает заявки и маршрутизирует их',
        'sales-closer': 'Квалифицирует лиды и готовит ответы',
        'support-concierge': 'Отвечает клиентам по базе знаний',
        'link-keeper': 'Следит за ссылками и битыми страницами',
        'seo-scout': 'Проверяет выдачу и метаданные',
      },
      status: { active: 'работает', idle: 'простаивает', waiting: 'ждёт одобрения' },
      load: 'Нагрузка',
      tasks: 'Задач сегодня',
      success: 'Успешно',
      lastRun: 'Последний запуск',
      run: {
        button: 'Запустить',
        running: 'Запускаю…',
        done: 'Демо-запуск: черновик готов и ждёт одобрения.',
        error: 'Не удалось запустить агента.',
      },
      loading: 'Загружаем агентов…',
      error: 'Не удалось загрузить агентов.',
      empty: 'Агенты ещё не подключены к вашему аккаунту.',
      realNote:
        'Это агенты, которые работают на ваш бизнес: отвечают гостям, квалифицируют заявки и присылают отчёты владельцу.',
    },
    projects: {
      names: {
        'control-plane': {
          name: 'Панель управления в кабинете',
          scope: 'Терминал, граф агентов и HITL-очередь внутри вашего аккаунта.',
        },
        'data-layer': {
          name: 'Единый слой данных',
          scope: 'Нормализация заявок и диалогов из виджета, CRM и телефонии.',
        },
        'retainer-ops': {
          name: 'Еженедельный ретейнер',
          scope: 'Развитие агентов, дежурство и разбор инцидентов.',
        },
      },
      phases: { discovery: 'Исследование', build: 'Разработка', live: 'В работе' },
      progress: 'Готовность',
      retainer: 'Ретейнер',
      perMonth: 'в месяц',
      milestone: (days) => `Веха через ${days} дн.`,
      nextMilestone: 'Ближайшая веха',
      milestoneDone: 'Веха пройдена',
    },
  },
  midmarket: {
    overview: {
      kicker: 'ОС Агентов',
      description:
        'Очередь одобрений, работа агентов и то, что автоматизация поймала за 30 дней — только по вашему аккаунту.',
      pendingApprovals: 'Ждут одобрения',
      activeAgents: 'Агенты в работе',
      executed: 'Действий выполнено за 30 дней',
      outcomes: 'Поймано записей и заявок',
      openApprovals: 'Открыть одобрения',
      openAgents: 'К агентам',
      openOutcomes: 'Результаты',
      loading: 'Загружаем сводку…',
      error: 'Не удалось загрузить сводку. Обновите страницу.',
      emptyApprovals: 'Очередь пуста — агенты не ждут решения.',
      hint: 'Одобрения и результаты — только по вашему аккаунту; агенты — общий ростер платформы.',
      approvalsBadge: (count) => `Ждут ${count}`,
    },
    approvals: {
      title: 'Одобрения агентов',
      text: 'Агент предлагает действие, вы подтверждаете. До одобрения ничего не отправляется.',
      loading: 'Загружаем очередь…',
      error: 'Не удалось загрузить очередь.',
      retry: 'Повторить',
      emptyTitle: 'Очередь пуста',
      emptyText: 'Когда агент подготовит сообщение или правку базы знаний, черновик появится здесь.',
      approve: 'Одобрить',
      reject: 'Отклонить',
      approved: 'Одобрено',
      rejected: 'Отклонено',
      failed: 'Не удалось выполнить действие',
      pending: 'ждёт',
      agentFallback: 'Агент',
      actions: {
        send_telegram: 'Сообщение в Telegram',
        send_email: 'Письмо',
        save_knowledge: 'Обновление базы знаний',
        publish_artifact: 'Публикация артефакта',
        publish_finops_report: 'FinOps-отчёт',
        publish_financial_model: 'Финансовая модель',
      },
      noText: 'Без текста',
      freshness: {
        left: (hours, minutes) =>
          hours > 0
            ? `Осталось ${hours} ч ${twoDigits(minutes)} мин`
            : `Осталось ${minutes} мин`,
        expired: (hours, minutes) =>
          hours > 0
            ? `Срок истёк ${hours} ч ${twoDigits(minutes)} мин назад`
            : `Срок истёк ${minutes} мин назад`,
      },
      sendWindow: {
        open: 'Сейчас — хорошее окно',
        at: (day, time) => `Лучше отправить: ${day}, ${time}`,
        today: 'сегодня',
        tomorrow: 'завтра',
        hint: 'Окно отправки: будни и суббота, 09:00–11:00 по времени клиники (Asia/Tbilisi)',
      },
      battleCard: {
        pain: 'Боль',
        angle: 'Решение',
        draft: 'Черновик',
        copy: 'Копировать',
        channels: {
          telegram: 'Telegram',
          instagram: 'Instagram',
          email: 'Почта',
          phone: 'Телефон',
          website: 'Сайт',
        },
      },
    },
    outcomes: {
      title: 'Результаты автоматизации',
      text: 'За последние 30 дней: что поймал консьерж и сколько диалогов спасено.',
      loading: 'Считаем результаты…',
      error: 'Не удалось загрузить результаты.',
      bookings: 'Записей',
      leads: 'Заявок',
      dialogs: 'Диалогов',
      handoffs: 'Спасённых диалогов',
      conversion: 'Заявки из диалогов',
      conversionValue: (pct) => `${pct}% от диалогов`,
      quality: 'Оценка ответов',
      qualityValue: (up, total) => `${up} из ${total} 👍`,
      noQuality: 'Оценок пока нет',
      chartAria: 'Диалоги по дням за 30 дней',
      footnote:
        'Данные из вашего аккаунта. «Спасённый диалог» — сессия, где агент передал вопрос человеку и клиент записался.',
    },
  },
  ui: {
    statusActive: 'Активен',
  },
  auth: {
    loading: 'Загрузка кабинета…',
  },
};

const en: DashboardMessages = {
  nav: {
    overview: 'Overview',
    knowledge: 'Knowledge base',
    dialogs: 'Conversations',
    leads: 'Leads',
    integrations: 'Integrations',
    settings: 'Settings',
    'control-plane': 'Control Plane',
    agents: 'Agents',
    projects: 'Projects',
    approvals: 'Approvals',
    outcomes: 'Outcomes',
    'my-clients': 'My clients',
    payouts: 'Payouts',
    setupWizard: 'Setup wizard',
    history: 'Run history',
    support: 'Support',
    backToSite: 'Back to site',
    cabinet: 'Dashboard',
    cabinetCaption: '/ dashboard',
    cabinetAria: 'Client dashboard',
    sectionsAria: 'Dashboard sections',
    sectionsMobileAria: 'Dashboard sections — mobile',
    accountFallback: 'Your company',
    plan: (plan) => {
      const labels: Record<string, string> = {
        free: 'Free',
        start: 'Starter',
        growth: 'Growth',
        enterprise: 'Enterprise',
        smb: 'SMB',
        mid: 'Mid-Market',
      };
      return `Plan: ${labels[plan] ?? plan}`;
    },
    footerBrand: 'mono. · client dashboard',
    footerSupport: 'Support ↗',
    demoModeTitle: 'Showcase demo mode.',
    demoModeText:
      'The account, knowledge base and API key are stored in this browser, not on the server, so the widget on your website is not answering yet. On the production domain (Render) the same flow creates a real account and the script starts working.',
    demoAccountTitle: 'Demo account.',
    demoAccountText:
      'The conversations and leads below are fictional data used to show the interface (Dental House, "Anna Kovaleva", +995 595 12 34 56). There are no real clients in them: this is neither your dashboard nor other clients’ data.',
    languageLabel: 'Interface language',
    languageRu: 'Russian',
    languageEn: 'English',
    languageSwitched: (label) => `Interface language: ${label}`,
    themeDark: 'Switch to dark theme',
    themeLight: 'Switch to light theme',
  },
  header: {
    kicker: 'Client dashboard',
    badgeUnlimited: 'Unlimited',
    badgeExhausted: 'Conversation limit reached',
    badgeRemaining: (remaining) => `${remaining} conversations left`,
    simPlanLabel: 'dev',
    simPlanSmb: 'SMB',
    simPlanMid: 'Mid',
    simPlanEnterprise: 'Enterprise',
    simPlanPartner: 'Partnership',
  },
  partner: {
    title: 'Partnership',
    description:
      'A demo view of the partner dashboard: your link, referred companies and commissions. The real dashboard opens through the separate partner sign-in.',
    demoNote:
      'Demo data: the amounts, companies and code are made up. The real dashboard opens through the separate partner sign-in and reads data from its own session.',
    referralLabel: 'Your referral link',
    code: (code) => `Code: ${code}`,
    copy: 'Copy',
    linkNote:
      'A company that follows your link is attributed to you for 30 days. Commission accrues on every confirmed payment.',
    clicks: 'Clicks',
    clicksHint: 'link visits',
    referrals: 'Referred companies',
    referralsHint: (active) => `active: ${active}`,
    earned: 'Earned',
    earnedHint: 'accrued in total',
    unpaid: 'Awaiting payout',
    unpaidHint: (paid) => `paid: ${paid}`,
    companiesTitle: 'Referred companies',
    companiesText: 'Demo examples: in the real dashboard these are the companies attributed to you.',
    thCompany: 'Company',
    thStatus: 'Status',
    thRate: 'Rate',
    thDate: 'Date',
    statusActive: 'Active',
    statusPending: 'Pending',
    ratesLabel: 'Rates',
    openCabinet: 'Partner cabinet',
    openProgram: 'Program',
    realNote:
      'The partner cabinet is a separate product: it has its own sign-in, and client and partner data never mix.',
    clientsTitle: 'My clients',
    clientsText:
      'Companies that followed your link will appear here. The demo list is empty: the real dashboard reads it from the partner session.',
    payoutsTitle: 'Payouts',
    payoutsText:
      'Accruals and payout history will appear here. The demo has no data yet: amounts arrive once the real partner cabinet opens.',
    comingSoon: 'Coming soon',
  },
  tabs: {
    overview: 'How the AI concierge is doing: conversations handled and leads collected this month.',
    knowledge:
      'The text the agent relies on. Update prices and policies — answers change right after saving.',
    dialogs: 'The latest messages from the website widget — from customers and from the agent.',
    leads: 'Widget leads: name, phone and status — from first contact to booking.',
    integrations:
      'A lead webhook and a busy-calendar feed. Complex systems are connected on request.',
    settings: 'Account details, API key and widget settings.',
    'control-plane': 'Kernel, agents and the approval queue: everything your orchestrator does on one screen.',
    agents: 'This account’s agents: who they are, what they do and how often they run.',
    projects: 'Custom development for you: phases, progress and monthly retainers.',
    approvals: 'What agents propose to do: approve or reject — nothing is sent before your decision.',
    outcomes: 'What automation caught in the last 30 days: bookings, leads and saved conversations.',
    'my-clients':
      'Companies referred through your link: status, rate and sign-up date. The demo section is empty for now.',
    payouts: 'Accruals and payouts: how much is earned, what awaits payout and when the transfer arrives.',
  },
  empty: {
    dialogsTitle: 'The conversation list is not available yet',
    dialogsText:
      'The dialogue counter is on the Overview tab. We do not show conversations in the dashboard yet, so no one else’s data appears on your screen. The install snippet is on the Overview tab.',
    leadsTitle: 'The lead list is not available yet',
    leadsText:
      'Leads from the widget go to the administrator’s Telegram. A list will appear here once it is connected to the API — we do not show fictional leads.',
  },
  overview: {
    planNames: {
      free: 'Free',
      start: 'Starter',
      growth: 'Growth',
      enterprise: 'Enterprise',
    },
    planLabel: 'Plan',
    dialogsLimitLabel: 'Conversation limit',
    apiKeyLabel: 'API key',
    siteLabel: 'Website',
    siteNotSet: 'not set',
    noEmail: 'account without email',
    widgetOff: 'Widget is off',
    online: 'Online',
    avgResponse: 'Average response: 8 sec',
    statsSrTitle: 'Monthly statistics',
    last30days: 'Last 30 days',
    monthLabel: 'Oct 2026',
    dialogsThisMonth: 'Conversations this month',
    leadsCollected: 'Leads collected',
    bookingsThisMonth: 'Bookings in 30 days',
    bookingsUpcoming: (count) => `Upcoming: ${count}`,
    savedHandoffs: 'Saved conversations',
    savedHandoffsHint: (shown) => `Handed off: ${shown}`,
    feedbackLabel: 'Answer rating',
    feedbackValue: (up, total) => `${up} of ${total} 👍`,
    feedbackNone: 'No ratings yet',
    leadsFromDialogs: (pct) => `${pct}% of conversations`,
    metricsLoading: 'Loading numbers…',
    metricsError: 'Could not load numbers — refresh the page.',
    metricsRetry: 'Retry',
    chartAria: 'Conversations per day over 30 days',
    unlimitedByPlan: 'Unlimited on your plan',
    limitExhausted: 'Limit reached',
    remainingOf: (remaining, limit) => `${remaining} of ${limit} left`,
    leadsShare: '8.5% of conversations',
    leadsAfterFirst: 'Appear after the first conversations',
    leadsPending: 'Lead tracking coming soon',
    statsFootnote: 'Widget data, excluding test messages',
    installTitle: 'Install snippet',
    installSubtitle: 'Three steps and the widget starts taking leads on your website.',
    installStepCopy: 'Copy the code below.',
    installStepPasteBefore: 'Paste it before the closing',
    installStepPasteAfter: 'tag on every page of your website.',
    installStepDone: 'Done! The widget appears in the bottom-right corner.',
    copySnippet: 'Copy code',
    domainBound: (domain) => `The key is bound to ${domain}.`,
    domainAny: 'No domain set: the widget works on any website.',
    widgetSettings: 'Widget settings',
    helpTitle: 'Need a hand?',
    helpText:
      'We connect the widget to your website, check the leads and show you how to update the knowledge base. Usually takes 15 minutes.',
    telegram: 'Telegram',
    showKeyAria: 'Show API key',
    hideKeyAria: 'Hide API key',
    showKey: 'Show',
    hideKey: 'Hide',
  },
  trial: {
    titlePaid: 'Dialogues',
    titleFree: 'Free dialogues',
    textPaid: 'Your plan is active: the trial limit no longer applies.',
    textFree: '200 free dialogues, no card required — you pay only after the limit.',
    eyebrowPaid: 'Plan active',
    eyebrowFree: 'Freemium',
    usedPaid: (used) => `${used} dialogues used`,
    usedOfFree: (used, limit) => `${used} of ${limit} free dialogues used`,
    unlimited: 'Unlimited',
    paidNote: 'Dialogues are not capped by the trial limit — you are billed by plan, not by the 200 free ones.',
    progressAria: 'Free dialogue usage',
    limitReached: 'Limit reached',
    left: (left) => `${left} left`,
    connectTitle: 'Activate a plan',
    connectText: ' — the concierge will stop answering new visitors on your website.',
    connectButton: (price) => `Upgrade · ${price}/mo`,
    overLimit: 'The free limit is used up. Activate a plan and the concierge keeps answering.',
  },
  crypto: {
    button: 'Pay with crypto',
    title: 'Pay with crypto',
    subtitle: (plan, price) =>
      `The ${plan} plan costs ${price} in USDT or USDC. Funds go straight to the project wallet.`,
    amountLabel: 'Amount due',
    planLabel: 'Plan',
    addressLabel: 'Wallet address',
    networkLabel: 'Network and asset',
    qrAlt: 'Payment address QR code',
    copy: 'Copy address',
    copied: 'Address copied',
    waiting: 'Send the exact amount to the address above — the plan activates as soon as the network confirms it.',
    paid: 'Payment received: the plan is active. Refresh the page if the dashboard still shows the old status.',
    polling: 'Checking the blockchain…',
    error: 'Could not create the invoice. Please try again.',
    notConfigured: 'Crypto payments are not configured yet — please contact support.',
    loginTitle: 'Sign in or create an account to pay — the payment is linked to the account.',
    loginCta: 'Sign in and pay',
    close: 'Close',
    expire: (minutes) => `This address is valid for ${minutes} minutes.`,
    warning: 'Send in the stated network only: a transfer on another network goes to an unreachable address.',
    addonButton: 'Activate',
    addonTitle: 'Activate level',
    addonSubtitle: (level) =>
      `The ${level} level is paid in USDT or USDC. The term is added as soon as the network confirms.`,
    addonPaid: 'Payment received: the level is active. Refresh the page if the term is not visible yet.',
  },
  knowledge: {
    title: 'Price list and policies',
    subtitle: 'The agent answers customers using only this text — no guesses, no invented prices.',
    dirty: 'Unsaved changes',
    saved: 'All changes saved',
    textLabel: 'Knowledge base text',
    placeholder: 'Services, prices, opening hours, address and booking rules…',
    hint: 'Write in short blocks: the agent quotes them almost verbatim.',
    savedAt: (time) => `Saved at ${time}`,
    notSavedYet: 'Changes are saved to the company account',
    chars: (count) => (count === 1 ? '1 character' : `${count} characters`),
    upload: 'Upload TXT',
    save: 'Save changes',
    saving: 'Saving…',
    saveButton: 'Save changes',
    savedButton: 'Saved',
    tips: [
      'Prices and “from” ranges for every service',
      'Opening hours, days off and address',
      'Ways to book: phone, WhatsApp, form',
      'Rescheduling and cancellation rules',
    ],
    checkEyebrow: 'Readiness',
    checkTitle: 'Knowledge base readiness',
    noAnswer: 'If the answer is not in the text, the agent says so honestly and offers to leave a phone number.',
    toastSaved: 'Saved',
    toastSaveError: 'Could not save. Check your connection and try again.',
    toastTooBig: 'The file is larger than 2 MB — make it smaller and try again.',
    toastPdf: 'PDF is not parsed automatically yet: save the text as TXT or paste it manually.',
    toastEmpty: 'The file is empty — add some text and try again.',
    toastLoaded: (name, size) => `Loaded “${name}” (${size}). Review the text and save.`,
    toastReadError: 'Could not read the file. Try a TXT file in UTF-8 encoding.',
    closeToast: 'Dismiss notification',
    fileSize: (bytes) =>
      bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`,

    modeAria: 'Editing mode',
    modeSections: 'By section',
    modeText: 'Text',
    sectionsLabel: 'Knowledge base sections',
    sectionLabels: {
      services: 'Services',
      prices: 'Prices',
      hours: 'Hours',
      contacts: 'Contacts',
    },
    sectionPlaceholders: {
      services: 'Haircut, colouring, styling — what you do',
      prices: 'Haircut — 40 ₾, colouring — from 120 ₾',
      hours: 'Mon–Sat 10:00–20:00, Sun closed, address',
      contacts: '+995 595 12 34 56, Telegram @studio',
    },
    sectionHints: {
      services: 'The agent names only the services listed here',
      prices: 'Prices and “from” ranges: no invented discounts',
      hours: 'Opening hours and days off',
      contacts: 'How to book: phone, WhatsApp, form',
    },
    extraLabel: 'More details',
    extraPlaceholder: 'Rescheduling and cancellation rules, guarantees, anything outside the sections',
    extraHint: 'Old text without headings lands here too',
    healthAria: 'Knowledge base readiness',
    healthProgress: (done, total) => `Sections ready: ${done} of ${total}`,
    statusFilled: 'Ready',
    statusDetected: 'Detected',
    statusMissing: 'Missing',
    detectedHint: 'Found in the free-form text — move it into a section',
    capNote: 'While Contacts are empty, readiness stays at 69% or below: without a phone number no lead reaches you.',
    fillAction: 'Fill in',
    splitAction: 'Split text',
    splitHint: 'We will sort the old text into sections by headings and keywords.',
    splitDone: 'The text is split into sections. Review it and save.',
  },
  dialogs: {
    statusBooked: 'Booked',
    statusQuestion: 'Question',
    statusLost: 'Lost',
    summaryDialogs: 'Total conversations',
    summaryDialogsHint: 'over the last 30 days',
    summaryBooked: 'Booked',
    summaryBookedHint: 'sent the booking form',
    summaryQuestions: 'Questions without booking',
    summaryQuestionsHint: 'did not send the booking form',
    searchLabel: 'Search by name or phone',
    searchPlaceholder: 'Name or phone',
    listAria: 'Conversations',
    emptySearch: 'Nothing found. Check the name or phone number.',
    foundOf: (found, total) => `Found: ${found} of ${total}`,
    shownOf: (shown, total) => `Showing ${shown} of ${total} conversations`,
    exportLabel: 'Export',
    bookingForm: 'Booking request sent',
    roleAgent: 'Agent',
    roleClient: 'Customer',
    dialogFrom: (domain) => `Conversation from the widget on ${domain}.`,
    configure: 'Tune the answers',
    notSelected: 'No conversation selected',
    notSelectedHint: 'Find a customer in the list or change the search query.',
    csvDate: 'Date',
    csvRole: 'Role',
    csvMessage: 'Message',
  },
  leads: {
    statusNew: 'New',
    statusProcessed: 'Processed',
    statusBooked: 'Booked',
    filterAll: 'All',
    filterNew: 'New',
    filterProcessed: 'Processed',
    filterBooked: 'Booked',
    title: 'Leads',
    subtitle: (domain) => `Latest leads from the widget on ${domain}.`,
    export: 'Export CSV',
    searchLabel: 'Search by name or phone',
    searchPlaceholder: 'Name or phone',
    filterAria: 'Filter by status',
    tableCaption: 'Widget leads: name, phone, source, date and status',
    thName: 'Name',
    thPhone: 'Phone',
    thSource: 'Source',
    thDate: 'Date',
    thStatus: 'Status',
    empty: 'Nothing found. Change the query or reset the status filter.',
    foundOf: (found, total) => `Found: ${found} of ${total}`,
    shownOf: (shown, total) => `Showing the latest ${shown} of ${total} leads this month.`,
    updatedNow: 'Updated just now',
    csvName: 'Name',
  },
  integrations: {
    webhookEyebrow: 'Webhook',
    webhookTitle: 'Leads into your system',
    webhookStatus: 'Live',
    webhookText:
      'Every new widget lead triggers a POST with JSON: name, phone, date, time and service.',
    webhookLabel: 'Lead intake URL (Webhook)',
    webhookPlaceholder: 'https://api.company.ge/mono/leads',
    webhookHint:
      'HTTPS only. Leave empty to disable. The lead is still stored in the dashboard and sent to Telegram — the webhook just mirrors it into your system.',
    webhookSaved: 'Webhook saved.',
    webhookTest: 'Send a test lead',
    telegramEyebrow: 'Telegram',
    telegramTitle: 'Leads into your chat',
    telegramStatus: 'Connected',
    telegramNotSet: 'Not set',
    telegramText:
      'Where widget leads are delivered. Without your own chat, a lead goes to the studio chat — not acceptable for a paying client.',
    telegramLabel: 'Clinic Telegram chat ID',
    telegramPlaceholder: '-1001234567890 or @clinic_chat',
    telegramHint:
      'Numeric id (negative for a group) or @username. Add our bot to the clinic chat and copy its chat.id; leave empty for the studio chat.',
    telegramSaved: 'Telegram chat saved.',
    icsEyebrow: 'Calendar',
    icsTitle: 'Google Calendar / iCal',
    icsStatus: 'Live',
    icsText: 'We read busy time from your calendar so the bot never offers a slot that is already taken.',
    icsLabel: 'Your calendar link (ICS)',
    icsPlaceholder: 'https://calendar.google.com/calendar/ical/…/basic.ics',
    icsHint:
      'In Google Calendar: “Calendar settings” → “Secret address in iCal format”. Treat the link as a password.',
    icsSaved: 'Calendar link saved.',
    icsCheck: 'Check the calendar',
    icsCheckEmpty: 'Calendar read: no busy events in the next two weeks.',
    icsCheckOk: (events, days) => `Calendar read: ${events} events, ${days} busy days.`,
    icsCheckFail: (detail) => `Could not read the calendar: ${detail}`,
    stubsTitle: 'Complex systems — on request',
    stubsText: 'Connected individually for your workflow. Leave a request — we reply on Telegram.',
    stubStatus: 'On request',
    stubRequest: 'Request connection',
    modalTitle: 'Integration connection',
    modalText: (name) =>
      `We will connect ${name} within 5 days. Price — $199. Message us on Telegram`,
    modalTelegram: '@mono_supporty',
    modalClose: 'Close',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    saveError: (detail) => `Could not save: ${detail}`,
    needUrl: 'Save the link first.',
    testOk: 'The receiver accepted the test lead.',
    testFail: (detail) => `Delivery failed: ${detail}`,
    testing: 'Checking…',
    checking: 'Reading the calendar…',
    unknownError: 'unknown error',
    checkOnProd: 'The check is available on the production domain.',
    icsBusyHint: 'Busy slots disappear from the bot suggestions automatically.',
  },
  settings: {
    profileEyebrow: 'Profile',
    profileTitle: 'Company and domain',
    profileText:
      'The name goes into the concierge greeting; the domain restricts where the widget accepts requests from.',
    clinicLabel: 'Company name',
    clinicPlaceholder: 'Barbershop / Hotel / Dental',
    saveButton: 'Save',
    nameSaved: 'Name saved.',
    domainLabel: 'Website domain',
    domainPlaceholder: 'company.example.com',
    domainSaved: 'Domain saved.',
    domainHint: 'Leave empty to run the widget on any website. Domain without https:// and path.',
    widgetOnTitle: 'Widget is on',
    widgetOnText: 'Switching it off hides the chat window on your website; the key stays valid.',
    widgetToggleAria: 'Enable the widget',
    widgetOnToast: 'Widget on.',
    widgetOffToast: 'Widget off.',
    widgetEyebrow: 'Widget',
    widgetTitle: 'Colors, logo and copy',
    widgetText:
      'White-label: the widget on the company website takes its colors, logo, greeting and buttons from here. Changes apply right after the page with the widget is reloaded.',
    previewWelcomeFallback: 'The concierge greeting will appear here.',
    previewMessage: 'Message',
    primaryColor: 'Primary color',
    primaryColorHint: 'Header, send button',
    bgColor: 'Window background',
    bgColorHint: 'Chat surface',
    textColor: 'Text color',
    textColorHint: 'Messages and labels',
    colorPaletteAria: (label) => `${label}: color picker`,
    colorHexAria: (label) => `${label}: hex`,
    logoLabel: 'Company logo (URL)',
    logoPlaceholder: 'https://company.ge/logo.png',
    logoHint:
      'An http(s):// link or a path from the site root, e.g. /logo.png. Empty — the header shows a green “online” dot.',
    logoPreviewAlt: 'Logo preview',
    welcomeLabel: 'Greeting',
    welcomeHint: 'The first message in the chat. Write it in the language of your clients — the one set below.',
    welcomePlaceholder: 'Hello! I am the company’s AI concierge. How can I help?',
    widgetLangLabel: 'Interface language',
    widgetLangHint: 'Form labels, placeholders and aria-labels. The concierge answers in the language of the question.',
    widgetLangNames: {
      ru: 'Russian',
      ka: 'ქართული (Georgian)',
      en: 'English',
    },
    quickRepliesTitle: 'Quick reply buttons',
    quickRepliesHint: 'Shown under the greeting. Use customer words: “Book”, “Prices”, “Address”.',
    quickReplyAria: (index) => `Button ${index} text`,
    quickReplyDeleteAria: (text, index) => `Delete button ${text || index}`,
    addButton: 'Add',
    newReplyPlaceholder: 'New button',
    saveAppearance: 'Save appearance',
    saving: 'Saving…',
    dirtyNotice: 'Unsaved changes',
    demoNote:
      'In showcase demo mode settings are stored in the browser localStorage; on the server they go to the client config via API and reach /api/widget/config.',
    apiKeyEyebrow: 'API key',
    apiKeyTitle: 'Widget access',
    showKeyAria: 'Show key',
    hideKeyAria: 'Hide key',
    copyKey: 'Copy key',
    keyNote:
      'The key is inserted into the install snippet automatically. Rotating it changes the key everywhere: the website works again only after the snippet is replaced.',
    plansLink: 'Plans and billing',
    supportLink: 'Support',
    regenerate: 'Rotate key',
    regenerateConfirm: 'The website widget will stop working until the snippet is replaced. Continue?',
    regenerateShort: 'Rotate',
    cancel: 'Cancel',
    keyRotated: 'Key rotated — the old one no longer works.',
    keyRotateFailed: 'Could not rotate the key.',
    accountTitle: 'Account',
    intelligenceEyebrow: 'Agent intelligence',
    intelligenceTitle: 'Analysis depth',
    intelligenceNow: 'Your level',
    intelligenceStandard: 'Standard — brief analysis: one pain point and AI visibility.',
    intelligenceMindful: 'Mindful — detailed analysis with a visual site audit.',
    intelligenceSuper: 'Super Smart — competitors and the next-touch plan.',
    intelligenceUntil: (date) => `Active until ${date}`,
    intelligenceExpired: (date) => `Expired on ${date} — the segment level applies`,
    intelligenceNoExpiry: 'No expiry',
    intelligenceArtifactsTitle: 'Analysis materials',
    intelligenceAudit: 'Website audit',
    intelligenceAuditEmpty: 'No audit yet — the studio runs it once the level is connected.',
    intelligenceAuditLocked: 'The website audit is part of Mindful.',
    intelligenceFindings: 'Findings',
    intelligenceSignals: 'Signals',
    intelligenceCompetitors: 'AI-search competitors',
    intelligenceCompetitorsEmpty: 'No competitor notes yet.',
    intelligenceCompetitorsLocked: 'Competitor analysis is part of Super Smart.',
    intelligenceArtifactsUnavailable: 'Materials will appear after the dashboard is updated.',
    intelligenceArtifactsError: 'Could not load the analysis materials.',
    intelligenceNote:
      'A level does not change your plan. Mindful and Super Smart can be activated here: if the add-on is available to your account, its price and term appear below. Paid in crypto; contact support if something goes wrong.',
    intelligenceCta: 'Levels',
    intelligenceBuy: 'Activate',
    intelligenceRenew: 'Renew',
    intelligenceOfferPrice: (price, days) => `${price} / ${days} days`,
    intelligenceOfferNote:
      'Paid in crypto. The term is added after network confirmation; your plan and segment stay the same.',
    intelligenceOfferError: 'Could not load the activation terms.',
    freePlanLine: (dialogs) => `free plan, ${dialogs} conversations`,
    paidPlanLine: (plan) => `${plan} plan`,
    signOut: 'Sign out',
    saveFailed: 'Could not save the changes.',
    colorFormat: (label) => `${label}: use a #RRGGBB color value.`,
    logoUrlError: 'Logo: an http(s):// link or a path from the site root, e.g. /logo.png.',
    welcomeEmpty: 'The greeting cannot be empty.',
    appearanceSaved: 'Widget appearance saved.',
  },
  onboarding: {
    kicker: 'Dashboard setup',
    stepOf: (step, total) => `Step ${step} of ${total}`,
    backToCabinet: 'Dashboard',
    progressAria: 'Setup progress',
    stepTitles: {
      clinicName: 'Company name',
      knowledge: 'Knowledge base',
      snippet: 'Website snippet',
    },
    loading: 'Loading the account…',
    noSession: 'Session not found',
    noSessionText: 'Sign in again — setup will continue from the same step.',
    step1Eyebrow: 'Step 1',
    step1Title: 'What is the company called?',
    step1Text:
      'The name goes into the concierge greeting, so write it the way the company introduces itself to clients.',
    nameLabel: 'Name',
    namePlaceholder: 'Barbershop / Hotel / Dental',
    example: (name) => `Sample answer: “Hello! My name is ${name} — your AI concierge. How can I help?”`,
    continueButton: 'Continue',
    saving: 'Saving…',
    back: 'Back',
    step2Eyebrow: 'Step 2',
    step2Title: 'Upload the knowledge base',
    step2Text:
      'Services, prices, opening hours, address and booking rules. The agent answers using only this text — the more specific it is, the fewer made-up answers.',
    uploadButton: 'Upload file',
    orPaste: 'or paste the text below',
    knowledgeAria: 'Knowledge base',
    knowledgePlaceholder:
      'For example:\nServices and prices\n— Haircut — from 50 GEL\n— Coloring — from 120 GEL\n\nOpening hours\nDaily 10:00–20:00.',
    charsOf: (current, total) => `${current} / ${total} characters`,
    step3Eyebrow: 'Step 3',
    step3Title: 'Copy the snippet to the website',
    step3Text:
      'One tag before the closing </body>. The key is already inserted — it is bound to your company and counts conversations automatically.',
    apiKey: 'API key',
    rotate: 'Rotate',
    keyNote:
      'The key is the widget password. If it leaked, rotate it: the old one stops working immediately.',
    freeDialogsNote: (dialogs) =>
      `The free plan includes ${dialogs} conversations. The counter and the remaining balance are on the Overview tab.`,
    finish: 'Snippet copied — back to dashboard',
    loadAccountError: 'Could not load the account. Refresh the page.',
    nameRequired: 'Enter the company name — it goes into the concierge greeting.',
    nameSaveError: 'Could not save the name.',
    knowledgeRequired: 'Paste the knowledge base text — without it the concierge cannot answer.',
    knowledgeSaveError: 'Could not save the knowledge base.',
    finishError: 'Could not finish the setup.',
    keyError: 'Could not rotate the key.',
    fileTooBig: 'The file is larger than 2 MB — paste the part you need manually.',
    fileReadError: 'Could not read the file.',
  },
  gettingStarted: {
    eyebrow: 'Getting started',
    title: 'Get the concierge live',
    text: 'Four steps and the widget starts taking leads on your site.',
    progress: (done, total) => `Done ${done} of ${total}`,
    progressAria: 'Setup progress',
    steps: {
      clinicName: {
        title: 'Company name',
        text: 'Used in the concierge greeting and in the dashboard header.',
        action: 'Edit',
      },
      knowledge: {
        title: 'Knowledge base',
        text: 'Services, prices and booking rules — the concierge answers from this text only.',
        action: 'Fill in',
      },
      snippet: {
        title: 'Website snippet',
        text: 'Copy the code and paste it before the closing </body> tag.',
        action: 'Copy code',
      },
      firstDialog: {
        title: 'First dialog',
        text: 'Message the bot on your site — the dialog appears in the Dialogs tab.',
        action: 'Dialogs',
      },
    },
    copiedSnippet: 'Code copied',
    telegramNote: 'Need Telegram or another integration? We connect it on request.',
    telegramLink: 'Contact',
  },
  installGuide: {
    trigger: 'Guide for WordPress / Tilda / Shopify',
    title: 'How to add the snippet',
    description: 'Pick your CMS — it takes 2–3 steps and no layout changes.',
    closeAria: 'Close the guide',
    copySnippet: 'Copy the snippet',
    otherCmsBefore: 'Another CMS or a custom website — paste the code into the template before',
    otherCmsAfter: '. The script waits for the page to load, so there will be no console errors.',
    guides: [
      {
        name: 'WordPress',
        steps: [
          [
            { kind: 'text', value: 'Install the ' },
            { kind: 'strong', value: 'WPCode' },
            { kind: 'text', value: ' plugin (“Insert Headers and Footers” works too).' },
          ],
          [
            { kind: 'text', value: 'Add a snippet of type ' },
            { kind: 'code', value: 'HTML' },
            { kind: 'text', value: ' and choose the footer location — ' },
            { kind: 'code', value: 'Footer' },
            { kind: 'text', value: '.' },
          ],
          [{ kind: 'text', value: 'Paste the code, enable the snippet and save. No theme edits needed.' }],
        ],
        note: [
          { kind: 'text', value: 'Without a plugin: “Appearance” → “Theme File Editor” → ' },
          { kind: 'code', value: 'footer.php' },
          { kind: 'text', value: ', paste before ' },
          { kind: 'code', value: '</body>' },
          { kind: 'text', value: '.' },
        ],
      },
      {
        name: 'Tilda',
        steps: [
          [
            { kind: 'text', value: 'Open “Site settings” → “More” → “HTML code for insertion inside ' },
            { kind: 'code', value: 'HEAD' },
            { kind: 'text', value: '”.' },
          ],
          [{ kind: 'text', value: 'Paste the code into the field and click “Save”.' }],
          [{ kind: 'text', value: 'Publish the site — the widget appears on every page.' }],
        ],
        note: [
          { kind: 'text', value: 'Need the widget on one page only — use the ' },
          { kind: 'code', value: 'T123' },
          { kind: 'text', value: ' block (HTML code). The script waits for the page to load, so ' },
          { kind: 'code', value: 'HEAD' },
          { kind: 'text', value: ' is safe.' },
        ],
      },
      {
        name: 'Shopify',
        steps: [
          [{ kind: 'text', value: '“Online Store” → “Themes” → on the active theme “⋯” → “Edit code”.' }],
          [
            { kind: 'text', value: 'In the ' },
            { kind: 'code', value: 'Layout' },
            { kind: 'text', value: ' folder open ' },
            { kind: 'code', value: 'theme.liquid' },
            { kind: 'text', value: '.' },
          ],
          [
            { kind: 'text', value: 'Paste the code before ' },
            { kind: 'code', value: '</body>' },
            { kind: 'text', value: ' and click “Save”.' },
          ],
        ],
        note: [
          { kind: 'text', value: 'The code works on every store page, checkout included.' },
        ],
      },
    ],
  },
  copy: {
    copied: 'Copied',
    failed: 'Could not copy',
    announceCopied: 'Copied to clipboard',
    announceFailed: 'Copying is unavailable — select the text manually',
  },
  enterprise: {
    mockNote:
      'Demo data: agents are not connected to this account yet. The numbers show what your console will look like.',
    controlPlane: {
      windowTitle: 'mono.control-plane',
      live: 'live',
      syncLabel: 'synced 12 sec ago',
      kernel: {
        title: 'Kernel',
        subtitle: 'Meta-Orchestrator',
        statusActive: 'Active',
        version: 'version',
        load: 'Load',
        queue: 'Queue',
        uptime: 'Uptime',
        p95: 'p95 latency',
        tasks: 'Tasks today',
      },
      resources: {
        title: 'Resource allocation & policy',
        subtitle: 'Client tenant',
        cpu: 'CPU',
        memory: 'Memory',
        tokens: 'Tokens today',
        regions: 'Regions',
      },
      policy: {
        title: 'Policies',
        labels: {
          confidence: 'Confidence floor',
          writes: 'Writes need approval',
          pii: 'PII in logs',
          budget: 'Budget cap',
        },
        enforced: 'enforced',
        disabled: 'off',
      },
      hitl: {
        title: 'HITL Gate',
        subtitle: 'Approvals from your agents',
        pending: (count) => `${count} pending`,
        approve: 'Approve',
        reject: 'Reject',
        approved: 'Approved',
        rejected: 'Rejected',
        emptyTitle: 'Queue is clear',
        emptyText: 'Every agent action has been approved or needs no human.',
        risk: { low: 'low', medium: 'medium', high: 'high' },
        waiting: (minutes) => `Waiting ${minutes} min`,
        items: {
          'apr-2041': {
            title: 'Send the commercial proposal',
            detail: 'sales-closer · Northwind Systems · $48,000',
          },
          'apr-2042': {
            title: 'Refund a disputed order',
            detail: 'support-concierge · order #8841 · $120',
          },
          'apr-2043': {
            title: 'Write a lead to CRM',
            detail: 'intake-router · Anna K. · source: widget',
          },
        },
      },
      terminal: {
        title: 'Terminal',
        subtitle: 'Your agents, live log',
        live: 'live',
        aria: 'Agent execution log',
      },
    },
    overview: {
      description:
        'Control-plane metrics, agents and the approval queue: a summary of your Enterprise dashboard.',
      metrics: {
        tasks: 'Tasks today',
        approvals: 'Awaiting approval',
        agents: 'Agents online',
        uptime: 'Uptime',
        p95: 'p95 latency',
        automations: 'Automations this month',
      },
      agentsTitle: 'Active agents',
      agentsText: 'What the agents in your tenant are doing right now.',
      openConsole: 'Open console',
      hoursSaved: (hours) => `${hours} h of manual work saved this month`,
    },
    agents: {
      roles: {
        'meta-orchestrator': 'Plans tasks and dispatches them to agents',
        'intake-router': 'Takes incoming requests and routes them',
        'sales-closer': 'Qualifies leads and drafts replies',
        'support-concierge': 'Answers customers from the knowledge base',
        'link-keeper': 'Watches links and broken pages',
        'seo-scout': 'Checks search results and metadata',
      },
      status: { active: 'working', idle: 'idle', waiting: 'awaiting approval' },
      load: 'Load',
      tasks: 'Tasks today',
      success: 'Success',
      lastRun: 'Last run',
      run: {
        button: 'Run',
        running: 'Starting…',
        done: 'Demo run: a draft is ready and waiting for approval.',
        error: 'Could not start the agent.',
      },
      loading: 'Loading agents…',
      error: 'Could not load agents.',
      empty: 'No agents are connected to your account yet.',
      realNote:
        'These are the agents working for your business: they answer guests, qualify leads and report to the owner.',
    },
    projects: {
      names: {
        'control-plane': {
          name: 'Control Plane in your dashboard',
          scope: 'Terminal, agent graph and HITL queue inside your account.',
        },
        'data-layer': {
          name: 'Unified data layer',
          scope: 'Normalizes leads and conversations from the widget, CRM and telephony.',
        },
        'retainer-ops': {
          name: 'Weekly retainer',
          scope: 'Agent development, on-call and incident review.',
        },
      },
      phases: { discovery: 'Discovery', build: 'Build', live: 'Live' },
      progress: 'Progress',
      retainer: 'Retainer',
      perMonth: 'per month',
      milestone: (days) => `Milestone in ${days} days`,
      nextMilestone: 'Next milestone',
      milestoneDone: 'Milestone reached',
    },
  },
  midmarket: {
    overview: {
      kicker: 'Agent OS',
      description:
        'Approvals, agent activity and what automation caught in the last 30 days — your account only.',
      pendingApprovals: 'Awaiting approval',
      activeAgents: 'Agents at work',
      executed: 'Actions executed in 30 days',
      outcomes: 'Bookings and leads captured',
      openApprovals: 'Open approvals',
      openAgents: 'View agents',
      openOutcomes: 'Outcomes',
      loading: 'Loading the summary…',
      error: 'Could not load the summary. Refresh the page.',
      emptyApprovals: 'The queue is empty — no agent is waiting for a decision.',
      hint: 'Approvals and outcomes are your account only; agents are the shared platform roster.',
      approvalsBadge: (count) => `${count} waiting`,
    },
    approvals: {
      title: 'Agent approvals',
      text: 'An agent proposes an action; you confirm. Nothing is sent before approval.',
      loading: 'Loading the queue…',
      error: 'Could not load the queue.',
      retry: 'Retry',
      emptyTitle: 'The queue is empty',
      emptyText: 'When an agent drafts a message or a knowledge-base update, it appears here.',
      approve: 'Approve',
      reject: 'Reject',
      approved: 'Approved',
      rejected: 'Rejected',
      failed: 'Could not execute the action',
      pending: 'waiting',
      agentFallback: 'Agent',
      actions: {
        send_telegram: 'Telegram message',
        send_email: 'Email',
        save_knowledge: 'Knowledge-base update',
        publish_artifact: 'Artifact publication',
        publish_finops_report: 'FinOps report',
        publish_financial_model: 'Financial model',
      },
      noText: 'No text',
      freshness: {
        left: (hours, minutes) =>
          hours > 0 ? `${hours} h ${twoDigits(minutes)} min left` : `${minutes} min left`,
        expired: (hours, minutes) =>
          hours > 0
            ? `Expired ${hours} h ${twoDigits(minutes)} min ago`
            : `Expired ${minutes} min ago`,
      },
      sendWindow: {
        open: 'Good window right now',
        at: (day, time) => `Best to send: ${day}, ${time}`,
        today: 'today',
        tomorrow: 'tomorrow',
        hint: 'Send window: Mon–Sat, 09:00–11:00 clinic time (Asia/Tbilisi)',
      },
      battleCard: {
        pain: 'Pain',
        angle: 'Angle',
        draft: 'Draft',
        copy: 'Copy',
        channels: {
          telegram: 'Telegram',
          instagram: 'Instagram',
          email: 'Email',
          phone: 'Phone',
          website: 'Website',
        },
      },
    },
    outcomes: {
      title: 'Automation outcomes',
      text: 'The last 30 days: what the concierge caught and how many conversations were saved.',
      loading: 'Counting outcomes…',
      error: 'Could not load outcomes.',
      bookings: 'Bookings',
      leads: 'Leads',
      dialogs: 'Conversations',
      handoffs: 'Saved conversations',
      conversion: 'Leads from conversations',
      conversionValue: (pct) => `${pct}% of conversations`,
      quality: 'Answer rating',
      qualityValue: (up, total) => `${up} of ${total} 👍`,
      noQuality: 'No ratings yet',
      chartAria: 'Conversations per day over 30 days',
      footnote:
        'Data from your account. A “saved conversation” is a session where the agent handed off to a human and the customer booked.',
    },
  },
  ui: {
    statusActive: 'Active',
  },
  auth: {
    loading: 'Loading the dashboard…',
  },
};

const MESSAGES: Record<Language, DashboardMessages> = { ru, en };

/** Словарь кабинета для выбранного языка. */
export function dashboardMessages(lang: Language): DashboardMessages {
  return MESSAGES[lang] ?? ru;
}
