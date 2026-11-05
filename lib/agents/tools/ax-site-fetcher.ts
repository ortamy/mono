/**
 * «Зрение» AX-дизайнера: детерминированный снимок системы для AI-агента.
 *
 * Роль судит не о красоте, а о том, сможет ли внешний агент найти и выполнить
 * действие. Поэтому снимок отвечает на проверяемые вопросы, а не «как выглядит
 * страница»:
 *   • какие заголовки и разделы есть;
 *   • какие формы существуют, куда отправляются и какие поля требуют;
 *   • подписаны ли контролы (`label for`, `aria-label`) и видны ли они агенту;
 *   • какие кнопки и ссылки-действия есть и куда ведут;
 *   • какие типы JSON-LD уже объявлены и есть ли FAQ/sameAs;
 *   • отвечают ли `llms.txt`, `robots.txt` (и пускает ли он AI-ботов) и
 *     `sitemap.xml`;
 *   • отдаёт ли сервер HTML или страницу рисует JS — во втором случае снимок
 *     честно пуст, а не «сайт без форм».
 *
 * Почему без vision и браузера: снимок должен быть воспроизводимым и дешёвым.
 * Скриншот отвечает «как выглядит», а не «какой у поля `name`». Браузер
 * (Playwright) — отдельная фаза за флагом: 512 МБ рантайма и платный прогон
 * здесь не оправданы.
 *
 * Сеть изолирована: общий SSRF-гард и редиректы — `./external-fetch`. Снимок
 * никогда не бросает; ошибка — это `ok: false` и список того, что проверить
 * вручную.
 */

import { fetchExternalText, safeExternalUrl } from './external-fetch';

/** User-Agent роли: по нему владелец сайта видит, кто пришёл. */
const AX_USER_AGENT = 'mono-ax-designer/1.0 (+https://getmono.site)';

const MAX_HEADINGS = 30;
const MAX_FORMS = 10;
const MAX_FIELDS_PER_FORM = 20;
const MAX_BUTTONS = 30;
const MAX_LINKS = 60;
const MAX_ARIA_LABELS = 20;
const MAX_JSONLD_TYPES = 12;
const MAX_TEXT_FIELD = 200;

/** Наличие и статус вспомогательного файла (llms.txt, robots.txt, sitemap.xml). */
export interface AxResourcePresence {
  ok: boolean;
  status: number;
  chars: number;
  error: string | null;
}

export interface AxFieldFact {
  name: string;
  type: string;
  required: boolean;
  /** Подпись: `label for`, `aria-label` или `placeholder` — в этом порядке. */
  label: string;
  autocomplete: string;
}

export interface AxFormFact {
  action: string;
  method: string;
  fields: AxFieldFact[];
  submitLabel: string;
  /** Подписаны ли все поля хоть чем-то, что видит агент. */
  labelledFields: number;
}

export interface AxButtonFact {
  text: string;
  type: string;
  ariaLabel: string;
}

/** Вид ссылки: действие, навигация, контакт или соцсеть. */
export type AxLinkKind = 'action' | 'nav' | 'contact' | 'social';

export interface AxLinkFact {
  text: string;
  href: string;
  kind: AxLinkKind;
}

export interface AxHeadingFact {
  level: number;
  text: string;
}

export interface AxAriaFacts {
  landmarks: string[];
  ariaLabels: string[];
  /** Сколько контролов имеют доступное имя. */
  labelledControls: number;
  /** Сколько контролов его не имеют — то есть для агента они безымянные. */
  unlabelledControls: number;
}

export interface AxJsonLdFacts {
  blocks: number;
  types: string[];
  hasFaqPage: boolean;
  hasSameAs: boolean;
  invalidBlocks: number;
}

export interface AxSiteFacts {
  /** URL, который запросили (как в брифе). */
  requestedUrl: string;
  /** Origin после редиректов; от него резолвятся относительные ссылки. */
  origin: string;
  fetchedAt: string;
  status: number;
  ok: boolean;
  error: string | null;
  title: string;
  description: string;
  h1: string;
  lang: string;
  canonical: string;
  headings: AxHeadingFact[];
  forms: AxFormFact[];
  buttons: AxButtonFact[];
  links: AxLinkFact[];
  aria: AxAriaFacts;
  jsonLd: AxJsonLdFacts;
  llmsTxt: AxResourcePresence;
  robotsTxt: AxResourcePresence & { sitemapLine: boolean; aiBots: string[] };
  sitemap: AxResourcePresence & { urls: number };
  /** HTML почти пустой, а скриптов много: вероятно, страницу рисует JS. */
  jsRendered: boolean;
  /** Тело ответа упёрлось в потолок — часть разметки не прочитана. */
  truncated: boolean;
}

const EMPTY_PRESENCE: AxResourcePresence = { ok: false, status: 0, chars: 0, error: 'не запрашивался' };

/** Какие AI-краулеры упоминает robots.txt — по ним видно, пускают ли агентов. */
const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'Google-Extended', 'ClaudeBot', 'CCBot'];

/** Роли-ориентиры: по ним агент понимает структуру страницы. */
const LANDMARK_ROLES = [
  'main',
  'nav',
  'header',
  'footer',
  'form',
  'search',
  'banner',
  'contentinfo',
  'complementary',
  'region',
];

/** Ссылки с такими словами в пути считаем действиями, а не навигацией. */
const ACTION_HREF_RE = /(book|booking|appoint|reserv|order|cart|checkout|contact|zapis|bron|quote|lead|signup|sign-up|register)/i;

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function clip(value: string, max = MAX_TEXT_FIELD): string {
  return collapse(value).slice(0, max);
}

function stripTags(value: string): string {
  return collapse(
    value
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;/g, "'"),
  );
}

/** Значение атрибута в уже найденном теге; `''`, если атрибута нет. */
function attr(tag: string, name: string): string {
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(pattern);
  if (!match) return '';
  return clip(match[1] ?? match[2] ?? match[3] ?? '');
}

function hasAttr(tag: string, name: string): boolean {
  // `(?<![\w-])` обязателен: без него `aria-required` считался бы `required`,
  // и поле с `aria-required="false"` попало бы в контракт как обязательное.
  return new RegExp(`(?<![\\w-])${name}(?=[\\s=/>])`, 'i').test(tag);
}

function firstMatch(html: string, pattern: RegExp, max = MAX_TEXT_FIELD): string {
  const match = html.match(pattern);
  return match ? clip(stripTags(match[1]), max) : '';
}

/** Содержимое `<meta name|property="key" content="...">`. */
function metaContent(html: string, key: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const name = (attr(tag, 'name') || attr(tag, 'property')).toLowerCase();
    if (name !== key) continue;
    const content = attr(tag, 'content');
    if (content.length >= 3) return content.slice(0, 300);
  }
  return '';
}

/* -------------------------------------------------------------------------- */
/* Разбор HTML                                                                */
/* -------------------------------------------------------------------------- */

function parseHeadings(html: string): AxHeadingFact[] {
  const headings: AxHeadingFact[] = [];
  const pattern = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const text = stripTags(match[2]);
    if (text.length < 2) continue;
    const level = Number(match[1]);
    // Дубли убираем: повторный H2 «Контакты» в футере не делает контракт яснее.
    if (headings.some((row) => row.text === text && row.level === level)) continue;
    headings.push({ level, text: text.slice(0, 140) });
    if (headings.length >= MAX_HEADINGS) break;
  }
  return headings;
}

/**
 * Подпись поля.
 *
 * Порядок важен: `label for` — единственный способ, который видит скринридер и
 * агент; `aria-label` — явное имя; `placeholder` — подсказка, а не имя. Мы
 * отдаём её последней и только как факт, чтобы роль могла назвать разрыв.
 */
function fieldLabel(formHtml: string, tag: string, fieldId: string): string {
  const aria = attr(tag, 'aria-label');
  if (aria) return aria;
  if (fieldId) {
    const escaped = fieldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const forLabel = formHtml.match(new RegExp(`<label\\b[^>]*\\bfor\\s*=\\s*["']${escaped}["'][^>]*>([\\s\\S]*?)<\\/label>`, 'i'));
    if (forLabel) {
      const text = stripTags(forLabel[1]);
      if (text) return text.slice(0, 120);
    }
  }
  return attr(tag, 'placeholder');
}

function parseForms(html: string): AxFormFact[] {
  const forms: AxFormFact[] = [];
  const formPattern = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let formMatch: RegExpExecArray | null;
  while ((formMatch = formPattern.exec(html)) !== null) {
    const formTag = `<form${formMatch[1]}>`;
    const body = formMatch[2];
    const fields: AxFieldFact[] = [];
    let labelledFields = 0;
    const fieldPattern = /<(input|select|textarea)\b([^>]*)>/gi;
    let fieldMatch: RegExpExecArray | null;
    while ((fieldMatch = fieldPattern.exec(body)) !== null) {
      const kind = fieldMatch[1].toLowerCase();
      const tag = `<${kind}${fieldMatch[2]}>`;
      const type = kind === 'input' ? attr(tag, 'type').toLowerCase() || 'text' : kind;
      // hidden/csrf — не действие, а служебное поле: агенту оно не нужно.
      if (type === 'hidden') continue;
      const name = attr(tag, 'name');
      if (!name) continue;
      const label = fieldLabel(body, tag, attr(tag, 'id'));
      if (label) labelledFields += 1;
      fields.push({
        name,
        type,
        required: hasAttr(tag, 'required') || attr(tag, 'aria-required') === 'true',
        label,
        autocomplete: attr(tag, 'autocomplete'),
      });
      if (fields.length >= MAX_FIELDS_PER_FORM) break;
    }

    const submitButton = body.match(/<button\b([^>]*)>([\s\S]*?)<\/button>/i);
    const submitInput = body.match(/<input\b[^>]*type\s*=\s*["']submit["'][^>]*>/i);
    const submitLabel = submitButton
      ? stripTags(submitButton[2])
      : submitInput
        ? attr(submitInput[0], 'value')
        : '';

    forms.push({
      action: attr(formTag, 'action'),
      method: (attr(formTag, 'method') || 'get').toLowerCase(),
      fields,
      submitLabel: submitLabel.slice(0, 80),
      labelledFields,
    });
    if (forms.length >= MAX_FORMS) break;
  }
  return forms;
}

function parseButtons(html: string): AxButtonFact[] {
  const buttons: AxButtonFact[] = [];
  const pattern = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const tag = `<button${match[1]}>`;
    const text = stripTags(match[2]) || attr(tag, 'aria-label');
    if (!text) continue;
    buttons.push({
      text: text.slice(0, 80),
      type: attr(tag, 'type') || 'submit',
      ariaLabel: attr(tag, 'aria-label').slice(0, 80),
    });
    if (buttons.length >= MAX_BUTTONS) break;
  }
  return buttons;
}

function classifyLink(href: string): AxLinkKind {
  if (/^mailto:|^tel:/i.test(href)) return 'contact';
  if (/instagram\.com|facebook\.com|linkedin\.com|t\.me|tiktok\.com|youtube\.com|twitter\.com|x\.com/i.test(href)) {
    return 'social';
  }
  if (ACTION_HREF_RE.test(href)) return 'action';
  return 'nav';
}

function parseLinks(html: string): AxLinkFact[] {
  const links: AxLinkFact[] = [];
  const seen = new Set<string>();
  const pattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const tag = `<a${match[1]}>`;
    const href = attr(tag, 'href');
    if (!href || href.startsWith('#')) continue;
    const text = stripTags(match[2]) || attr(tag, 'aria-label');
    const key = `${href}|${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ text: text.slice(0, 80), href: href.slice(0, 300), kind: classifyLink(href) });
    if (links.length >= MAX_LINKS) break;
  }
  return links;
}

function parseAria(html: string): AxAriaFacts {
  const landmarks: string[] = [];
  const rolePattern = /\brole\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = rolePattern.exec(html)) !== null) {
    const role = match[1].toLowerCase();
    if (LANDMARK_ROLES.includes(role) && !landmarks.includes(role)) landmarks.push(role);
  }
  // Семантические теги без role тоже ориентиры: <main>, <nav>, <header>, <footer>.
  for (const tag of ['main', 'nav', 'header', 'footer']) {
    if (new RegExp(`<${tag}\\b`, 'i').test(html) && !landmarks.includes(tag)) landmarks.push(tag);
  }

  const ariaLabels: string[] = [];
  const labelPattern = /\baria-label\s*=\s*["']([^"']+)["']/gi;
  while ((match = labelPattern.exec(html)) !== null) {
    const value = clip(match[1], 80);
    if (value && !ariaLabels.includes(value)) ariaLabels.push(value);
    if (ariaLabels.length >= MAX_ARIA_LABELS) break;
  }

  const allControls = html.match(/<(?:input|select|textarea|button)\b[^>]*>/gi) ?? [];
  // hidden/csrf — не контрол для агента: он не требует имени и не должен
  // увеличивать «безымянные», иначе разрыв выглядит хуже, чем он есть.
  const controls = allControls.filter((control) => {
    const type = attr(control, 'type').toLowerCase();
    return !(control.toLowerCase().startsWith('<input') && type === 'hidden');
  });
  let labelled = 0;
  for (const control of controls) {
    if (attr(control, 'aria-label') || attr(control, 'aria-labelledby') || attr(control, 'title')) {
      labelled += 1;
      continue;
    }
    const id = attr(control, 'id');
    if (id) {
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`<label\\b[^>]*\\bfor\\s*=\\s*["']${escaped}["']`, 'i').test(html)) labelled += 1;
    }
  }

  return {
    landmarks,
    ariaLabels,
    labelledControls: labelled,
    unlabelledControls: Math.max(0, controls.length - labelled),
  };
}

/**
 * JSON-LD: типы, FAQPage и sameAs.
 *
 * Битый JSON-LD — сам по себе находка; считаем такие блоки отдельно, иначе
 * «разметки нет» и «разметка сломана» выглядели бы одинаково.
 */
function parseJsonLd(html: string): AxJsonLdFacts {
  const scripts =
    html.match(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  const types = new Set<string>();
  let hasFaqPage = false;
  let hasSameAs = false;
  let invalidBlocks = 0;

  const walk = (value: unknown, depth: number): void => {
    if (depth > 6 || value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    const record = value as Record<string, unknown>;
    const type = record['@type'];
    for (const item of Array.isArray(type) ? type : [type]) {
      if (typeof item === 'string' && item.trim()) {
        if (types.size < MAX_JSONLD_TYPES) types.add(item.trim());
        if (item.trim() === 'FAQPage') hasFaqPage = true;
      }
    }
    if (record.sameAs !== undefined) hasSameAs = true;
    for (const nested of Object.values(record)) {
      if (nested && typeof nested === 'object') walk(nested, depth + 1);
    }
  };

  for (const script of scripts) {
    const body = script.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    try {
      walk(JSON.parse(body), 0);
    } catch {
      invalidBlocks += 1;
    }
  }

  return {
    blocks: scripts.length,
    types: Array.from(types),
    hasFaqPage,
    hasSameAs,
    invalidBlocks,
  };
}

/** Признак JS-рендера: видимого текста почти нет, а скриптов и корневых div много. */
function looksJsRendered(html: string): boolean {
  const visible = stripTags(
    html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '),
  );
  if (visible.length >= 500) return false;
  return /id\s*=\s*["'](root|app|__next)["']/i.test(html) || (html.match(/<script\b/gi) ?? []).length >= 3;
}

function presence(result: {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
}): AxResourcePresence {
  return {
    ok: result.ok,
    status: result.status,
    chars: result.text.length,
    error: result.error ?? null,
  };
}

/** Снимок, который не удалось получить: поля есть, но фактов нет. */
function emptyFacts(requestedUrl: string, error: string): AxSiteFacts {
  return {
    requestedUrl,
    origin: '',
    fetchedAt: new Date().toISOString(),
    status: 0,
    ok: false,
    error,
    title: '',
    description: '',
    h1: '',
    lang: '',
    canonical: '',
    headings: [],
    forms: [],
    buttons: [],
    links: [],
    aria: { landmarks: [], ariaLabels: [], labelledControls: 0, unlabelledControls: 0 },
    jsonLd: { blocks: 0, types: [], hasFaqPage: false, hasSameAs: false, invalidBlocks: 0 },
    llmsTxt: { ...EMPTY_PRESENCE, error: 'сайт не прочитан' },
    robotsTxt: { ...EMPTY_PRESENCE, error: 'сайт не прочитан', sitemapLine: false, aiBots: [] },
    sitemap: { ...EMPTY_PRESENCE, error: 'сайт не прочитан', urls: 0 },
    jsRendered: false,
    truncated: false,
  };
}

/* -------------------------------------------------------------------------- */
/* Публичный вход                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Собрать снимок сайта. Никогда не бросает.
 *
 * Порядок: сначала главная (нужен origin после редиректов), затем три файла
 * параллельно от того же origin. Если не ответил ни один источник — `ok: false`
 * с причиной: роль обязана сказать «данных нет», а не выдумать вёрстку.
 */
export async function fetchAxSiteFacts(rawUrl: string): Promise<AxSiteFacts> {
  const requestedUrl = rawUrl.trim();
  let origin = '';
  try {
    origin = safeExternalUrl(requestedUrl).origin;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'некорректный URL';
    return emptyFacts(requestedUrl, message);
  }

  const [homepage, robots, llms, sitemap] = await Promise.all([
    fetchExternalText(`${origin}/`, { userAgent: AX_USER_AGENT }),
    fetchExternalText(`${origin}/robots.txt`, { userAgent: AX_USER_AGENT }),
    fetchExternalText(`${origin}/llms.txt`, { userAgent: AX_USER_AGENT }),
    fetchExternalText(`${origin}/sitemap.xml`, { userAgent: AX_USER_AGENT }),
  ]);

  if (!homepage.ok && !robots.ok && !llms.ok && !sitemap.ok) {
    const reason = homepage.error ?? 'нет ответа';
    return emptyFacts(requestedUrl, `сайт ${origin} не прочитан: ${reason}`);
  }

  const html = homepage.ok ? homepage.text : '';
  const resolvedOrigin = homepage.ok ? new URL(homepage.finalUrl).origin : origin;
  const robotsBots = robots.ok
    ? AI_BOTS.filter((bot) => new RegExp(bot, 'i').test(robots.text))
    : [];

  return {
    requestedUrl,
    origin: resolvedOrigin,
    fetchedAt: new Date().toISOString(),
    status: homepage.status,
    ok: homepage.ok,
    error: homepage.ok ? null : (homepage.error ?? 'главная не прочитана'),
    title: html ? firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i) : '',
    description: html ? metaContent(html, 'description') || metaContent(html, 'og:description') : '',
    h1: html ? firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) : '',
    lang: html ? attr(html.match(/<html\b[^>]*>/i)?.[0] ?? '', 'lang') : '',
    canonical: html
      ? firstMatch(
          html.match(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i)?.[0] ?? '',
          /href\s*=\s*["']([^"']+)["']/i,
          300,
        )
      : '',
    headings: html ? parseHeadings(html) : [],
    forms: html ? parseForms(html) : [],
    buttons: html ? parseButtons(html) : [],
    links: html ? parseLinks(html) : [],
    aria: html
      ? parseAria(html)
      : { landmarks: [], ariaLabels: [], labelledControls: 0, unlabelledControls: 0 },
    jsonLd: html
      ? parseJsonLd(html)
      : { blocks: 0, types: [], hasFaqPage: false, hasSameAs: false, invalidBlocks: 0 },
    llmsTxt: presence(llms),
    robotsTxt: {
      ...presence(robots),
      sitemapLine: robots.ok && /^\s*sitemap\s*:/im.test(robots.text),
      aiBots: robotsBots,
    },
    sitemap: {
      ...presence(sitemap),
      urls: sitemap.ok ? (sitemap.text.match(/<loc>/gi) ?? []).length : 0,
    },
    jsRendered: html ? looksJsRendered(html) : false,
    truncated: homepage.text.length >= 400_000,
  };
}

/* -------------------------------------------------------------------------- */
/* Блок для промпта                                                           */
/* -------------------------------------------------------------------------- */

function line(label: string, value: string | number | boolean | null): string {
  if (value === null || value === '' || value === false) return `${label}: —`;
  return `${label}: ${typeof value === 'boolean' ? 'да' : value}`;
}

/**
 * Текстовый блок `AX_SNAPSHOT` для промпта.
 *
 * Формат — факты и «—» вместо догадок. Роль получает готовый текст и не должна
 * парсить сырой HTML; бюджет блока ограничен размерами массивов выше (~6–8 КБ),
 * поэтому он не съедает контекст 4 800-токенного ответа.
 */
export function formatAxSiteFacts(facts: AxSiteFacts): string {
  if (!facts.ok) {
    return [
      `Снимок ${facts.requestedUrl} не получен: ${facts.error ?? 'нет ответа'}.`,
      'Не выдумывай разметку и формы: перечисли ручные проверки по чек-листу роли.',
    ].join('\n');
  }

  const blocks: string[] = [
    `Сайт: ${facts.origin}`,
    `Запрошен: ${facts.requestedUrl}`,
    `HTTP: ${facts.status} · снимок ${facts.fetchedAt}`,
    '',
    '## Главная страница',
    line('Title', facts.title),
    line('Description', facts.description),
    line('H1', facts.h1),
    line('Lang', facts.lang),
    line('Canonical', facts.canonical),
    '',
    `## Заголовки (${facts.headings.length})`,
    ...(facts.headings.length > 0
      ? facts.headings.map((heading) => `- H${heading.level}: ${heading.text}`)
      : ['— не найдены']),
    '',
    `## Формы (${facts.forms.length})`,
    ...(facts.forms.length > 0
      ? facts.forms.flatMap((form, index) => [
          `${index + 1}. action=${form.action || '—'} · method=${form.method} · полей=${form.fields.length} · подписано=${form.labelledFields}/${form.fields.length} · submit=${form.submitLabel || '—'}`,
          ...form.fields.map(
            (field) =>
              `   - name="${field.name}" · type=${field.type}${field.required ? ' · required' : ''} · label=${field.label || '—'}${field.autocomplete ? ` · autocomplete=${field.autocomplete}` : ''}`,
          ),
        ])
      : ['— форм не найдено']),
    '',
    `## Кнопки (${facts.buttons.length})`,
    ...(facts.buttons.length > 0
      ? facts.buttons.map(
          (button) => `- "${button.text}" · type=${button.type}${button.ariaLabel ? ` · aria-label="${button.ariaLabel}"` : ''}`,
        )
      : ['— кнопок не найдено']),
    '',
    `## Ссылки-действия (${facts.links.filter((link) => link.kind === 'action').length})`,
    ...(facts.links.filter((link) => link.kind === 'action').length > 0
      ? facts.links
          .filter((link) => link.kind === 'action')
          .map((link) => `- "${link.text || '—'}" → ${link.href}`)
      : ['— не найдены']),
    '',
    `## Контакты и соцсети (${facts.links.filter((link) => link.kind === 'contact' || link.kind === 'social').length})`,
    ...(facts.links.filter((link) => link.kind === 'contact' || link.kind === 'social').length > 0
      ? facts.links
          .filter((link) => link.kind === 'contact' || link.kind === 'social')
          .map((link) => `- "${link.text || '—'}" → ${link.href} (${link.kind})`)
      : ['— не найдены']),
    '',
    '## ARIA',
    line('Landmarks', facts.aria.landmarks.join(', ')),
    line(
      'Подписанные контролы',
      `${facts.aria.labelledControls} из ${facts.aria.labelledControls + facts.aria.unlabelledControls}`,
    ),
    line('aria-label', facts.aria.ariaLabels.slice(0, 8).join(' · ')),
    '',
    '## JSON-LD',
    line('Блоков', facts.jsonLd.blocks),
    line('Битых блоков', facts.jsonLd.invalidBlocks),
    line('Типы', facts.jsonLd.types.join(', ')),
    line('FAQPage', facts.jsonLd.hasFaqPage),
    line('sameAs', facts.jsonLd.hasSameAs),
    '',
    '## Файлы для агентов',
    line(
      'llms.txt',
      facts.llmsTxt.ok ? `HTTP ${facts.llmsTxt.status}, ${facts.llmsTxt.chars} символов` : (facts.llmsTxt.error ?? 'нет ответа'),
    ),
    line('robots.txt', facts.robotsTxt.ok ? `HTTP ${facts.robotsTxt.status}` : (facts.robotsTxt.error ?? 'нет ответа')),
    line('sitemap в robots', facts.robotsTxt.sitemapLine),
    line('AI-краулеры в robots', facts.robotsTxt.aiBots.join(', ')),
    line(
      'sitemap.xml',
      facts.sitemap.ok ? `HTTP ${facts.sitemap.status}, URL: ${facts.sitemap.urls}` : (facts.sitemap.error ?? 'нет ответа'),
    ),
    '',
    '## Признаки',
    line('JS-рендер (HTML почти пуст)', facts.jsRendered),
    line('Ответ обрезан', facts.truncated),
    '',
    'Ограничение снимка: только публичный GET HTML — без исполнения JS, авторизации, антибота и платежей. Атрибуты, которых нет в разметке, считать отсутствующими.',
  ];

  return blocks.join('\n');
}
