import { Bot } from 'lucide-react';
import { agenticCopy, type AgenticLang } from './copy';

/**
 * Decorative hero dashboard: a dark monochrome status panel that shows the
 * product promise (an agent executing work against live systems) without
 * introducing a second colour system. Hidden from assistive tech — the copy
 * beside it carries the message.
 */
function Sparkline() {
  return (
    <svg viewBox="0 0 320 84" className="mt-3 h-[92px] w-full" aria-hidden="true">
      <defs>
        <linearGradient id="agentic-chart-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M0 28H320M0 56H320" stroke="#ffffff" strokeOpacity="0.06" />
      <path
        d="M0 66 L40 56 L80 61 L120 42 L160 49 L200 30 L240 35 L280 20 L320 24 L320 84 L0 84 Z"
        fill="url(#agentic-chart-fill)"
      />
      <path
        d="M0 66 L40 56 L80 61 L120 42 L160 49 L200 30 L240 35 L280 20 L320 24"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.72"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function AgentDashboard({ lang }: { lang: AgenticLang }) {
  const { dashboard } = agenticCopy(lang);

  return (
    <div className="relative mx-auto w-full max-w-[440px] lg:max-w-none" aria-hidden="true">
      <div className="overflow-hidden rounded-[14px] border border-white/10 bg-[#0A0A0A] text-white shadow-[0_30px_80px_-40px_rgba(10,10,10,0.55)]">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-[8px] border border-white/10 bg-white/[0.06] text-neutral-200">
              <Bot size={15} strokeWidth={1.6} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[12px] font-medium text-white">{dashboard.runtime}</p>
              <p className="truncate text-[10px] text-neutral-500">{dashboard.runtimeSub}</p>
            </div>
          </div>
          <span className="inline-flex flex-none items-center gap-1.5 rounded-full border border-white/10 px-2 py-1 text-[9px] uppercase tracking-[0.12em] text-neutral-300">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            {dashboard.active}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-px bg-white/[0.08]">
          <div className="bg-[#0A0A0A] px-4 py-4">
            <p className="text-[10px] uppercase tracking-[0.1em] text-neutral-500">
              {dashboard.bookings}
            </p>
            <p className="mt-2 text-[32px] font-semibold leading-none tracking-[-1.5px] tabular-nums text-white">
              142
            </p>
            <p className="mt-2 text-[10px] text-neutral-500">
              {dashboard.thisWeek} <span className="text-neutral-300">+18%</span>
            </p>
          </div>
          <div className="bg-[#0A0A0A] px-4 py-4">
            <p className="text-[10px] uppercase tracking-[0.1em] text-neutral-500">
              {dashboard.avgResponse}
            </p>
            <p className="mt-2 text-[32px] font-semibold leading-none tracking-[-1.5px] tabular-nums text-white">
              1.4s
            </p>
            <p className="mt-2 text-[10px] text-neutral-500">
              {dashboard.p95} <span className="text-neutral-300">2.1s</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-px border-t border-white/[0.08] bg-white/[0.08]">
          <div className="flex items-center justify-between gap-2 bg-[#0A0A0A] px-4 py-3">
            <p className="text-[10px] text-neutral-500">{dashboard.agentStatus}</p>
            <p className="text-[10px] font-medium text-neutral-200">{dashboard.agentStatusValue}</p>
          </div>
          <div className="flex items-center justify-between gap-2 bg-[#0A0A0A] px-4 py-3">
            <p className="text-[10px] text-neutral-500">{dashboard.database}</p>
            <p className="text-[10px] font-medium text-neutral-200">{dashboard.databaseValue}</p>
          </div>
        </div>

        <div className="border-t border-white/[0.08] px-4 pb-2 pt-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] uppercase tracking-[0.1em] text-neutral-500">
              {dashboard.automationVolume}
            </p>
            <p className="text-[10px] tabular-nums text-neutral-300">+18%</p>
          </div>
          <Sparkline />
          <div className="flex justify-between text-[9px] text-neutral-600">
            {dashboard.weekdays.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
        </div>

        <div className="border-t border-white/[0.08] px-4 py-4">
          <div className="flex items-center justify-between gap-3 text-[10px]">
            <p className="text-neutral-500">{dashboard.workflowCoverage}</p>
            <p className="tabular-nums text-neutral-200">94%</p>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-[94%] rounded-full bg-white" />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] px-4 py-3 font-mono text-[9.5px] text-neutral-500">
          <span className="truncate">
            <span className="text-neutral-300">↳</span> {dashboard.trace}
            <span className="text-neutral-600"> · </span>
            {dashboard.reference}
          </span>
          <span className="flex-none text-neutral-600">0.9s</span>
        </div>
      </div>
    </div>
  );
}
