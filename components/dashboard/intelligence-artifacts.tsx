'use client';

import { useEffect, useState } from 'react';

import { localeTag } from '@/lib/i18n';
import type {
  ClientCompetitor,
  ClientVisualAudit,
} from '@/lib/intelligence/types';
import { useDashboardI18n } from './i18n';

/**
 * Материалы анализа в кабинете: визуальный аудит и конкурентные заметки.
 *
 * Данные приходят из `/api/dashboard/intelligence`, который сам решает, что
 * отдавать: сервер не отправляет закрытый уровень даже в скрытом поле. Поэтому
 * компонент не дублирует правило доступа — он только рисует `locked` и пустоту.
 *
 * Отдельный компонент, а не часть настроек: он делает сетевой запрос, а карточка
 * настроек должна оставаться лёгкой и работать без него.
 */
export function IntelligenceArtifacts() {
  const { lang, t } = useDashboardI18n();
  const [visualAudit, setVisualAudit] = useState<ClientVisualAudit | null>(null);
  const [competitors, setCompetitors] = useState<ClientCompetitor[]>([]);
  const [locked, setLocked] = useState({ visualAudit: false, competitors: false });
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch('/api/dashboard/intelligence', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        const payload: unknown = await response.json().catch(() => null);
        if (cancelled) return;

        if (!response.ok || !payload || typeof payload !== 'object') {
          setError(t.settings.intelligenceArtifactsError);
          setLoading(false);
          return;
        }

        const data = payload as {
          available?: boolean;
          visualAudit?: ClientVisualAudit | null;
          competitors?: ClientCompetitor[];
          locked?: { visualAudit?: boolean; competitors?: boolean };
        };

        setVisualAudit(data.visualAudit ?? null);
        setCompetitors(Array.isArray(data.competitors) ? data.competitors : []);
        setAvailable(data.available !== false);
        setLocked({
          visualAudit: data.locked?.visualAudit === true,
          competitors: data.locked?.competitors === true,
        });
        setLoading(false);
      } catch {
        if (cancelled) return;
        setError(t.settings.intelligenceArtifactsError);
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [t.settings.intelligenceArtifactsError]);

  if (loading) {
    return (
      <div className="mt-4 border-t border-agentos-line pt-3">
        <div className="h-3 w-32 animate-pulse rounded-full bg-agentos-soft" />
        <div className="mt-2 h-3 w-56 animate-pulse rounded-full bg-agentos-soft" />
      </div>
    );
  }

  if (error) {
    return (
      <p role="alert" className="mt-4 border-t border-agentos-line pt-3 text-[11px] text-agentos-down">
        {error}
      </p>
    );
  }

  if (!available) {
    return (
      <p className="mt-4 border-t border-agentos-line pt-3 text-[11px] leading-[1.5] text-agentos-subtle">
        {t.settings.intelligenceArtifactsUnavailable}
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-3 border-t border-agentos-line pt-3">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h3 className="text-[12px] font-semibold text-agentos-ink">
            {t.settings.intelligenceAudit}
          </h3>
          {visualAudit && (
            <span className="text-[10.5px] text-agentos-subtle">
              {new Date(visualAudit.capturedAt).toLocaleDateString(localeTag(lang))}
            </span>
          )}
        </div>

        {locked.visualAudit ? (
          <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
            {t.settings.intelligenceAuditLocked}
          </p>
        ) : visualAudit ? (
          <div className="mt-1.5 space-y-2">
            {visualAudit.error && (
              <p className="text-[11px] leading-[1.5] text-agentos-down">{visualAudit.error}</p>
            )}
            {visualAudit.findings.length > 0 && (
              <div>
                <div className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                  {t.settings.intelligenceFindings}
                </div>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-[11.5px] leading-[1.55] text-agentos-graphite">
                  {visualAudit.findings.map((finding, index) => (
                    <li key={`${index}-${finding}`}>{finding}</li>
                  ))}
                </ul>
              </div>
            )}
            {visualAudit.signals.length > 0 && (
              <div>
                <div className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                  {t.settings.intelligenceSignals}
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] leading-[1.5] text-agentos-muted">
                  {visualAudit.signals.map((signal, index) => (
                    <li key={`${index}-${signal}`}>{signal}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
            {t.settings.intelligenceAuditEmpty}
          </p>
        )}
      </div>

      <div>
        <h3 className="text-[12px] font-semibold text-agentos-ink">
          {t.settings.intelligenceCompetitors}
        </h3>
        {locked.competitors ? (
          <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
            {t.settings.intelligenceCompetitorsLocked}
          </p>
        ) : competitors.length === 0 ? (
          <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
            {t.settings.intelligenceCompetitorsEmpty}
          </p>
        ) : (
          <ul className="mt-1.5 space-y-1.5">
            {competitors.map((competitor, index) => (
              <li key={`${index}-${competitor.name}`} className="text-[11.5px] leading-[1.55] text-agentos-graphite">
                <span className="font-medium text-agentos-ink">{competitor.name}</span>
                {competitor.website && (
                  <span className="ml-1.5 text-[10.5px] text-agentos-subtle">
                    {competitor.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                  </span>
                )}
                <span className="block text-agentos-muted">{competitor.finding}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
