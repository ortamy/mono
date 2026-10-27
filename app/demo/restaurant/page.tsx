import type { Metadata } from 'next';
import { CalendarCheck, Check, ChefHat, Clock, MapPin, Phone, Sparkles, Sun, Wine } from 'lucide-react';
import demo from '@/content/demos/restaurant.json';
import OpenConciergeButton from '@/components/demo/open-concierge-button';
import RestaurantConcierge from '@/components/demo/restaurant-concierge';
import WidgetLauncher from '@/components/widget/widget-launcher';

/**
 * Демо-сайт ресторана Salobia с живым AI-консьержем.
 *
 * Формат повторяет остальные живые демо (/demo/dental-house, kitchen-shop):
 * демо-плашка, шапка с часами и телефоном, hero с голосовым входом в чат,
 * меню с винной картой, преимущества и футер. Кнопки открывают виджет
 * (public/widget.js) на демо-ключе sk_demo_restaurant; API отвечает из
 * content/demos/restaurant.json.
 *
 * Визуальный язык — тёплая бумага, серифная типографика и тонкие линии:
 * это ресторан, а не SaaS. Голосовой блок — вход в тот же виджет, а не
 * второй чат, поэтому база знаний и бронирование остаются едиными.
 */
export const metadata: Metadata = {
  title: 'Salobia — ресторан грузинской кухни в Тбилиси (демо)',
  description:
    'Демо-сайт ресторана с AI-консьержем: меню и винная карта, веранда и бронирование столика на дату, время и число гостей.',
  robots: { index: false, follow: false },
};

/** Иконки и пояснения к преимуществам: в JSON лежат только названия. */
const advantageCards = [
  {
    icon: Sun,
    title: demo.advantages[0],
    text: 'Открытая веранда с мая по октябрь. Вечером и в выходные столик лучше бронировать заранее.',
  },
  {
    icon: ChefHat,
    title: demo.advantages[1],
    text: 'Ручная лепка каждое утро: сочный бульон внутри и тонкое тесто.',
  },
  {
    icon: Wine,
    title: demo.advantages[2],
    text: 'Саперави, Ркацители и Мцване — бокал или бутылка к столу.',
  },
  {
    icon: CalendarCheck,
    title: demo.advantages[3],
    text: 'Консьерж уточнит дату, время и число гостей и оформит бронь без звонка.',
  },
];

const eyebrow = 'text-[10px] font-medium uppercase tracking-[0.18em] text-stone-500';
const display = 'font-serif tracking-[-2px] text-stone-900';

export default function RestaurantDemoPage() {
  // Группы сохраняют порядок из JSON: сначала «Кухня», затем «Винная карта».
  const cardGroups = new Map<string, typeof demo.cards>();
  for (const card of demo.cards) {
    const list = cardGroups.get(card.group);
    if (list) list.push(card);
    else cardGroups.set(card.group, [card]);
  }

  return (
    <div className="min-h-screen bg-[#f4ede2] text-stone-900 antialiased">
      {/* Плашка для показа: сразу объясняет, что это демо и где виджет. */}
      <div className="bg-[#1c1917] px-4 py-2 text-center text-[11px] leading-[1.4] text-stone-300">
        <span className="mr-2 inline-flex items-center rounded-full border border-white/15 px-2 py-0.5 text-[9px] uppercase tracking-[0.14em] text-stone-400">
          Демо
        </span>
        Сайт ресторана с AI-консьержем. Скажите фразу голосом в блоке справа или откройте чат
        кнопкой{' '}
        <span className="inline-flex h-4 w-4 translate-y-[3px] items-center justify-center rounded-full bg-amber-500 text-stone-900">
          <Sparkles size={10} strokeWidth={2.5} aria-hidden="true" />
        </span>{' '}
        в правом нижнем углу. Например: «Хочу столик на завтра в 19:30».
      </div>

      <header className="border-b border-stone-900/10 bg-[#f4ede2]/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-stone-900/20 bg-[#1c1917] font-serif text-lg text-[#f4ede2] whitespace-nowrap">
              S
            </span>
            <div>
              <p className="font-serif text-[18px] leading-tight tracking-[-0.5px]">{demo.brand}</p>
              <p className="text-[10px] uppercase tracking-[0.14em] text-stone-500">{demo.eyebrow}</p>
            </div>
          </div>

          <div className="hidden items-center gap-6 text-[12px] text-stone-600 md:flex">
            <span className="inline-flex items-center gap-1.5">
              <Clock size={13} strokeWidth={1.8} aria-hidden="true" />
              {demo.hours}
            </span>
            <a
              href={`tel:${demo.phone.replace(/\s/g, '')}`}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-stone-900"
            >
              <Phone size={13} strokeWidth={1.8} aria-hidden="true" />
              {demo.phone}
            </a>
          </div>

          <OpenConciergeButton className="hidden h-10 shrink-0 items-center justify-center rounded-full bg-[#9a3412] px-5 text-[12px] font-medium text-[#fff7ed] transition-colors hover:bg-[#7c2d12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a3412]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#f4ede2] sm:inline-flex whitespace-nowrap">
            Забронировать столик
          </OpenConciergeButton>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-stone-900/10">
          <div
            className="pointer-events-none absolute inset-0 opacity-70"
            style={{
              backgroundImage:
                'radial-gradient(circle at 18% 12%, rgba(154,52,18,0.10), transparent 34%), radial-gradient(circle at 82% 28%, rgba(180,83,9,0.08), transparent 30%)',
            }}
            aria-hidden="true"
          />
          <span
            className="pointer-events-none absolute -right-6 top-2 select-none font-serif text-[240px] leading-none text-stone-900/[0.035] sm:text-[320px]"
            aria-hidden="true"
          >
            S
          </span>

          <div className="relative mx-auto grid max-w-[1180px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:gap-12 lg:py-24">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-stone-900/15 bg-white/40 px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-stone-600">
                <MapPin size={11} strokeWidth={2} aria-hidden="true" />
                Тбилиси · {demo.hours}
              </span>

              <h1 className={`${display} mt-7 text-[44px] leading-[0.96] sm:text-[58px] xl:text-[66px]`}>
                Хинкали, вино
                <span className="block italic text-stone-500">и веранда</span>
                <span className="block italic text-stone-500">в центре</span>
              </h1>

              <p className="mt-6 max-w-[46ch] text-[15px] leading-[1.7] text-stone-600">{demo.subtitle}</p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <OpenConciergeButton className="inline-flex h-12 items-center justify-center rounded-full bg-[#9a3412] px-7 text-[14px] font-medium text-[#fff7ed] transition-colors hover:bg-[#7c2d12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a3412]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#f4ede2] whitespace-nowrap">
                  Забронировать столик
                </OpenConciergeButton>
                <a
                  href={`tel:${demo.phone.replace(/\s/g, '')}`}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-stone-900/20 px-6 text-[14px] font-medium text-stone-700 transition-colors hover:border-stone-900/40 hover:bg-white/50 whitespace-nowrap"
                >
                  <Phone size={14} strokeWidth={1.8} aria-hidden="true" />
                  {demo.phone}
                </a>
              </div>

              <ul className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-stone-600">
                {['Веранда на 40 мест', 'Хинкали ручной лепки', 'Бронь за минуту'].map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5">
                    <Check size={12} strokeWidth={2.4} className="text-[#9a3412]" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <RestaurantConcierge />
          </div>
        </section>

        <section id="menu" className="border-b border-stone-900/10 bg-[#fbf7ef]">
          <div className="mx-auto max-w-[1180px] px-5 py-16 sm:px-8 sm:py-24">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className={eyebrow}>Меню и вино</p>
                <h2 className={`${display} mt-3 text-[38px] leading-[1.02] sm:text-[52px]`}>{demo.cards_title}</h2>
              </div>
              <p className="max-w-[38ch] text-[12px] leading-[1.65] text-stone-600">
                Цены в GEL. Кухня принимает заказы до 22:30, ресторан открыт до 23:00. Состав и
                рекомендации к вину уточняйте у консьержа.
              </p>
            </div>

            <div className="mt-12 space-y-14">
              {Array.from(cardGroups).map(([group, cards], groupIndex) => (
                <div key={group} className="grid gap-8 border-t border-stone-900/15 pt-8 lg:grid-cols-[190px_1fr] lg:gap-14">
                  <div>
                    <span className="font-mono text-[11px] text-stone-400">0{groupIndex + 1}</span>
                    <h3 className="mt-3 font-serif text-[32px] leading-none tracking-[-1px] text-stone-900">{group}</h3>
                    <p className="mt-4 max-w-[22ch] text-[11px] leading-[1.6] text-stone-500">
                      {group === 'Кухня'
                        ? 'Готовим каждый день, подаём горячим. Порции небольшие — удобно пробовать разное.'
                        : 'Грузинские вина из Кахетии. Подскажем пару к блюду, если сомневаетесь.'}
                    </p>
                  </div>

                  <div className="divide-y divide-stone-900/10">
                    {cards.map((card) => (
                      <article key={card.title} className="group grid gap-4 py-6 sm:grid-cols-[1fr_auto] sm:gap-10">
                        <div>
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h4 className="font-serif text-[24px] leading-tight tracking-[-0.6px] text-stone-900 transition-colors group-hover:text-[#9a3412]">
                              {card.title}
                            </h4>
                            <span className="text-[9px] uppercase tracking-[0.14em] text-stone-400">{card.meta}</span>
                          </div>
                          <p className="mt-2 max-w-[54ch] text-[12px] leading-[1.65] text-stone-600">{card.desc}</p>
                        </div>
                        <div className="flex items-end sm:justify-end">
                          <span className="font-mono text-[11px] leading-[1.55] text-stone-700 sm:max-w-[190px] sm:text-right">
                            {card.price.split(' · ').map((part) => (
                              <span key={part} className="block">
                                {part}
                              </span>
                            ))}
                          </span>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-12 flex flex-col items-start gap-4 border-t border-stone-900/15 pt-8 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-[52ch] text-[13px] leading-[1.65] text-stone-600">
                Не знаете, что выбрать? Скажите консьержу, что любите, — он соберёт ужин и подберёт
                вино. Или сразу забронируйте столик на веранде.
              </p>
              <OpenConciergeButton className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-stone-900/25 px-5 text-[12px] font-medium text-stone-800 transition-colors hover:border-stone-900/50 hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a3412]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbf7ef] whitespace-nowrap">
                <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
                Спросить консьержа
              </OpenConciergeButton>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1180px] px-5 py-16 sm:px-8 sm:py-24">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div>
              <p className={eyebrow}>{demo.advantages_title}</p>
              <h2 className={`${display} mt-3 text-[36px] leading-[1.02] sm:text-[48px]`}>
                Почему у нас
                <span className="block italic text-stone-500">бронируют</span>
              </h2>
              <p className="mt-5 max-w-[34ch] text-[13px] leading-[1.7] text-stone-600">
                Готовим каждый день и держим веранду для тех, кто хочет ужин без спешки.
              </p>
            </div>

            <div className="grid gap-px border border-stone-900/10 bg-stone-900/10 sm:grid-cols-2">
              {advantageCards.map((item, index) => (
                <div key={item.title} className="bg-[#f4ede2] p-6 transition-colors hover:bg-[#efe5d7]">
                  <div className="flex items-center justify-between">
                    <item.icon size={18} strokeWidth={1.7} className="text-[#9a3412]" aria-hidden="true" />
                    <span className="font-mono text-[10px] text-stone-400">0{index + 1}</span>
                  </div>
                  <h3 className="mt-6 font-serif text-[22px] leading-tight tracking-[-0.5px] text-stone-900">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-[12px] leading-[1.6] text-stone-600">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#1c1917] text-stone-300">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <p className="font-serif text-[19px] text-white">{demo.brand}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.14em] text-stone-500">{demo.eyebrow}</p>
          </div>
          <div className="flex flex-col gap-2 text-[12px] sm:items-end">
            <a
              href={`tel:${demo.phone.replace(/\s/g, '')}`}
              className="inline-flex items-center gap-2 transition-colors hover:text-white"
            >
              <Phone size={13} strokeWidth={1.8} aria-hidden="true" />
              {demo.phone}
            </a>
            <span className="inline-flex items-center gap-2 sm:justify-end">
              <Clock size={13} strokeWidth={1.8} aria-hidden="true" />
              {demo.hours}
            </span>
          </div>
        </div>
        <div className="border-t border-white/10 px-5 py-4 text-center text-[10px] uppercase tracking-[0.12em] text-stone-500 sm:px-8">
          Демо-макет для показа AI-консьержа · {demo.brand}
        </div>
      </footer>

      {/*
        Живой виджет. Демо-ключ sk_demo_restaurant включён в lib/pilot-clients.ts:
        серверный демо-режим отвечает из content/demos/restaurant.json, без Supabase.
      */}
      <WidgetLauncher apiKey={demo.api_key} />
    </div>
  );
}
