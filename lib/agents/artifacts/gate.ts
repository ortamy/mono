/**
 * Гейт артефактов по тарифу.
 *
 * Модель всегда возвращает то, что умеет, — три файла. Публиковать их клиенту
 * можно только в объёме, который он купил: Standard не получает JSON-LD,
 * Mindful — получает `llms.txt`, Super Smart — весь пакет. Гейт стоит между
 * извлечением и записью в `agent_artifacts`, поэтому запрещённый файл не
 * появляется ни в базе, ни в очереди одобрения.
 *
 * Внутренний прогон студии (`tier === null`) не ограничен: это наш собственный
 * инструмент, и тариф клиента к нему не применяется.
 *
 * Отказ не должен ломать запуск: отчёт уже сгенерирован и оплачен токенами,
 * поэтому артефакт отбрасывается с причиной, а не роняет весь ответ.
 */

import { canProduceArtifact } from '@/lib/marketplace/capabilities';
import type { MarketplaceTier } from '@/lib/marketplace/types';

import type { ArtifactKind } from '../action-types';

import type { ExtractedArtifact } from './extract';

export interface DroppedArtifact {
  kind: ArtifactKind;
  path: string;
  /** Человекочитаемая причина для аудита и ответа роута. */
  reason: string;
}

export interface GatedArtifacts {
  allowed: ExtractedArtifact[];
  dropped: DroppedArtifact[];
}

/**
 * Отфильтровать пакет по возможностям тарифа.
 *
 * `tier === null` — внутренний запуск студии без ограничений.
 */
export function gateArtifactsByTier(
  artifacts: readonly ExtractedArtifact[],
  tier: MarketplaceTier | null,
): GatedArtifacts {
  if (!tier) return { allowed: [...artifacts], dropped: [] };

  const allowed: ExtractedArtifact[] = [];
  const dropped: DroppedArtifact[] = [];

  for (const artifact of artifacts) {
    // `ArtifactKind` и ключи `ARTIFACT_CAPABILITY` — один и тот же набор
    // литералов; если виды разойдутся, TypeScript поймает это на вызове.
    if (canProduceArtifact(tier, artifact.kind)) {
      allowed.push(artifact);
      continue;
    }
    dropped.push({
      kind: artifact.kind,
      path: artifact.path,
      reason: `Тариф ${tier} не включает ${artifact.kind}. Файл не сохранён и в очередь не попал.`,
    });
  }

  return { allowed, dropped };
}
