import {
  defaultWelcomeMessage,
  normalizeQuickReplies,
  type WidgetLang,
} from './widget-config'

/**
 * Тексты виджета под выбранный язык.
 *
 * Зачем отдельный модуль: в JSON клиента (content/demos/dental-house.json)
 * хранится один «канонический» язык (`welcomeMessage`, `quickReplies`) и
 * двуязычное `greeting` — строка по-русски и строка по-грузински. Переключатель
 * в шапке требует отдать приветствие и быстрые кнопки на RU, KA и EN, не меняя
 * структуру JSON. Поэтому:
 *   - для языка JSON берём поля как есть;
 *   - для другого языка достаём из `greeting` строку с нужной письменностью;
 *   - если строки нет, собираем нейтральное приветствие по названию компании;
 *   - быстрые кнопки переводим только по известным подписям, а не выдумываем
 *     новые: на сайте чужого клиента наши «Цены / Запись» выглядели бы как
 *     его услуги.
 *
 * Модуль изоморфный и без побочных эффектов: его вызывает только серверный
 * /api/widget/config, но он не тянет ни fs, ни React.
 */

export interface LocalizedWidgetContentInput {
  /** Название компании: нужно для приветствия по умолчанию. */
  name: string
  /** Язык, на котором написаны welcomeMessage и quickReplies. */
  baseLang?: WidgetLang
  welcomeMessage?: string
  /** Длинное приветствие для модели; в dental-house.json содержит RU- и KA-строки. */
  greeting?: string
  quickReplies?: string[]
}

export interface LocalizedWidgetContent {
  welcomeMessage: string
  quickReplies: string[]
}

/**
 * Переводы коротких кнопок из JSON. Ключ — подпись на языке клиента. Переводим
 * только известные формулировки dental-house; неизвестные отбрасываем, чтобы
 * не показывать чужому клиенту кнопки, которых он не заводил.
 */
const QUICK_REPLY_TRANSLATIONS: Record<string, Partial<Record<WidgetLang, string>>> = {
  'ფასები': { ru: 'Цены', en: 'Prices' },
  'ჩაწერა': { ru: 'Запись', en: 'Book' },
  'მისამართი': { ru: 'Адрес', en: 'Address' },
  'მენეჯერი': { ru: 'Менеджер', en: 'Manager' },
}

/**
 * Язык строки по письменности. Грузинский проверяем первым: в русской строке
 * может встретиться латиница («Dental House»), но не грузинский алфавит.
 */
function scriptOf(value: string): WidgetLang | '' {
  if (/[\u10D0-\u10FF]/.test(value)) return 'ka'
  if (/[\u0400-\u04FF]/.test(value)) return 'ru'
  if (/[A-Za-z]/.test(value)) return 'en'
  return ''
}

/**
 * Строка `greeting`, написанная на нужном языке. `greeting` в JSON — это
 * склеенные переводы через перевод строки, а не отдельное поле на язык;
 * поэтому выбираем первую строку с подходящей письменностью.
 */
export function pickGreetingForLang(greeting: string | undefined, lang: WidgetLang): string {
  if (!greeting) return ''

  const lines = greeting.split('\n')
  for (const line of lines) {
    const text = line.trim()
    if (text && scriptOf(text) === lang) return text
  }

  return ''
}

/** Перевести быстрые кнопки клиента, сохранив их порядок. */
function translatedQuickReplies(quickReplies: string[] | undefined, lang: WidgetLang): string[] {
  if (!quickReplies?.length) return []

  const translated: string[] = []
  for (const label of quickReplies) {
    const value = QUICK_REPLY_TRANSLATIONS[label.trim()]?.[lang]
    if (value) translated.push(value)
  }

  return normalizeQuickReplies(translated)
}

/**
 * Приветствие и быстрые кнопки для запрошенного языка. Вызывается из
 * /api/widget/config; `lang` уже нормализован до ru | ka | en.
 */
export function localizedWidgetContent(
  input: LocalizedWidgetContentInput,
  lang: WidgetLang,
): LocalizedWidgetContent {
  const baseLang = input.baseLang ?? 'ru'

  if (lang === baseLang) {
    const welcome = typeof input.welcomeMessage === 'string' ? input.welcomeMessage.trim() : ''
    return {
      welcomeMessage:
        welcome || pickGreetingForLang(input.greeting, lang) || defaultWelcomeMessage(input.name, lang),
      quickReplies: normalizeQuickReplies(input.quickReplies ?? []),
    }
  }

  const greeting = pickGreetingForLang(input.greeting, lang)

  return {
    welcomeMessage: greeting || defaultWelcomeMessage(input.name, lang),
    quickReplies: translatedQuickReplies(input.quickReplies, lang),
  }
}
