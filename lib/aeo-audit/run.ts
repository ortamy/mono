/**
 * Один прогон AEO-аудита: нормализация → снимок сайта → факты → оценка.
 *
 * Вынесено из публичного роута `/api/ai-search/audit`, чтобы платный
 * конкурентный скан считал тем же кодом и той же версией рубрики. Иначе два
 * потребителя аудита рано или поздно разъедутся в весах или парсере, и клиент
 * увидит «мой 64, а конкурент 72» посчитанными по разным методикам.
 *
 * Сеть здесь не кэшируется: вызывающая сторона решает, нужен ли кэш. Роут держит
 * in-process кэш по origin, конкурентный скан — UNIQUE-строку отчёта.
 */

import { fetchSiteSnapshot, normalizeAuditUrl } from '@/lib/site-facts/fetch';
import { parseSiteFacts } from '@/lib/site-facts/parse';
import type { SiteFacts } from '@/lib/site-facts/types';

import { scoreFacts } from './rubric';
import type { AuditResponse } from './types';

/**
 * Снимок + оценка для серверных потребителей, которым нужны `SiteFacts`.
 *
 * Публичному сканеру факты нужны для генерации поисковых запросов (title,
 * description, H1, язык). Возвращать их в HTTP-ответ нельзя: это сырой разбор
 * чужой страницы, а клиенту нужен только балл. Поэтому две функции: `runAeoScan`
 * — внутренняя, `runAeoAudit` — публичный контракт без лишнего.
 */
export interface AeoScanResult {
  response: AuditResponse;
  facts: SiteFacts;
}

export async function runAeoScan(rawUrl: string): Promise<AeoScanResult> {
  const normalized = normalizeAuditUrl(rawUrl);
  const snapshot = await fetchSiteSnapshot(normalized);
  const facts = parseSiteFacts(snapshot);
  const result = scoreFacts(facts);

  return {
    facts,
    response: {
      ok: true,
      ...result,
      checkedAt: new Date().toISOString(),
      url: {
        requested: snapshot.requestedUrl,
        final: snapshot.origin,
      },
    },
  };
}

export async function runAeoAudit(rawUrl: string): Promise<AuditResponse> {
  return (await runAeoScan(rawUrl)).response;
}
