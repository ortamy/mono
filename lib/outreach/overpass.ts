import { oneLine } from '@/lib/ai-guard';

import { DEFAULT_CITY, type ProspectInput } from './types';

/**
 * Бесплатный источник проспектов: OpenStreetMap Overpass API.
 *
 * Почему Overpass, а не Google Maps/2GIS: у OSM открытые данные и нет платного
 * ключа, а скрейпинг карт нарушает их условия. Overpass отдаёт клиники по
 * тегам `amenity=dentist` / `healthcare=dentist`; сайт и телефон — только если
 * их кто-то заполнил, поэтому это seed-список, а не готовая база.
 *
 * Модуль ничего не пишет: возвращает входы для `createProspects`. Сеть —
 * единственная причина, по которой импорт может упасть; вызывающая сторона
 * показывает текст ошибки, а не делает вид, что база пустая.
 */

const OVERPASS_URL = process.env.OVERPASS_API_URL || 'https://overpass-api.de/api/interpreter';
const USER_AGENT = 'mono-outreach/1.0 (+https://getmono.site)';
const REQUEST_TIMEOUT_MS = 45_000;

interface OverpassElement {
  type?: string;
  id?: number;
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

/** Город попадает в QL-запрос, поэтому пропускаем только буквы, цифры и пробелы. */
function safeCity(city: string): string {
  const value = oneLine(city, 80);
  if (!/^[0-9A-Za-z\u00C0-\u024F\u0400-\u04FF\u10A0-\u10FF .'-]+$/.test(value)) {
    throw new Error(`Некорректное название города: ${value}`);
  }
  return value;
}

export interface OverpassFetchOptions {
  city?: string;
  limit?: number;
  category?: string;
  campaign?: string;
}

/**
 * Вернуть проспектов из OSM. Дубли внутри ответа не убираем: это делает стор по
 * `dedupe_key` (домен/телефон/имя), иначе пришлось бы повторять ту же логику.
 */
export async function fetchOverpassProspects(options: OverpassFetchOptions = {}): Promise<ProspectInput[]> {
  const city = safeCity(options.city ?? DEFAULT_CITY);
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const category = options.category ?? 'dental';
  const campaign = options.campaign ?? `overpass-${city.toLowerCase().replace(/\s+/g, '-')}`;

  const query = [
    '[out:json][timeout:40];',
    `area["name:en"="${city}"]->.a;`,
    '(',
    '  node["amenity"="dentist"](area.a);',
    '  way["amenity"="dentist"](area.a);',
    '  node["healthcare"="dentist"](area.a);',
    '  way["healthcare"="dentist"](area.a);',
    ');',
    'out center tags;',
  ].join('\n');

  let response: Response;
  try {
    response = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': USER_AGENT,
      },
      body: new URLSearchParams({ data: query }).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'сетевая ошибка';
    throw new Error(`Overpass недоступен: ${message}`);
  }

  if (!response.ok) {
    throw new Error(`Overpass ответил HTTP ${response.status}`);
  }

  const payload = (await response.json().catch(() => null)) as OverpassResponse | null;
  const elements = Array.isArray(payload?.elements) ? payload.elements : [];

  const seenNames = new Set<string>();
  const prospects: ProspectInput[] = [];

  for (const element of elements) {
    const tags = element.tags ?? {};
    const name = oneLine(tags.name || tags['name:en'] || '', 200);
    if (!name) continue;

    // Одна и та же клиника часто есть и node, и way; название — дешёвый фильтр.
    const dedupeName = name.toLowerCase();
    if (seenNames.has(dedupeName)) continue;
    seenNames.add(dedupeName);

    const website = tags.website || tags['contact:website'] || '';
    const phone = tags.phone || tags['contact:phone'] || '';
    const instagram = tags['contact:instagram'] || '';

    prospects.push({
      campaign,
      companyName: name,
      city,
      category,
      website,
      phone,
      instagram,
      locale: 'ru',
      notes: `OSM ${element.type ?? 'node'}/${element.id ?? '?'}${
        tags['addr:street'] ? `, ${tags['addr:street']}` : ''
      }`,
    });

    if (prospects.length >= limit) break;
  }

  return prospects;
}
