/**
 * Проверки доступа для встраиваемого AI-виджета.
 *
 * Вынесены из app/api/widget/chat/route.ts отдельным модулем: это чистая
 * логика без сети и базы, её можно проверить тестом и переиспользовать, когда
 * такие же проверки понадобятся /api/widget/config.
 */

/**
 * Приводит домен или URL к сравнимому хосту: нижний регистр, без схемы, порта
 * и `www.`. В базе домен может быть записан и как `dentalhouse.ge`, и как
 * `https://www.dentalhouse.ge/`.
 */
export function hostOf(value: string | null | undefined): string | null {
  if (!value) return null

  // `*.example.com` из админки — то же самое, что `example.com`.
  const normalized = value.trim().replace(/^\*\./, '')
  if (!normalized) return null

  try {
    const url = new URL(normalized.includes('://') ? normalized : `https://${normalized}`)
    return url.hostname.toLowerCase().replace(/^www\./, '') || null
  } catch {
    return null
  }
}

/**
 * Проверка домена-хоста.
 *
 * Origin есть у fetch/XHR, Referer — у обычной навигации, поэтому берём первый
 * доступный. Поддомены разрешены: виджет часто ставят на www или на отдельном
 * поддомене того же клиента. Если в базе домен не заполнен или записан мусором,
 * виджет не запираем — иначе одна битая запись в админке роняет чат на всём
 * сайте клиента.
 */
export function isAllowedOrigin(
  origin: string | null,
  referer: string | null,
  domain: string | null,
): boolean {
  const allowed = hostOf(domain)
  if (!allowed) return true

  // `origin: null` приходит из file:// и sandbox-iframe — это не наш клиент.
  const candidate = hostOf(origin) ?? hostOf(referer)
  if (!candidate) return false

  return candidate === allowed || candidate.endsWith(`.${allowed}`)
}

/**
 * Подписка активна, если статус `active` и дата окончания в будущем. Пустая
 * дата означает бессрочный доступ. Некорректную дату трактуем как истёкшую:
 * иначе опечатка в админке давала бы бесплатный доступ навсегда.
 */
export function hasActiveSubscription(
  client: { status: string | null; subscription_ends_at: string | null },
  now: number = Date.now(),
): boolean {
  if (client.status !== 'active') return false
  if (!client.subscription_ends_at) return true

  const endsAt = Date.parse(client.subscription_ends_at)
  if (Number.isNaN(endsAt)) return false

  return endsAt > now
}
