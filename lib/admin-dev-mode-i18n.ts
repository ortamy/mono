/**
 * Подписи Developer Mode (нижний лист админки).
 *
 * Почему отдельным модулем: `lib/admin-i18n.ts` уже больше 5000 строк, и
 * добавлять туда ещё один связный экран — значит окончательно потерять причины
 * решений среди строк словаря. Так же сделан `admin-i18n-ops.ts`: интерфейс и
 * два полных словаря, а `adminMessages()` подключает их одним полем.
 *
 * Правила подписей кнопок те же, что во всём проекте (docs/ENGINEERING_RULES.md
 * §5): максимум два слова. Поэтому `trigger`, `approve`, `reject`, `showDiff` и
 * остальные кнопки — короткие в обоих языках.
 */

export interface DevModeMessages {
  /** Кнопка-триггер на плавающей таблетке. */
  trigger: string;
  title: string;
  subtitle: string;
  close: string;
  /** Кнопка «свернуть» в шапке листа (та же поверхность, что и закрытие). */
  minimize: string;
  /** Переключатель высоты листа: компактный / полный. */
  height: string;
  /** Действие свёрнутой пилюли: раскрыть лист. */
  expand: string;
  /** Пауза потока: перестать принимать события (кнопка в шапке). */
  pause: string;
  /** Продолжить поток после паузы. */
  resume: string;
  /** Тема: подпись действия (что включится по клику). */
  themeDark: string;
  themeLight: string;
  /** Язык интерфейса: подпись действия. */
  languageToggle: string;
  /** Иконка-кнопка «Aa»: тема и язык в одной микро-панели. */
  appearance: string;
  themeLabel: string;
  themeLightShort: string;
  themeDarkShort: string;
  languageLabel: string;
  /** Иконки капсулы: поток шагов и решения HITL. */
  streamLabel: string;
  decisions: string;
  /** Четыре поверхности: заголовки и описания модалок. */
  surface: {
    stream: { title: string; description: string };
    hitl: { title: string; description: string };
    run: { title: string; description: string };
    preview: { title: string; description: string };
    /** Заглушка для ещё не перенесённых модалок. */
    soon: string;
  };
  /** Вкладки модалки «Поток». */
  tabs: {
    steps: string;
    events: string;
  };
  /** Пустое состояние шагов. */
  stepsEmpty: string;
  /** Пустое состояние событий. */
  eventsEmpty: string;
  /** Транспорт исполнения: Play/Pause/Stop и отключение режима. */
  transport: {
    play: string;
    pause: string;
    pausing: string;
    stop: string;
    /** Честная оговорка: вызов модели не прерывается. */
    stopNote: string;
    power: string;
    powerTitle: string;
    confirmDisable: string;
    cancel: string;
    disableHint: string;
  };
  /** Подписи статуса агентов (капсула и модалка). */
  agentsStatus: {
    running: (count: number) => string;
    waiting: string;
    idle: string;
    failed: (count: number) => string;
  };
  /** Тап по телу капсулы (метрики) раскрывает лист. */
  openSheet: string;
  /** Короткие системные статусы: БД, платные клиенты, пульс продукта. */
  status: {
    db: string;
    dbSupabase: string;
    dbFile: string;
    /** Состояние синхронизации схемы с репозиторием. */
    synced: string;
    unsynced: string;
    outdated: string;
    unknown: string;
    migrationsPending: (count: number) => string;
    paid: (current: number, target: number) => string;
    health: (score: number) => string;
  };
  /** Состояние «поток на паузе»: подпись в листе и в aria-label капсулы. */
  paused: string;
  /** Вспышка капсулы, когда пришло критичное предложение. */
  criticalAlert: string;
  /** Сколько предложений ждёт решения — для бейджа и aria-label. */
  pendingCount: (count: number) => string;
  /**
   * Подписи метрик свёрнутого островка. В самом UI текста нет — только иконки
   * и числа; эти строки живут в aria-label и в подсказках.
   */
  island: {
    mrr: (value: string) => string;
  };
  /** Подсказка про горячую клавишу, не эмодзи. */
  shortcut: string;
  demoBadge: string;
  liveBadge: string;
  header: {
    statusLabel: string;
    statusIdle: string;
    step: (current: number, total: number) => string;
    agents: (count: number) => string;
    connection: {
      idle: string;
      connecting: string;
      live: string;
      polling: string;
      offline: string;
    };
  };
  stream: {
    heading: string;
    subtitle: string;
    empty: string;
    demoNote: string;
    clear: string;
  };
  hitl: {
    heading: string;
    subtitle: string;
    empty: string;
    severity: {
      low: string;
      critical: string;
    };
    target: string;
    rationale: string;
    before: string;
    after: string;
    locate: string;
    showDiff: string;
    hideDiff: string;
    approve: string;
    reject: string;
    pending: string;
    approved: string;
    rejected: string;
    stale: string;
  };
  preview: {
    heading: string;
    subtitle: string;
    pathLabel: string;
    reload: string;
    /** Мобильный режим: превью по умолчанию свёрнуто (iframe дорогой). */
    show: string;
    hide: string;
    loading: string;
    missing: string;
    demoNote: string;
  };
  errors: {
    stream: string;
    decision: string;
    load: string;
    auth: string;
    /** Транспорт: пауза/продолжение/стоп не применились на сервере. */
    transport: string;
  };
  /** Пакет M: запуск мета-оркестратора прямо из шторки. */
  run: {
    heading: string;
    subtitle: string;
    placeholder: string;
    send: string;
    /** Кнопка в свёрнутой капсуле: раскрыть лист и поставить курсор в поле. */
    compose: string;
    /** Честное предупреждение о цене вызова модели. */
    cost: string;
    /** Готовые цели: подпись ≤ 2 слов (правило кнопок), сама цель — длиннее. */
    presets: ReadonlyArray<{ label: string; goal: string }>;
    planning: string;
    planReady: (steps: number) => string;
    goalTooShort: string;
    failed: string;
    decisionFailed: string;
  };
}

const RU: DevModeMessages = {
  trigger: 'Dev Mode',
  title: 'Режим разработчика',
  subtitle: 'Живой мета-оркестратор: поток, HITL и превью сайта.',
  close: 'Закрыть',
  minimize: 'Свернуть',
  height: 'Высота',
  expand: 'Развернуть',
  pause: 'Пауза',
  resume: 'Продолжить',
  themeDark: 'Тёмная тема',
  themeLight: 'Светлая тема',
  languageToggle: 'Сменить язык',
  appearance: 'Оформление',
  themeLabel: 'Тема',
  themeLightShort: 'Светлая',
  themeDarkShort: 'Тёмная',
  languageLabel: 'Язык',
  streamLabel: 'Поток',
  decisions: 'Решения',
  surface: {
    stream: { title: 'Поток', description: 'Шаги мета-оркестратора: кто что делает' },
    hitl: { title: 'Нужно решение', description: 'Критичные правки ждут человека' },
    run: { title: 'Запуск', description: 'Цель для мета-оркестратора' },
    preview: { title: 'Живое превью', description: 'Сайт с подсветкой изменений' },
    soon: 'Скоро здесь',
  },
  tabs: { steps: 'Шаги', events: 'События' },
  stepsEmpty: 'Оркестратор не запущен',
  eventsEmpty: 'Событий пока нет',
  transport: {
    play: 'Продолжить',
    pause: 'Пауза',
    pausing: 'Пауза…',
    stop: 'Стоп',
    stopNote: 'Остановится после шага',
    power: 'Отключить',
    powerTitle: 'Отключить режим?',
    confirmDisable: 'Отключить',
    cancel: 'Отмена',
    disableHint: 'Вернуть: Настройки → Режим разработчика',
  },
  agentsStatus: {
    running: (count) => `В работе: ${count}`,
    waiting: 'Ждут решения',
    idle: 'Простаивают',
    failed: (count) => `Ошибка: ${count}`,
  },
  openSheet: 'Открыть лист',
  status: {
    db: 'База данных',
    dbSupabase: 'Supabase',
    dbFile: 'Файл',
    synced: 'синхронизирована',
    unsynced: 'не синхронизирована',
    outdated: 'отстаёт от кода',
    unknown: 'проверка недоступна',
    migrationsPending: (count) => `Миграции: ${count}`,
    paid: (current, target) => `Платные: ${current}/${target}`,
    health: (score) => `Пульс: ${score}`,
  },
  paused: 'Пауза',
  criticalAlert: 'Критичное предложение',
  pendingCount: (count) => `${count} ждут решения`,
  island: {
    mrr: (value) => `MRR: ${value}`,
  },
  shortcut: 'Cmd+K',
  demoBadge: 'Демо',
  liveBadge: 'Live',
  header: {
    statusLabel: 'Статус',
    statusIdle: 'Ожидание',
    step: (current, total) => `Шаг ${current} из ${total}`,
    agents: (count) => `Агентов в работе: ${count}`,
    connection: {
      idle: 'Не подключено',
      connecting: 'Подключаемся',
      live: 'В эфире',
      polling: 'Опрос',
      offline: 'Недоступно',
    },
  },
  stream: {
    heading: 'Поток',
    subtitle: 'Что агенты делают прямо сейчас.',
    empty: 'Пока тихо. Откройте лист, чтобы подключиться к потоку.',
    demoNote: 'Демонстрационные события: реальная сессия оркестратора не запущена.',
    clear: 'Очистить',
  },
  hitl: {
    heading: 'Нужно решение',
    subtitle: 'Критичные правки не применяются без человека.',
    empty: 'Предложений на рассмотрении нет.',
    severity: {
      low: 'Обычная',
      critical: 'Критичная',
    },
    target: 'Где',
    rationale: 'Почему',
    before: 'Было',
    after: 'Станет',
    locate: 'Показать',
    showDiff: 'Показать дифф',
    hideDiff: 'Скрыть дифф',
    approve: 'Одобрить',
    reject: 'Отклонить',
    pending: 'Сохраняем…',
    approved: 'Одобрено',
    rejected: 'Отклонено',
    stale: 'Предложение изменилось — обновите список.',
  },
  preview: {
    heading: 'Живое превью',
    subtitle: 'Правка видна только здесь: сам сайт не меняется.',
    pathLabel: 'Страница',
    reload: 'Обновить',
    show: 'Превью',
    hide: 'Скрыть',
    loading: 'Загружаем…',
    missing: 'Элемент не найден на этой странице.',
    demoNote: 'Превью, не продакшен.',
  },
  errors: {
    stream: 'Поток прервался. Пробуем переподключиться.',
    decision: 'Не удалось сохранить решение.',
    load: 'Не удалось загрузить предложения.',
    auth: 'Сессия админки истекла. Войдите снова.',
    transport: 'Сервер не подтвердил действие.',
  },
  run: {
    heading: 'Запуск',
    subtitle: 'Цель для мета-оркестратора',
    placeholder: 'Что улучшить?',
    send: 'Запустить',
    compose: 'Промпт',
    cost: '≈2 вызова модели',
    presets: [
      {
        label: 'Первый экран',
        goal: 'Проверь первый экран главной: заголовок, подзаголовок и CTA',
      },
      {
        label: 'Текст оффера',
        goal: 'Проверь текст оффера на странице цен на противоречия и воду',
      },
      {
        label: 'Короче заголовки',
        goal: 'Предложи более короткие и конкретные заголовки',
      },
    ],
    planning: 'Планирую…',
    planReady: (steps) => `План готов: ${steps} шагов`,
    goalTooShort: 'Опишите цель хотя бы тремя символами',
    failed: 'Оркестратор не ответил. Повторите запуск.',
    decisionFailed: 'Решение по плану не сохранилось.',
  },
};

const EN: DevModeMessages = {
  trigger: 'Dev Mode',
  title: 'Developer Mode',
  subtitle: 'Live meta-orchestrator: stream, HITL and a site preview.',
  close: 'Close',
  minimize: 'Minimize',
  height: 'Height',
  expand: 'Expand',
  pause: 'Pause',
  resume: 'Resume',
  themeDark: 'Dark theme',
  themeLight: 'Light theme',
  languageToggle: 'Switch language',
  appearance: 'Appearance',
  themeLabel: 'Theme',
  themeLightShort: 'Light',
  themeDarkShort: 'Dark',
  languageLabel: 'Language',
  streamLabel: 'Stream',
  decisions: 'Decisions',
  surface: {
    stream: { title: 'Stream', description: 'Meta-orchestrator steps: who does what' },
    hitl: { title: 'Needs a decision', description: 'Critical edits wait for a human' },
    run: { title: 'Launch', description: 'Goal for the meta-orchestrator' },
    preview: { title: 'Live preview', description: 'The site with change highlights' },
    soon: 'Coming here soon',
  },
  tabs: { steps: 'Steps', events: 'Events' },
  stepsEmpty: 'The orchestrator is not running',
  eventsEmpty: 'No events yet',
  transport: {
    play: 'Resume',
    pause: 'Pause',
    pausing: 'Pausing',
    stop: 'Stop',
    stopNote: 'Stops after the step',
    power: 'Turn off',
    powerTitle: 'Turn off Dev Mode?',
    confirmDisable: 'Turn off',
    cancel: 'Cancel',
    disableHint: 'Restore: Settings → Developer Mode',
  },
  agentsStatus: {
    running: (count) => `Running: ${count}`,
    waiting: 'Waiting for decision',
    idle: 'Idle',
    failed: (count) => `Failed: ${count}`,
  },
  openSheet: 'Open sheet',
  status: {
    db: 'Database',
    dbSupabase: 'Supabase',
    dbFile: 'File',
    synced: 'synced',
    unsynced: 'not synced',
    outdated: 'behind code',
    unknown: 'check unavailable',
    migrationsPending: (count) => `Migrations: ${count}`,
    paid: (current, target) => `Paid: ${current}/${target}`,
    health: (score) => `Health: ${score}`,
  },
  paused: 'Paused',
  criticalAlert: 'Critical proposal',
  pendingCount: (count) => `${count} awaiting decision`,
  island: {
    mrr: (value) => `MRR: ${value}`,
  },
  shortcut: 'Cmd+K',
  demoBadge: 'Demo',
  liveBadge: 'Live',
  header: {
    statusLabel: 'Status',
    statusIdle: 'Idle',
    step: (current, total) => `Step ${current} of ${total}`,
    agents: (count) => `Agents running: ${count}`,
    connection: {
      idle: 'Not connected',
      connecting: 'Connecting',
      live: 'Live',
      polling: 'Polling',
      offline: 'Offline',
    },
  },
  stream: {
    heading: 'Stream',
    subtitle: 'What the agents are doing right now.',
    empty: 'Quiet so far. Open the sheet to attach to the stream.',
    demoNote: 'Demo events: no live orchestrator session is running.',
    clear: 'Clear',
  },
  hitl: {
    heading: 'Needs a decision',
    subtitle: 'Critical edits never apply without a human.',
    empty: 'No proposals waiting for review.',
    severity: {
      low: 'Routine',
      critical: 'Critical',
    },
    target: 'Where',
    rationale: 'Why',
    before: 'Before',
    after: 'After',
    locate: 'Locate',
    showDiff: 'Show diff',
    hideDiff: 'Hide diff',
    approve: 'Approve',
    reject: 'Reject',
    pending: 'Saving…',
    approved: 'Approved',
    rejected: 'Rejected',
    stale: 'The proposal changed — reload the list.',
  },
  preview: {
    heading: 'Live preview',
    subtitle: 'The edit is visible only here: the site itself does not change.',
    pathLabel: 'Page',
    reload: 'Reload',
    show: 'Preview',
    hide: 'Hide',
    loading: 'Loading…',
    missing: 'Element not found on this page.',
    demoNote: 'Preview, not production.',
  },
  errors: {
    stream: 'The stream dropped. Reconnecting.',
    decision: 'Could not save the decision.',
    load: 'Could not load proposals.',
    auth: 'The admin session expired. Sign in again.',
    transport: 'The server did not confirm the action.',
  },
  run: {
    heading: 'Launch',
    subtitle: 'Goal for the meta-orchestrator',
    placeholder: 'What to improve?',
    send: 'Launch',
    compose: 'Prompt',
    cost: '≈2 model calls',
    presets: [
      {
        label: 'Hero screen',
        goal: 'Review the landing hero: headline, subhead and CTA',
      },
      {
        label: 'Offer copy',
        goal: 'Review the pricing page copy for contradictions and filler',
      },
      {
        label: 'Shorter headings',
        goal: 'Suggest shorter, more specific headings',
      },
    ],
    planning: 'Planning…',
    planReady: (steps) => `Plan ready: ${steps} steps`,
    goalTooShort: 'Describe the goal in at least three characters',
    failed: 'The orchestrator did not answer. Try again.',
    decisionFailed: 'The plan decision was not saved.',
  },
};

export const DEV_MODE_RU: DevModeMessages = RU;
export const DEV_MODE_EN: DevModeMessages = EN;
