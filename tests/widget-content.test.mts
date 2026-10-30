// Локализация текстов виджета для переключателя RU / KA / EN.
// JSON dental-house хранит один канонический язык и двуязычное приветствие —
// тест держит правило «на чужом языке не показываем чужие подписи».
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { localizedWidgetContent, pickGreetingForLang } from '../lib/widget-content.ts'

const demo = JSON.parse(readFileSync(join(process.cwd(), 'content/demos/dental-house.json'), 'utf8')) as {
  name: string
  lang: 'ru' | 'ka' | 'en'
  welcomeMessage: string
  greeting: string
  quickReplies: string[]
}

let pass = 0
let fail = 0
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''))
  ok ? pass++ : fail++
}

const baseInput = {
  name: demo.name,
  baseLang: demo.lang,
  welcomeMessage: demo.welcomeMessage,
  greeting: demo.greeting,
  quickReplies: demo.quickReplies,
}

// 1. Двуязычное greeting разбирается по письменности.
check('greeting picks RU line', pickGreetingForLang(demo.greeting, 'ru').startsWith('Здравствуйте'), pickGreetingForLang(demo.greeting, 'ru'))
check('greeting picks KA line', pickGreetingForLang(demo.greeting, 'ka').startsWith('გამარჯობა'), pickGreetingForLang(demo.greeting, 'ka'))
check('greeting has no EN line', pickGreetingForLang(demo.greeting, 'en') === '')

// 2. Канонический язык JSON отдаётся как есть.
const ka = localizedWidgetContent(baseInput, 'ka')
check('KA keeps owner welcome', ka.welcomeMessage === demo.welcomeMessage, ka.welcomeMessage)
check('KA keeps owner quick replies', JSON.stringify(ka.quickReplies) === JSON.stringify(demo.quickReplies), ka.quickReplies.join('|'))

// 3. RU берёт строку из greeting, а знакомые кнопки переводит.
const ru = localizedWidgetContent(baseInput, 'ru')
check('RU greeting from bilingual field', ru.welcomeMessage.includes('Dental House'), ru.welcomeMessage)
check('RU quick replies translated', JSON.stringify(ru.quickReplies) === JSON.stringify(['Цены', 'Запись', 'Адрес', 'Менеджер']), ru.quickReplies.join('|'))

// 4. EN: в JSON английского текста нет — честное умолчание и перевод кнопок.
const en = localizedWidgetContent(baseInput, 'en')
check('EN greeting falls back to default', en.welcomeMessage.startsWith("Hello! I'm the AI concierge for Dental House"), en.welcomeMessage)
check('EN quick replies translated', JSON.stringify(en.quickReplies) === JSON.stringify(['Prices', 'Book', 'Address', 'Manager']), en.quickReplies.join('|'))
check('EN does not leak Georgian welcome', !/[\u10D0-\u10FF]/.test(en.welcomeMessage), en.welcomeMessage)

// 5. Чужому клиенту не выдумываем кнопки: переводим только известные подписи.
const other = localizedWidgetContent(
  { name: 'Kitchen Shop', baseLang: 'ru', welcomeMessage: 'Здравствуйте!', quickReplies: ['Услуги', 'Размеры ручек'] },
  'en',
)
check('unknown quick replies are dropped', other.quickReplies.length === 0, other.quickReplies.join('|'))
check('unknown client gets EN default welcome', other.welcomeMessage.startsWith("Hello! I'm the AI concierge for Kitchen Shop"), other.welcomeMessage)

// 6. Пустое приветствие на каноническом языке заменяется строкой greeting.
const noWelcome = localizedWidgetContent(
  { name: demo.name, baseLang: 'ka', welcomeMessage: '   ', greeting: demo.greeting },
  'ka',
)
check('empty welcome falls back to greeting', noWelcome.welcomeMessage.startsWith('გამარჯობა'), noWelcome.welcomeMessage)

console.log(`\npass=${pass} fail=${fail}`)
process.exit(fail === 0 ? 0 : 1)
