import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';

import * as store from './store';
import type { Agent, AgentRun } from './types';

/**
 * Демо-данные для админки: «заселить» панель так, чтобы её можно было показать
 * клиенту, не запуская модель и не тратя токены.
 *
 * Зачем отдельный модуль, а не просто `createAgentRun`/`saveLead` в цикле:
 *   • демо-строке нужен `created_at` в прошлом — иначе журнал аудита и график
 *     «последний запуск» выглядят как пять событий в одну миллисекунду;
 *   • повторный клик по кнопке не должен плодить сотни фейковых отчётов —
 *     поэтому строки помечены маркером и проверяются перед вставкой;
 *   • скрипт и Dev-only кнопка должны использовать один и тот же код, иначе
 *     демо на сервере и демо локально разъедутся.
 *
 * Маркер `[demo:seed]` виден только в `output_text`/`payload`; журнал аудита
 * показывает действие и статус, поэтому служебная пометка не портит UI.
 */

const AGENTS_DIR = process.env.MONO_AGENTS_STORE_DIR || join(process.cwd(), 'data');
const AGENT_RUNS_FILE = join(AGENTS_DIR, 'agent-runs.json');
const LEADS_FILE = process.env.MONO_LEADS_STORE || join(process.cwd(), 'data', 'leads.json');

/** Метка демо-строки. По ней же считается идемпотентность повторного запуска. */
export const DEMO_MARKER = '[demo:seed]';
export const DEMO_AGENT_RUN_COUNT = 5;
export const DEMO_LEAD_COUNT = 2;

type DemoRunStatus = Extract<AgentRun['status'], 'success' | 'failed'>;

interface DemoRunTemplate {
  slug: string;
  /** Сколько минут назад был запуск: свежие записи сверху, но не все «сейчас». */
  minutesAgo: number;
  status: DemoRunStatus;
  valueGenerated: boolean;
  outputText: string;
  error: string | null;
}

const RUN_TEMPLATES: DemoRunTemplate[] = [
  {
    slug: 'seo-auditor',
    minutesAgo: 18,
    status: 'success',
    valueGenerated: true,
    outputText: `${DEMO_MARKER} SEO-аудит /ai-agents/clinics-hotels: мета-теги и заголовки в порядке.`,
    error: null,
  },
  {
    slug: 'cro-optimizer',
    minutesAgo: 95,
    status: 'success',
    valueGenerated: true,
    outputText: `${DEMO_MARKER} CRO-отчёт: найдены две точки роста конверсии на /ai-agents/clinics-hotels.`,
    error: null,
  },
  {
    slug: 'security-auditor',
    minutesAgo: 240,
    status: 'failed',
    valueGenerated: false,
    outputText: `${DEMO_MARKER} Скан не завершён: таймаут внешнего сканера.`,
    error: `Скан не завершён: таймаут внешнего сканера.`,
  },
  {
    slug: 'competitor-scout',
    minutesAgo: 720,
    status: 'success',
    valueGenerated: true,
    outputText: `${DEMO_MARKER} Сводка по конкурентам: обновлены заметки за неделю.`,
    error: null,
  },
  {
    slug: 'night-shift',
    minutesAgo: 1500,
    status: 'success',
    valueGenerated: true,
    outputText: `${DEMO_MARKER} Ночная смена: рутина выполнена, отчёт сохранён.`,
    error: null,
  },
];

interface DemoLeadTemplate {
  name: string;
  phone: string;
  service: string;
  goal: string;
  minutesAgo: number;
}

const LEAD_TEMPLATES: DemoLeadTemplate[] = [
  {
    name: 'Демо-клиент · Клиника',
    phone: '+7 900 000-00-01',
    service: 'AI-виджет для клиники',
    goal: 'Ночные заявки и запись',
    minutesAgo: 65,
  },
  {
    name: 'Демо-клиент · Отель',
    phone: '+7 900 000-00-02',
    service: 'AI-ресепшн для отеля',
    goal: 'Разгрузить стойку регистрации',
    minutesAgo: 540,
  },
];

function minutesAgoISO(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function readJsonArray<T>(file: string): T[] {
  try {
    if (!existsSync(file)) return [];
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray(file: string, value: unknown[]): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(temp, file);
}

/**
 * Агенты, на которых можно повесить демо-отчёт.
 *
 * Оркестратор (`agentType = 'orchestrator'`) исключён: он не исполнитель, и
 * строка «сгенерировал отчёт» у него выглядела бы как баг в аудите.
 */
function pickWorkers(agents: Agent[]): Agent[] {
  const workers = agents.filter((agent) => agent.agentType !== 'orchestrator');
  return workers.length > 0 ? workers : agents;
}

function resolveAgent(bySlug: Map<string, Agent>, workers: Agent[], index: number): Agent | null {
  const preferred = bySlug.get(RUN_TEMPLATES[index]?.slug ?? '');
  if (preferred) return preferred;
  return workers[index % Math.max(workers.length, 1)] ?? null;
}

/* -------------------------------------------------------------------------- */
/* Supabase                                                                   */
/* -------------------------------------------------------------------------- */

async function countSupabaseDemoRuns(): Promise<number> {
  const client = serviceClient();
  if (!client) return 0;
  const { count, error } = await client
    .from('agent_runs')
    .select('id', { count: 'exact', head: true })
    .or(`output_text.like.%${DEMO_MARKER}%,error.like.%${DEMO_MARKER}%`);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function countSupabaseDemoLeads(): Promise<number> {
  const client = serviceClient();
  if (!client) return 0;
  const { count, error } = await client
    .from('landing_leads')
    .select('id', { count: 'exact', head: true })
    .eq('source', 'demo-seed');
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function seedSupabase(agents: Agent[]): Promise<{ agentRuns: number; leads: number }> {
  const client = serviceClient();
  if (!client) throw new Error('Supabase не настроен');

  const workers = pickWorkers(agents);
  const bySlug = new Map(agents.map((agent) => [agent.slug, agent]));

  const existingRuns = await countSupabaseDemoRuns();
  const missingRuns = Math.max(DEMO_AGENT_RUN_COUNT - existingRuns, 0);
  let insertedRuns = 0;

  if (missingRuns > 0) {
    const rows = RUN_TEMPLATES.slice(existingRuns, existingRuns + missingRuns)
      .map((template, offset) => {
        const agent = resolveAgent(bySlug, workers, existingRuns + offset);
        if (!agent) return null;
        return {
          agent_id: agent.id,
          status: template.status,
          output_text: template.outputText,
          value_generated: template.valueGenerated,
          error: template.error,
          created_at: minutesAgoISO(template.minutesAgo),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    if (rows.length > 0) {
      const { error } = await client.from('agent_runs').insert(rows);
      if (error) throw new Error(error.message);
      insertedRuns = rows.length;
    }
  }

  const existingLeads = await countSupabaseDemoLeads();
  const missingLeads = Math.max(DEMO_LEAD_COUNT - existingLeads, 0);
  let insertedLeads = 0;

  if (missingLeads > 0) {
    const rows = LEAD_TEMPLATES.slice(existingLeads, existingLeads + missingLeads).map((lead) => ({
      name: lead.name,
      phone: lead.phone,
      client_name: lead.name,
      service: lead.service,
      product: lead.goal,
      source: 'demo-seed',
      status: 'new',
      notes: `${DEMO_MARKER} Демонстрационная заявка, создана для витрины админки.`,
      payload: { demo_seed: true },
      created_at: minutesAgoISO(lead.minutesAgo),
    }));

    if (rows.length > 0) {
      const { error } = await client.from('landing_leads').insert(rows);
      if (error) throw new Error(error.message);
      insertedLeads = rows.length;
    }
  }

  return { agentRuns: insertedRuns, leads: insertedLeads };
}

/* -------------------------------------------------------------------------- */
/* Файловый стор (локальная разработка и тесты)                               */
/* -------------------------------------------------------------------------- */

async function seedFileStore(agents: Agent[]): Promise<{ agentRuns: number; leads: number }> {
  const workers = pickWorkers(agents);
  const bySlug = new Map(agents.map((agent) => [agent.slug, agent]));

  const runs = readJsonArray<AgentRun>(AGENT_RUNS_FILE);
  // Маркер ищем и в тексте, и в ошибке: старые демо-строки могли писаться с
  // маркером только в одном из полей, и повторный запуск не должен их дублировать.
  const existingRuns = runs.filter(
    (run) => run.outputText.includes(DEMO_MARKER) || (run.error ?? '').includes(DEMO_MARKER),
  ).length;
  const missingRuns = Math.max(DEMO_AGENT_RUN_COUNT - existingRuns, 0);
  const nextRuns: AgentRun[] = [];

  for (let index = existingRuns; index < existingRuns + missingRuns; index += 1) {
    const template = RUN_TEMPLATES[index];
    if (!template) break;
    const agent = resolveAgent(bySlug, workers, index);
    if (!agent) break;
    nextRuns.push({
      id: randomUUID(),
      agentId: agent.id,
      status: template.status,
      outputText: template.outputText,
      valueGenerated: template.valueGenerated,
      error: template.error,
      feedbackRating: null,
      feedbackText: null,
      createdAt: minutesAgoISO(template.minutesAgo),
    });
  }

  if (nextRuns.length > 0) {
    // Новые строки кладём в начало и сортируем по времени: файл читается как
    // журнал «свежее сверху», а не в порядке вставки.
    const merged = [...nextRuns, ...runs].sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt),
    );
    writeJsonArray(AGENT_RUNS_FILE, merged.slice(0, 1000));
  }

  const leads = readJsonArray<Record<string, unknown>>(LEADS_FILE);
  const existingLeads = leads.filter((lead) => lead.source === 'demo-seed').length;
  const missingLeads = Math.max(DEMO_LEAD_COUNT - existingLeads, 0);
  const nextLeads = LEAD_TEMPLATES.slice(existingLeads, existingLeads + missingLeads).map((lead) => ({
    id: randomUUID(),
    accountId: null,
    clientName: lead.name,
    name: lead.name,
    phone: lead.phone,
    service: lead.service,
    goal: lead.goal,
    visitDate: null,
    source: 'demo-seed',
    status: 'new',
    notes: `${DEMO_MARKER} Демонстрационная заявка, создана для витрины админки.`,
    createdAt: minutesAgoISO(lead.minutesAgo),
    payload: { demo_seed: true },
  }));

  if (nextLeads.length > 0) {
    writeJsonArray(LEADS_FILE, [...nextLeads, ...leads].slice(0, 5000));
  }

  return { agentRuns: nextRuns.length, leads: nextLeads.length };
}

/**
 * Вставить демо-запуски и демо-заявки.
 *
 * Идемпотентно: если демо-строки уже есть, добавляются только недостающие.
 * Возвращает число реально вставленных строк, а не общий размер демо-набора —
 * UI честно пишет «добавлено 0», если данные уже были.
 */
export async function seedDemoData(): Promise<{ agentRuns: number; leads: number }> {
  const agents = await store.listAgents();
  if (agents.length === 0) {
    throw new Error('В базе нет агентов — демо-данные не к чему привязать');
  }

  if (await isSupabaseReady()) {
    return seedSupabase(agents);
  }

  return seedFileStore(agents);
}
