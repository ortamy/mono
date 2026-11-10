/**
 * Тексты кабинетного запуска AX-дизайнера.
 *
 * Отдельный модуль, а не расширение `components/marketplace/copy.ts`: тот файл
 * описывает витрину и «Мои агенты», а запуск и пакет — новый слой кабинета.
 * Держать их вместе значило бы лишний merge-конфликт с параллельной работой
 * над витриной и тащить в словарь витрины тексты модалок.
 *
 * Язык — `'ru' | 'en'`, как у `MarketplaceLang`: кабинет и витрина обязаны
 * переключаться одним и тем же переключателем языка.
 */

export type AxCopyLang = 'ru' | 'en';

export interface AxRunCopy {
  run: string;
  package: string;
  runTitle: string;
  runLead: string;
  modeLabel: string;
  modes: Record<'contract' | 'acceptance', { label: string; hint: string }>;
  modeLocked: string;
  taskLabel: string;
  taskPlaceholder: string;
  taskHint: string;
  submit: string;
  cancel: string;
  close: string;
  progressTitle: string;
  progressStages: string[];
  progressHint: string;
  failed: string;
  gateUpgrade: string;
  success: string;
  /** Заголовок блока с текстом отчёта после успешного прогона. */
  reportLabel: string;
  artifactsReady: (count: number) => string;
  artifactsDropped: (count: number) => string;
  artifactsNone: string;
  openPackage: string;
  packageTitle: string;
  packageLead: string;
  packageLoading: string;
  packageEmpty: string;
  packageError: string;
  packageVersion: (version: number) => string;
  packageLocked: string;
  packageUpgrade: string;
  packageDownload: string;
  packageCopied: string;
  packageCopy: string;
  packageKind: Record<'jsonld' | 'llms_txt' | 'capability_manifest', string>;
  packageKindHint: Record<'jsonld' | 'llms_txt' | 'capability_manifest', string>;
  packageStatus: Record<'draft' | 'approved' | 'published' | 'rejected', string>;
  upgradeHint: string;
}

const RU: AxRunCopy = {
  run: 'Запустить',
  package: 'Пакет',
  runTitle: 'Запуск агента',
  runLead:
    'Агент прочитает ваш сайт и вернёт контракт: карту действий, состояния, ошибки и черновики файлов. Публикация — только после одобрения.',
  modeLabel: 'Режим',
  modes: {
    contract: {
      label: 'Контракт',
      hint: 'Разметка и действия до правок дизайна.',
    },
    acceptance: {
      label: 'Приёмка',
      hint: 'Проверить, выполняет ли агент задачу на сайте.',
    },
  },
  modeLocked: 'Доступно на тарифе Mindful',
  taskLabel: 'Задача агента',
  taskPlaceholder: 'Например: записаться на чистку в четверг и получить подтверждение',
  taskHint: 'Обязательна для приёмки: без задачи проверять нечего.',
  submit: 'Запустить агента',
  cancel: 'Отмена',
  close: 'Закрыть',
  progressTitle: 'Агент работает',
  progressStages: ['Читаем сайт', 'Разбираем семантику', 'Собираем контракт', 'Готовим файлы'],
  progressHint:
    'Запуск занимает до двух минут. Окно можно закрыть — результат появится в «Пакете», а отчёт сохранится в истории.',
  failed: 'Запуск не удался',
  gateUpgrade: 'Повысить тариф',
  success: 'Готово',
  reportLabel: 'Отчёт',
  artifactsReady: (count) => `Файлов в пакете: ${count}`,
  artifactsDropped: (count) => `Недоступно на тарифе: ${count}`,
  artifactsNone: 'Тариф не включает файлы.',
  openPackage: 'Открыть пакет',
  packageTitle: 'Пакет агента',
  packageLead: 'Черновики файлов для сайта: JSON-LD, llms.txt и манифест возможностей.',
  packageLoading: 'Читаем пакет…',
  packageEmpty: 'Пакет пока пуст. Запустите агента, и файлы появятся здесь.',
  packageError: 'Не удалось прочитать пакет. Попробуйте ещё раз.',
  packageVersion: (version) => `версия ${version}`,
  packageLocked: 'Заблокировано тарифом',
  packageUpgrade: 'Апгрейд',
  packageDownload: 'Скачать',
  packageCopied: 'Скопировано',
  packageCopy: 'Копировать',
  packageKind: {
    jsonld: 'JSON-LD',
    llms_txt: 'llms.txt',
    capability_manifest: 'Манифест',
  },
  packageKindHint: {
    jsonld: 'Разметка Schema.org для поиска и AI.',
    llms_txt: 'Карта сайта для языковых моделей.',
    capability_manifest: 'Действия и состояния системы для агентов.',
  },
  packageStatus: {
    draft: 'Черновик',
    approved: 'Одобрен',
    published: 'Опубликован',
    rejected: 'Отклонён',
  },
  upgradeHint: 'Откройте витрину и выберите тариф Mindful или Super Smart.',
};

const EN: AxRunCopy = {
  run: 'Launch',
  package: 'Package',
  runTitle: 'Launch agent',
  runLead:
    'The agent reads your site and returns a contract: an action map, states, errors and file drafts. Publishing happens only after approval.',
  modeLabel: 'Mode',
  modes: {
    contract: {
      label: 'Contract',
      hint: 'Markup and actions before design changes.',
    },
    acceptance: {
      label: 'Acceptance',
      hint: 'Check whether an agent completes a task on the site.',
    },
  },
  modeLocked: 'Available on the Mindful plan',
  taskLabel: 'Agent task',
  taskPlaceholder: 'For example: book a cleaning on Thursday and get a confirmation',
  taskHint: 'Required for acceptance: there is nothing to verify without a task.',
  submit: 'Launch agent',
  cancel: 'Cancel',
  close: 'Close',
  progressTitle: 'Agent is working',
  progressStages: ['Reading the site', 'Parsing semantics', 'Building the contract', 'Preparing files'],
  progressHint:
    'A run takes up to two minutes. You may close this window — the result appears in “Package” and the report stays in history.',
  failed: 'The run failed',
  gateUpgrade: 'Upgrade plan',
  success: 'Done',
  reportLabel: 'Report',
  artifactsReady: (count) => `Files in the package: ${count}`,
  artifactsDropped: (count) => `Not included in the plan: ${count}`,
  artifactsNone: 'Your plan does not include files.',
  openPackage: 'Open package',
  packageTitle: 'Agent package',
  packageLead: 'File drafts for your site: JSON-LD, llms.txt and the capability manifest.',
  packageLoading: 'Reading the package…',
  packageEmpty: 'The package is empty. Launch the agent and the files will appear here.',
  packageError: 'Could not read the package. Please try again.',
  packageVersion: (version) => `version ${version}`,
  packageLocked: 'Locked by plan',
  packageUpgrade: 'Upgrade',
  packageDownload: 'Download',
  packageCopied: 'Copied',
  packageCopy: 'Copy',
  packageKind: {
    jsonld: 'JSON-LD',
    llms_txt: 'llms.txt',
    capability_manifest: 'Manifest',
  },
  packageKindHint: {
    jsonld: 'Schema.org markup for search and AI.',
    llms_txt: 'A site map for language models.',
    capability_manifest: 'System actions and states for agents.',
  },
  packageStatus: {
    draft: 'Draft',
    approved: 'Approved',
    published: 'Published',
    rejected: 'Rejected',
  },
  upgradeHint: 'Open the marketplace and choose the Mindful or Super Smart plan.',
};

export function axCopy(lang: AxCopyLang): AxRunCopy {
  return lang === 'en' ? EN : RU;
}
