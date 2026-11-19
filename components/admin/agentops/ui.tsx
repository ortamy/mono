'use client';

import { cn } from '@/lib/utils';
import { localeTag, type Language } from '@/lib/i18n';
import type { AdminAgentOpsMessages } from '@/lib/admin-agentops-i18n';

/**
 * Общие элементы дашборда AgentOps: форматирование, бейджи и KPI.
 *
 * Зачем отдельный файл: обзор, «Запросы» и паспорт показывают одни и те же
 * цифры. Если бы каждый форматировал сам, «1 ms» в одном месте и «1 ms» с
 * другим округлением в другом выглядели бы как разные продукты.
 */

export function statusTone(statusClass: string): string {
  if (statusClass === '2xx') return 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText';
  if (statusClass === '4xx') return 'border-agentos-warn/40 bg-agentos-warn/10 text-agentos-warn';
  return 'border-agentos-downLine bg-agentos-downSoft text-agentos-down';
}

export function tierTone(tier: number): string {
  if (tier >= 2) return 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText';
  if (tier === 1) return 'border-agentos-line bg-agentos-bg text-agentos-graphite';
  return 'border-agentos-line bg-agentos-bg text-agentos-subtle';
}

export function tierLabel(tier: number, copy: AdminAgentOpsMessages): string {
  if (tier >= 2) return copy.tierVerified;
  if (tier === 1) return copy.tierClaimed;
  return copy.tierUnknown;
}

export function shortTime(iso: string, lang: Language): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleTimeString(localeTag(lang), {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function dayLabel(dateKey: string, lang: Language): string {
  const ms = Date.parse(`${dateKey}T12:00:00`);
  if (!Number.isFinite(ms)) return dateKey;
  return new Date(ms).toLocaleDateString(localeTag(lang), { day: '2-digit', month: 'short' });
}

export function dateTimeLabel(iso: string | null, lang: Language): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function usdc(value: number, lang: Language): string {
  return value.toLocaleString(localeTag(lang), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function latency(value: number | null): string {
  return value === null ? '—' : `${value} ms`;
}

export function pct(value: number | null, lang: Language): string {
  return value === null
    ? '—'
    : `${value.toLocaleString(localeTag(lang), {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })}%`;
}

export function TierBadge({
  tier,
  copy,
  title,
}: {
  tier: number;
  copy: AdminAgentOpsMessages;
  title?: string;
}) {
  return (
    <span
      className={cn(
        'rounded-[4px] border px-1.5 py-[1px] text-[9.5px] font-medium',
        tierTone(tier),
      )}
      title={title}
    >
      {tierLabel(tier, copy)}
    </span>
  );
}

/** Карточка KPI: одна цифра, подпись и (опционально) пояснение. */
export function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'down';
}) {
  return (
    <div className="rounded-agentos border border-agentos-line bg-agentos-bg px-3 py-2.5">
      <div className="text-[9.5px] uppercase tracking-[0.08em] text-agentos-subtle">{label}</div>
      <div
        className={cn(
          'mt-1 text-[20px] font-semibold leading-none tabular-nums',
          tone === 'down' ? 'text-agentos-down' : 'text-agentos-ink',
        )}
      >
        {value}
      </div>
      {hint ? <div className="mt-1 text-[10px] leading-[1.45] text-agentos-faint">{hint}</div> : null}
    </div>
  );
}

/** Пилюля HTTP-статуса: цвет и цифра в одном месте для всех таблиц. */
export function StatusPill({ code, statusClass }: { code: number; statusClass: string }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-[4px] border px-1.5 py-[1px] text-[9.5px] font-medium tabular-nums',
        statusTone(statusClass),
      )}
    >
      {code}
    </span>
  );
}
