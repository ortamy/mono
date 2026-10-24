import { NextResponse } from 'next/server'

/**
 * ВРЕМЕННЫЙ диагностический роут. Удаляется сразу после разбора инцидента
 * «прод отвечает 502 на /api/widget/chat, локально — 200».
 *
 * Проверяет гипотезу: OpenRouter резервирует баланс под max_tokens, поэтому
 * запрос на 5 токенов проходит, а на 400 — падает с 402 при почти нулевом
 * балансе. Секрет маскирован: длина и последние 4 символа.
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
    return { status: response.status, body: (await response.text()).slice(0, 220) }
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

  const [small, full] = await Promise.all([tryCompletion(key, 5), tryCompletion(key, 400)])

  return NextResponse.json({
    hasKey: key.length > 0,
    keyLength: key.length,
    keyTail: key.slice(-4),
    commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) || null,
    maxTokens5: small,
    maxTokens400: full,
  })
}
