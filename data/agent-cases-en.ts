/** Английские подписи карточек кейсов /en/agents. Экраны остаются русскими. */

export interface AgentCaseEnCopy {
  title: string;
  subtitle: string;
  agentType: string;
  stack: { title: string; items: string[] }[];
  architecture: { label: string; hint: string }[];
  metrics: { value: string; label: string }[];
  savings: string;
  payback: string;
  before: string;
  after: string;
  beforeStat: string;
  afterStat: string;
}

export const AGENT_CASES_EN: Record<string, AgentCaseEnCopy> = {
  'support-furniture': {
    title: 'Support agent for a furniture store',
    subtitle:
      'Answers customers 24/7 from the store knowledge base: order status, fabrics, delivery. Operators only take disputed chats.',
    agentType: 'Support',
    stack: [
      { title: 'LLM', items: ['GPT-4o'] },
      { title: 'Orchestration', items: ['RAG + pgvector', 'PostgreSQL', 'Store API'] },
      { title: 'Quality control', items: ['Jev (Rerank + Gate)'] },
    ],
    architecture: [
      { label: 'Data sources', hint: '1C · knowledge base' },
      { label: 'Tools', hint: 'RAG · store API' },
      { label: 'Jev', hint: 'Rerank · Gate' },
      { label: 'LLM', hint: 'GPT-4o' },
      { label: 'Channels', hint: 'site · WhatsApp · TG' },
      { label: 'Monitoring', hint: 'confidence · escalations' },
    ],
    metrics: [
      { value: '−68%', label: 'manual replies' },
      { value: '8 sec', label: 'first reply' },
      { value: '74%', label: 'chats without a human' },
    ],
    savings: '$1,100 / mo',
    payback: '1.6 mo',
    before: 'Two operators reply in 10–15 minutes; nights and weekends stay silent. A third of chats die before an answer.',
    after: 'The agent replies in 8 seconds, 24/7. Operators take only the disputed 26% — with full context.',
    beforeStat: '10–15 min',
    afterStat: '8 sec',
  },
  'sales-agent-b2b': {
    title: 'Sales agent for B2B SaaS',
    subtitle:
      'Qualifies inbound leads against your ICP, follows the script, and books a demo on the manager’s calendar.',
    agentType: 'Sales',
    stack: [
      { title: 'LLM', items: ['Claude 3.5'] },
      { title: 'Orchestration', items: ['n8n', 'amoCRM API', 'Google Calendar'] },
      { title: 'Data', items: ['PostgreSQL'] },
    ],
    architecture: [
      { label: 'Data sources', hint: 'site · amoCRM' },
      { label: 'LLM', hint: 'Claude 3.5' },
      { label: 'Tools', hint: 'n8n · Calendar' },
      { label: 'Channels', hint: 'chat · email' },
      { label: 'Monitoring', hint: 'funnel · SLA' },
    ],
    metrics: [
      { value: '×3', label: 'qualified demos' },
      { value: '−40%', label: 'SDR time' },
      { value: '40 sec', label: 'to first reply' },
    ],
    savings: '$1,400 / mo',
    payback: '1.3 mo',
    before: 'SDRs reply in 2–4 hours. Hot leads cool off; half the demos stall on “when works for you”.',
    after: 'The agent replies in 40 seconds, qualifies against ICP, and books the demo. Managers only see ready buyers.',
    beforeStat: '2–4 hrs',
    afterStat: '40 sec',
  },
  'wb-content-agent': {
    title: 'Content agent for a Wildberries seller',
    subtitle: 'Writes product cards and posts in batches: on-brand, one voice, facts checked against the spec.',
    agentType: 'Content',
    stack: [
      { title: 'LLM', items: ['GPT-4o'] },
      { title: 'Integrations', items: ['WB API', 'Telegram Bot', 'Redis', 'S3 storage'] },
      { title: 'Quality control', items: ['Jev (Rerank + Gate)'] },
    ],
    architecture: [
      { label: 'Data sources', hint: 'briefs · specs' },
      { label: 'Tools', hint: 'WB API · Redis' },
      { label: 'Jev', hint: 'Rerank · Gate' },
      { label: 'LLM', hint: 'GPT-4o' },
      { label: 'Channels', hint: 'Telegram · WB' },
      { label: 'Monitoring', hint: 'CTR · reach' },
    ],
    metrics: [
      { value: '20+', label: 'cards a day' },
      { value: '−70%', label: 'copywriter time' },
      { value: '+18%', label: 'card CTR' },
    ],
    savings: '$800 / mo',
    payback: '2.1 mo',
    before: 'A copywriter ships 3–4 cards a day. Tone drifts; a new line takes weeks to launch.',
    after: 'The agent ships 20+ on-brand cards a day. A human reviews the batch in 30 minutes.',
    beforeStat: '3–4 / day',
    afterStat: '20+ / day',
  },
  'marketplace-analyst': {
    title: 'Marketplace analyst',
    subtitle:
      'Answers sales questions with numbers: connects WB and Ozon cabinets, replies in plain language, and cites sources.',
    agentType: 'Analytics',
    stack: [
      { title: 'LLM', items: ['GPT-4o'] },
      { title: 'Integrations', items: ['Text-to-SQL', 'PostgreSQL', 'WB API', 'Ozon API'] },
      { title: 'Quality control', items: ['Jev (Rerank + Gate)'] },
    ],
    architecture: [
      { label: 'Data sources', hint: 'WB API · Ozon API' },
      { label: 'Tools', hint: 'Text-to-SQL' },
      { label: 'Jev', hint: 'Rerank · Gate' },
      { label: 'LLM', hint: 'GPT-4o' },
      { label: 'Channels', hint: 'chat · Telegram' },
      { label: 'Monitoring', hint: 'exports · ROI' },
    ],
    metrics: [
      { value: '1 min', label: 'to a ready report' },
      { value: '6', label: 'data sources' },
      { value: '−32%', label: 'manual exports' },
    ],
    savings: '$700 / mo',
    payback: '2.5 mo',
    before: 'The owner waits 2–3 days for an analyst export. Ad decisions are blind; losing SKUs sit for months.',
    after: 'Numbers in chat within a minute. Losing SKUs are highlighted; the morning digest arrives before standup.',
    beforeStat: '2–3 days',
    afterStat: '1 min',
  },
  'competitive-research': {
    title: 'Research agent for competitive intelligence',
    subtitle: 'Crawls competitor sites daily, catches price changes and launches, and sends a 4-minute digest.',
    agentType: 'Research',
    stack: [
      { title: 'Orchestration', items: ['Python', 'Playwright'] },
      { title: 'LLM', items: ['GPT-4o'] },
      { title: 'Data', items: ['PostgreSQL'] },
    ],
    architecture: [
      { label: 'Data sources', hint: '12 sites' },
      { label: 'LLM', hint: 'GPT-4o' },
      { label: 'Tools', hint: 'Playwright · Postgres' },
      { label: 'Channels', hint: 'Telegram · digest' },
      { label: 'Monitoring', hint: 'retries · signals' },
    ],
    metrics: [
      { value: '12', label: 'sites watched' },
      { value: '9:00', label: 'daily digest' },
      { value: '−90%', label: 'manual monitoring' },
    ],
    savings: '$600 / mo',
    payback: '3 mo',
    before: 'A marketer crawls 12 sites once a week. Competitor discounts show up a month late.',
    after: 'The agent crawls hourly and sends a digest at 9:00. Price pressure is visible the day it changes.',
    beforeStat: '1× / week',
    afterStat: 'hourly',
  },
};
