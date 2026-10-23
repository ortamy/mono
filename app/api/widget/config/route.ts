import { type SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/utils/supabase/client'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const api_key = searchParams.get('api_key')

  if (!api_key) {
    return new Response(JSON.stringify({ error: 'api_key parameter required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
    })
  }

  if (client.status !== 'active') {
    return new Response(JSON.stringify({ error: 'Client subscription not active' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const config = {
    name: client.name,
    greeting: `Welcome to ${client.name}'s AI Widget!`,
    knowledge_base: knowledgeBase?.content || '',
  }

  return new Response(JSON.stringify(config), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}