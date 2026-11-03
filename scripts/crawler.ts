import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromium, type Page } from 'playwright';

import { fetchSiteFacts } from '@/lib/outreach/enrich';
import {
  createProspects,
  enrichProspectContacts,
  listProspects,
  normalizePhone,
  normalizeWebsite,
} from '@/lib/outreach/prospects';
import { checkOutreachSchema } from '@/lib/outreach/readiness';
import type { OutreachProspect, ProspectInput } from '@/lib/outreach/types';
import { storageMode } from '@/lib/store/supabase';

/**
 * Краулер B2B-базы: собирает клиники из выдачи Google Maps и кладёт их в
 * `outreach_prospects` (миграция 044).
 *
 *   npm run crawl -- --query "стоматология Тбилиси" --limit 50
 *   npm run crawl -- --limit 20 --dry-run
 *   npm run crawl -- --limit 80 --enrich-only
 *
 * Зачем это, если есть `npm run outreach:seed` (Overpass). Seed отдаёт названия
 * бесплатно, но у 42 из 50 строк в базе нет ни телефона, ни Instagram, ни email —
 * Hunter такие строки помечает `skipped` и больше не берёт. Здесь мы приносим
 * именно контакты: телефон и сайт есть в карточке Maps. Поэтому по умолчанию
 * скрипт не плодит дубли, а ДОЗАПОЛНЯЕТ найденные строки и вставляет только
 * незнакомые клиники; `--enrich-only` запрещает вставку совсем.
 *
 * Про отказ от плагинов «стелса». `playwright-extra` и
 * `puppeteer-extra-plugin-stealth` последний раз публиковались в 2023 (проверено
 * по npm: 4.3.6 / 2.11.2) и перехватывают внутренности Playwright, который с тех
 * пор ушёл на 1.64. Вместо них — тот же приём, что в `competitor-shots.mjs`:
 * настоящий Chrome (channel), реалистичные UA/locale/timezone и отключённый
 * флаг автоматизации.
 *
 * Про ToS. Скрейпинг выдачи Google нарушает условия Google; в проекте это уже
 * зафиксировано в `lib/outreach/overpass.ts`. Инструмент писан под явное решение
 * владельца, но для регулярного сбора легальная альтернатива — Overpass или
 * официальный Places API.
 */

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Хелперы аргументов продублированы здесь, а не взяты из `scripts/lib/cli.mts`.
 * Причина техническая: этот файл — `.ts` и попадает под `npm run typecheck`
 * (tsconfig включает `**\/\*.ts`, но не `**\/\*.mts`), а TypeScript не резолвит
 * импорт `.mts` без `allowImportingTsExtensions`. Соседние аутрич-скрипты —
 * `.mts` и потому в typecheck не участвуют, поэтому им такой импорт сходит с рук.
 */
function loadEnvFile(file = join(process.cwd(), '.env.local')): void {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    let value = rawValue.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function argValue(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) return undefined;
  return value;
}

function hasFlag(argv: string[], name: string): boolean {
  return argv.includes(`--${name}`);
}

function numberArg(argv: string[], name: string, fallback: number, max: number): number {
  const raw = argValue(argv, name);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

/* -------------------------------------------------------------------------- */
/* Настройки                                                                  */
/* -------------------------------------------------------------------------- */

const DEFAULT_QUERY = 'стоматология Тбилиси';
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const NAV_TIMEOUT = 45_000;
/** Пауза между карточками/страницами. Ниже 2 с Maps начинает отдавать пустоту. */
const BASE_DELAY_MS = 2_600;
/** Джиттер ±45%: ровные интервалы — самый заметный признак бота. */
const JITTER_RATIO = 0.45;
const DETAIL_SETTLE_MS = 2_200;
const PLACE_SETTLE_MS = 3_500;

/** Реальный Chrome, а не бандл: у него нет automation-отпечатка. */
const CHANNEL = process.env.PW_CHANNEL || 'chrome';
const USER_AGENT =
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
 * Разделить «сайт» и «соцсеть». Instagram-хэндл — это канал связи, он идёт в
 * свою колонку. Прочие соцсети (facebook и т.п.) в `instagram` писать нельзя:
 * `primaryContactLabel` выдал бы «Instagram facebook» в заголовке письма, —
 * поэтому они уходят в `notes`.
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
 * Регексп в enrich ловит и технический мусор («logo@2x.png», адреса из чужого
 * трекера), поэтому фильтруем по форме и предпочитаем домен клиники.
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
async function collectPlaces(page: Page, limit: number, delayMs: number): Promise<PlaceStub[]> {
  const links = page.locator('a[href*="/maps/place/"]');
  const found = new Map<string, PlaceStub>();
  let staleRounds = 0;

  while (found.size < limit && staleRounds < 5) {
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
async function readPlace(page: Page, stub: PlaceStub, delayMs: number): Promise<PlaceDetail | null> {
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
  // `aria-label` уже содержит подпись («Адрес: …»), поэтому снимаем её — иначе
  // в notes получается «адрес: Адрес: …».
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
/* main                                                                       */
/* -------------------------------------------------------------------------- */

async function main(): Promise<void> {
  loadEnvFile();

  const argv = process.argv.slice(2);
  const query = argValue(argv, 'query') ?? DEFAULT_QUERY;
  const limit = numberArg(argv, 'limit', DEFAULT_LIMIT, MAX_LIMIT);
  const city = argValue(argv, 'city') ?? 'Tbilisi';
  const category = argValue(argv, 'category') ?? 'dental';
  const campaign =
    argValue(argv, 'campaign') ?? `maps-${city.toLowerCase().replace(/\s+/g, '-')}`;
  const delayMs = numberArg(argv, 'delay', BASE_DELAY_MS, 60_000);
  const enrichOnly = hasFlag(argv, 'enrich-only');
  const dryRun = hasFlag(argv, 'dry-run');
  const headful = hasFlag(argv, 'headful');

  const mode = await storageMode();
  if (mode !== 'supabase' && !dryRun) {
    console.error(
      'Хранилище в файловом режиме: задайте SUPABASE_URL/SUPABASE_SERVICE_KEY в .env.local ' +
        'или добавьте --dry-run, чтобы просто посмотреть, что нашлось.',
    );
    process.exitCode = 1;
    return;
  }

  if (mode === 'supabase') {
    const schema = await checkOutreachSchema({ needDedupe: false });
    if (!schema.ok) {
      console.error('Схема не готова:');
      for (const problem of schema.problems) console.error(`  ${problem}`);
      process.exitCode = 1;
      return;
    }
  }

  console.log(
    `Краулер: "${query}" · лимит ${limit} · кампания ${campaign} · пауза ~${delayMs} мс` +
      `${dryRun ? ' · DRY-RUN' : ''}${enrichOnly ? ' · только обогащение' : ''}`,
  );

  // Существующие строки нужны, чтобы дозаполнять, а не дублировать.
  //
  // Ограничение, которое честнее знать сразу: строки из Overpass пришли с
  // названиями в грузинской графике (`ლიკადენტი`), а Maps отдаёт латиницу
  // (`Licadent`) и мобильные номера вместо городских. Поэтому сопоставление по
  // имени срабатывает только когда графика совпала, а по телефону — когда номера
  // совпали цифра в цифру. Остальное вставляется как новый проспект: дубли
  // между кампаниями видны по метке `campaign` и разводятся вручную.
  const existing = await listProspects({ statuses: ['new', 'skipped'], limit: 500 });
  const byName = new Map<string, OutreachProspect>();
  const byPhone = new Map<string, OutreachProspect>();
  for (const prospect of existing) {
    byName.set(nameKey(prospect.companyName), prospect);
    if (prospect.phone) byPhone.set(normalizePhone(prospect.phone), prospect);
  }
  console.log(`В базе ${existing.length} строк (new/skipped) — по ним и сверяемся.`);

  const browser = await chromium.launch({
    channel: CHANNEL,
    headless: !headful,
    args: ['--disable-blink-features=AutomationControlled', '--hide-scrollbars'],
  });

  const stats = { found: 0, enriched: 0, revived: 0, insertable: 0, withContact: 0, failed: 0 };
  const pending: ProspectInput[] = [];
  let stopped: string | null = null;

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ru-RU',
      timezoneId: 'Asia/Tbilisi',
      userAgent: USER_AGENT,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(25_000);

    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}?hl=ru`;
    try {
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    } catch (error) {
      console.error('Не удалось открыть выдачу:', error instanceof Error ? error.message : error);
      process.exitCode = 1;
      return;
    }

    await page.waitForSelector('a[href*="/maps/place/"]', { timeout: 25_000 }).catch(() => undefined);
    await sleep(PLACE_SETTLE_MS);

    const blocked = await detectBlock(page);
    if (blocked) {
      console.error(`Останов: ${blocked}. Смена IP или пауза на несколько часов.`);
      process.exitCode = 1;
      return;
    }

    const places = await collectPlaces(page, limit, delayMs);
    stats.found = places.length;
    console.log(`Найдено карточек: ${places.length}.`);

    if (places.length === 0) {
      console.warn('Пусто: измените запрос или проверьте доступ к google.com/maps.');
      return;
    }

    for (let index = 0; index < places.length; index += 1) {
      const stub = places[index];
      const detail = await readPlace(page, stub, delayMs);
      if (!detail) {
        stats.failed += 1;
        continue;
      }

      const wall = await detectBlock(page);
      if (wall) {
        stopped = wall;
        console.warn(`\nОстанов на ${index + 1}/${places.length}: ${wall}.`);
        break;
      }

      // Почта: только по настоящему сайту, через SSRF-гард из enrich.
      let email = '';
      if (detail.website) {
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
        if (dryRun) {
          stats.enriched += 1;
          console.log(
            `  [dry] обогатить «${match.companyName}»: phone=${detail.phone || '—'} ` +
              `web=${detail.website || '—'} mail=${email || '—'}`,
          );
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
            console.log(
              `  + обогащён «${match.companyName}»${result.revived ? ' (skipped → new)' : ''}`,
            );
          }
        } catch (error) {
          stats.failed += 1;
          console.warn(
            `  ! обогащение «${match.companyName}»:`,
            error instanceof Error ? error.message.slice(0, 160) : error,
          );
        }
        continue;
      }

      // Новый проспект без канала связи бесполезен: Hunter его всё равно
      // отбросит, а строка займёт место в базе.
      if (!hasContact) continue;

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

      if (dryRun) {
        console.log(
          `  [dry] вставить «${detail.companyName}»: phone=${detail.phone || '—'} ` +
            `web=${detail.website || '—'} mail=${email || '—'}`,
        );
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
  }

  console.log(
    `\nСобрано ${stats.found}, с контактом ${stats.withContact}, ` +
      `обогащено ${stats.enriched} (реанимировано ${stats.revived}), ` +
      `новых ${stats.insertable}, ошибок ${stats.failed}.`,
  );

  if (enrichOnly && pending.length > 0) {
    console.log(`--enrich-only: ${pending.length} новых проспектов не вставляем.`);
  }

  if (!dryRun && !enrichOnly && pending.length > 0) {
    const result = await createProspects(pending);
    console.log(
      `Проспекты (${mode}): вставлено ${result.inserted}, дублей ${result.skipped}, ` +
        `всего ${result.total}.`,
    );
  }

  if (stopped) {
    console.error(`Прогон прерван (${stopped}); уже собранное сохранено.`);
    process.exitCode = 1;
  }
}

// `target: es5` в tsconfig запрещает top-level await, поэтому `main().catch`.
main().catch((error: unknown) => {
  console.error('Краулер упал:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
