import { type SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/utils/supabase/client'
import { hasActiveSubscription, isAllowedOrigin } from '@/lib/widget-guard'
import { getPilotClient, isPilotOriginAllowed } from '@/lib/pilot-clients'
import { accountByApiKey, usageFor } from '@/lib/accounts/server'
import { isSelfServeKey } from '@/lib/accounts/types'
import { normalizeLeadButton, normalizeWidgetLang, normalizeWidgetMode, widgetAppearanceOf, type WidgetAppearance } from '@/lib/widget-config'
import { localizedWidgetContent } from '@/lib/widget-content'
import { prepareToolDescriptor } from '@/lib/webmcp/booking-tool'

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
 * закэшированный в браузерах посетителей компаний, ещё какое-то время читает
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
    manager: appearance.manager,
    uiV2: appearance.uiV2,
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
    //
    // Язык приходит из переключателя в шапке (`?lang=ru|ka|en`). JSON клиента
    // хранит один канонический язык и двуязычное `greeting`; localizedWidgetContent
    // достаёт нужную строку, не меняя структуру контента.
    const lang = normalizeWidgetLang(searchParams.get('lang'), pilot.lang ?? 'ru')
    const localized = localizedWidgetContent(
      {
        name: pilot.name,
        baseLang: pilot.lang,
        // welcomeMessage приоритетнее greeting: клиент мог переписать только
        // первое сообщение, не трогая длинный текст для модели.
        welcomeMessage: pilot.welcomeMessage,
        greeting: pilot.greeting,
        quickReplies: pilot.quickReplies ?? pilot.quick_replies,
      },
      lang,
    )

    const appearance = widgetAppearanceOf(
      {
        theme: pilot.theme,
        avatarUrl: pilot.avatarUrl,
        manager: pilot.manager,
        uiV2: pilot.uiV2,
        welcomeMessage: localized.welcomeMessage,
        quickReplies: localized.quickReplies,
        lang,
      },
      pilot.name,
    )

    return new Response(
      JSON.stringify({
        name: pilot.name,
        greeting: appearance.welcomeMessage,
        ...appearancePayload(appearance),
        // Сценарий и CTA «Оставить заявку»: компании с записью кнопка
        // не нужна, поэтому она приходит только если задана в конфиге пилота.
        mode: normalizeWidgetMode(pilot.mode),
        leadButton: normalizeLeadButton(pilot.leadButton),
        demo: pilot.demo === true,
        // WebMCP: не флаг «включено», а сам дескриптор инструмента. Скрипт
        // виджета версионируется и кэшируется на чужих сайтах, поэтому схему,
        // описание и аннотации присылает сервер: правка контракта не требует
        // обновлять widget.js у клиентов. Нет поля — инструментов нет.
        ...(pilot.webmcp === true ? { webmcp: prepareToolDescriptor() } : {}),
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

    const name = account.clinicName || 'компании'
    const usage = await usageFor(account)
    // У self-serve аккаунта welcomeMessage и quickReplies написаны на его
    // основном языке. При переключении на другой отдаём нейтральное
    // приветствие на выбранном языке, а не чужие подписи кнопок.
    const baseLang = normalizeWidgetLang(account.widget.lang)
    const lang = normalizeWidgetLang(searchParams.get('lang'), baseLang)
    const localized = localizedWidgetContent(
      {
        name,
        baseLang,
        welcomeMessage: account.widget.welcomeMessage,
        quickReplies: account.widget.quickReplies,
      },
      lang,
    )
    const appearance = widgetAppearanceOf(
      {
        ...account.widget,
        welcomeMessage: localized.welcomeMessage,
        quickReplies: localized.quickReplies,
        lang,
      },
      name,
    )

    return new Response(
      JSON.stringify({
        name,
        greeting: appearance.welcomeMessage,
        ...appearancePayload(appearance),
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

  // Домен проверяем до выдачи конфига: публичный api_key легко вытащить из
  // HTML клиента, поэтому чужой Origin не должен получать даже оформление.
  // Базу знаний здесь не читаем: она нужна только серверу в /api/widget/chat
  // и в публичный конфиг не попадает (аудит 2026-10-25, M-4).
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

  // В таблице clients нет колонок оформления (миграции не было), поэтому
  // white-label-поля для Supabase-клиентов пока собираются из умолчаний.
  // Язык из переключателя виджета всё равно уважаем: приветствие по умолчанию
  // есть на всех трёх языках (defaultWelcomeMessage).
  const lang = normalizeWidgetLang(searchParams.get('lang'))
  const appearance = widgetAppearanceOf({ lang }, client.name)

  const config = {
    name: client.name,
    greeting: appearance.welcomeMessage,
    ...appearancePayload(appearance),
  }

  return new Response(JSON.stringify(config), {
    status: 200,
    headers: corsJsonHeaders,
  })
}