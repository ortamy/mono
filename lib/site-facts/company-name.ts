/**
 * Имя компании по фактам сайта — один вывод для отчётов и датасетов.
 *
 * Раньше цепочка жила приватно в `lib/admin/aeo/build.ts` (fix-артефакт
 * Organization). Микро-датасету нужно то же имя в CSV-колонке, и копия неизбежно
 * разошлась бы с отчётом: клиент увидел бы «Dentland» в PDF и «Clinic» в таблице.
 * Поэтому вывод вынесен сюда, а `build.ts` импортирует его.
 *
 * Приоритет источников (первый победивший — окончательный):
 *   1. `JSON-LD Organization.name` — самый честный машинный сигнал;
 *   2. `og:site_name` — бренд из разметки, а не слоган;
 *   3. однословный H1 — сильный брендовый сигнал (`<h1>Dentland</h1>`);
 *   4. бренд из title до разделителя (`Stripe - Financial Infrastructure`);
 *   5. H1 любой длины — только как fallback;
 *   6. домен без TLD — **опционально**: для датасета выключен, потому что
 *      `clinic.ge → Clinic` — догадка, а не спарсенное имя.
 *
 * Модуль чистый: ни сети, ни DOM, ни `node:`.
 */

import type { SiteFacts } from './types';

export type CompanyNameSource = 'jsonld' | 'og:site_name' | 'h1' | 'title' | 'domain';

export interface CompanyNameMatch {
  name: string;
  source: CompanyNameSource;
}

export interface CompanyNameOptions {
  /**
   * `true` (по умолчанию) — домен как last resort, как в отчёте AEO.
   * `false` — домен не считается именем: пустая ячейка честнее выдумки.
   */
  domainFallback?: boolean;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Кандидат в `Organization.name`: короткое имя, не слоган.
 *
 * H1 и title на реальных сайтах часто оказываются предложением
 * («The React Framework for the Web», «Наймите команду AI-агентов…»).
 * Отсекаем длину, число слов, вопросительные/восклицательные знаки и длинные
 * тире. Точку оставляем: `mono.`, `Next.js`, `Vercel Inc.` — нормальные имена.
 */
function organizationNameCandidate(value: string | null | undefined): string | null {
  const text = collapse(value ?? '').replace(/^[\s"'«»“”]+|[\s"'«»“”]+$/g, '');
  if (!text) return null;
  if (text.length > 30) return null;
  if (/[!?;]/.test(text)) return null;
  if (/[—–|·]/.test(text)) return null;
  if (/\.\s/.test(text)) return null;

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > 4) return null;

  return text;
}

/** Первый сегмент title до разделителя — обычно бренд, а не слоган. */
function titleNameCandidate(title: string): string | null {
  // ASCII-дефис режем только с пробелами: `e-commerce` — часть бренда,
  // а `Stripe - Financial Infrastructure` — разделитель.
  const first = title.split(/\s*[|—–·]\s*|\s+-\s+/)[0] ?? '';
  return organizationNameCandidate(first);
}

/** Домен — last resort: `clinic.ge` → `Clinic`, `blog.clinic.ge` → `Clinic`. */
function domainNameCandidate(origin: string): string | null {
  try {
    const host = new URL(origin).hostname.toLowerCase().replace(/^www\./, '');
    const labels = host.split('.').filter(Boolean);
    if (labels.length < 2) return null;

    const commonSecondLevel = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu']);
    let index = labels.length - 2;
    if (commonSecondLevel.has(labels[index]) && index > 0) index -= 1;

    const base = labels[index];
    if (!base) return null;
    return organizationNameCandidate(base.charAt(0).toUpperCase() + base.slice(1));
  } catch {
    return null;
  }
}

/**
 * Имя компании из фактов сайта. `null` — имени нет (например, страница не
 * прочитана и домен-фолбэк выключен).
 */
export function companyNameFromFacts(
  facts: SiteFacts,
  options: CompanyNameOptions = {},
): CompanyNameMatch | null {
  const org = facts.jsonLd.organization;

  const orgName = organizationNameCandidate(org?.name);
  if (orgName) return { name: orgName, source: 'jsonld' };

  const siteName = organizationNameCandidate(facts.siteName);
  if (siteName) return { name: siteName, source: 'og:site_name' };

  const h1 = organizationNameCandidate(facts.h1);
  if (h1 && h1.split(/\s+/).length === 1) return { name: h1, source: 'h1' };

  const titleName = titleNameCandidate(facts.title);
  if (titleName) return { name: titleName, source: 'title' };

  if (h1) return { name: h1, source: 'h1' };

  if (options.domainFallback ?? true) {
    const domainName = domainNameCandidate(facts.origin);
    if (domainName) return { name: domainName, source: 'domain' };
  }

  return null;
}
