import { normalizeLeadSegment, type LeadSegment } from './segments';

/**
 * Сегмент, переданный формой в query (`/contact?segment=mid`).
 *
 * Почему не `useSearchParams`: формы живут на статических страницах (/contact,
 * /en/contact, /for-small-business). В Next 16 хук требует Suspense-границы и
 * переводит поддерево в CSR — в этом репозитории так уже решено для партнёрских
 * ссылок (`components/partners/ref-capture.tsx`). `window.location.search` при
 * сабмите — тот же источник без побочных эффектов для сборки.
 *
 * Валидация на клиенте: чужое значение (`?segment=gov`) превращается в
 * `unknown`, а не уходит в API и не роняет заявку. `unknown` сервер сам
 * провалит к pathname/обороту (`lib/leads/attribution.ts`).
 */
export function segmentFromSearch(search: string | null | undefined): LeadSegment {
  if (!search) return 'unknown';
  try {
    return normalizeLeadSegment(new URLSearchParams(search).get('segment'));
  } catch {
    return 'unknown';
  }
}

/** Текущий query браузера; на сервере — `unknown` (формы клиентские). */
export function currentLeadSegment(): LeadSegment {
  if (typeof window === 'undefined') return 'unknown';
  return segmentFromSearch(window.location.search);
}
