import { NextResponse } from 'next/server'
import OpenAI from 'openai'
import demoClient from '@/content/demos/dental-house.json'

/**
 * ВРЕМЕННЫЙ диагностический роут. Удаляется сразу после разбора инцидента
 * «прод отвечает 502 на /api/widget/chat, хотя ключ живой».
 *
 * Сравниваем четыре варианта одного и того же запроса, чтобы отделить три
 * причины: размер промпта, лимит токенов и путь через OpenAI SDK.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const TOKEN = 'z7q4m1x'

const realPrompt = [
  `Ты консьерж компании ${demoClient.name}.`,
  `Информация о нас: ${demoClient.knowledge}`,
].join('\n\n')

async function rawFetch(key: string, system: string, user: string, maxTokens: number) {
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'deepseek/deepseek-chat',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: maxTokens,
      }),
    })
    const body = await response.text()
    return { status: response.status, body: body.slice(0, 200) }
  } catch (error) {
    return { fetchError: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }
  }
}

async function viaSdk(key: string, system: string, user: string, maxTokens: number) {
  try {
    const openai = new OpenAI({ apiKey: key, baseURL: 'https://openrouter.ai/api/v1' })
    const completion = await openai.chat.completions.create({
      model: 'deepseek/deepseek-chat',
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_tokens: maxTokens,
    })
    return { ok: true, reply: completion.choices[0]?.message?.content?.slice(0, 120) ?? '' }
  } catch (error) {
    const err = error as { status?: number; message?: string }
    return { ok: false, status: err?.status, message: String(err?.message ?? error).slice(0, 220) }
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  if (url.searchParams.get('t') !== TOKEN) {
    return new NextResponse('not found', { status: 404 })
  }

  const key = process.env.OPENROUTER_API_KEY || ''

  const [rawTiny400, rawReal150, sdkReal150, sdkReal400] = await Promise.all([
    rawFetch(key, 'ping', 'ping', 400),
    rawFetch(key, realPrompt, 'Сколько стоит чистка?', 150),
    viaSdk(key, realPrompt, 'Сколько стоит чистка?', 150),
    viaSdk(key, realPrompt, 'Сколько стоит чистка?', 400),
  ])

  return NextResponse.json({
    commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) || null,
    promptChars: realPrompt.length,
    rawTiny400,
    rawReal150,
    sdkReal150,
    sdkReal400,
  })
}
