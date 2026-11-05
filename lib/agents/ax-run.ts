/**
 * Общий пайплайн AX-артефактов: отчёт → извлечение → гейт → пакет → очередь.
 *
 * Зачем отдельный модуль. Логика одинакова для админского запуска
 * (`/api/admin/agents/run`) и клиентского (`/api/dashboard/marketplace/agents/run`):
 * разница только в источнике `accountId/productId/tier` и в том, кому можно
 * показывать черновики. Две копии разошлись бы на первом же изменении контракта
 * публикации — а именно здесь живут деньги: тариф режет пакет, а очередь
 * одобрения доказывает, что опубликован тот же файл (sha256).
 *
 * Модуль ничего не знает про HTTP: роуты решают, что делать с отказом гейта
 * (сохранить отчёт и показать причину), а здесь — только побочные эффекты в
 * рамках уже разрешённого запуска.
 */

import { extractAxArtifacts, gateArtifactsByTier, type DroppedArtifact } from './artifacts';
import * as store from './store';
import { draftAction } from './tools/action-tools';
import { recordTraceEvent } from './trace';
import type { Agent, AxDesignerBrief } from './types';
import type { MarketplaceTier } from '@/lib/marketplace/types';

/** Минимальная проекция файла для ответа/аудита: содержимое остаётся в базе. */
export interface AxArtifactRef {
  id: string;
  kind: string;
  path: string;
  version: number;
}

export interface PersistAxArtifactsInput {
  agent: Agent;
  runId: string;
  reportText: string;
  brief: AxDesignerBrief;
  accountId: string | null;
  productId: string | null;
  /** `null` — внутренний прогон студии: гейт по тарифу не применяется. */
  tier: MarketplaceTier | null;
  /** Трейс прогона (092): связывает файлы с шагами и стоимостью. */
  traceId?: string | null;
}

export interface PersistAxArtifactsResult {
  artifacts: AxArtifactRef[];
  /** id черновиков публикации в Action Queue. */
  draftIds: string[];
  /** Файлы, которые тариф не разрешил; причина — в `reason`. */
  dropped: DroppedArtifact[];
  /** Причина, по которой пакет не создан; `null` — всё сохранилось. */
  error: string | null;
}

/**
 * Ключ пакета: хост + режим (`clinic.example:contract`).
 *
 * Версии считаются внутри ключа, поэтому повторный аудит того же сайта не
 * смешивается с другим клиентом, а «пакет» остаётся одним объектом истории.
 */
function artifactKeyFor(brief: AxDesignerBrief): string {
  if (brief.mode === 'orchestration') return `ax-repo:${brief.mode}`;
  try {
    return `${new URL(brief.target).host}:${brief.mode}`;
  } catch {
    // Бриф провалидирован роутом; сюда попадает только экзотика.
    return `unknown:${brief.mode}`;
  }
}

/**
 * Сохранить пакет и поставить публикацию в очередь.
 *
 * Никогда не бросает: отчёт уже записан и оплачен, поэтому ошибка пакета — это
 * `error` в результате, а не 500. Гейт тарифа применяется до записи, чтобы
 * запрещённый файл не появился ни в базе, ни в очереди.
 */
export async function persistAxArtifacts(
  input: PersistAxArtifactsInput,
): Promise<PersistAxArtifactsResult> {
  const artifacts: AxArtifactRef[] = [];
  const draftIds: string[] = [];
  let dropped: DroppedArtifact[] = [];
  let error: string | null = null;

  const extracted = extractAxArtifacts(input.reportText);
  if (!extracted.ok) {
    return {
      artifacts,
      draftIds,
      dropped,
      error: extracted.issues.join('; ').slice(0, 300) || 'артефакты не найдены',
    };
  }

  const gated = gateArtifactsByTier(extracted.artifacts, input.tier);
  dropped = gated.dropped;

  if (gated.allowed.length === 0) {
    return {
      artifacts,
      draftIds,
      dropped,
      error:
        dropped.map((row) => row.reason).join('; ').slice(0, 300) ||
        'тариф не разрешает ни одного артефакта',
    };
  }

  const artifactsStartedAt = Date.now();
  try {
    const saved = await store.createAgentArtifacts(
      gated.allowed.map((artifact) => ({
        agentSlug: input.agent.slug,
        artifactKey: artifactKeyFor(input.brief),
        kind: artifact.kind,
        path: artifact.path,
        content: artifact.content,
        sourceRunId: input.runId,
        accountId: input.accountId,
        productId: input.productId,
      })),
    );

    for (const artifact of saved) {
      artifacts.push({
        id: artifact.id,
        kind: artifact.kind,
        path: artifact.path,
        version: artifact.version,
      });
      if (input.traceId) {
        void recordTraceEvent({
          traceId: input.traceId,
          runId: input.runId,
          agentSlug: input.agent.slug,
          accountId: input.accountId,
          name: 'generate_artifact',
          startTime: new Date(artifactsStartedAt),
          endTime: new Date(),
          durationMs: Date.now() - artifactsStartedAt,
          status: 'ok',
          attributes: {
            kind: artifact.kind,
            path: artifact.path,
            bytes: artifact.bytes,
            version: artifact.version,
            sha256: artifact.sha256.slice(0, 16),
          },
        });
      }
      try {
        const draft = await draftAction(
          input.agent.id,
          input.accountId,
          'publish_artifact',
          {
            kind: 'publish_artifact',
            artifactId: artifact.id,
            artifactKind: artifact.kind,
            artifactKey: artifact.artifactKey,
            path: artifact.path,
            sha256: artifact.sha256,
            bytes: artifact.bytes,
            preview: artifact.content.slice(0, 600),
          },
          // Одно одобрение на файл; повторный прогон с тем же содержимым вернёт
          // существующий черновик, а не второй.
          { dedupeKey: `ax-artifact:${artifact.id}` },
        );
        draftIds.push(draft.id);
      } catch (draftError) {
        console.warn(
          '[agents/ax-run] artifact draft failed:',
          draftError instanceof Error ? draftError.message.slice(0, 200) : draftError,
        );
      }
    }
  } catch (saveError) {
    error =
      saveError instanceof Error ? saveError.message.slice(0, 300) : 'не удалось сохранить артефакты';
    console.warn('[agents/ax-run] artifact save failed:', error);
  }

  return { artifacts, draftIds, dropped, error };
}
