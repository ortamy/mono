import { NextResponse, type NextRequest } from 'next/server';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { isAdminRequest } from '@/lib/admin/auth';
import * as store from '@/lib/agents/store';
import type { Agent } from '@/lib/agents/types';
import { filterClientAgents } from '@/lib/dashboard-scope';

/**
 * GET /api/dashboard/agents — агенты бизнеса клиента для его кабинета.
 *
 * Зачем отдельный роут, а не переиспользование `/api/admin/agents`:
 *   • админский роут требует `admin_token` и отдаёт весь ростер, включая
 *     внутренних агентов студии (meta-agent, LinkedIn Ghostwriter, CRO). Клиент
 *     не должен даже получить их в JSON — фильтрация на клиенте была бы
 *     маскировкой, а не изоляцией;
 *   • клиенту не нужны админские поля (`valueCount`, `recentRuns`), поэтому
 *     отдаём узкий срез: имя, описание, статус, частота.
 *
 * Фильтр по категории — на сервере (`listAgents({ category: 'client' })`).
 * Агент, у которого `category` не проставлена (база без миграции 041), считается
 * внутренним и в ответ не попадает — трактовка «неизвестно = client» была бы
 * утечкой.
 *
 * Второй фильтр — вертикаль аккаунта (`filterClientAgents` из
 * `lib/dashboard-scope.ts`): клинический ростер и HR-демо Дианы не видят ролей
 * друг друга. Он тоже серверный и по той же причине: скрыть карточку в панели,
 * оставив агента в JSON, — это маскировка, а не изоляция.
 *
 * Порядок проверок важен: сначала сессия кабинета, и только если её нет —
 * админская кука. Раньше админская проверка стояла перед сессией и обнуляла
 * аккаунт, а любой запрос из браузера, где когда-то открывали `/admin`,
 * приходил с `admin_token` (кука живёт 12 часов на пути `/`). Фильтр по
 * вертикали получал `null` — то есть «сужать нечем», — и демо Дианы, открытое
 * из админки, показывало весь клиентский ростер: три клинические роли рядом с
 * HR-охотником. Админ без сессии кабинета по-прежнему получает весь клиентский
 * ростер: урезать ему выборку нечем и незачем.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Ровно те поля, которые кабинет вправе видеть. */
interface ClientAgentDto {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: Agent['status'];
  priority: Agent['priority'];
  frequency: string;
  category: Agent['category'];
  agentType: Agent['agentType'];
}

function toClientAgent(agent: Agent): ClientAgentDto {
  return {
    id: agent.id,
    slug: agent.slug,
    name: agent.name,
    description: agent.description,
    status: agent.status,
    priority: agent.priority,
    frequency: agent.frequency,
    category: agent.category,
    agentType: agent.agentType,
  };
}

export async function GET(request: NextRequest) {
  // Сессия кабинета сильнее админской куки: иначе превью демо из админки видело
  // бы чужую вертикаль, а `admin_token` из того же браузера молча отменял скоуп.
  const account = await accountByToken(await accountTokenFromRequest(request));
  const admin = !account && isAdminRequest(request);

  if (!account && !admin) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  try {
    const agents = await store.listAgents({ category: 'client' });
    // Два гейта: категория уже отфильтрована стором, вертикаль — здесь.
    const visible = filterClientAgents(agents, account);

    const response = NextResponse.json({
      ok: true,
      agents: visible.map(toClientAgent),
      account: account
        ? {
            id: account.id,
            domain: account.domain,
            knowledgeLoaded: account.knowledge.trim().length > 0,
          }
        : null,
    });
    // Ответ зависит от аккаунта (скоуп и блок `account`): общей кэш-копии здесь
    // быть не должно, иначе один кабинет получил бы ростер другого.
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/dashboard/agents] read failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось прочитать агентов' }, { status: 500 });
  }
}
