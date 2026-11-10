/**
 * Классификатор ниш по домену — для графика «Спрос по нишам».
 *
 * Зачем отдельный модуль, а не SQL/JOIN:
 *   • в базе нет отрасли. `landing_leads.segment` — размер бизнеса
 *     (090_lead_segmentation.sql:11-14), `marketplace_products.category` — тип
 *     товара витрины. Ниша существует только в тексте домена;
 *   • `aeo_reports` хранит `site_origin` (нормализованный хост, 101:35), но не
 *     отрасль: заполнять её нечем — внешних API (Google Trends, Clearbit) нет;
 *   • правило должно быть проверяемым: домен → ниша — чистая функция от строки,
 *     её видно в тесте и можно пересчитать задним числом.
 *
 * Модуль изоморфный: ни `fs`, ни Supabase, ни `next/server`. Это важно — его
 * импортирует и серверный агрегатор, и (при желании) клиент.
 *
 * Границы честности:
 *   • это ЭВРИСТИКА по хосту. «dentalhouse.ge» → клиника, но
 *     «saas-for-dentists.dev» тоже уйдёт в клиники. Ошибка дешёвая: она
 *     искажает распределение спроса, а не деньги;
 *   • `other` и `unknown` — разные вещи. `other` = домен похож на бизнес, но
 *     ниша не распознана; `unknown` = домена нет/он пустой. Смешивать их нельзя:
 *     «не распознали» — повод доучить словарь, «домена нет» — нет;
 *   • версия словаря (`NICHE_HEURISTIC_VERSION`) фиксируется в ответе API:
 *     через полгода нельзя молча сравнивать распределения, посчитанные разными
 *     правилами.
 */

/**
 * Канон ниш. Порядок в массиве — порядок проверки правил (первое совпадение
 * выигрывает), поэтому он же приоритет: `dental` раньше `medical`, иначе
 * «dentalclinic» уйдёт в общую медицину.
 */
export const NICHE_IDS = [
  'dental',
  'medical',
  'ecommerce',
  'hotel',
  'legal',
  'realestate',
  'education',
  'agency',
  'saas',
  'other',
  'unknown',
] as const;

export type NicheId = (typeof NICHE_IDS)[number];

/** Версия правил. Меняется вместе со словарём, не с миграцией. */
export const NICHE_HEURISTIC_VERSION = 1;

/** Длина хоста-мусора: короче двух символов без точки — не домен. */
const MIN_DOMAIN_LENGTH = 4;

/** Длина TLD, которую считаем правдоподобной (`ge`, `com`, `io`, `online`). */
const MIN_TLD_LENGTH = 2;
const MAX_TLD_LENGTH = 24;

/** Служебные префиксы, которые ничего не говорят о нише. */
const NOISE_TOKENS = new Set(['www', 'm', 'app', 'web', 'site', 'my', 'get', 'go', 'new']);

export interface NicheMatch {
  id: NicheId;
  /** Какой именно маркер сработал — для отладки и тестов. `null` — не сработало. */
  matched: string | null;
}

interface NicheRule {
  id: Exclude<NicheId, 'other' | 'unknown'>;
  /**
   * Точное совпадение с токеном хоста. Для коротких/рискованных маркеров:
   * `med` — да, но `media` — это медиа, а не медицина; `shop` — да, но
   * `workshop` — это мастерская.
   */
  exact?: readonly string[];
  /**
   * Совпадение как подстроки в токене. Только для отчётливых основ из 4+
   * символов: `dentalhouse` содержит `dental`, а `marketing` не должно
   * срабатывать как `market`.
   */
  contains?: readonly string[];
}

/**
 * Словарь. Порядок = приоритет.
 *
 * Правило проектирования: `contains` получает только то, что не встречается
 * внутри постороннего слова. Всё короткое и двусмысленное — в `exact`.
 */
const RULES: readonly NicheRule[] = [
  {
    id: 'dental',
    contains: ['dental', 'dentist', 'stomatolog', 'orthodont', 'stomat', 'зуб'],
    exact: ['dent', 'zub', 'ortodont'],
  },
  {
    id: 'medical',
    contains: ['clinic', 'medical', 'hospital', 'health', 'doctor', 'klinika', 'поликлиник'],
    exact: ['med', 'vet', 'dentclinic'],
  },
  {
    id: 'ecommerce',
    contains: ['ecommerce', 'onlinestore', 'webshop', 'internetmagazin'],
    exact: ['shop', 'store', 'cart', 'buy', 'market', 'marketplace', 'boutique', 'ecom'],
  },
  {
    id: 'hotel',
    contains: ['hotel', 'hostel', 'resort', 'booking', 'apart', 'villa', 'guesthouse', 'отель'],
    exact: ['bnb', 'stay', 'inn', 'otel'],
  },
  {
    id: 'legal',
    contains: ['legal', 'advocat', 'jurid', 'notary', 'юрист'],
    exact: ['law', 'jur', 'pravo'],
  },
  {
    id: 'realestate',
    contains: ['realty', 'realestate', 'estate', 'property', 'недвижим'],
    exact: ['rent', 'flat', 'dom', 'housing'],
  },
  {
    id: 'education',
    contains: ['academy', 'university', 'education', 'school', 'tutor', 'обучен'],
    exact: ['edu', 'course', 'learn', 'study', 'kurs'],
  },
  {
    id: 'agency',
    contains: ['agency', 'studio', 'marketing', 'branding', 'design', 'агентств'],
    exact: ['seo', 'pr', 'ads'],
  },
  {
    id: 'saas',
    contains: ['saas', 'software', 'platform', 'сервис'],
    exact: ['app', 'api', 'cloud', 'tech', 'ai', 'crm', 'erp'],
  },
];

/** Порядок важен: сначала ниши с отчётливыми маркерами, потом общие. */
const RULE_BY_ID = new Map<NicheId, NicheRule>(RULES.map((rule) => [rule.id, rule]));

/**
 * Привести произвольную строку к хосту без схемы, порта, пути и `www`.
 *
 * Принимает и `https://www.Clinic.GE/ru`, и `clinic.ge`, и уже очищенный
 * `site_origin` из `aeo_reports`. Возвращает `''`, если домена нет: так
 * `classifyDomain` честно отдаёт `unknown`, а не «other».
 */
export function normalizeDomain(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';

  let host = value.trim().toLowerCase();
  if (!host) return '';

  // Путь, query, hash — отрезаем до разбора схемы, чтобы не ждать URL.
  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  const stop = host.search(/[/?#]/);
  if (stop >= 0) host = host.slice(0, stop);
  // Учётные данные в URL (`user:pass@host`) — не часть хоста.
  const at = host.lastIndexOf('@');
  if (at >= 0) host = host.slice(at + 1);
  host = host.replace(/:\d+$/, '');
  host = host.replace(/^www\./, '');
  host = host.replace(/\.+$/, '');

  if (host.length < MIN_DOMAIN_LENGTH) return '';
  if (!/^[a-z0-9.-]+$/.test(host)) return '';

  const labels = host.split('.').filter(Boolean);
  if (labels.length < 2) return '';

  const tld = labels[labels.length - 1];
  if (tld.length < MIN_TLD_LENGTH || tld.length > MAX_TLD_LENGTH) return '';
  // TLD — только буквы: иначе это не домен, а обрывок IP или мусор.
  if (!/^[a-z]+$/.test(tld)) return '';

  return host;
}

/**
 * Токены хоста: `dental-house.ge` → `['dental','house','ge']`.
 *
 * TLD оставляем в списке, но `NOISE_TOKENS` и точные правила его игнорируют:
 * `.shop` как зона — тоже сигнал e-commerce, а `www`/`app` — шум.
 */
function tokensOf(domain: string): string[] {
  return domain
    .split(/[.\-_]+/)
    .filter((token) => token.length > 0);
}

function matchRule(rule: NicheRule, tokens: readonly string[]): string | null {
  for (const token of tokens) {
    if (NOISE_TOKENS.has(token)) continue;
    if (rule.exact?.includes(token)) return token;
  }
  for (const token of tokens) {
    if (NOISE_TOKENS.has(token)) continue;
    const haystack = token;
    for (const needle of rule.contains ?? []) {
      // Основу короче 4 символов в `contains` не пускаем: она слишком легко
      // встречается внутри постороннего слова.
      if (needle.length < 4) continue;
      if (haystack.includes(needle)) return needle;
    }
  }
  return null;
}

/**
 * Домен → ниша.
 *
 * `unknown` — домена нет или он не похож на домен. `other` — домен валиден, но
 * ни один словарь не сработал. Разделение осознанное: см. шапку модуля.
 */
export function classifyDomain(value: string | null | undefined): NicheMatch {
  const domain = normalizeDomain(value);
  if (!domain) return { id: 'unknown', matched: null };

  const tokens = tokensOf(domain);

  for (const rule of RULES) {
    const matched = matchRule(rule, tokens);
    if (matched) return { id: rule.id, matched };
  }

  return { id: 'other', matched: null };
}

/** Есть ли правило под этот id (нужно тестам и будущему доучиванию словаря). */
export function isNicheId(value: unknown): value is NicheId {
  return typeof value === 'string' && (NICHE_IDS as readonly string[]).includes(value);
}

/**
 * Короткий id для DTO: `classifyDomain` возвращает и маркер, но в ответе API
 * маркер не нужен — он раздувает payload и раскрывает внутреннюю кухню.
 */
export function nicheOf(value: string | null | undefined): NicheId {
  return classifyDomain(value).id;
}

/** Отладочный доступ к правилам: используется тестом и будущим словарём. */
export function nicheRuleOf(id: NicheId): NicheRule | null {
  return RULE_BY_ID.get(id) ?? null;
}
