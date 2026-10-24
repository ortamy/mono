import { type SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/utils/supabase/client'
import { hasActiveSubscription, isAllowedOrigin } from '@/lib/widget-guard'
import { getPilotClient, isPilotOriginAllowed } from '@/lib/pilot-clients'
import { accountByApiKey, usageFor } from '@/lib/accounts/server'
import { isSelfServeKey } from '@/lib/accounts/types'
import { normalizeLeadButton, normalizeWidgetMode, widgetAppearanceOf, type WidgetAppearance } from '@/lib/widget-config'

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

/**
 * Оформление виджета в форме ответа API.
 *
 * `quick_replies` дублирует `quickReplies` намеренно: старый widget.js,
 * закэшированный в браузерах посетителей клиник, ещё какое-то время читает
 * snake_case. Когда кэш обновится, дубль можно убрать без ломания новых полей.
 */
function appearancePayload(appearance: WidgetAppearance) {
  return {
    theme: appearance.theme,
    avatarUrl: appearance.avatarUrl,
    welcomeMessage: appearance.welcomeMessage,
    quickReplies: appearance.quickReplies,
    quick_replies: appearance.quickReplies,
    lang: appearance.lang,
  }
}

/**
 * Демо-ключ Dental House. Публичен по определению: он лежит в HTML демо-страницы
 * (/demo/dental-house/). За ним нет базы клиентов — только JSON с услугами и
 * ценами, поэтому он не может открыть чужие данные или потратить чужой бюджет
 * сверх обычного rate-limit.
 *
 * Пилотные клиенты (lib/pilot-clients.ts) обслуживаются здесь же: пока клиентов
 * единицы, они живут в репозитории, а не в Supabase. Форма ответа одинаковая,
 * поэтому виджет не отличает пилота от клиента из базы.
 */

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

  // Демо и пилотные клиенты: ключ не требует базы. Данные берутся из JSON,
  // поэтому страница /demo/dental-house/ и первые клиенты живут без Supabase.
  const pilot = getPilotClient(api_key)
  if (pilot) {
    // Та же проверка домена, что и в /api/widget/chat: без неё конфиг отдавал
    // базу знаний боевого пилота любому, кто подставил его api_key со своего
    // сайта. Демо-ключи проверку пропускают по замыслу (isPilotOriginAllowed).
    if (!isPilotOriginAllowed(pilot, request.headers.get('origin'), request.headers.get('referer'))) {
      console.warn('[widget/config][pilot] domain mismatch', { client: pilot.name })
      return new Response(JSON.stringify({ error: 'Домен не разрешён для этого API-ключа' }), {
        status: 403,
        headers: corsJsonHeaders,
      })
    }

    // Белый лейбл пилота: цвета, логотип, приветствие, кнопки и язык. Если
    // поле не задано в JSON, widgetAppearanceOf подставляет умолчание, поэтому
    // форма ответа всегда полная и виджет не рисует пустую шапку.
    const appearance = widgetAppearanceOf(
      {
        theme: pilot.theme,
        avatarUrl: pilot.avatarUrl,
        // welcomeMessage приоритетнее greeting: клиент мог переписать только
        // первое сообщение, не трогая длинный текст для модели.
        welcomeMessage: pilot.welcomeMessage || pilot.greeting,
        quickReplies: pilot.quickReplies ?? pilot.quick_replies,
        lang: pilot.lang,
      },
      pilot.name,
    )

    return new Response(
      JSON.stringify({
        name: pilot.name,
        greeting: appearance.welcomeMessage,
        ...appearancePayload(appearance),
        // Сценарий и CTA «Оставить заявку»: клинике с записью на приём кнопка
        // не нужна, поэтому она приходит только если задана в конфиге пилота.
        mode: normalizeWidgetMode(pilot.mode),
        leadButton: normalizeLeadButton(pilot.leadButton),
        knowledge_base: pilot.knowledge,
        knowledge_base_ka: pilot.knowledge_ka,
        demo: pilot.demo === true,
      }),
      { status: 200, headers: corsJsonHeaders },
    )
  }

  /**
   * Self-serve аккаунт (регистрация на сайте): ключ `sk_live_…` из
   * lib/accounts/types.ts. Данные аккаунта читаются из файлового стора, без
   * Supabase — ровно так же, как у пилотов, поэтому виджет не отличает
   * самостоятельно зарегистрированного клиента от заведённого вручную.
   *
   * Истёкший бесплатный лимит не блокирует конфиг: окно чата должно открыться
   * и честно сказать «подключите тариф», а не остаться пустым прямоугольником.
   */
  if (isSelfServeKey(api_key)) {
    const account = await accountByApiKey(api_key)

    if (!account) {
      return new Response(JSON.stringify({ error: 'Client not found' }), {
        status: 404,
        headers: corsJsonHeaders,
      })
    }

    if (!account.widgetEnabled) {
      return new Response(JSON.stringify({ error: 'Виджет выключен в настройках' }), {
        status: 403,
        headers: corsJsonHeaders,
      })
    }

    // Без этой проверки база знаний self-serve аккаунта читалась с любого
    // домена: CORS-заголовки открыты, поэтому чужой сайт забирал её напрямую.
    if (
      account.domain &&
      !isAllowedOrigin(request.headers.get('origin'), request.headers.get('referer'), account.domain)
    ) {
      console.warn('[widget/config][account] domain mismatch', { clientId: account.id })
      return new Response(JSON.stringify({ error: 'Домен не разрешён для этого API-ключа' }), {
        status: 403,
        headers: corsJsonHeaders,
      })
    }

    const name = account.clinicName || 'клиники'
    const usage = await usageFor(account)
    const appearance = widgetAppearanceOf(account.widget, name)

    return new Response(
      JSON.stringify({
        name,
        greeting: appearance.welcomeMessage,
        ...appearancePayload(appearance),
        knowledge_base: account.knowledge || '',
        limit_exhausted: usage.exhausted,
        remaining: usage.remaining,
      }),
      { status: 200, headers: corsJsonHeaders },
    )
  }

  let supabase: SupabaseClient
  try {
    supabase = createServiceClient()
  } catch (error) {
    // Нет переменных окружения: лучше явная 503, чем uncaught-исключение,
    // после которого виджет получает 500 без CORS-заголовков.
    console.error(
      '[widget/config] supabase client failed:',
      error instanceof Error ? error.message : error,
    )
    return new Response(JSON.stringify({ error: 'Сервис временно недоступен' }), {
      status: 503,
      headers: corsJsonHeaders,
    })
  }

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

  // Домен проверяем до чтения knowledge_base: запрос с чужого Origin не должен
  // получить ни одного байта базы знаний. Логика общая, в lib/widget-guard.ts.
  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')
  if (!isAllowedOrigin(origin, referer, client.domain)) {
    console.warn('[widget/config] domain mismatch', {
      clientId: client.id,
      origin,
      referer,
      domain: client.domain,
    })
    return new Response(JSON.stringify({ error: 'Домен не разрешён для этого API-ключа' }), {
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

  // В таблице clients нет колонок оформления (миграции не было), поэтому
  // white-label-поля для Supabase-клиентов пока собираются из умолчаний.
  // Форма ответа та же, что у пилотов: при появлении колонок здесь меняется
  // только источник appearance.
  const appearance = widgetAppearanceOf(undefined, client.name)

  const config = {
    name: client.name,
    greeting: appearance.welcomeMessage,
    ...appearancePayload(appearance),
    knowledge_base: knowledgeBase?.content || '',
  }

  return new Response(JSON.stringify(config), {
    status: 200,
    headers: corsJsonHeaders,
  })
}