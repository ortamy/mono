'use client'

/**
 * Многоязычная демо-страница Dental House (KA / EN / RU).
 *
 * Язык — клиентский стейт, а не маршрут: переключатель меняет словарь на месте,
 * без перезагрузки и без нового URL. Стартовое значение — константа
 * DEFAULT_DEMO_LANG (грузинский), поэтому серверный HTML и первый клиентский
 * рендер совпадают: hydration не ругается. localStorage здесь намеренно не
 * читается — сохранённый язык из прошлого визита разошёлся бы с SSR-разметкой.
 *
 * Сам виджет подключён глобально (app/layout.tsx → GlobalWidget) и о стейте
 * страницы не знает, поэтому каждый язык кладётся в общий стор
 * (lib/demo-language.ts): загрузчик виджета читает его и пересоздаёт widget.js
 * с новым data-lang, и чат говорит на языке страницы. Тексты для модели при
 * этом выбирает сервер по ?lang=.
 *
 * Переводимые заголовок hero и названия услуг обёрнуты в MorphText/MorphWords:
 * при переключении языка текст перетекает, а не переключается скачком. Абзацы,
 * вопросы/ответы и баннер намеренно не обёрнуты — torph держит свой корень в
 * nowrap, и такой текст перестал бы переноситься по строкам.
 */

import { Fragment, useEffect, useState } from 'react'
import { Check, Clock, MapPin, Phone, ShieldCheck, Sparkles } from 'lucide-react'
import demo from '@/content/demos/dental-house.json'
import DemoUpsellBanner from '@/components/demo/demo-upsell-banner'
import OpenConciergeButton from '@/components/demo/open-concierge-button'
import MorphText from '@/components/ui/motion/morph-text'
import Reveal from '@/components/ui/motion/reveal'
import { clearDemoLanguage, setDemoLanguage } from '@/lib/demo-language'
import { demoUpsellHref } from '@/lib/demo-upsell'
import { COPY, DEFAULT_DEMO_LANG, DEMO_LANGS, LANGUAGE_NAMES, type DemoLang } from './copy'

/** slug в URL: тот же, что у JSON клиента и в карте lib/widget-route.ts. */
const SLUG = 'dental-house'

/**
 * Иконки блока преимуществ. Порядок совпадает с COPY[lang].features: тексты
 * переводимые, а иконки — нет, поэтому они лежат рядом с рендером, не в словаре.
 */
const FEATURE_ICONS = [ShieldCheck, Clock, Sparkles] as const

/**
 * Морф по словам для переводимых фраз.
 *
 * torph держит свой корень в `white-space: nowrap` и подменяет пробелы на
 * неразрывные, поэтому целую фразу («შიშისა და რიგების გარეშე») отдать одним
 * `MorphText` нельзя: на 375 px она перестанет переноситься и даст горизонтальный
 * скролл. Здесь каждое слово морфится отдельно, а пробелы остаются обычными
 * текстовыми узлами — перенос строк сохраняется, а при смене языка слова
 * перетекают на месте. Порядок слов в KA/EN/RU совпадает; если в словаре
 * появится фраза с другим числом слов, лишнее слово просто появится без морфа.
 */
function MorphWords({ text }: { text: string }) {
  const words = text.split(' ')

  return (
    <>
      {words.map((word, index) => (
        <Fragment key={index}>
          <MorphText>{word}</MorphText>
          {index < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </>
  )
}

/**
 * Премиальный hover для кнопок записи: подъём на 2 px и мягкое teal-свечение.
 *
 * `motion-safe:` — не украшение: при `prefers-reduced-motion` кнопка не прыгает,
 * остаётся только смена фона. `transition` вместо `transition-colors`, потому
 * что анимируются ещё transform и box-shadow.
 */
const CTA_HOVER =
  'transition duration-200 motion-safe:hover:-translate-y-0.5 motion-safe:hover:shadow-[0_16px_30px_-18px_rgba(13,148,136,0.55)]'

type LanguageSwitcherProps = {
  lang: DemoLang
  label: string
  onChange: (lang: DemoLang) => void
}

/**
 * Переключатель языка в шапке.
 *
 * Компактные коды KA / EN / RU вместо полных названий: три полных названия
 * («ქართული», «English», «Русский») не помещаются в мобильную шапку, а коды
 * узнаваемы и не переносят строку. Полное название остаётся в aria-label и
 * title, поэтому скринридер и подсказка читают язык, а не аббревиатуру.
 */
function LanguageSwitcher({ lang, label, onChange }: LanguageSwitcherProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex shrink-0 items-center gap-0.5 rounded-full border border-slate-200 bg-slate-50 p-0.5"
    >
      {DEMO_LANGS.map((code) => {
        const active = code === lang
        return (
          <button
            key={code}
            type="button"
            onClick={() => onChange(code)}
            aria-pressed={active}
            aria-label={LANGUAGE_NAMES[code]}
            title={LANGUAGE_NAMES[code]}
            className={`inline-flex h-8 min-w-9 items-center justify-center rounded-full px-2 text-[11px] font-semibold uppercase tracking-[0.04em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 ${
              active
                ? 'bg-teal-600 text-white'
                : 'text-slate-500 hover:bg-white hover:text-slate-900'
            }`}
          >
            {code}
          </button>
        )
      })}
    </div>
  )
}

export default function DentalHouseDemo() {
  const [lang, setLang] = useState<DemoLang>(DEFAULT_DEMO_LANG)
  const copy = COPY[lang]
  const phoneHref = `tel:${demo.phone.replace(/\s/g, '')}`

  // Язык страницы для глобального виджета: и при первом рендере (default KA),
  // и при каждом клике по переключателю. Cleanup снимает выбор при уходе со
  // страницы: вернувшись, виджет стартует с языка маршрута (грузинского).
  useEffect(() => {
    setDemoLanguage(SLUG, lang)
    return () => clearDemoLanguage(SLUG)
  }, [lang])

  return (
    // lang на обёртке, а не на <html>: корневой layout общий для всего сайта,
    // а его HtmlLangSync выставляет язык по pathname (у демо — ru). Атрибут на
    // контейнере даёт скринридеру и CSS правильный язык именно этой страницы.
    <div lang={lang} data-demo-lang={lang} className="min-h-screen bg-white text-slate-900 antialiased">
      {/* Плашка для показа: сразу объясняет, что это демо и где виджет. */}
      <div className="bg-slate-900 px-4 py-2 text-center text-[12px] leading-[1.4] text-slate-200">
        <span className="mr-1.5 inline-flex h-4 w-4 translate-y-[3px] items-center justify-center rounded-full bg-white text-slate-900">
          <Sparkles size={10} strokeWidth={2.5} aria-hidden="true" />
        </span>
        {copy.banner}
      </div>

      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between gap-3 px-4 py-3 sm:px-8 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-600 text-[13px] font-semibold text-white">
              DH
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold leading-tight tracking-[-0.2px]">{demo.name}</p>
              <p className="truncate text-[11px] text-slate-500">{copy.header.tagline}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            <div className="hidden items-center gap-5 text-[13px] text-slate-600 md:flex">
              <span className="inline-flex items-center gap-1.5">
                <Clock size={14} strokeWidth={1.8} aria-hidden="true" />
                {copy.header.hours}
              </span>
              <a href={phoneHref} className="inline-flex items-center gap-1.5 hover:text-slate-900">
                <Phone size={14} strokeWidth={1.8} aria-hidden="true" />
                {demo.phone}
              </a>
            </div>

            <LanguageSwitcher lang={lang} label={copy.header.language} onChange={setLang} />

            {/* На телефоне кнопка записи уходит в hero: шапка из трёх групп
                (логотип + три языка + CTA) не помещалась в 360px. */}
            <OpenConciergeButton className={`hidden h-10 items-center justify-center whitespace-nowrap rounded-full bg-teal-600 px-5 text-[13px] font-medium text-white hover:bg-teal-700 sm:inline-flex ${CTA_HOVER}`}>
              {copy.header.bookCta}
            </OpenConciergeButton>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <Reveal>
              <span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-teal-800">
                <MapPin size={12} strokeWidth={2} aria-hidden="true" />
                {copy.hero.city} · {copy.header.hours}
              </span>
            </Reveal>

            <Reveal delay={0.07} className="mt-6">
              <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-2px] text-slate-900 sm:text-[54px]">
                <MorphText>{copy.hero.title}</MorphText>
                <span className="block text-slate-500">
                  <MorphWords text={copy.hero.titleAccent} />
                </span>
              </h1>
            </Reveal>

            <Reveal delay={0.14} className="mt-5">
              <p className="max-w-[520px] text-[16px] leading-[1.6] text-slate-600">{copy.hero.lead}</p>
            </Reveal>

            <Reveal delay={0.21} className="mt-8 flex flex-col gap-3 sm:flex-row">
              <OpenConciergeButton className={`inline-flex h-12 items-center justify-center whitespace-nowrap rounded-full bg-teal-600 px-7 text-[15px] font-medium text-white hover:bg-teal-700 ${CTA_HOVER}`}>
                {copy.header.bookCta}
              </OpenConciergeButton>
              <a
                href={phoneHref}
                className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-slate-300 px-6 text-[15px] font-medium text-slate-700 transition duration-200 hover:bg-slate-50 motion-safe:hover:-translate-y-0.5"
              >
                <Phone size={15} strokeWidth={1.8} aria-hidden="true" />
                {demo.phone}
              </a>
            </Reveal>

            <Reveal delay={0.28} className="mt-7">
              <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-slate-600">
                {copy.hero.checklist.map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5">
                    <Check size={13} strokeWidth={2.4} className="text-teal-600" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>

          <Reveal delay={0.1} className="rounded-3xl border border-slate-200 bg-slate-50 p-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">
              {copy.faq.title}
            </p>
            <div className="mt-4 space-y-3 text-[14px] leading-[1.45] text-slate-700">
              {copy.faq.items.map((item) => (
                <div key={item.question} className="space-y-3">
                  <p className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">{item.question}</p>
                  <p className="ml-6 rounded-2xl rounded-tr-sm bg-teal-600 px-4 py-3 text-white">
                    {item.answer}
                  </p>
                </div>
              ))}
            </div>
            <OpenConciergeButton className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-slate-900 text-[13px] font-medium text-white transition duration-200 hover:bg-slate-800 motion-safe:hover:-translate-y-0.5">
              <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
              {copy.faq.askCta}
            </OpenConciergeButton>
            <p className="mt-3 text-center text-[11px] leading-[1.4] text-slate-500">{copy.faq.note}</p>
          </Reveal>
        </section>

        <section id="services" className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <Reveal>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">
                    {copy.services.eyebrow}
                  </p>
                  <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-slate-900 sm:text-[38px]">
                    {copy.services.title}
                  </h2>
                </div>
                <p className="max-w-[420px] text-[14px] leading-[1.6] text-slate-600">{copy.services.note}</p>
              </div>
            </Reveal>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {/* Ключ — индекс, а не название: при смене языка название меняется,
                  и по key={service.name} React пересоздал бы карточку вместе с
                  MorphText — морф бы не запустился. Порядок услуг во всех трёх
                  словарях одинаковый, поэтому индекс стабилен. */}
              {copy.services.items.map((service, index) => (
                <Reveal key={index} delay={index * 0.06} className="h-full">
                  <article className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 transition duration-200 hover:shadow-[0_18px_40px_-28px_rgba(15,23,42,0.45)] motion-safe:hover:-translate-y-1">
                    <h3 className="text-[17px] font-semibold tracking-[-0.3px] text-slate-900">
                      <MorphWords text={service.name} />
                    </h3>
                    <p className="mt-2 flex-1 text-[13px] leading-[1.6] text-slate-600">{service.description}</p>
                    <div className="mt-5 flex items-baseline justify-between border-t border-slate-100 pt-4">
                      <span className="text-[15px] font-semibold text-teal-700">{service.price}</span>
                      <span className="text-[12px] text-slate-500">{service.duration}</span>
                    </div>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="grid gap-6 sm:grid-cols-3">
            {copy.features.map((item, index) => {
              const Icon = FEATURE_ICONS[index] ?? Sparkles
              return (
                <Reveal
                  key={item.title}
                  delay={index * 0.06}
                  className="rounded-2xl border border-slate-200 p-6 transition duration-200 motion-safe:hover:-translate-y-1"
                >
                  <Icon size={20} strokeWidth={1.7} className="text-teal-700" aria-hidden="true" />
                  <h3 className="mt-4 text-[16px] font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-2 text-[13px] leading-[1.6] text-slate-600">{item.text}</p>
                </Reveal>
              )
            })}
          </div>
        </section>
      </main>

      <DemoUpsellBanner href={demoUpsellHref('dental-house')} />

      <footer className="border-t border-slate-200 bg-slate-900 text-slate-300">
        <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <p className="text-[15px] font-semibold text-white">{demo.name}</p>
            <p className="mt-1 text-[13px] text-slate-400">{copy.header.tagline}</p>
          </div>
          <div className="flex flex-col gap-2 text-[13px] sm:items-end">
            <a href={phoneHref} className="inline-flex items-center gap-2 hover:text-white">
              <Phone size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.phone}
            </a>
            <span className="inline-flex items-center gap-2 sm:justify-end">
              <Clock size={14} strokeWidth={1.8} aria-hidden="true" />
              {copy.header.hours}
            </span>
          </div>
        </div>
        <div className="border-t border-white/10 px-5 py-4 text-center text-[11px] text-slate-500 sm:px-8">
          {copy.footer.note} · {demo.name}
        </div>
      </footer>
    </div>
  )
}
