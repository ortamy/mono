import type { Page } from 'playwright';

import { fetchSiteFacts } from './enrich';
import {
  createProspects,
  enrichProspectContacts,
  listProspects,
  normalizePhone,
  normalizeWebsite,
} from './prospects';
import type { OutreachProspect, ProspectInput } from './types';

/**
 * Ядро краулера B2B-базы: собирает клиники из выдачи Google Maps.
 *
 * Модуль вызывают двое:
 *   • `scripts/crawler.ts` — CLI (`npm run crawl`);
 *   • `app/api/admin/agents/crawler/route.ts` — карточка агента в админке.
 *
 * Поэтому здесь нет ни `process.argv`, ни `process.exit`: всё ввод-вывод отдаётся
 * через `onEvent` и возвращаемое значение. Иначе импорт модуля из роута запускал
 * бы CLI как побочный эффект.
 *
 * Playwright подключается ДИНАМИЧЕСКИ (`await import('playwright')`), как в
 * `lib/outreach/visual/capture.ts`. Причина в `next.config.mjs`: пакет вынесен в
 * `serverExternalPackages`, и статический импорт заставил бы webpack трогать его
 * при сборке; динамический держит его вне графа обычных роутов.
 *
 * Про ToS: скрейпинг выдачи Google нарушает условия Google (см. комментарий в
 * `overpass.ts`). Инструмент существует под явное решение владельца; легальная
 * альтернатива — Overpass или официальный Places API.
 */

/* -------------------------------------------------------------------------- */
/* Константы                                                                  */
/* -------------------------------------------------------------------------- */

const NAV_TIMEOUT = 45_000;
/** Пауза между карточками. Ниже 2 с Maps отдаёт пустую разметку. */
const BASE_DELAY_MS = 2_600;
/** Джиттер ±45%: ровные интервалы — самый заметный признак бота. */
const JITTER_RATIO = 0.45;
const DETAIL_SETTLE_MS = 2_200;
const PLACE_SETTLE_MS = 3_500;
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

/**
 * Домены, которые нельзя писать в `website`. `prospectDedupeKey` строит ключ по
 * хосту, поэтому все клиники с facebook-страницей дали бы один и тот же
 * `web:facebook.com`, а `createProspects` на дублях молча теряет строки.
 */
const SOCIAL_HOSTS = [
  'facebook.com',
  'fb.com',
  'instagram.com',
  't.me',
  'telegram.me',
  'wa.me',
  'whatsapp.com',
  'youtube.com',
  'linkedin.com',
  'tiktok.com',
  'vk.com',
];

/* -------------------------------------------------------------------------- */
/* Публичный контракт                                                         */
/* -------------------------------------------------------------------------- */

export interface CrawlOptions {
  query: string;
  /** Сколько карточек разобрать. В вебе держим ≤20: одна карточка ≈ 7–12 с. */
  limit: number;
  city?: string;
  category?: string;
  campaign?: string;
  /** Мягкий дедлайн (epoch ms). Истёк — останавливаемся и отдаём частичный итог. */
  deadlineAt?: number;
  /** Базовая пауза между карточками, мс. */
  delayMs?: number;
  /** Только дозаполнять существующие проспекты, новых не вставлять. */
  enrichOnly?: boolean;
  /** Ничего не писать в базу. */
  dryRun?: boolean;
  /** Показывать окно браузера (отладка). */
  headful?: boolean;
  /** Лог-события: CLI печатает в консоль, роут копит в `agent_runs`. */
  onEvent?: (event: CrawlEvent) => void;
}

export type CrawlEvent =
  | { kind: 'info'; text: string }
  | { kind: 'place'; text: string }
  | { kind: 'stop'; text: string };

export type CrawlStopReason = 'deadline' | 'blocked' | null;

export interface CrawlStats {
  /** Сколько карточек нашлось в выдаче. */
  found: number;
  /** Из разобранных — у скольких есть канал связи (телефон/Instagram/email). */
  withContact: number;
  /** Сколько существующих проспектов дозаполнено. */
  enriched: number;
  /** Из них возвращено из `skipped` в `new`. */
  revived: number;
  /** Сколько новых проспектов готово к вставке. */
  insertable: number;
  inserted: number;
  skippedDuplicates: number;
  failed: number;
  stoppedReason: CrawlStopReason;
  elapsedMs: number;
}

export interface CrawlResult {
  stats: CrawlStats;
  /** Текст лога по строкам — источник для `agent_runs.output_text`. */
  log: string[];
  /** Причина досрочной остановки, если была. */
  blocked: string | null;
}

/* -------------------------------------------------------------------------- */
/* Утилиты                                                                    */
/* -------------------------------------------------------------------------- */

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jittered(baseMs: number): number {
  const delta = baseMs * JITTER_RATIO;
  return Math.round(baseMs - delta + Math.random() * delta * 2);
}

function hostOf(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

function isSocialHost(host: string): boolean {
  return SOCIAL_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/** Ключ для сопоставления названий: регистр, пунктуация и пробелы не важны. */
function nameKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^0-9a-z\u00C0-\u024F\u0400-\u04FF\u10A0-\u10FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Разделить «сайт» и «соцсеть». Instagram-хэндл — канал связи, он идёт в свою
 * колонку. Прочие соцсети в `instagram` писать нельзя: `primaryContactLabel`
 * выдал бы «Instagram facebook» в заголовке письма, — поэтому они уходят в
 * `notes`.
 */
function classifyWebsite(raw: string): { website: string; instagram: string; note: string } {
  const website = normalizeWebsite(raw);
  if (!website) return { website: '', instagram: '', note: '' };

  const host = hostOf(website);
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    const handle = website.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '');
    return { website: '', instagram: handle, note: '' };
  }
  if (isSocialHost(host)) {
    return { website: '', instagram: '', note: `${host}: ${website}` };
  }
  return { website, instagram: '', note: '' };
}

/**
 * Выбрать из добычи `extractEmailsFromHtml` один годный адрес.
 *
 * Регексп в enrich ловит технический мусор («logo@2x.png», адреса трекеров),
 * поэтому фильтруем по форме и предпочитаем домен клиники.
 */
function pickEmail(collected: string | undefined, website: string): string {
  if (!collected) return '';
  const host = hostOf(website);
  const candidates = collected
    .split(/[,;]/)
    .map((value) => value.trim().toLowerCase())
    .filter((value) => /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(value))
    .filter((value) => !/\.(png|jpe?g|gif|webp|svg|css|js|json)$/i.test(value))
    .filter((value) => !/\.(example|test|invalid)$/i.test(value));

  if (candidates.length === 0) return '';
  const own = host ? candidates.find((value) => value.endsWith(`@${host}`)) : undefined;
  return own ?? candidates[0];
}

/** Стена согласия или CAPTCHA. Возвращает причину, если продолжать нельзя. */
async function detectBlock(page: Page): Promise<string | null> {
  const html = (await page.content()).toLowerCase();
  if (/recaptcha|unusual traffic|необычный трафик|our systems have detected/.test(html)) {
    return 'CAPTCHA';
  }
  if (/consent\.google|before you continue|прежде чем перейти/.test(html)) {
    return 'consent wall';
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Сбор                                                                       */
/* -------------------------------------------------------------------------- */

interface PlaceStub {
  href: string;
  name: string;
}

interface PlaceDetail {
  companyName: string;
  phone: string;
  website: string;
  instagram: string;
  address: string;
  mapsCategory: string;
  note: string;
}

/** Промотать ленту и собрать ссылки на карточки, пока не наберём `limit`. */
async function collectPlaces(
  page: Page,
  limit: number,
  delayMs: number,
  expired: () => boolean,
): Promise<PlaceStub[]> {
  const links = page.locator('a[href*="/maps/place/"]');
  const found = new Map<string, PlaceStub>();
  let staleRounds = 0;

  while (found.size < limit && staleRounds < 5) {
    if (expired()) break;

    const before = found.size;
    const count = Math.min(await links.count(), 500);

    for (let index = 0; index < count && found.size < limit; index += 1) {
      const anchor = links.nth(index);
      const href = await anchor.getAttribute('href').catch(() => null);
      const name = ((await anchor.getAttribute('aria-label').catch(() => null)) ?? '').trim();
      if (!href || !name) continue;

      let absolute: string;
      try {
        absolute = new URL(href, page.url()).toString();
      } catch {
        continue;
      }
      // Хвост запроса разный у одного и того же места; путь — стабильный ключ.
      const key = absolute.split('?')[0];
      if (!found.has(key)) found.set(key, { href: key, name });
    }

    if (found.size === before) staleRounds += 1;
    else staleRounds = 0;
    if (found.size >= limit) break;

    await page
      .locator('div[role="feed"]')
      .first()
      .evaluate((node) => node.scrollBy(0, 1_500))
      .catch(() => undefined);
    await sleep(jittered(delayMs));
  }

  return Array.from(found.values()).slice(0, limit);
}

/** Открыть карточку напрямую по URL и прочитать контакты. */
async function readPlace(
  page: Page,
  stub: PlaceStub,
  delayMs: number,
): Promise<PlaceDetail | null> {
  try {
    await page.goto(stub.href, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
  } catch {
    return null;
  }

  await sleep(DETAIL_SETTLE_MS);

  const rawName = ((await page.locator('h1').first().textContent().catch(() => null)) ?? '').trim();
  const phoneRaw =
    (await page
      .locator('[data-item-id^="phone:tel:"]')
      .first()
      .getAttribute('data-item-id')
      .catch(() => null)) ?? '';
  const websiteRaw =
    (await page
      .locator('a[data-item-id="authority"]')
      .first()
      .getAttribute('href')
      .catch(() => null)) ?? '';
  // `aria-label` уже содержит подпись («Адрес: …»), снимаем её — иначе в notes
  // получается «адрес: Адрес: …».
  const address =
    ((await page
      .locator('[data-item-id="address"]')
      .first()
      .getAttribute('aria-label')
      .catch(() => null)) ?? '')
      .trim()
      .replace(/^(адрес|address)\s*:\s*/i, '');
  const mapsCategory =
    ((await page
      .locator('button[jsaction*="category"]')
      .first()
      .textContent()
      .catch(() => null)) ?? '').trim();

  // Название из `h1` точнее aria-label списка: в списке встречаются дубли.
  const companyName = rawName || stub.name;
  if (!companyName) return null;

  const { website, instagram, note } = classifyWebsite(websiteRaw);

  await sleep(jittered(delayMs));

  return {
    companyName,
    // `normalizePhone` чистит и префикс data-item-id, и скобки/дефисы.
    phone: normalizePhone(phoneRaw),
    website,
    instagram,
    address,
    mapsCategory,
    note,
  };
}

/* -------------------------------------------------------------------------- */
/* Запуск                                                                     */
/* -------------------------------------------------------------------------- */

/** Аргументы запуска браузера: те же, что у визуального аудита на Render. */
function launchArgs(): string[] {
  return [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-blink-features=AutomationControlled',
    '--hide-scrollbars',
    '--mute-audio',
  ];
}

/**
 * Прогнать краулер и (если не `dryRun`) записать результат в проспекты.
 *
 * Никогда не бросает на «плохой» карточке: ошибка одной клиники попадает в лог
 * и счётчик `failed`, остальные обрабатываются дальше. Бросает только на том,
 * без чего прогон бессмысленен: браузер не запустился.
 */
export async function runCrawler(options: CrawlOptions): Promise<CrawlResult> {
  const startedAt = Date.now();
  const log: string[] = [];
  const emit = (event: CrawlEvent): void => {
    log.push(event.kind === 'stop' ? `! ${event.text}` : event.text);
    options.onEvent?.(event);
  };

  const query = options.query.trim();
  const limit = Math.min(Math.max(Math.floor(options.limit), 1), 200);
  const city = (options.city ?? 'Tbilisi').trim() || 'Tbilisi';
  const category = (options.category ?? 'dental').trim() || 'dental';
  const campaign =
    (options.campaign ?? `maps-${city.toLowerCase().replace(/\s+/g, '-')}`).trim() ||
    'maps-tbilisi';
  const delayMs = Math.min(Math.max(options.delayMs ?? BASE_DELAY_MS, 500), 60_000);
  const deadlineAt = options.deadlineAt ?? Number.POSITIVE_INFINITY;
  const expired = (): boolean => Date.now() >= deadlineAt;

  const stats: CrawlStats = {
    found: 0,
    withContact: 0,
    enriched: 0,
    revived: 0,
    insertable: 0,
    inserted: 0,
    skippedDuplicates: 0,
    failed: 0,
    stoppedReason: null,
    elapsedMs: 0,
  };

  emit({
    kind: 'info',
    text:
      `Краулер: «${query}» · лимит ${limit} · кампания ${campaign}` +
      `${options.dryRun ? ' · DRY-RUN' : ''}${options.enrichOnly ? ' · только обогащение' : ''}`,
  });

  // Существующие строки нужны, чтобы дозаполнять, а не дублировать.
  //
  // Ограничение, которое честнее знать сразу: строки из Overpass пришли с
  // названиями в грузинской графике (`ლიკადენტი`), а Maps отдаёт латиницу
  // (`Licadent`) и мобильные номера вместо городских. Поэтому сопоставление по
  // имени срабатывает только когда графика совпала, а по телефону — когда номера
  // совпали цифра в цифру. Остальное вставляется как новый проспект.
  const existing = await listProspects({ statuses: ['new', 'skipped'], limit: 500 });
  const byName = new Map<string, OutreachProspect>();
  const byPhone = new Map<string, OutreachProspect>();
  for (const prospect of existing) {
    byName.set(nameKey(prospect.companyName), prospect);
    if (prospect.phone) byPhone.set(normalizePhone(prospect.phone), prospect);
  }
  emit({ kind: 'info', text: `В базе ${existing.length} строк (new/skipped) — по ним и сверяемся.` });

  // Playwright только здесь и только динамически: см. комментарий в шапке.
  const { chromium } = await import('playwright');

  /**
   * Канал запуска. На Render системного Chrome нет — там Chromium лежит в
   * `node_modules` (`PLAYWRIGHT_BROWSERS_PATH=0`), поэтому `channel` задаём
   * ТОЛЬКО если он явно запрошен. Иначе `channel: 'chrome'` падает с
   * «Chromium distribution 'chrome' is not found».
   */
  const channel = process.env.PW_CHANNEL?.trim();

  const browser = await chromium.launch({
    ...(channel ? { channel } : {}),
    headless: options.headful !== true,
    args: launchArgs(),
  });

  const pending: ProspectInput[] = [];
  let blocked: string | null = null;

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ru-RU',
      timezoneId: 'Asia/Tbilisi',
      userAgent: DEFAULT_USER_AGENT,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(25_000);

    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=ru`;
    try {
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'сетевая ошибка';
      throw new Error(`Не удалось открыть выдачу Maps: ${message.slice(0, 200)}`);
    }

    await page
      .waitForSelector('a[href*="/maps/place/"]', { timeout: 25_000 })
      .catch(() => undefined);
    await sleep(PLACE_SETTLE_MS);

    const wall = await detectBlock(page);
    if (wall) {
      blocked = wall;
      stats.stoppedReason = 'blocked';
      emit({ kind: 'stop', text: `Останов: ${wall}. Нужна смена IP или пауза на несколько часов.` });
      return finish();
    }

    const places = await collectPlaces(page, limit, delayMs, expired);
    stats.found = places.length;
    emit({ kind: 'info', text: `Найдено карточек: ${places.length}.` });

    if (places.length === 0) {
      emit({ kind: 'stop', text: 'Пусто: измените запрос или проверьте доступ к google.com/maps.' });
      return finish();
    }

    for (let index = 0; index < places.length; index += 1) {
      if (expired()) {
        stats.stoppedReason = 'deadline';
        emit({
          kind: 'stop',
          text: `Дедлайн: обработано ${index} из ${places.length}, остальное не трогаем.`,
        });
        break;
      }

      const stub = places[index];
      const detail = await readPlace(page, stub, delayMs);
      if (!detail) {
        stats.failed += 1;
        emit({ kind: 'place', text: `! карточка не открылась: ${stub.name.slice(0, 60)}` });
        continue;
      }

      const cardWall = await detectBlock(page);
      if (cardWall) {
        blocked = cardWall;
        stats.stoppedReason = 'blocked';
        emit({
          kind: 'stop',
          text: `Останов на ${index + 1}/${places.length}: ${cardWall}.`,
        });
        break;
      }

      // Почта: только по настоящему сайту, через SSRF-гард из enrich.
      // При близком дедлайне пропускаем — один такой запрос до 8 с.
      let email = '';
      if (detail.website && deadlineAt - Date.now() > 10_000) {
        const facts = await fetchSiteFacts(detail.website);
        email = pickEmail(facts.email, detail.website);
        if (email) await sleep(jittered(delayMs));
      }

      const hasContact = Boolean(detail.phone || detail.instagram || email);
      if (hasContact) stats.withContact += 1;

      const notes = [
        detail.address ? `адрес: ${detail.address}` : '',
        detail.mapsCategory ? `maps: ${detail.mapsCategory}` : '',
        detail.note,
      ]
        .filter(Boolean)
        .join('; ')
        .slice(0, 1000);

      const match =
        (detail.phone ? byPhone.get(detail.phone) : undefined) ??
        byName.get(nameKey(detail.companyName));

      if (match) {
        if (options.dryRun) {
          stats.enriched += 1;
          emit({
            kind: 'place',
            text:
              `[dry] обогатить «${match.companyName}»: phone=${detail.phone || '—'} ` +
              `web=${detail.website || '—'} mail=${email || '—'}`,
          });
          continue;
        }
        try {
          const result = await enrichProspectContacts(match.id, {
            phone: detail.phone,
            website: detail.website,
            email,
            instagram: detail.instagram,
          });
          if (result.updated) {
            stats.enriched += 1;
            if (result.revived) stats.revived += 1;
            emit({
              kind: 'place',
              text: `+ обогащён «${match.companyName}»${result.revived ? ' (skipped → new)' : ''}`,
            });
          }
        } catch (error) {
          stats.failed += 1;
          emit({
            kind: 'place',
            text: `! обогащение «${match.companyName}»: ${
              error instanceof Error ? error.message.slice(0, 160) : 'ошибка'
            }`,
          });
        }
        continue;
      }

      // Новый проспект без канала связи бесполезен: Hunter его всё равно
      // отбросит, а строка займёт место в базе.
      if (!hasContact) {
        emit({ kind: 'place', text: `пропуск «${detail.companyName}»: нет контакта` });
        continue;
      }

      stats.insertable += 1;
      pending.push({
        campaign,
        companyName: detail.companyName,
        city,
        category,
        website: detail.website,
        email,
        phone: detail.phone,
        instagram: detail.instagram,
        locale: 'ru',
        notes,
      });

      if (options.dryRun) {
        emit({
          kind: 'place',
          text:
            `[dry] вставить «${detail.companyName}»: phone=${detail.phone || '—'} ` +
            `web=${detail.website || '—'} mail=${email || '—'}`,
        });
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
  }

  if (!options.dryRun && !options.enrichOnly && pending.length > 0) {
    const result = await createProspects(pending);
    stats.inserted = result.inserted;
    stats.skippedDuplicates = result.skipped;
    emit({
      kind: 'info',
      text: `Проспекты: вставлено ${result.inserted}, дублей ${result.skipped}, всего ${result.total}.`,
    });
  }

  if (options.enrichOnly && pending.length > 0) {
    emit({ kind: 'info', text: `--enrich-only: ${pending.length} новых не вставляем.` });
  }

  return finish();

  /** Сводка и общий итог одной строкой. */
  function finish(): CrawlResult {
    stats.elapsedMs = Date.now() - startedAt;
    emit({
      kind: 'info',
      text:
        `Собрано ${stats.found}, с контактом ${stats.withContact}, ` +
        `обогащено ${stats.enriched} (реанимировано ${stats.revived}), ` +
        `к вставке ${stats.insertable}, вставлено ${stats.inserted}, ` +
        `дублей ${stats.skippedDuplicates}, ошибок ${stats.failed}.`,
    });
    return { stats, log, blocked };
  }
}
