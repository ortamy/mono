'use client';

import { Plus, Search, Waypoints } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  PALETTE_MIME,
  type AdminGraphAgent,
  type PalettePayload,
} from '@/lib/admin/graph-client';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';

/**
 * Палитра агентов для drag & drop.
 *
 * HTML5 drag не работает на touch, поэтому у каждого элемента есть кнопка
 * «Добавить»: она же нужна клавиатуре. MIME-тип `PALETTE_MIME` читает холст;
 * `text/plain` — запасной вариант для браузеров, которые чистят кастомные типы.
 */

export default function NodePalette({
  agents,
  loading,
  onAddAgent,
  onAddHitl,
}: {
  agents: AdminGraphAgent[];
  loading: boolean;
  onAddAgent: (agent: AdminGraphAgent) => void;
  onAddHitl: () => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.pipelines.palette;
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    if (!value) return agents;
    return agents.filter(
      (agent) =>
        agent.name.toLowerCase().includes(value) || agent.slug.toLowerCase().includes(value),
    );
  }, [agents, query]);

  const dragStart = (
    event: React.DragEvent<HTMLDivElement>,
    payload: PalettePayload,
  ) => {
    const serialized = JSON.stringify(payload);
    event.dataTransfer.setData(PALETTE_MIME, serialized);
    // Запасной тип: некоторые браузеры/расширения вычищают кастомный MIME.
    event.dataTransfer.setData('text/plain', serialized);
    event.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <section
      aria-labelledby="admin-pipelines-palette"
      className="rounded-agentos border border-agentos-line bg-agentos-card"
    >
      <div className="border-b border-agentos-line px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3
            id="admin-pipelines-palette"
            className="text-[12px] font-medium text-agentos-ink"
          >
            {copy.title}
          </h3>
          <span className="font-mono text-[10px] text-agentos-subtle">{agents.length}</span>
        </div>
        <p className="mt-0.5 text-[10.5px] leading-[1.45] text-agentos-muted">{copy.hint}</p>

        <label className="mt-2 block">
          <span className="sr-only">{copy.searchLabel}</span>
          <span className="relative block">
            <Search
              size={13}
              strokeWidth={1.8}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-agentos-subtle"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.searchPlaceholder}
              className="h-8 w-full rounded-control border border-agentos-line bg-agentos-bg pl-7 pr-2 text-[11.5px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/30 focus:outline-none focus:ring-2 focus:ring-agentos-ink/15"
            />
          </span>
        </label>
      </div>

      <div className="max-h-[320px] overflow-y-auto p-2">
        <div
          draggable
          onDragStart={(event) =>
            dragStart(event, { kind: 'hitl' })
          }
          className="mb-2 flex items-center gap-2 rounded-control border border-dashed border-agentos-warn bg-agentos-soft px-2.5 py-2"
        >
          <Waypoints
            size={15}
            strokeWidth={1.8}
            aria-hidden="true"
            className="shrink-0 text-agentos-ink"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-medium text-agentos-ink">{copy.hitl}</p>
            <p className="truncate text-[10px] text-agentos-muted">{copy.hitlHint}</p>
          </div>
          <button
            type="button"
            onClick={onAddHitl}
            aria-label={`${copy.add} ${copy.hitl}`}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-control border border-agentos-line bg-agentos-card px-2 text-[10.5px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <Plus size={12} strokeWidth={2} aria-hidden="true" />
            {copy.add}
          </button>
        </div>

        <p className="px-1 pb-1 text-[9.5px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          {copy.agents}
        </p>

        {loading ? (
          <p className="px-1 py-3 text-[11px] text-agentos-muted">{copy.loading}</p>
        ) : filtered.length === 0 ? (
          <p className="px-1 py-3 text-[11px] text-agentos-muted">{copy.empty}</p>
        ) : (
          <ul className="space-y-1">
            {filtered.map((agent) => (
              <li key={agent.slug}>
                <div
                  draggable
                  onDragStart={(event) =>
                    dragStart(event, {
                      kind: 'agent',
                      agentSlug: agent.slug,
                      agentName: agent.name,
                    })
                  }
                  className="group flex items-center gap-2 rounded-control border border-transparent px-2.5 py-1.5 transition-colors hover:border-agentos-line hover:bg-agentos-soft"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'h-1.5 w-1.5 shrink-0 rounded-full',
                      agent.status === 'running' ? 'bg-agentos-up' : 'bg-agentos-line',
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-medium text-agentos-ink">
                      {agent.name}
                    </p>
                    <p className="truncate font-mono text-[9.5px] text-agentos-subtle">
                      {agent.slug}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddAgent(agent)}
                    aria-label={copy.addAria(agent.name)}
                    title={copy.addAria(agent.name)}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-agentos-subtle transition-colors hover:bg-agentos-card hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    <Plus size={13} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
