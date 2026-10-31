'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Boxes, Check, Cpu, Info, Percent } from 'lucide-react';

import { Card, Eyebrow } from '@/components/dashboard/ui';
import {
  PARTNER_TRACKS,
  formatTierPrice,
  formatUsd,
  type PartnerProductId,
} from '@/lib/partner-tiers';
import { cn } from '@/lib/utils';

const TRACK_ICONS = { widgets: Boxes, agentos: Cpu } as const;

/**
 * Калькулятор дохода партнёра на /partners.
 *
 * Клиентский, потому что вкладки переключаются без перезагрузки. Данные — из
 * `lib/partner-tiers.ts`; страница остаётся серверной. Вкладки ARIA: стрелки,
 * Home/End и roving tabindex, панели отрисованы обе и скрыты через `hidden`,
 * чтобы Agent OS-уровни попадали в статический HTML и в SEO.
 */
export function CommissionCalculator() {
  const [activeId, setActiveId] = useState<PartnerProductId>('widgets');
  const baseId = useId();
  const tabRefs = useRef<Partial<Record<PartnerProductId, HTMLButtonElement | null>>>({});

  const activeIndex = PARTNER_TRACKS.findIndex((track) => track.id === activeId);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const lastIndex = PARTNER_TRACKS.length - 1;
    let nextIndex: number;

    if (event.key === 'ArrowRight') {
      nextIndex = activeIndex === lastIndex ? 0 : activeIndex + 1;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = activeIndex === 0 ? lastIndex : activeIndex - 1;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = lastIndex;
    } else {
      return;
    }

    event.preventDefault();
    const nextTrack = PARTNER_TRACKS[nextIndex];
    setActiveId(nextTrack.id);
    tabRefs.current[nextTrack.id]?.focus();
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Eyebrow>Сколько это в деньгах</Eyebrow>
          <p className="mt-2 text-[13px] leading-[1.55] text-agentos-muted">
            Выберите продукт — покажем ставку и выплату по каждому уровню.
          </p>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-ink">
          <Percent size={18} strokeWidth={1.7} aria-hidden="true" />
        </span>
      </div>

      <div
        role="tablist"
        aria-label="Продукт партнёрской программы"
        className="mt-5 flex border-b border-agentos-line"
        onKeyDown={handleKeyDown}
      >
        {PARTNER_TRACKS.map((track) => {
          const Icon = TRACK_ICONS[track.id];
          const isActive = track.id === activeId;

          return (
            <button
              key={track.id}
              ref={(node) => {
                tabRefs.current[track.id] = node;
              }}
              id={`${baseId}-tab-${track.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`${baseId}-panel-${track.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActiveId(track.id)}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 px-2 py-2.5 text-[12px] transition-colors duration-200',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
                isActive
                  ? 'border-agentos-ink font-medium text-agentos-ink'
                  : 'border-transparent text-agentos-muted hover:border-agentos-line hover:text-agentos-ink',
              )}
            >
              <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
              {track.label}
            </button>
          );
        })}
      </div>

      {PARTNER_TRACKS.map((track) => (
        <div
          key={track.id}
          id={`${baseId}-panel-${track.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${track.id}`}
          tabIndex={0}
          hidden={track.id !== activeId}
          className="mt-4 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-card"
        >
          <ul className="divide-y divide-agentos-line">
            {track.tiers.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-agentos-ink">{item.name}</p>
                  <p className="mt-0.5 text-[11px] tabular-nums text-agentos-subtle">
                    {formatTierPrice(item)}
                    {item.priceSuffix ?? ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="rounded-control bg-agentos-soft px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-agentos-ink">
                    {item.rate}%
                  </span>
                  <span className="text-right">
                    <span className="block text-[15px] font-semibold leading-tight tabular-nums text-agentos-ink">
                      {formatUsd(item.payout, { cents: !Number.isInteger(item.payout) })}
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-tight text-agentos-subtle">
                      {item.payoutSuffix}
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>

          <p className="mt-4 flex items-start gap-2 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12px] leading-[1.55] text-agentos-subtle">
            <Info size={13} strokeWidth={1.8} aria-hidden="true" className="mt-0.5 shrink-0" />
            {track.note}
          </p>

          <p className="mt-3 flex items-start gap-2 text-[11px] leading-[1.55] text-agentos-subtle">
            <Check
              size={12}
              strokeWidth={2}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-agentos-up"
            />
            Ставка фиксируется за клиентом и не меняется задним числом.
          </p>
        </div>
      ))}
    </Card>
  );
}
