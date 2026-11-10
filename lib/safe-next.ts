/**
 * Безопасный возврат после входа и оплаты.
 *
 * `next` принимаем только как локальный путь (`/agents/aeo-auditor/`).
 * `//evil.example` и `https://…` увели бы человека после авторизации на чужой
 * сайт — это открытый редирект. Обратную косую черту тоже отбрасываем: часть
 * браузеров читает `/\evil.example` как `//evil.example`.
 *
 * Одна функция на все входы (`/pricing?next=`, ссылка из checkout на входе,
 * сама форма логина). Раньше правило было скопировано только в карточке
 * Agent OS, а checkout вёл на захардкоженный `/marketplace/` — и клиент,
 * пришедший из карточки товара, после входа оказывался в кабинете, а не там,
 * где нажимал «Купить».
 */

/** Фолбэк — кабинет: там онбординг, то есть продолжение регистрации. */
export function safeNext(raw: string | null | undefined, fallback = '/dashboard'): string {
  if (!raw) return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//')) return fallback;
  if (raw.includes('\\')) return fallback;
  return raw;
}

/**
 * Текущий путь для возврата: `pathname + search`.
 *
 * Вызывается только на клиенте (в обработчике), поэтому `window` здесь есть.
 * Query-строка обязательна: в карточке товара живёт `?site=`, и возврат после
 * логина без неё терял бы префилл сканера.
 */
export function currentReturnTo(fallback = '/'): string {
  if (typeof window === 'undefined') return fallback;
  return `${window.location.pathname}${window.location.search}`;
}
