/**
 * Адаптер клиентского отчёта к техническому экспорту.
 *
 * `lib/audit-tech.ts` умеет CSV/Markdown по `AuditResponse` — тому же контракту,
 * что у публичного сканера. Внутренний отчёт хранит только `checks` и `meta`,
 * без `categories` (они выводятся из весов проверок). Собирать второй формат
 * экспорта было бы дублированием: подставляем недостающие поля и переиспользуем
 * те же функции, поэтому PDF, CSV и публичный чек-лист не расходятся.
 *
 * Никакой сети и новых запросов: это чистое преобразование уже сохранённого.
 */

import type { AuditResponse } from '@/lib/aeo-audit/types';

import type { AeoClientReport } from './types';

/**
 * Клиентский отчёт → форма `AuditResponse` для `audit-tech`.
 *
 * `categories` намеренно пустой: `groupAuditChecks` сам считает вес и баллы
 * категории из проверок. `httpStatus: 0` — «не измеряли», а не выдуманный 200.
 */
export function clientChecksAsAudit(
  client: AeoClientReport,
  siteOrigin = '',
): AuditResponse {
  const checks = client.checks ?? [];

  return {
    ok: true,
    version: client.meta.rubricVersion,
    readable: client.score !== null,
    score: client.score,
    band: client.band,
    categories: [],
    checks,
    topIssues: [],
    meta: {
      httpStatus: client.meta.httpStatus ?? 0,
      jsRendered: false,
      truncated: false,
      ...(client.meta.cap !== null ? { cap: client.meta.cap } : {}),
    },
    checkedAt: client.meta.checkedAt,
    url: {
      requested: client.meta.requestedUrl || siteOrigin,
      final: client.meta.finalUrl || siteOrigin,
    },
  };
}
