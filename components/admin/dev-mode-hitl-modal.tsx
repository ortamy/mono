'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, MapPin } from 'lucide-react';

import type { DevProposal } from '@/lib/admin/dev-mode';
import { cn } from '@/lib/utils';
import DevModeSurface from './dev-mode-surface';
import { useAdminI18n } from './i18n';

/**
 * «Нужно решение» — очередь HITL-предложений.
 *
 * Каждое предложение — контракт между агентом и человеком: `before/after`
 * показываются до одобрения, а решение уходит на сервер с `expectedVersion`
 * (защита от применения устаревшего диффа — 409 обрабатывает провайдер).
 * «Показать» ведёт в модалку превью: там элемент подсвечивается, но сайт не
 * меняется, пока правку не одобрили.
 */

export interface DevModeHitlModalProps {
  open: boolean;
  onClose: () => void;
  /** Только предложения в статусе `proposed` (фильтрует провайдер). */
  proposals: DevProposal[];
  pendingId: string | null;
  error: string;
  onDecide: (proposal: DevProposal, decision: 'approve' | 'reject') => void;
  onLocate: (proposal: DevProposal) => void;
}

export default function DevModeHitlModal({
  open,
  onClose,
  proposals,
  pendingId,
  error,
  onDecide,
  onLocate,
}: DevModeHitlModalProps) {
  const { t } = useAdminI18n();
  const copy = t.devMode.hitl;
  const [diffOpen, setDiffOpen] = useState<Record<string, boolean>>({});

  return (
    <DevModeSurface
      open={open}
      onClose={onClose}
      title={t.devMode.surface.hitl.title}
      description={t.devMode.surface.hitl.description}
      size="md"
    >
      {error && (
        <p role="status" aria-live="polite" className="border-b border-agentos-line px-4 py-1.5 text-[11px] text-agentos-down">
          {error}
        </p>
      )}

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {proposals.length === 0 ? (
          <p className="py-6 text-[12.5px] text-agentos-muted">{copy.empty}</p>
        ) : (
          proposals.map((proposal) => {
            const openDiff = Boolean(diffOpen[proposal.id]);
            const busy = pendingId === proposal.id;

            return (
              <article
                key={proposal.id}
                className="rounded-agentos border border-agentos-line bg-agentos-bg p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-medium text-agentos-ink">{proposal.agentName}</p>
                    <p className="mt-0.5 truncate font-mono text-[10.5px] text-agentos-subtle">
                      {proposal.targetPath} · {proposal.selector}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full border px-2 py-px text-[10px]',
                      proposal.severity === 'critical'
                        ? 'border-agentos-down/40 bg-agentos-down/5 text-agentos-down'
                        : 'border-agentos-line bg-agentos-soft text-agentos-muted',
                    )}
                  >
                    {copy.severity[proposal.severity]}
                  </span>
                </div>

                <p className="mt-1.5 text-[11.5px] leading-[1.5] text-agentos-muted">{proposal.rationale}</p>

                {openDiff && (
                  <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                    <div className="rounded-control border border-agentos-line bg-agentos-card p-2">
                      <p className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">{copy.before}</p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-[1.5] text-agentos-muted">
                        {proposal.before}
                      </p>
                    </div>
                    <div className="rounded-control border border-agentos-line bg-agentos-card p-2">
                      <p className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">{copy.after}</p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-[1.5] text-agentos-ink">
                        {proposal.after}
                      </p>
                    </div>
                  </div>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDiffOpen((prev) => ({ ...prev, [proposal.id]: !prev[proposal.id] }))}
                    className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line px-2 text-[11px] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {openDiff ? (
                      <ChevronUp size={12} strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={12} strokeWidth={1.8} aria-hidden="true" />
                    )}
                    {openDiff ? copy.hideDiff : copy.showDiff}
                  </button>

                  <button
                    type="button"
                    onClick={() => onLocate(proposal)}
                    className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line px-2 text-[11px] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    <MapPin size={12} strokeWidth={1.8} aria-hidden="true" />
                    {copy.locate}
                  </button>

                  <button
                    type="button"
                    onClick={() => onDecide(proposal, 'approve')}
                    disabled={busy}
                    className="ml-auto inline-flex h-7 items-center whitespace-nowrap rounded-control bg-agentos-ink px-2.5 text-[11px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
                  >
                    {busy ? copy.pending : copy.approve}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDecide(proposal, 'reject')}
                    disabled={busy}
                    className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line px-2.5 text-[11px] text-agentos-muted transition-colors hover:border-agentos-down/40 hover:text-agentos-down focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
                  >
                    {copy.reject}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </DevModeSurface>
  );
}
