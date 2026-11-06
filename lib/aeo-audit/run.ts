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

import { scoreFacts } from './rubric';
import type { AuditResponse } from './types';

export async function runAeoAudit(rawUrl: string): Promise<AuditResponse> {
  const normalized = normalizeAuditUrl(rawUrl);
  const snapshot = await fetchSiteSnapshot(normalized);
  const facts = parseSiteFacts(snapshot);
  const result = scoreFacts(facts);

  return {
    ok: true,
    ...result,
    checkedAt: new Date().toISOString(),
    url: {
      requested: snapshot.requestedUrl,
      final: snapshot.origin,
    },
  };
}
