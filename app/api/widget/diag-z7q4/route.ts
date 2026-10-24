import { NextResponse } from 'next/server'

/**
 * ВРЕМЕННЫЙ диагностический роут. Удаляется сразу после разбора инцидента
 * «прод отвечает 502 на /api/widget/chat, локально — 200».
 *
 * Показывает, что именно Render видит в окружении и что отвечает OpenRouter.
 * Секрет маскирован: длина и последние 4 символа, без самого ключа.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const TOKEN = 'z7q4m1x'

export async function GET(request: Request) {
  const url = new URL(request.url)
  if (url.searchParams.get('t') !== TOKEN) {
    return new NextResponse('not found', { status: 404 })
  }

  const key = process.env.OPENROUTER_API_KEY || ''
  const result: Record<string, unknown> = {
    hasKey: key.length > 0,
    keyLength: key.length,
    keyTail: key.slice(-4),
    commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) || null,
  }

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'deepseek/deepseek-chat',
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 5,
      }),
    })
    result.status = response.status
    result.body = (await response.text()).slice(0, 300)
  } catch (error) {
    result.fetchError = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  }

  return NextResponse.json(result)
}
