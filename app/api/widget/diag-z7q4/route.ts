import { NextResponse } from 'next/server'

/**
 * ВРЕМЕННЫЙ диагностический роут. Удаляется сразу после разбора инцидента
 * «прод отвечает 502 на /api/widget/chat при живом ключе».
 *
 * Ищем порог, который ключ на Render ещё может оплатить: 5 / 60 / 100 / 150 /
 * 400 токенов. Секрет маскирован: длина и последние 4 символа.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const TOKEN = 'z7q4m1x'

async function tryCompletion(key: string, maxTokens: number) {
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'deepseek/deepseek-chat',
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: maxTokens,
      }),
    })
    const body = await response.text()
    return { status: response.status, body: body.slice(0, 160) }
  } catch (error) {
    return { fetchError: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  if (url.searchParams.get('t') !== TOKEN) {
    return new NextResponse('not found', { status: 404 })
  }

  const key = process.env.OPENROUTER_API_KEY || ''
  const limits = [5, 60, 100, 150, 400]
  const results = await Promise.all(
    limits.map(async (limit) => [limit, await tryCompletion(key, limit)] as const),
  )

  return NextResponse.json({
    hasKey: key.length > 0,
    keyTail: key.slice(-4),
    commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) || null,
    probes: Object.fromEntries(results),
  })
}
