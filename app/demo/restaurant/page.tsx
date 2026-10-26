import type { Metadata } from 'next';
import { CalendarCheck, Check, ChefHat, Clock, MapPin, Phone, Sparkles, Sun, Wine } from 'lucide-react';
import demo from '@/content/demos/restaurant.json';
import OpenConciergeButton from '@/components/demo/open-concierge-button';

/**
 * Демо-сайт ресторана Salobia с живым AI-консьержем.
 *
 * Формат повторяет остальные живые демо (/demo/dental-house, kitchen-shop):
 * демо-плашка, шапка с часами и телефоном, hero с превью чата, меню с винной
 * картой, преимущества и футер. Кнопки открывают виджет (public/widget.js) на
 * демо-ключе sk_demo_restaurant; API отвечает из content/demos/restaurant.json.
 *
 * Страница закрыта от индексации: это выставочный макет, а не сайт ресторана.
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

export default function RestaurantDemoPage() {
  // Группы сохраняют порядок из JSON: сначала «Кухня», затем «Винная карта».
  const cardGroups = new Map<string, typeof demo.cards>();
  for (const card of demo.cards) {
    const list = cardGroups.get(card.group);
    if (list) list.push(card);
    else cardGroups.set(card.group, [card]);
  }

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 antialiased">
      {/* Плашка для показа: сразу объясняет, что это демо и где виджет. */}
      <div className="bg-stone-900 px-4 py-2 text-center text-[12px] leading-[1.4] text-stone-200">
        Демо-страница · так сайт ресторана выглядит с AI-консьержем. Откройте чат кнопкой{' '}
        <span className="inline-flex h-4 w-4 translate-y-[3px] items-center justify-center rounded-full bg-amber-500 text-stone-900">
          <Sparkles size={10} strokeWidth={2.5} aria-hidden="true" />
        </span>{' '}
        в правом нижнем углу. Напишите «Хочу забронировать столик на завтра в 19:30» — консьерж
        уточнит число гостей и телефон, а затем оформит бронь.
      </div>

      <header className="border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-700 text-[13px] font-semibold text-white">
              S
            </span>
            <div>
              <p className="text-[15px] font-semibold leading-tight tracking-[-0.2px]">{demo.brand}</p>
              <p className="text-[11px] text-stone-500">{demo.eyebrow}</p>
            </div>
          </div>

          <div className="hidden items-center gap-5 text-[13px] text-stone-600 md:flex">
            <span className="inline-flex items-center gap-1.5">
              <Clock size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.hours}
            </span>
            <a
              href={`tel:${demo.phone.replace(/\s/g, '')}`}
              className="inline-flex items-center gap-1.5 hover:text-stone-900"
            >
              <Phone size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.phone}
            </a>
          </div>

          <OpenConciergeButton className="inline-flex h-10 items-center justify-center rounded-full bg-amber-700 px-5 text-[13px] font-medium text-white transition-colors hover:bg-amber-800">
            Забронировать столик
          </OpenConciergeButton>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-amber-900">
              <MapPin size={12} strokeWidth={2} aria-hidden="true" />
              Тбилиси · {demo.hours}
            </span>

            <h1 className="mt-6 text-[40px] font-semibold leading-[1.05] tracking-[-2px] text-stone-900 sm:text-[54px]">
              Хинкали, вино
              <span className="block text-stone-500">и веранда в центре</span>
            </h1>

            <p className="mt-5 max-w-[520px] text-[16px] leading-[1.6] text-stone-600">{demo.subtitle}</p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <OpenConciergeButton className="inline-flex h-12 items-center justify-center rounded-full bg-amber-700 px-7 text-[15px] font-medium text-white transition-colors hover:bg-amber-800">
                Забронировать столик
              </OpenConciergeButton>
              <a
                href={`tel:${demo.phone.replace(/\s/g, '')}`}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-stone-300 px-6 text-[15px] font-medium text-stone-700 transition-colors hover:bg-white"
              >
                <Phone size={15} strokeWidth={1.8} aria-hidden="true" />
                {demo.phone}
              </a>
            </div>

            <ul className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-stone-600">
              {['Веранда на 40 мест', 'Хинкали ручной лепки', 'Бронь за минуту'].map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <Check size={13} strokeWidth={2.4} className="text-amber-700" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-[0_24px_60px_-48px_rgba(41,37,36,0.6)]">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500">
              Что часто спрашивают
            </p>
            <div className="mt-4 space-y-3 text-[14px] leading-[1.45] text-stone-700">
              <p className="rounded-2xl rounded-tl-sm bg-stone-100 px-4 py-3">{demo.faqs[0].q}</p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-amber-700 px-4 py-3 text-white">
                {demo.faqs[0].a}
              </p>
              <p className="rounded-2xl rounded-tl-sm bg-stone-100 px-4 py-3">{demo.faqs[1].q}</p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-amber-700 px-4 py-3 text-white">
                {demo.faqs[1].a}
              </p>
            </div>
            <OpenConciergeButton className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-stone-900 text-[13px] font-medium text-white transition-colors hover:bg-stone-800">
              <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
              Спросить консьержа
            </OpenConciergeButton>
            <p className="mt-3 text-center text-[11px] leading-[1.4] text-stone-500">
              Отвечает 24/7 · бронь без звонка
            </p>
          </div>
        </section>

        <section id="menu" className="border-y border-stone-200 bg-white">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500">
                  Меню и вино
                </p>
                <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-stone-900 sm:text-[38px]">
                  {demo.cards_title}
                </h2>
              </div>
              <p className="max-w-[420px] text-[14px] leading-[1.6] text-stone-600">
                Цены в GEL. Кухня принимает заказы до 22:30, ресторан открыт до 23:00.
              </p>
            </div>

            <div className="mt-10 space-y-12">
              {Array.from(cardGroups).map(([group, cards]) => (
                <div key={group}>
                  <h3 className="text-[18px] font-semibold tracking-[-0.3px] text-amber-800">{group}</h3>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {cards.map((card) => (
                      <article
                        key={card.title}
                        className="flex flex-col rounded-2xl border border-stone-200 bg-stone-50 p-6 transition-shadow hover:shadow-[0_18px_40px_-28px_rgba(41,37,36,0.45)]"
                      >
                        <h4 className="text-[17px] font-semibold tracking-[-0.3px] text-stone-900">
                          {card.title}
                        </h4>
                        <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.08em] text-stone-500">
                          {card.meta}
                        </p>
                        <p className="mt-3 flex-1 text-[13px] leading-[1.6] text-stone-600">{card.desc}</p>
                        <div className="mt-5 border-t border-stone-200 pt-4">
                          <span className="text-[14px] font-semibold text-amber-800">{card.price}</span>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-10 flex flex-col items-start gap-3 rounded-2xl bg-amber-50 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] leading-[1.6] text-amber-900">
                Скажите консьержу дату, время и число гостей — он забронирует столик и подтвердит.
              </p>
              <OpenConciergeButton className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-stone-900 px-5 text-[13px] font-medium text-white transition-colors hover:bg-stone-800">
                <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
                Забронировать столик
              </OpenConciergeButton>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500">
                {demo.advantages_title}
              </p>
              <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-stone-900 sm:text-[38px]">
                Почему у нас бронируют
              </h2>
            </div>
            <p className="max-w-[420px] text-[14px] leading-[1.6] text-stone-600">
              Готовим каждый день и держим веранду для тех, кто хочет ужин без спешки.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {advantageCards.map((item) => (
              <div key={item.title} className="rounded-2xl border border-stone-200 bg-white p-6">
                <item.icon size={20} strokeWidth={1.7} className="text-amber-700" aria-hidden="true" />
                <h3 className="mt-4 text-[16px] font-semibold text-stone-900">{item.title}</h3>
                <p className="mt-2 text-[13px] leading-[1.6] text-stone-600">{item.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200 bg-stone-900 text-stone-300">
        <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <p className="text-[15px] font-semibold text-white">{demo.brand}</p>
            <p className="mt-1 text-[13px] text-stone-400">{demo.eyebrow}</p>
          </div>
          <div className="flex flex-col gap-2 text-[13px] sm:items-end">
            <a
              href={`tel:${demo.phone.replace(/\s/g, '')}`}
              className="inline-flex items-center gap-2 hover:text-white"
            >
              <Phone size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.phone}
            </a>
            <span className="inline-flex items-center gap-2 sm:justify-end">
              <Clock size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.hours}
            </span>
          </div>
        </div>
        <div className="border-t border-white/10 px-5 py-4 text-center text-[11px] text-stone-500 sm:px-8">
          Демо-макет для показа AI-консьержа · {demo.brand}
        </div>
      </footer>

      {/*
        Живой виджет. Демо-ключ sk_demo_restaurant включён в lib/pilot-clients.ts:
        серверный демо-режим отвечает из content/demos/restaurant.json, без Supabase.
      */}
      <script src="/widget.js" data-api-key={demo.api_key} defer />
    </div>
  );
}
