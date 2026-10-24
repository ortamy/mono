/**
 * White-label настройки виджета: цвета, логотип, приветствие, кнопки и язык.
 *
 * Модуль изоморфный: его импортируют и публичный виджет (через JSON-ответ
 * /api/widget/config), и кабинет (форма настроек), и серверный стор аккаунтов.
 * Поэтому здесь нет ни `fs`, ни React, ни `localStorage` — только типы,
 * значения по умолчанию и нормализация пользовательского ввода.
 *
 * Зачем отдельный модуль, а не поля прямо в `lib/pilot-clients.ts`:
 *   - пилотные клиенты (JSON в репозитории) и self-serve аккаунты (файловый
 *     стор) обязаны отдавать виджету одну и ту же форму ответа;
 *   - цвета и URL приходят из кабинета, то есть от пользователя, поэтому их
 *     нужно проверять в одном месте, а не в трёх.
 */

/** Язык интерфейса виджета. Один из трёх: русский, грузинский, английский. */
export type WidgetLang = 'ru' | 'ka' | 'en'

/** Поддерживаемые языки в порядке отображения в выпадающем списке кабинета. */
export const WIDGET_LANGS: readonly WidgetLang[] = ['ru', 'ka', 'en']

/** Палитра виджета. Все цвета — hex: с ними работает <input type="color">. */
export interface WidgetTheme {
  /** Главный цвет бренда: шапка, кнопка отправки, пузырь пользователя. */
  primaryColor: string
  /** Фон окна чата. */
  bgColor: string
  /** Основной цвет текста. */
  textColor: string
}

/** Полное оформление виджета, которое отдаёт /api/widget/config. */
export interface WidgetAppearance {
  theme: WidgetTheme
  /** Ссылка на логотип клиники для шапки. Пусто — зелёная точка «онлайн». */
  avatarUrl: string
  /** Первое сообщение под приветствием; пусто — собирается из названия. */
  welcomeMessage: string
  /** Быстрые кнопки под приветствием, словами пациента. */
  quickReplies: string[]
  lang: WidgetLang
}

/** Частичная правка темы из кабинета: любое поле можно не присылать. */
export type WidgetThemePatch = Partial<WidgetTheme>

/** Частичная правка оформления: PATCH аккаунта и форма кабинета. */
export type WidgetPatch = Partial<Omit<WidgetAppearance, 'theme'>> & {
  theme?: WidgetThemePatch
}

export const MAX_QUICK_REPLIES = 6
export const MAX_QUICK_REPLY_LENGTH = 40
export const MAX_WELCOME_MESSAGE = 500
export const MAX_AVATAR_URL = 500

/**
 * Оформление по умолчанию. Тёмная тема и бирюзовый акцент — тот вид, который
 * виджет имел до white-label. Клиент без настроек не должен внезапно получать
 * чужой «фирменный» стиль, поэтому умолчание нейтральное и читаемое.
 */
export const DEFAULT_WIDGET_THEME: WidgetTheme = {
  primaryColor: '#0d9488',
  bgColor: '#0a0a0a',
  textColor: '#ffffff',
}

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** Проверка hex-цвета — нужна форме кабинета и серверной валидации. */
export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value.trim())
}

/**
 * Цвет к безопасному виду: только #rgb/#rrggbb, иначе значение по умолчанию.
 * CSS-переменные виджета подставляются в style, поэтому произвольную строку
 * туда пускать нельзя — это была бы инъекция стилей из чужого кабинета.
 */
export function normalizeHexColor(value: unknown, fallback: string): string {
  return isHexColor(value) ? value.trim().toLowerCase() : fallback
}

/** Язык виджета: неизвестное значение не должно ломать словарь строк. */
export function normalizeWidgetLang(value: unknown, fallback: WidgetLang = 'ru'): WidgetLang {
  return value === 'ru' || value === 'ka' || value === 'en' ? value : fallback
}

/**
 * Приветствие по умолчанию для аккаунта без собственного текста. Формулировка
 * зависит от языка, иначе грузинский пациент получал бы русское приветствие.
 */
export function defaultWelcomeMessage(name: string, lang: WidgetLang): string {
  const clinic = name.trim() || 'клиники'

  if (lang === 'ka') {
    return `გამარჯობა! მე ვარ «${clinic}»-ის AI კონსიერჟი. რით შემიძლია დაგეხმაროთ?`
  }
  if (lang === 'en') {
    return `Hello! I'm the AI concierge for ${clinic}. How can I help you?`
  }
  return `Здравствуйте! Я AI-консьерж компании «${clinic}». Чем могу помочь?`
}

/**
 * Ссылка на логотип. Разрешаем http(s), data:image и путь от корня (`/logo.png`):
 * последний виджет достраивает от apiBase, поэтому демо-логотип лежит рядом с
 * виджетом, а не на чужом домене. `javascript:` и прочие схемы отбрасываются.
 */
export function normalizeAvatarUrl(value: unknown): string {
  if (typeof value !== 'string') return ''

  const url = value.trim().slice(0, MAX_AVATAR_URL)
  if (!url) return ''

  if (url.startsWith('/') || /^https?:\/\//i.test(url) || /^data:image\//i.test(url)) {
    return url
  }

  return ''
}

/**
 * Быстрые кнопки: обрезаем пробелы, убираем пустые и повторы, ограничиваем
 * количество и длину. Кнопка с эмодзи — это текст, а не HTML, поэтому в
 * виджете она выводится через textContent.
 */
export function normalizeQuickReplies(value: unknown): string[] {
  if (!Array.isArray(value)) return []

  const seen = new Set<string>()
  const result: string[] = []

  for (let index = 0; index < value.length; index += 1) {
    const item = value[index]
    if (typeof item !== 'string') continue

    const text = item.trim().replace(/\s+/g, ' ').slice(0, MAX_QUICK_REPLY_LENGTH)
    if (!text) continue

    const key = text.toLowerCase()
    if (seen.has(key)) continue

    seen.add(key)
    result.push(text)
    if (result.length >= MAX_QUICK_REPLIES) break
  }

  return result
}

/**
 * Полное оформление из частичного ввода: используется в API конфига, кабинете
 * и серверном сторе. Пустое приветствие заменяется формулой от названия.
 */
export function widgetAppearanceOf(
  input?: WidgetPatch | null,
  fallbackName = 'клиники',
): WidgetAppearance {
  const theme = input?.theme ?? {}
  const lang = normalizeWidgetLang(input?.lang)
  const welcome = typeof input?.welcomeMessage === 'string' ? input.welcomeMessage.trim() : ''

  return {
    theme: {
      primaryColor: normalizeHexColor(theme.primaryColor, DEFAULT_WIDGET_THEME.primaryColor),
      bgColor: normalizeHexColor(theme.bgColor, DEFAULT_WIDGET_THEME.bgColor),
      textColor: normalizeHexColor(theme.textColor, DEFAULT_WIDGET_THEME.textColor),
    },
    avatarUrl: normalizeAvatarUrl(input?.avatarUrl),
    welcomeMessage: welcome
      ? welcome.slice(0, MAX_WELCOME_MESSAGE)
      : defaultWelcomeMessage(fallbackName, lang),
    quickReplies: normalizeQuickReplies(input?.quickReplies),
    lang,
  }
}

/**
 * Наложить частичную правку на текущее оформление.
 *
 * Поля, которых нет в patch, сохраняются: PATCH из кабинета может прислать
 * только цвета или только кнопки. Тема сливается по ключам, иначе смена
 * primaryColor сбрасывала бы фон и цвет текста к умолчанию.
 */
export function mergeWidgetAppearance(
  base: WidgetPatch | null | undefined,
  patch: WidgetPatch,
  fallbackName = 'клиники',
): WidgetAppearance {
  return widgetAppearanceOf(
    {
      ...base,
      ...patch,
      theme: { ...(base?.theme ?? {}), ...(patch.theme ?? {}) },
    },
    fallbackName,
  )
}
