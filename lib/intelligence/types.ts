/**
 * Изоморфные типы клиентских артефактов интеллекта.
 *
 * Отдельный файл без `fs` и Supabase: эти типы импортирует клиентский кабинет
 * и админская панель, а не только серверное хранилище. Иначе `artifacts.ts`
 * потянул бы Node в браузерный бандл.
 */

export const MAX_COMPETITORS = 6;

export interface ClientVisualAudit {
  /** Когда снимали; ISO. */
  capturedAt: string;
  /** Какой адрес проверяли. */
  sourceUrl: string;
  /** Проверяемые наблюдения модели. */
  findings: string[];
  /** Технические сигналы (например, отсутствие мобильной версии). */
  signals: string[];
  /** Причина деградации; null — аудит полный. */
  error: string | null;
}

export interface ClientCompetitor {
  name: string;
  website: string;
  finding: string;
}

export interface ClientIntelligenceArtifacts {
  visualAudit: ClientVisualAudit | null;
  competitors: ClientCompetitor[];
  updatedAt: string | null;
  /** `false` — таблица 071 ещё не создана. */
  available: boolean;
}
