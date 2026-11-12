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
import { fetchB2aFacts } from '@/lib/site-facts/b2a';
import { parseSiteFacts } from '@/lib/site-facts/parse';
import type { SiteFacts } from '@/lib/site-facts/types';

import { scoreB2aFacts } from './b2a';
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

export interface AeoScanOptions {
  /**
   * Дополнительный B2A-слой: OpenAPI/Swagger, цены, x402. Только для профиля
   * `b2a-readiness`; AEO/Web3 не должны платить за это сетью и временем.
   */
  b2a?: boolean;
}

export async function runAeoScan(
  rawUrl: string,
  options: AeoScanOptions = {},
): Promise<AeoScanResult> {
  const normalized = normalizeAuditUrl(rawUrl);
  const snapshot = await fetchSiteSnapshot(normalized);
  const facts = parseSiteFacts(snapshot);
  const result = scoreFacts(facts);

  /*
   * B2A-слой запускаем только по флагу и только на прочитанном сайте: без
   * текста/структуры проверки цен и протоколов бессмысленны. Ошибка B2A не
   * должна валить базовый скан — это надстройка, а не источник 24-балла.
   */
  let b2a = null;
  if (options.b2a && facts.ok) {
    try {
      const b2aFacts = await fetchB2aFacts(snapshot, facts);
      b2a = scoreB2aFacts(b2aFacts);
    } catch (error) {
      console.warn(
        '[aeo-audit/run] B2A checks failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
    }
  }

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
      ...(b2a ? { b2a } : {}),
    },
  };
}

export async function runAeoAudit(
  rawUrl: string,
  options: AeoScanOptions = {},
): Promise<AuditResponse> {
  return (await runAeoScan(rawUrl, options)).response;
}
