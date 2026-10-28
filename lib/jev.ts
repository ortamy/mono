/**
 * Jev (TypeSafe System One) — дешёвый бинарный классификатор перед дорогой LLM.
 *
 * Каждый запрос виджета уходит в OpenRouter и списывает деньги владельца, поэтому
 * офтоп («напиши рецепт борща», «кто выиграл вчера») выгоднее отсеять здесь:
 * один короткий вызов Jev отвечает вероятностью, а не полноценной генерацией.
 *
 * Протокол — нативный System One (тот же, что использует OpenRouter): POST на
 * `{baseUrl}/systemone` с Bearer-ключом, телом `{ model, state, questions }`.
 * Ответ: `{ answers: { <id>: { type: 'noul', noul: 0..1 } }, usage }`. Поле
 * `noul` — вероятность того, что утверждение истинно; публичный `bool` в
 * документации TypeSafe — это тот же `noul` на проводе.
 *
 * Ключ и адрес берутся из окружения:
 *   TYPESAFE_API_KEY  — обязателен, иначе фильтр отключён (см. ниже);
 *   TYPESAFE_API_URL  — необязателен, по умолчанию прокси vibecode.moe;
 *                       для прямого доступа к TypeSafe:
 *                       https://api.typesafe.ai/v1/systemone.
 *
 * Отказоустойчивость: при любой ошибке (нет ключа, сеть, таймаут, 5xx, битый
 * JSON) функция возвращает true и пропускает сообщение. Фильтр экономит
 * бюджет, но не должен полностью ломать чат: пусть лучше один лишний запрос
 * уйдёт в OpenRouter, чем все клиенты получат отказ из-за упавшего Jev.
 */

/** Прокси с OpenAI-совместимым API, через который доступен Jev. */
const DEFAULT_JEV_URL = 'https://vibecode.moe/v1/systemone'

/**
 * Идентификатор модели. `jev-latest` — актуальная версия Jev у провайдера,
 * поэтому обновления модели не требуют правок кода.
 */
const JEV_MODEL = 'jev-latest'

/**
 * Жёсткий таймаут. Фильтр стоит на пути каждого ответа, и «зависший» Jev не
 * должен задерживать виджет: лучше пропустить сообщение, чем держать запрос.
 * Типичный ответ прокси — 0.5–0.9 с; 4 с оставляют запас на холодный старт.
 */
const JEV_TIMEOUT_MS = 4000

/** Вероятность выше порога — сообщение релевантно. */
const RELEVANCE_THRESHOLD = 0.5

/**
 * Вопрос к Jev. `noul` — да/нет с вероятностью; формулировка задаёт, что
 * считается «по теме».
 *
 * Короткая формулировка из ТЗ («Is this a relevant question about the business
 * services?») на живой модели отсекала приветствия, «где вы находитесь» и
 * «болит зуб» — для консьержа это свои вопросы. Ещё сильнее она резала
 * другие бизнесы: вопросы кухонного магазина про размеры ручек и креплений
 * получали 0.03–0.24 и уходили в отказ «консультирую только по нашим
 * услугам». Поэтому в вопрос добавлены общие для бизнеса темы (услуги,
 * товары, размеры, наличие, заказ, статус заказа) и явный список офтопа.
 *
 * Отдельно разрешены задачи, которых нет в базе знаний: «у меня есть другая
 * задача», «нужно другое», «хочу заказать не это». Для продаж это лид, а не
 * офтоп, и отказ на таком сообщении стоит дороже одного вызова LLM. Поэтому
 * классификатор обязан пропускать любое деловое намерение, даже если тема не
 * описана в профиле бизнеса.
 * Замер на jev-latest: тематические сообщения (услуги и магазин) — 0.96..0.99,
 * офтоп (рецепты, код, стихи, погода, спорт) — 0.02..0.10.
 */
const RELEVANCE_INSTRUCTIONS =
  'Is this message from a potential customer about the business, its services or products, prices, ' +
  'sizes, availability, location, working hours, ordering or booking, order status, a customer ' +
  'concern, or a greeting/thanks? Answer true for anything a business concierge could help with. ' +
  'Also answer true when the person describes a task, project or need they want the business to do, ' +
  'asks whether the business can do something, or asks for a price — even if that exact service is ' +
  'not mentioned in the business profile: business intent of any kind counts as relevant. Answer ' +
  'false only for clearly unrelated topics like coding, recipes, news, or poetry.'

/** Ответ Jev на один вопрос типа `noul`. */
interface JevNoulAnswer {
  type?: string
  noul?: number
}

/** Тело успешного ответа System One. */
interface JevResponse {
  answers?: Record<string, JevNoulAnswer>
}

/**
 * Без ключа фильтр выключен; предупреждаем об этом один раз за жизнь процесса,
 * чтобы не забивать логи на каждый запрос виджета.
 */
let warnedMissingKey = false

/**
 * Проверяет, относится ли сообщение к услугам бизнеса.
 *
 * @returns `true` — можно отправлять в OpenRouter; `false` — офтоп или спам.
 */
export async function checkRelevance(message: string): Promise<boolean> {
  const apiKey = process.env.TYPESAFE_API_KEY?.trim()

  // Без ключа фильтр не работает. Это не ошибка конфигурации на старте, а
  // осознанный fallback: виджет продолжает отвечать, как до интеграции.
  if (!apiKey) {
    if (!warnedMissingKey) {
      console.warn('[jev] TYPESAFE_API_KEY is not set — пропускаю сообщения без фильтра')
      warnedMissingKey = true
    }
    return true
  }

  // Пустое сообщение роут отсекает раньше, но хелпер должен быть безопасен сам по себе.
  if (!message.trim()) return true

  const url = process.env.TYPESAFE_API_URL?.trim() || DEFAULT_JEV_URL
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), JEV_TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: JEV_MODEL,
        state: { message },
        questions: {
          is_relevant: {
            type: 'noul',
            instructions: RELEVANCE_INSTRUCTIONS,
          },
        },
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      // Тело ошибки помогает отличить протухший ключ от 5xx провайдера, но
      // текст сообщения в лог не попадает: это данные пользователя.
      const details = (await response.text().catch(() => '')).slice(0, 300)
      console.error('[jev] классификатор вернул ошибку', { status: response.status, details })
      return true
    }

    const data = (await response.json()) as JevResponse
    const probability = data?.answers?.is_relevant?.noul

    if (typeof probability !== 'number' || !Number.isFinite(probability)) {
      console.error('[jev] в ответе нет вероятности is_relevant.noul')
      return true
    }

    return probability > RELEVANCE_THRESHOLD
  } catch (error) {
    // AbortError при таймауте, сетевая ошибка, невалидный JSON — всё это
    // причины пропустить сообщение, а не отклонить его.
    console.error(
      '[jev] запрос к классификатору не удался:',
      error instanceof Error ? error.message : error,
    )
    return true
  } finally {
    clearTimeout(timeout)
  }
}
