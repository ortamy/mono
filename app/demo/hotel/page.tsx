import type { Metadata } from 'next';
import { BedDouble, Car, Check, Clock, Coffee, MapPin, Mountain, Phone, Sparkles } from 'lucide-react';
import demo from '@/content/demos/hotel.json';
import OpenConciergeButton from '@/components/demo/open-concierge-button';
import WidgetLauncher from '@/components/widget/widget-launcher';

/**
 * Демо-сайт бутик-отеля Vera с живым AI-консьержем.
 *
 * Формат повторяет остальные живые демо (/demo/dental-house, kitchen-shop):
 * демо-плашка, шапка с часами и телефоном, hero с превью чата, блок номеров,
 * преимущества и футер. Кнопки открывают виджет (public/widget.js) на
 * демо-ключе sk_demo_hotel; API отвечает из content/demos/hotel.json.
 *
 * Страница закрыта от индексации: это выставочный макет, а не сайт отеля.
 */
export const metadata: Metadata = {
  title: 'Vera Boutique Hotel — бутик-отель в Тбилиси (демо)',
  description:
    'Демо-сайт бутик-отеля с AI-консьержем: номера и цены в GEL, завтрак, парковка и бронирование с датами заезда.',
  robots: { index: false, follow: false },
};

/** Иконки и пояснения к преимуществам: в JSON лежат только названия. */
const advantageCards = [
  {
    icon: Coffee,
    title: demo.advantages[0],
    text: 'С 08:00 до 11:00 на террасе: сырники, омлет, свежая выпечка и кофе.',
  },
  {
    icon: Car,
    title: demo.advantages[1],
    text: 'Шесть мест для гостей отеля во дворе. Бронировать заранее не нужно.',
  },
  {
    icon: MapPin,
    title: demo.advantages[2],
    text: 'Старый город, рестораны и метро — пешком, без такси.',
  },
  {
    icon: Mountain,
    title: demo.advantages[3],
    text: 'Открытая терраса с видом на Мтацминду — для завтрака и вечернего чая.',
  },
];

export default function HotelDemoPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 antialiased">
      {/* Плашка для показа: сразу объясняет, что это демо и где виджет. */}
      <div className="bg-slate-900 px-4 py-2 text-center text-[12px] leading-[1.4] text-slate-200">
        Демо-страница · так сайт отеля выглядит с AI-консьержем. Откройте чат кнопкой{' '}
        <span className="inline-flex h-4 w-4 translate-y-[3px] items-center justify-center rounded-full bg-white text-slate-900">
          <Sparkles size={10} strokeWidth={2.5} aria-hidden="true" />
        </span>{' '}
        в правом нижнем углу. Напишите «Хочу забронировать номер на завтра» — консьерж уточнит даты,
        число гостей и телефон, а затем оформит бронь.
      </div>

      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1f3a5f] text-[11px] font-semibold text-white">
              VBH
            </span>
            <div>
              <p className="text-[15px] font-semibold leading-tight tracking-[-0.2px]">{demo.brand}</p>
              <p className="text-[11px] text-slate-500">{demo.eyebrow}</p>
            </div>
          </div>

          <div className="hidden items-center gap-5 text-[13px] text-slate-600 md:flex">
            <span className="inline-flex items-center gap-1.5">
              <Clock size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.hours}
            </span>
            <a
              href={`tel:${demo.phone.replace(/\s/g, '')}`}
              className="inline-flex items-center gap-1.5 hover:text-slate-900"
            >
              <Phone size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.phone}
            </a>
          </div>

          <OpenConciergeButton className="inline-flex h-10 items-center justify-center rounded-full bg-[#1f3a5f] px-5 text-[13px] font-medium text-white transition-colors hover:bg-[#172c49] whitespace-nowrap">
            Забронировать номер
          </OpenConciergeButton>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-[#1f3a5f]/20 bg-slate-50 px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-[#1f3a5f]">
              <MapPin size={12} strokeWidth={2} aria-hidden="true" />
              Тбилиси · {demo.hours}
            </span>

            <h1 className="mt-6 text-[40px] font-semibold leading-[1.05] tracking-[-2px] text-slate-900 sm:text-[54px]">
              Восемь номеров
              <span className="block text-slate-500">в старом Тбилиси</span>
            </h1>

            <p className="mt-5 max-w-[520px] text-[16px] leading-[1.6] text-slate-600">{demo.subtitle}</p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <OpenConciergeButton className="inline-flex h-12 items-center justify-center rounded-full bg-[#1f3a5f] px-7 text-[15px] font-medium text-white transition-colors hover:bg-[#172c49] whitespace-nowrap">
                Забронировать номер
              </OpenConciergeButton>
              <a
                href={`tel:${demo.phone.replace(/\s/g, '')}`}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-slate-300 px-6 text-[15px] font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Phone size={15} strokeWidth={1.8} aria-hidden="true" />
                {demo.phone}
              </a>
            </div>

            <ul className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-slate-600">
              {['Завтрак включён', 'Бесплатная парковка', '5 минут до площади Свободы'].map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <Check size={13} strokeWidth={2.4} className="text-[#1f3a5f]" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">
              Что часто спрашивают
            </p>
            <div className="mt-4 space-y-3 text-[14px] leading-[1.45] text-slate-700">
              <p className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">{demo.faqs[0].q}</p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-[#1f3a5f] px-4 py-3 text-white">
                {demo.faqs[0].a}
              </p>
              <p className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">{demo.faqs[1].q}</p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-[#1f3a5f] px-4 py-3 text-white">
                {demo.faqs[1].a}
              </p>
            </div>
            <OpenConciergeButton className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-[13px] font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap">
              <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
              Спросить консьержа
            </OpenConciergeButton>
            <p className="mt-3 text-center text-[11px] leading-[1.4] text-slate-500">
              Отвечает 24/7 · бронь без звонка на ресепшен
            </p>
          </div>
        </section>

        <section id="rooms" className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">
                  Размещение
                </p>
                <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-slate-900 sm:text-[38px]">
                  {demo.cards_title}
                </h2>
              </div>
              <p className="max-w-[420px] text-[14px] leading-[1.6] text-slate-600">
                Цена за ночь, завтрак и Wi-Fi уже включены. Дополнительная кровать — 30 GEL.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {demo.cards.map((card) => (
                <article
                  key={card.title}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 transition-shadow hover:shadow-[0_18px_40px_-28px_rgba(15,23,42,0.45)]"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-[#1f3a5f] whitespace-nowrap">
                    <BedDouble size={19} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.3px] text-slate-900">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">
                    {card.meta}
                  </p>
                  <p className="mt-3 flex-1 text-[13px] leading-[1.6] text-slate-600">{card.desc}</p>
                  <div className="mt-5 flex items-baseline justify-between border-t border-slate-100 pt-4">
                    <span className="text-[15px] font-semibold text-[#1f3a5f]">{card.price}</span>
                  </div>
                  <OpenConciergeButton className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-full border border-slate-300 text-[13px] font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap">
                    Забронировать
                  </OpenConciergeButton>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">
                {demo.advantages_title}
              </p>
              <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-slate-900 sm:text-[38px]">
                Почему останавливаются у нас
              </h2>
            </div>
            <p className="max-w-[420px] text-[14px] leading-[1.6] text-slate-600">
              Небольшой отель на восемь номеров: знаем гостей по имени и не держим очередь на ресепшен.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {advantageCards.map((item) => (
              <div key={item.title} className="rounded-2xl border border-slate-200 p-6">
                <item.icon size={20} strokeWidth={1.7} className="text-[#1f3a5f]" aria-hidden="true" />
                <h3 className="mt-4 text-[16px] font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-[13px] leading-[1.6] text-slate-600">{item.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-900 text-slate-300">
        <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <p className="text-[15px] font-semibold text-white">{demo.brand}</p>
            <p className="mt-1 text-[13px] text-slate-400">{demo.eyebrow}</p>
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
        <div className="border-t border-white/10 px-5 py-4 text-center text-[11px] text-slate-500 sm:px-8">
          Демо-макет для показа AI-консьержа · {demo.brand}
        </div>
      </footer>

      {/*
        Живой виджет. Демо-ключ sk_demo_hotel включён в lib/pilot-clients.ts:
        серверный демо-режим отвечает из content/demos/hotel.json, без Supabase.
      */}
      <WidgetLauncher apiKey={demo.api_key} />
    </div>
  );
}
