import { type SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/utils/supabase/client'
import OpenAI from 'openai'

/**
 * См. комментарий в app/api/widget/config/route.ts: виджет живёт на чужих
 * доменах, POST с JSON вызывает preflight, поэтому нужны и заголовки, и OPTIONS.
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
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  })
}

export async function POST(request: Request) {
  const body = await request.json()
  const { api_key, message } = body

  if (!api_key || !message) {
    return new Response(JSON.stringify({ error: 'api_key and message are required' }), {
      status: 400,
      headers: corsJsonHeaders,
    })
  }

  const supabase = createServiceClient()

  // Find client by api_key
  const { data: client, error: clientError } = await supabase
    .from('clients')
    .select('*')
    .eq('api_key', api_key)
    .single()

  if (clientError || !client) {
    // Save user message as failed/unknown
    await supabase.from('chat_logs').insert({
      client_id: null,
      role: 'user',
      message,
    })
    return new Response(JSON.stringify({ error: 'Client not found' }), {
      status: 404,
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

  const knowledgeBaseContent = knowledgeBase?.content || ''

  // Configure OpenAI
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

// Create system prompt with client knowledge base
const systemPrompt = `Ты консьерж компании ${client.name}.
Вот информация о нас: ${knowledgeBaseContent}.
Отвечай на вопросы, используя ТОЛЬКО эту информацию.`

// Call LLM
const completion = await openai.chat.completions.create({
  model: 'gpt-4o-mini',
  messages: [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: message },
  ],
  temperature: 0.7,
})

  const reply = completion.choices[0].message.content || 'Извините, я не могу ответить на этот вопрос.'

  // Save chat log - user message
  await supabase.from('chat_logs').insert({
    client_id: client.id,
    role: 'user',
    message,
  })

  // Save chat log - assistant response
  await supabase.from('chat_logs').insert({
    client_id: client.id,
    role: 'assistant',
    message: reply,
  })

  return new Response(JSON.stringify({ reply }), {
    status: 200,
    headers: corsJsonHeaders,
  })
}