/**
 * Тексты вкладки «Датасеты» (миграция 129).
 *
 * Вынесены отдельным модулем, как `lib/admin-i18n-ops.ts`: основной словарь уже
 * 7 000 строк, и продуктовая панель не должна раздувать его ещё на сотню.
 * Оба языка обязательны — это тип, а не пожелание.
 */

import type { AdminDatasetStatus } from '@/lib/datasets/admin-types';

export interface AdminDatasetsMessages {
  heading: string;
  subtitle: string;
  create: string;
  createTitle: string;
  createDescription: string;
  nicheLabel: string;
  nichePlaceholder: string;
  slugLabel: string;
  urlsLabel: string;
  urlsPlaceholder: string;
  urlsHint: string;
  upload: string;
  inputSummary: (urls: number, skipped: number, warnings: number) => string;
  noUrls: string;
  tooMany: string;
  b2aLabel: string;
  b2aHint: string;
  concurrencyLabel: string;
  start: string;
  starting: string;
  cancel: string;
  empty: string;
  emptyHint: string;
  loading: string;
  error: string;
  retry: string;
  open: string;
  downloadCsv: string;
  downloadJson: string;
  statuses: Record<AdminDatasetStatus, string>;
  canceled: string;
  canceledHint: string;
  actions: string;
  rename: string;
  renameTitle: string;
  renameHint: string;
  save: string;
  saving: string;
  delete: string;
  deleteTitle: string;
  deleteHint: string;
  deleteConfirm: string;
  cancelRun: string;
  cancelTitle: string;
  cancelHint: string;
  cancelConfirm: string;
  retryErrors: string;
  retryTitle: string;
  retryHint: string;
  retried: string;
  actionFailed: string;
  progress: (done: number, total: number) => string;
  readableLabel: string;
  errorsLabel: string;
  jsLabel: string;
  averageLabel: string;
  medianLabel: string;
  bandsLabel: string;
  missingLlms: string;
  missingJsonLd: string;
  b2aReady: string;
  tabTable: string;
  tabIndex: string;
  tabMethod: string;
  filterAll: string;
  filterErrors: string;
  filterNotMeasured: string;
  search: string;
  colUrl: string;
  colCompany: string;
  colScore: string;
  colLlms: string;
  colJsonLd: string;
  colB2a: string;
  colStatus: string;
  noSites: string;
  selectHint: string;
  checksTitle: string;
  evidenceLabel: string;
  companySource: string;
  methodTitle: string;
  methodBody: string;
  methodSample: (readable: number, total: number) => string;
  methodThreshold: (threshold: number) => string;
  methodCap: string;
  methodVersions: (aeo: string, b2a: string, dataset: string) => string;
  lowSample: string;
  capped: (count: number) => string;
  createFailed: string;
  activeExists: string;
  notReady: string;
  back: string;
  exportHint: string;
  resultTitle: string;
}

export const ADMIN_DATASETS_RU: AdminDatasetsMessages = {
  heading: 'Датасеты',
  subtitle:
    'Микро-датасеты «AEO Readiness Index for <ниша>»: список конкурентов, детерминированный скан и выгрузка CSV/JSON для B2B-клиента.',
  create: 'Новый датасет',
  createTitle: 'Новый микро-датасет',
  createDescription:
    'Вставьте 10–30 сайтов одной ниши. Один прогон — один индекс; строки с ошибками не ломают остальные.',
  nicheLabel: 'Ниша',
  nichePlaceholder: 'Стоматологии Тбилиси',
  slugLabel: 'Имя файла',
  urlsLabel: 'Список URL',
  urlsPlaceholder: 'clinic.ge\ndentalhouse.ge\n…',
  urlsHint:
    'По одному URL в строке. Домен можно без https:// — путь и query игнорируются, #-строки пропускаются.',
  upload: 'Загрузить .txt',
  inputSummary: (urls, skipped, warnings) =>
    `${urls} URL · пропущено ${skipped} · предупреждений ${warnings}`,
  noUrls: 'В списке нет ни одного URL',
  tooMany: 'В MVP — не больше 500 сайтов на датасет',
  b2aLabel: 'Проверять B2A-слой',
  b2aHint: 'OpenAPI, цена и x402. Выключите для скорости: колонка B2A Ready станет n/a.',
  concurrencyLabel: 'Параллельно сайтов',
  start: 'Собрать датасет',
  starting: 'Ставим в очередь…',
  cancel: 'Отмена',
  empty: 'Датасетов пока нет',
  emptyHint: 'Соберите первый индекс по нише — CSV и JSON появятся здесь.',
  loading: 'Загружаем датасеты…',
  error: 'Не удалось загрузить датасеты',
  retry: 'Повторить',
  open: 'Открыть',
  downloadCsv: 'CSV',
  downloadJson: 'JSON',
  statuses: {
    pending: 'В очереди',
    running: 'Собирается',
    completed: 'Готов',
    failed: 'Ошибка',
  },
  canceled: 'Отменён',
  canceledHint: 'Прогон отменён. Уже собранные строки сохранены, повтор ошибок доступен.',
  actions: 'Действия',
  rename: 'Переименовать',
  renameTitle: 'Переименовать датасет',
  renameHint: 'Меняется только название ниши и заголовок индекса. Имя файла остаётся прежним.',
  save: 'Сохранить',
  saving: 'Сохраняем…',
  delete: 'Удалить',
  deleteTitle: 'Удалить датасет?',
  deleteHint: 'Датасет и все строки сайтов будут удалены безвозвратно. Активный прогон сначала отмените.',
  deleteConfirm: 'Удалить навсегда',
  cancelRun: 'Отменить прогон',
  cancelTitle: 'Отменить прогон?',
  cancelHint: 'Сканирование остановится после текущего сайта. Уже собранные строки останутся.',
  cancelConfirm: 'Остановить',
  retryErrors: 'Повторить ошибки',
  retryTitle: 'Повторить только ошибки?',
  retryHint: 'Создастся новый датасет из строк Error. Текущий останется в истории.',
  retried: 'Повтор создан',
  actionFailed: 'Не удалось выполнить действие',
  progress: (done, total) => `${done} из ${total}`,
  readableLabel: 'читаемых',
  errorsLabel: 'ошибок',
  jsLabel: 'JS-каркасов',
  averageLabel: 'средний',
  medianLabel: 'медиана',
  bandsLabel: 'полосы',
  missingLlms: 'нет llms.txt',
  missingJsonLd: 'нет JSON-LD',
  b2aReady: 'B2A Ready',
  tabTable: 'Таблица',
  tabIndex: 'Индекс',
  tabMethod: 'Методика',
  filterAll: 'Все',
  filterErrors: 'Ошибки',
  filterNotMeasured: 'n/a',
  search: 'Поиск по URL или компании',
  colUrl: 'URL',
  colCompany: 'Company Name',
  colScore: 'Total Score',
  colLlms: 'Missing llms.txt',
  colJsonLd: 'Missing JSON-LD',
  colB2a: 'B2A Ready',
  colStatus: 'Status',
  noSites: 'В датасете нет сайтов',
  selectHint: 'Строка сайта: 24 проверки, B2A и причина n/a',
  checksTitle: '24 проверки',
  evidenceLabel: 'Причина',
  companySource: 'Источник имени',
  methodTitle: 'Как читать индекс',
  methodBody:
    'Балл считает код по рубрике aeo-readiness-v1: одинаковый снимок даёт одинаковый результат. Error — сайт не ответил или ответил ошибкой; n/a — ответил, но балла нет (JS-каркас, пустая главная, B2A не измеряли). Средние считаются только по читаемым сайтам, иначе недоступность занижала бы нишу.',
  methodSample: (readable, total) => `Выборка: ${readable} читаемых из ${total}.`,
  methodThreshold: (threshold) =>
    `B2A Ready = Yes при score ≥ ${threshold} (полосы stable/strong).`,
  methodCap:
    'Cap 49: noindex или блокировка всех AI-краулеров ограничивают балл — в отчёте это надо раскрыть.',
  methodVersions: (aeo, b2a, dataset) =>
    `Версии: ${aeo} · ${b2a} · ${dataset}. Дата и inputHash фиксируют, когда и по какому списку снят индекс.`,
  lowSample: 'Читаемых сайтов меньше 10: выборка мала для публикации индекса.',
  capped: (count) => `Ограничены cap-ом: ${count}.`,
  createFailed: 'Не удалось запустить датасет',
  activeExists: 'Уже идёт сборка другого датасета. Дождитесь её завершения.',
  notReady: 'Датасет ещё собирается',
  back: 'К датасетам',
  exportHint: 'Экспорт собирается из сохранённых строк теми же функциями, что и CLI.',
  resultTitle: 'AEO Readiness Index',
};

export const ADMIN_DATASETS_EN: AdminDatasetsMessages = {
  heading: 'Datasets',
  subtitle:
    'Micro-datasets “AEO Readiness Index for <niche>”: a competitor list, a deterministic scan and CSV/JSON export for a B2B client.',
  create: 'New dataset',
  createTitle: 'New micro-dataset',
  createDescription:
    'Paste 10–30 sites from one niche. One run — one index; rows with errors do not break the rest.',
  nicheLabel: 'Niche',
  nichePlaceholder: 'Dental clinics in Tbilisi',
  slugLabel: 'File name',
  urlsLabel: 'URL list',
  urlsPlaceholder: 'clinic.com\ndentalhouse.com\n…',
  urlsHint:
    'One URL per line. A domain without https:// is fine; paths and query are ignored, # lines are skipped.',
  upload: 'Upload .txt',
  inputSummary: (urls, skipped, warnings) =>
    `${urls} URLs · skipped ${skipped} · warnings ${warnings}`,
  noUrls: 'The list has no URLs',
  tooMany: 'MVP limit is 500 sites per dataset',
  b2aLabel: 'Check the B2A layer',
  b2aHint: 'OpenAPI, price and x402. Turn it off for speed: B2A Ready becomes n/a.',
  concurrencyLabel: 'Sites in parallel',
  start: 'Build dataset',
  starting: 'Queuing…',
  cancel: 'Cancel',
  empty: 'No datasets yet',
  emptyHint: 'Build the first niche index — CSV and JSON will appear here.',
  loading: 'Loading datasets…',
  error: 'Could not load datasets',
  retry: 'Retry',
  open: 'Open',
  downloadCsv: 'CSV',
  downloadJson: 'JSON',
  statuses: {
    pending: 'Queued',
    running: 'Building',
    completed: 'Ready',
    failed: 'Failed',
  },
  canceled: 'Canceled',
  canceledHint: 'The run was canceled. Collected rows are kept and retrying errors is available.',
  actions: 'Actions',
  rename: 'Rename',
  renameTitle: 'Rename dataset',
  renameHint: 'Only the niche title and the index heading change. The file name stays the same.',
  save: 'Save',
  saving: 'Saving…',
  delete: 'Delete',
  deleteTitle: 'Delete this dataset?',
  deleteHint: 'The dataset and all site rows will be deleted permanently. Cancel an active run first.',
  deleteConfirm: 'Delete permanently',
  cancelRun: 'Cancel run',
  cancelTitle: 'Cancel the run?',
  cancelHint: 'Scanning stops after the current site. Already collected rows are kept.',
  cancelConfirm: 'Stop',
  retryErrors: 'Retry errors',
  retryTitle: 'Retry only the errors?',
  retryHint: 'A new dataset is created from Error rows. The current one stays in history.',
  retried: 'Retry created',
  actionFailed: 'The action failed',
  progress: (done, total) => `${done} of ${total}`,
  readableLabel: 'readable',
  errorsLabel: 'errors',
  jsLabel: 'JS shells',
  averageLabel: 'average',
  medianLabel: 'median',
  bandsLabel: 'bands',
  missingLlms: 'missing llms.txt',
  missingJsonLd: 'missing JSON-LD',
  b2aReady: 'B2A Ready',
  tabTable: 'Table',
  tabIndex: 'Index',
  tabMethod: 'Method',
  filterAll: 'All',
  filterErrors: 'Errors',
  filterNotMeasured: 'n/a',
  search: 'Search URL or company',
  colUrl: 'URL',
  colCompany: 'Company Name',
  colScore: 'Total Score',
  colLlms: 'Missing llms.txt',
  colJsonLd: 'Missing JSON-LD',
  colB2a: 'B2A Ready',
  colStatus: 'Status',
  noSites: 'No sites in this dataset',
  selectHint: 'Site row: 24 checks, B2A and the reason for n/a',
  checksTitle: '24 checks',
  evidenceLabel: 'Reason',
  companySource: 'Name source',
  methodTitle: 'How to read the index',
  methodBody:
    'The score is computed by code with the aeo-readiness-v1 rubric: the same snapshot gives the same result. Error means the site did not respond or returned an error; n/a means it responded but has no score (JS shell, empty home page, B2A not measured). Averages use readable sites only, otherwise downtime would understate the niche.',
  methodSample: (readable, total) => `Sample: ${readable} readable of ${total}.`,
  methodThreshold: (threshold) =>
    `B2A Ready = Yes at score ≥ ${threshold} (stable/strong bands).`,
  methodCap:
    'Cap 49: noindex or blocking all AI crawlers limits the score — the report must disclose it.',
  methodVersions: (aeo, b2a, dataset) =>
    `Versions: ${aeo} · ${b2a} · ${dataset}. The date and inputHash record when and over which list the index was taken.`,
  lowSample: 'Fewer than 10 readable sites: the sample is too small to publish an index.',
  capped: (count) => `Limited by cap: ${count}.`,
  createFailed: 'Could not start the dataset',
  activeExists: 'Another dataset is being built. Wait for it to finish.',
  notReady: 'The dataset is still being built',
  back: 'Back to datasets',
  exportHint: 'Export is built from stored rows with the same functions as the CLI.',
  resultTitle: 'AEO Readiness Index',
};
