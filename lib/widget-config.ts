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

/**
 * Сценарий виджета.
 *
 * `booking`    — запись: агент спрашивает дату и услугу (услуги и визиты).
 * `lead`       — заявка на услугу: агент спрашивает цель и не требует дату
 *                (студия, агентство, любой B2B-сайт). Отличаются только набор
 *                аргументов инструмента и подписи формы — доставка заявки одна.
 * `hotel`      — бронь номера: book_room(check_in_date, check_out_date, guests, phone).
 * `restaurant` — бронь столика: book_table(date, time, guests, name, phone).
 * `beauty`     — запись в салон: book_slot(service, date, time, name, phone, resource?).
 * `auto`       — автосервис: request_quote(service, details, phone) и book_slot.
 * `winery`     — дегустация: book_slot(service, date, time, name, phone, guests?).
 *
 * Отель, ресторан и сервисные ниши живут отдельными режимами, а не флагом:
 * модель видит только аргументы своего инструмента и не просит у гостя услугу,
 * а у клиента — даты заезда. Подписи карточки брони тоже берутся из режима
 * (public/widget.js).
 */
export type WidgetMode = 'booking' | 'lead' | 'hotel' | 'restaurant' | 'beauty' | 'auto' | 'winery'

/** Кнопка «Оставить заявку» и подписи её полей. */
export interface WidgetLeadButton {
  /** Надпись на кнопке, например «Оставить заявку». */
  label: string
  /** Подпись поля с задачей клиента: «Цель», «Задача», «Что нужно». */
  goalLabel: string
  /** Placeholder поля цели. */
  goalPlaceholder: string
}

/** Палитра виджета. Все цвета — hex: с ними работает <input type="color">. */
export interface WidgetTheme {
  /** Главный цвет бренда: шапка, кнопка отправки, пузырь пользователя. */
  primaryColor: string
  /** Фон окна чата. */
  bgColor: string
  /** Основной цвет текста. */
  textColor: string
}

/**
 * Кто отвечает после передачи менеджеру. Все поля необязательны: без имени
 * виджет пишет нейтральное «Администратор», без responseTimeText — не обещает
 * срок, которого никто не подтверждал.
 */
export interface WidgetManager {
  name?: string
  role?: string
  responseTimeText?: string
}

/** Полное оформление виджета, которое отдаёт /api/widget/config. */
export interface WidgetAppearance {
  theme: WidgetTheme
  /** Ссылка на логотип компании для шапки. Пусто — зелёная точка «онлайн». */
  avatarUrl: string
  /** Первое сообщение под приветствием; пусто — собирается из названия. */
  welcomeMessage: string
  /** Быстрые кнопки под приветствием, словами клиента. */
  quickReplies: string[]
  lang: WidgetLang
  /** Контакт человека, который подключается к диалогу. */
  manager?: WidgetManager
  /**
   * Аварийный выключатель аддитивных UI-блоков. `false` — сервер отдаёт только
   * текст/legacy-карточки; отсутствие поля — включено. Нужен для отката без
   * передеплоя скрипта у клиента.
   */
  uiV2?: boolean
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
export const MAX_MANAGER_FIELD = 60

/** UI-блоки можно выключить только явным `false`; undefined — включено. */
export function normalizeWidgetUiV2(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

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

/** Проверка значения из query/body: только ru, ka или en. */
export function isWidgetLang(value: unknown): value is WidgetLang {
  return value === 'ru' || value === 'ka' || value === 'en'
}

/** Язык виджета: неизвестное значение не должно ломать словарь строк. */
export function normalizeWidgetLang(value: unknown, fallback: WidgetLang = 'ru'): WidgetLang {
  return isWidgetLang(value) ? value : fallback
}

/**
 * Сценарий виджета: неизвестное значение трактуем как запись —
 * это поведение по умолчанию для всех клиентов, заведённых до white-label.
 * Отель и ресторан сохраняются как есть: от них зависят инструмент брони и
 * подписи карточки.
 */
export function normalizeWidgetMode(value: unknown): WidgetMode {
  if (value === 'lead' || value === 'hotel' || value === 'restaurant') return value
  if (value === 'beauty' || value === 'auto' || value === 'winery') return value
  return 'booking'
}

/**
 * Приветствие по умолчанию для аккаунта без собственного текста. Формулировка
 * зависит от языка, иначе грузинский клиент получал бы русское приветствие.
 */
export function defaultWelcomeMessage(name: string, lang: WidgetLang): string {
  const company = name.trim() || 'компании'

  if (lang === 'ka') {
    return `გამარჯობა! მე ვარ «${company}»-ის AI კონსიერჟი. რით შემიძლია დაგეხმაროთ?`
  }
  if (lang === 'en') {
    return `Hello! I'm the AI concierge for ${company}. How can I help you?`
  }
  return `Здравствуйте! Я AI-консьерж компании «${company}». Чем могу помочь?`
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

export const MAX_LEAD_BUTTON_LABEL = 40
export const MAX_LEAD_FIELD_LABEL = 40
export const MAX_LEAD_FIELD_PLACEHOLDER = 80

/**
 * Кнопка «Оставить заявку» из настроек клиента. Пустой label или не объект —
 * кнопки нет: включать CTA по умолчанию нельзя, у компании она отнимала бы
 * место у записи. Текст выводится через textContent, но длину всё
 * равно ограничиваем — иначе кнопка ломает вёрстку окна 340px.
 */
export function normalizeLeadButton(value: unknown): WidgetLeadButton | null {
  if (!value || typeof value !== 'object') return null

  const input = value as { label?: unknown; goalLabel?: unknown; goalPlaceholder?: unknown }
  const label = typeof input.label === 'string' ? input.label.trim().slice(0, MAX_LEAD_BUTTON_LABEL) : ''
  if (!label) return null

  const goalLabel =
    typeof input.goalLabel === 'string' ? input.goalLabel.trim().slice(0, MAX_LEAD_FIELD_LABEL) : ''
  const goalPlaceholder =
    typeof input.goalPlaceholder === 'string'
      ? input.goalPlaceholder.trim().slice(0, MAX_LEAD_FIELD_PLACEHOLDER)
      : ''

  return {
    label,
    goalLabel: goalLabel || 'Цель',
    goalPlaceholder: goalPlaceholder || 'Коротко о задаче',
  }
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
 * Контакт менеджера: только непустые строки, обрезанные по длине. Пустой
 * объект превращается в undefined, чтобы в JSON не появлялся `{}` и виджет не
 * показывал пустую карточку «Администратор» без причины.
 */
export function normalizeWidgetManager(value: unknown): WidgetManager | undefined {
  if (!value || typeof value !== 'object') return undefined

  const input = value as { name?: unknown; role?: unknown; responseTimeText?: unknown }
  const manager: WidgetManager = {}

  const name = typeof input.name === 'string' ? input.name.trim().slice(0, MAX_MANAGER_FIELD) : ''
  const role = typeof input.role === 'string' ? input.role.trim().slice(0, MAX_MANAGER_FIELD) : ''
  const responseTimeText =
    typeof input.responseTimeText === 'string'
      ? input.responseTimeText.trim().slice(0, MAX_MANAGER_FIELD)
      : ''

  if (name) manager.name = name
  if (role) manager.role = role
  if (responseTimeText) manager.responseTimeText = responseTimeText

  return Object.keys(manager).length > 0 ? manager : undefined
}

/**
 * Полное оформление из частичного ввода: используется в API конфига, кабинете
 * и серверном сторе. Пустое приветствие заменяется формулой от названия.
 */
export function widgetAppearanceOf(
  input?: WidgetPatch | null,
  fallbackName = 'компании',
): WidgetAppearance {
  const theme = input?.theme ?? {}
  const lang = normalizeWidgetLang(input?.lang)
  const welcome = typeof input?.welcomeMessage === 'string' ? input.welcomeMessage.trim() : ''
  const manager = normalizeWidgetManager(input?.manager)
  const uiV2 = normalizeWidgetUiV2(input?.uiV2)

  const appearance: WidgetAppearance = {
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

  if (manager) appearance.manager = manager
  if (uiV2 !== undefined) appearance.uiV2 = uiV2
  return appearance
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
  fallbackName = 'компании',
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
