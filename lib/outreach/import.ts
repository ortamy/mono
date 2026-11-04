import {
  DEFAULT_CATEGORY,
  DEFAULT_CITY,
  prospectInputSchema,
  type ProspectInput,
} from './types';

/**
 * Разбор файла проспектов для импорта: CSV/TSV и JSON.
 *
 * Модуль изоморфный: только чистые функции и zod, без `fs`, сети и Supabase.
 * Его используют админский роут (`POST /api/admin/outreach/import`) и CLI
 * (`npm run outreach:import`), поэтому правила заголовков и нормализация языка
 * живут в одном месте, а не расходятся между двумя парсерами.
 *
 * Почему свой парсер, а не `papaparse`: импорт нужен один — файл до пары
 * мегабайт с кавычками и переводами строк. Пакет ради этого тянет зависимость,
 * lock-файл и ещё один слой между данными и zod. Здесь ~150 строк состояния:
 * кавычки, `""`, переводы строк внутри поля и определение разделителя.
 *
 * Чего парсер НЕ делает:
 *   • не пишет в базу и не считает `dedupe_key` — это делает стор проспектов,
 *     иначе ключ дедупликации разошёлся бы с `lib/outreach/prospects.ts`;
 *   • не доверяет заголовку: колонки без известного имени игнорируются, а не
 *     превращаются в поля проспекта (в файле может быть `id`, `created_at`,
 *     `status` — их импорт перезаписывать не должен);
 *   • не бросает исключение на одну плохую строку: ошибки собираются с номером
 *     строки, валидные строки импортируются.
 */

export const IMPORT_FORMATS = ['csv', 'tsv', 'json'] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

export interface ImportRowError {
  /** Номер строки для CSV/TSV (физический) или записи для JSON (1-based). */
  line: number;
  message: string;
}

export interface ParsedProspectImport {
  format: ImportFormat;
  /** Разделитель CSV/TSV; null для JSON. */
  delimiter: string | null;
  /** Валидные и нормализованные по zod строки — готовы к `upsertProspects`. */
  inputs: ProspectInput[];
  errors: ImportRowError[];
  /** Сколько строк данных было в файле (до обрезки по `maxRows`). */
  totalRows: number;
  /** Файл длиннее лимита строк: импортирована только первая часть. */
  truncated: boolean;
}

export interface ParseProspectImportOptions {
  /** Принудительный формат: нужен CLI, который знает флаг `--format`. */
  format?: ImportFormat;
  /** Кампания из CLI/формы важнее колонки файла. */
  campaign?: string;
  /** Потолок строк за один импорт. */
  maxRows?: number;
}

/**
 * Псевдонимы заголовков. Ключ — нормализованное имя колонки, значение — поле
 * `ProspectInput`. Понимаем английские, русские и camelCase-варианты: файлы
 * приходят из Google Sheets, Excel и выгрузок, где заголовок пишут как удобно.
 *
 * `status`, `id`, `dedupe_key`, `created_at` намеренно отсутствуют: импорт
 * контактов не должен воскрешать `suppressed` или переписывать жизненный цикл.
 * Статус меняется вручную в «Лид-менеджере».
 */
export const HEADER_ALIASES: Record<string, keyof ProspectInput> = {
  company_name: 'companyName',
  company: 'companyName',
  company_title: 'companyName',
  business_name: 'companyName',
  business: 'companyName',
  name: 'companyName',
  clinic: 'companyName',
  clinic_name: 'companyName',
  title: 'companyName',
  название: 'companyName',
  название_компании: 'companyName',
  компания: 'companyName',
  клиника: 'companyName',
  наименование: 'companyName',
  website: 'website',
  web_site: 'website',
  site: 'website',
  url: 'website',
  domain: 'website',
  сайт: 'website',
  вебсайт: 'website',
  ссылка: 'website',
  phone: 'phone',
  tel: 'phone',
  telephone: 'phone',
  phone_number: 'phone',
  телефон: 'phone',
  тел: 'phone',
  email: 'email',
  mail: 'email',
  e_mail: 'email',
  почта: 'email',
  имейл: 'email',
  эл_почта: 'email',
  instagram: 'instagram',
  insta: 'instagram',
  ig: 'instagram',
  инстаграм: 'instagram',
  city: 'city',
  town: 'city',
  город: 'city',
  locale: 'locale',
  lang: 'locale',
  language: 'locale',
  язык: 'locale',
  notes: 'notes',
  note: 'notes',
  comment: 'notes',
  comments: 'notes',
  заметки: 'notes',
  комментарий: 'notes',
  campaign: 'campaign',
  кампания: 'campaign',
  category: 'category',
  niche: 'category',
  категория: 'category',
  ниша: 'category',
};

/** BOM, camelCase → snake_case, пробелы/точки → `_`, мусор — вон. */
export function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s.\-/]+/g, '_')
    .replace(/[^0-9a-z_\u00C0-\u024F\u0400-\u04FF\u10A0-\u10FF]+/g, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

/** Язык первого сообщения. Пустое/неизвестное — русский, как в CLI. */
export function normalizeLocale(raw: string): 'ka' | 'ru' | 'en' {
  const value = raw.trim().toLowerCase();
  if (!value) return 'ru';
  if (value.startsWith('ka') || value.includes('geo') || value.includes('груз')) return 'ka';
  if (value.startsWith('en') || value.includes('eng')) return 'en';
  if (value.startsWith('ru') || value.includes('рус')) return 'ru';
  return 'ru';
}

/**
 * Разделитель по первым строкам: запятая, точка с запятой или таб. Считаем
 * только вне кавычек — иначе заголовок «Clinic, Tbilisi» в CSV с запятыми
 * сделал бы таб разделителем.
 */
export function detectDelimiter(content: string): ',' | ';' | '\t' {
  const sample = content.replace(/^\uFEFF/, '').split(/\r?\n/).slice(0, 5).join('\n');
  const counts: Record<',' | ';' | '\t', number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;

  for (let index = 0; index < sample.length; index += 1) {
    const char = sample[index];
    if (char === '"') {
      if (inQuotes && sample[index + 1] === '"') {
        index += 1;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (char === ',' || char === ';' || char === '\t') counts[char] += 1;
  }

  const ranked = (Object.keys(counts) as Array<',' | ';' | '\t'>).sort(
    (left, right) => counts[right] - counts[left],
  );
  return counts[ranked[0]] > 0 ? ranked[0] : ',';
}

interface DelimitedRecord {
  /** Физическая строка, с которой начинается запись (1-based). */
  line: number;
  cells: string[];
}

interface ParsedDelimited {
  header: string[];
  records: DelimitedRecord[];
}

/**
 * Минимальный RFC4180: кавычки, удвоенные кавычки, переводы строк внутри поля.
 * Нормализуем CRLF до `\n` заранее — тогда номер строки остаётся честным.
 */
export function parseDelimited(content: string, delimiter: string): ParsedDelimited {
  const text = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return { header: [], records: [] };

  const records: DelimitedRecord[] = [];
  let cells: string[] = [];
  let field = '';
  let inQuotes = false;
  let physicalLine = 1;
  let recordLine = 1;

  const flushRecord = () => {
    cells.push(field);
    field = '';
    if (cells.some((cell) => cell.trim().length > 0)) {
      records.push({ line: recordLine, cells });
    }
    cells = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
        continue;
      }
      if (char === '\n') physicalLine += 1;
      field += char;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === delimiter) {
      cells.push(field);
      field = '';
      continue;
    }
    if (char === '\n') {
      flushRecord();
      physicalLine += 1;
      recordLine = physicalLine;
      continue;
    }
    field += char;
  }

  if (inQuotes) {
    throw new Error('Незакрытая кавычка в CSV/TSV: проверьте, что каждое поле с кавычкой закрыто');
  }

  if (field.length > 0 || cells.length > 0) flushRecord();

  const [headerRecord, ...dataRecords] = records;
  if (!headerRecord) return { header: [], records: [] };
  return { header: headerRecord.cells, records: dataRecords };
}

function headerMap(header: string[]): Array<keyof ProspectInput | null> {
  return header.map((cell) => HEADER_ALIASES[normalizeHeader(cell)] ?? null);
}

function isEmptyRow(row: Record<string, string>): boolean {
  return Object.values(row).every((value) => value.trim().length === 0);
}

function buildInput(
  row: Record<string, string>,
  campaign: string | undefined,
): { input?: ProspectInput; error?: string } {
  const candidate: ProspectInput = {
    campaign: campaign ?? row.campaign ?? 'mvp',
    companyName: row.companyName ?? '',
    city: row.city || DEFAULT_CITY,
    category: row.category || DEFAULT_CATEGORY,
    website: row.website || '',
    email: row.email || '',
    phone: row.phone || '',
    instagram: row.instagram || '',
    locale: normalizeLocale(row.locale ?? ''),
    notes: row.notes || '',
  };

  const parsed = prospectInputSchema.safeParse(candidate);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'некорректные данные' };
  }
  return { input: parsed.data };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function jsonRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isPlainObject);
  if (isPlainObject(value)) {
    for (const key of ['prospects', 'leads', 'data', 'rows', 'items']) {
      const nested = value[key];
      if (Array.isArray(nested)) return nested.filter(isPlainObject);
    }
    return [value];
  }
  throw new Error('JSON должен быть массивом проспектов или объектом с полем prospects, leads или data');
}

function mapJsonRow(row: Record<string, unknown>): Record<string, string> {
  const mapped: Record<string, string> = {};
  for (const [key, value] of Object.entries(row)) {
    const field = HEADER_ALIASES[normalizeHeader(key)];
    if (!field) continue;
    if (typeof value === 'string') mapped[field] = value;
    else if (typeof value === 'number') mapped[field] = String(value);
  }
  return mapped;
}

/** Формат по расширению, а для безымянного/неизвестного файла — по содержимому. */
export function detectImportFormat(fileName: string, content: string): ImportFormat {
  const extension = fileName.toLowerCase().split('.').pop() ?? '';
  if (extension === 'json') return 'json';
  if (extension === 'tsv' || extension === 'tab') return 'tsv';
  if (extension === 'csv') return 'csv';

  const trimmed = content.replace(/^\uFEFF/, '').trimStart();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return 'json';
  return 'csv';
}

/**
 * Разобрать файл и вернуть валидные строки плюс ошибки по номерам.
 *
 * Бросает только на неподдерживаемую структуру файла (битый JSON, незакрытая
 * кавычка, пустой файл) — это ошибка всего импорта, а не строки. Строковые
 * ошибки zod возвращаются в `errors`.
 */
export function parseProspectImport(
  fileName: string,
  content: string,
  options: ParseProspectImportOptions = {},
): ParsedProspectImport {
  const maxRows = Math.min(Math.max(Math.trunc(options.maxRows ?? 1000), 1), 5000);
  const format = options.format ?? detectImportFormat(fileName, content);

  if (!content.trim()) throw new Error('Файл пуст');

  const errors: ImportRowError[] = [];
  const inputs: ProspectInput[] = [];

  if (format === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('JSON не читается: проверьте синтаксис файла');
    }

    const rows = jsonRows(parsed);
    if (rows.length === 0) throw new Error('В JSON нет объектов проспектов');

    const limited = rows.slice(0, maxRows);
    for (let index = 0; index < limited.length; index += 1) {
      const line = index + 1;
      const mapped = mapJsonRow(limited[index]);
      if (isEmptyRow(mapped)) continue;
      const result = buildInput(mapped, options.campaign);
      if (result.input) inputs.push(result.input);
      else errors.push({ line, message: result.error ?? 'некорректные данные' });
    }

    return {
      format,
      delimiter: null,
      inputs,
      errors,
      totalRows: rows.length,
      truncated: rows.length > maxRows,
    };
  }

  const delimiter = format === 'tsv' ? '\t' : detectDelimiter(content);
  const parsed = parseDelimited(content, delimiter);
  if (parsed.header.length === 0) throw new Error('В файле нет строки заголовка');
  if (!parsed.header.some((cell) => HEADER_ALIASES[normalizeHeader(cell)] === 'companyName')) {
    throw new Error(
      'Не найден столбец с названием компании. Добавьте заголовок company_name, name, clinic, «Название» или «Компания»',
    );
  }

  const map = headerMap(parsed.header);
  const limited = parsed.records.slice(0, maxRows);

  for (const record of limited) {
    const row: Record<string, string> = {};
    for (let index = 0; index < map.length; index += 1) {
      const field = map[index];
      if (!field) continue;
      row[field] = (record.cells[index] ?? '').trim();
    }
    if (isEmptyRow(row)) continue;

    const result = buildInput(row, options.campaign);
    if (result.input) inputs.push(result.input);
    else errors.push({ line: record.line, message: result.error ?? 'некорректные данные' });
  }

  return {
    format,
    delimiter,
    inputs,
    errors,
    totalRows: parsed.records.length,
    truncated: parsed.records.length > maxRows,
  };
}
