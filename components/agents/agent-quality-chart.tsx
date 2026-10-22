/**
 * Заглушка для графика качества.
 * Recharts удален из-за проблем с совместимостью в Next.js 16 + Turbopack.
 * Визуально карточка сохранена.
 */
'use client';

import { AGENT_MONO, AGENT_THEME, AgentBadge, AgentCard } from '@/components/design/agent-ui';

const MONO = AGENT_MONO;

export function QualityChart() {
  return (
    <AgentCard className="flex min-h-0 flex-col gap-[0.6cqw] overflow-hidden">
      <div
        className="truncate"
        style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}
      >
        Качество ответов · неделя
      </div>
      
      {/* Визуальная заглушка вместо графика */}
      <div className="flex min-h-[150px] flex-1 items-center justify-center rounded-md border border-dashed border-agentos-line bg-black/20">
        <span className="text-sm text-neutral-500 font-mono">График временно недоступен</span>
      </div>

      <div className="flex flex-wrap items-center gap-[0.6cqw]">
        <AgentBadge variant="success">+10 п.п. за неделю</AgentBadge>
        <AgentBadge variant="soft">без правок · 75%</AgentBadge>
      </div>
    </AgentCard>
  );
}