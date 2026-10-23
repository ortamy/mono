import { type SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/utils/supabase/client'
import { hasActiveSubscription } from '@/lib/widget-guard'

/**
 * Виджет (public/widget.js) встраивается на чужие домены, поэтому браузер
 * шлёт запросы с Origin сайта-хоста. Без CORS-заголовков fetch падает ещё до
 * чтения тела ответа — виджет молча остался бы без приветствия.
 *
 * api_key и так лежит в HTML страницы-хоста, так что `*` не раскрывает
 * ничего нового; доступ по-прежнему ограничен проверками ниже.
 */
const corsJsonHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  })
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const api_key = searchParams.get('api_key')

  if (!api_key) {
    return new Response(JSON.stringify({ error: 'api_key parameter required' }), {
      status: 400,
      headers: corsJsonHeaders,
    })
  }

  const supabase = createServiceClient()

  // Find client by api_key
  const { data: client, error } = await supabase
    .from('clients')
    .select('*')
    .eq('api_key', api_key)
    .single()

  if (error || !client) {
    return new Response(JSON.stringify({ error: 'Client not found' }), {
      status: 404,
      headers: corsJsonHeaders,
    })
  }

  // Та же проверка, что и в /api/widget/chat: без неё виджет у клиента с
  // истёкшей подпиской грузил приветствие и базу знаний, а на первом же
  // сообщении получал 403 — выглядело как поломанный чат, а не как кончившаяся
  // подписка. Логика общая, в lib/widget-guard.ts.
  if (!hasActiveSubscription(client)) {
    return new Response(JSON.stringify({ error: 'Client subscription not active' }), {
      status: 403,
      headers: corsJsonHeaders,
    })
  }

  // Fetch knowledge base for this client
  const { data: knowledgeBase, error: kbError } = await supabase
    .from('knowledge_base')
    .select('content')
    .eq('client_id', client.id)
    .maybeSingle()

  if (kbError) {
    return new Response(JSON.stringify({ error: 'Failed to fetch knowledge base' }), {
      status: 500,
      headers: corsJsonHeaders,
    })
  }

  const config = {
    name: client.name,
    greeting: `Здравствуйте! Я AI-консьерж компании «${client.name}». Чем могу помочь?`,
    knowledge_base: knowledgeBase?.content || '',
  }

  return new Response(JSON.stringify(config), {
    status: 200,
    headers: corsJsonHeaders,
  })
}