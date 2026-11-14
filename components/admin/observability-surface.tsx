'use client';

import { useState, type KeyboardEvent } from 'react';
import { Activity, ServerCog, Wallet } from 'lucide-react';

import { ADMIN_FINOPS_EN, ADMIN_FINOPS_RU } from '@/lib/admin-finops-i18n';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import FinopsPanel from './finops-panel';
import { OpsPanel } from './ops-panel';
import ObservabilityTimeline from './observability-timeline';

/**
 * Поверхность раздела `/admin/observability`: три подтаба — «Трейсы» (журнал
 * прогонов), «FinOps» (деньги) и «Ops» (LLM, ошибки API, warnings).
 *
 * Ops переехал сюда из «Аналитики»: технический контур не должен стоять рядом
 * с MRR и воронкой. Панель делает свой запрос `/api/admin/metrics` при
 * открытии; страница отдельная, общего polling у неё нет.
 */

type SurfaceTab = 'traces' | 'finops' | 'ops';

const TAB_ORDER: readonly SurfaceTab[] = ['traces', 'finops', 'ops'];

export default function ObservabilitySurface() {
  const { lang } = useAdminI18n();
  const copy = lang === 'en' ? ADMIN_FINOPS_EN : ADMIN_FINOPS_RU;
  const [tab, setTab] = useState<SurfaceTab>('traces');

  const tabs = [
    { id: 'traces' as const, label: copy.surface.traces, icon: Activity },
    { id: 'finops' as const, label: copy.surface.finops, icon: Wallet },
    { id: 'ops' as const, label: copy.surface.ops, icon: ServerCog },
  ];

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = TAB_ORDER.indexOf(tab);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const next = TAB_ORDER[(current + delta + TAB_ORDER.length) % TAB_ORDER.length];
    setTab(next);
    document.getElementById(`admin-surface-tab-${next}`)?.focus();
  }

  return (
    <div className="space-y-3">
      <div
        role="tablist"
        aria-label={copy.surface.aria}
        className="inline-flex flex-wrap items-center gap-1 rounded-full border border-agentos-line bg-agentos-card p-1"
        onKeyDown={handleTabKeyDown}
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const isActive = tab === item.id;

          return (
            <button
              key={item.id}
              id={`admin-surface-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`admin-surface-panel-${item.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setTab(item.id)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                isActive
                  ? 'bg-agentos-ink text-agentos-inverseInk'
                  : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
              )}
            >
              <Icon size={13} strokeWidth={1.8} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div
        id="admin-surface-panel-traces"
        role="tabpanel"
        aria-labelledby="admin-surface-tab-traces"
        hidden={tab !== 'traces'}
      >
        {tab === 'traces' ? <ObservabilityTimeline /> : null}
      </div>

      <div
        id="admin-surface-panel-finops"
        role="tabpanel"
        aria-labelledby="admin-surface-tab-finops"
        hidden={tab !== 'finops'}
      >
        <FinopsPanel active={tab === 'finops'} />
      </div>

      <div
        id="admin-surface-panel-ops"
        role="tabpanel"
        aria-labelledby="admin-surface-tab-ops"
        hidden={tab !== 'ops'}
      >
        {tab === 'ops' ? <OpsPanel /> : null}
      </div>
    </div>
  );
}
