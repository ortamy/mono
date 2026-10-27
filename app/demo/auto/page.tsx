import type { Metadata } from 'next';
import { Car, Check, Clock, Gauge, MapPin, Phone, ShieldCheck, Sparkles, Wrench } from 'lucide-react';
import demo from '@/content/demos/auto.json';
import OpenConciergeButton from '@/components/demo/open-concierge-button';
import WidgetLauncher from '@/components/widget/widget-launcher';

/**
 * Демо-сайт автосервиса Garage 21 с живым AI-консьержем.
 *
 * Формат повторяет остальные живые демо: демо-плашка, шапка, hero с превью чата,
 * услуги, преимущества и футер. Кнопки открывают виджет на демо-ключе
 * sk_demo_auto; API отвечает из content/demos/auto.json.
 */
export const metadata: Metadata = {
  title: 'Garage 21 — автосервис в Тбилиси (демо)',
  description:
    'Демо-сайт автосервиса с AI-консьержем: расчёт стоимости по описанию, запись на ТО и диагностику 24/7.',
  robots: { index: false, follow: false },
};

const advantageCards = [
  {
    icon: ShieldCheck,
    title: demo.advantages[0],
    text: 'Смета до начала работ: цена не меняется по ходу ремонта без вашего согласия.',
  },
  {
    icon: Gauge,
    title: demo.advantages[1],
    text: 'Сканеры и стенды дилерского уровня: читаем ошибки, а не просто меняем детали.',
  },
  {
    icon: Wrench,
    title: demo.advantages[2],
    text: 'На работы — 6 месяцев гарантии. Если что-то повторится, исправим бесплатно.',
  },
  {
    icon: Car,
    title: demo.advantages[3],
    text: 'Можно привезти свои запчасти: согласуем совместимость до начала работ.',
  },
];

export default function AutoDemoPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 antialiased">
      {/* Плашка для показа: сразу объясняет, что это демо и где виджет. */}
      <div className="bg-slate-900 px-4 py-2 text-center text-[12px] leading-[1.4] text-slate-200">
        Демо-страница · так сайт автосервиса выглядит с AI-консьержем. Откройте чат кнопкой{' '}
        <span className="inline-flex h-4 w-4 translate-y-[3px] items-center justify-center rounded-full bg-orange-500 text-slate-900">
          <Sparkles size={10} strokeWidth={2.5} aria-hidden="true" />
        </span>{' '}
        в правом нижнем углу. Напишите «Сколько стоит ТО на Hyundai Tucson 2019?» — консьерж примет
        заявку на расчёт и предложит время.
      </div>

      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
              G21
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

          <OpenConciergeButton className="inline-flex h-10 items-center justify-center rounded-full bg-slate-900 px-5 text-[13px] font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap">
            Рассчитать стоимость
          </OpenConciergeButton>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-orange-900">
              <MapPin size={12} strokeWidth={2} aria-hidden="true" />
              Тбилиси · {demo.hours}
            </span>

            <h1 className="mt-6 text-[40px] font-semibold leading-[1.05] tracking-[-2px] text-slate-900 sm:text-[54px]">
              Ремонт без
              <span className="block text-slate-500">сюрпризов в счёте</span>
            </h1>

            <p className="mt-5 max-w-[520px] text-[16px] leading-[1.6] text-slate-600">{demo.subtitle}</p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <OpenConciergeButton className="inline-flex h-12 items-center justify-center rounded-full bg-slate-900 px-7 text-[15px] font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap">
                Рассчитать стоимость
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
              {['Смета до работ', 'Гарантия 6 месяцев', 'Свои запчасти можно'].map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <Check size={13} strokeWidth={2.4} className="text-orange-600" aria-hidden="true" />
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
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-slate-900 px-4 py-3 text-white">
                {demo.faqs[0].a}
              </p>
              <p className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">{demo.faqs[1].q}</p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-slate-900 px-4 py-3 text-white">
                {demo.faqs[1].a}
              </p>
            </div>
            <OpenConciergeButton className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-orange-600 text-[13px] font-medium text-white transition-colors hover:bg-orange-700 whitespace-nowrap">
              <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
              Спросить консьержа
            </OpenConciergeButton>
            <p className="mt-3 text-center text-[11px] leading-[1.4] text-slate-500">
              Отвечает 24/7 · расчёт без звонка
            </p>
          </div>
        </section>

        <section id="services" className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">Услуги</p>
                <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-slate-900 sm:text-[38px]">
                  {demo.cards_title}
                </h2>
              </div>
              <p className="max-w-[420px] text-[14px] leading-[1.6] text-slate-600">
                Цены — «от». Точную сумму фиксируем после осмотра и до начала работ.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {demo.cards.map((card) => (
                <article
                  key={card.title}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 transition-shadow hover:shadow-[0_18px_40px_-28px_rgba(15,23,42,0.45)]"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-900 whitespace-nowrap">
                    <Wrench size={19} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.3px] text-slate-900">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">
                    {card.meta}
                  </p>
                  <p className="mt-3 flex-1 text-[13px] leading-[1.6] text-slate-600">{card.desc}</p>
                  <div className="mt-5 border-t border-slate-100 pt-4">
                    <span className="text-[15px] font-semibold text-orange-700">{card.price}</span>
                  </div>
                  <OpenConciergeButton className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-full border border-slate-300 text-[13px] font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap">
                    Рассчитать
                  </OpenConciergeButton>
                </article>
              ))}
            </div>

            <div className="mt-8 flex flex-col items-start gap-3 rounded-2xl bg-slate-900 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] leading-[1.6] text-slate-200">
                Не знаете, сколько будет стоить? Опишите машину и проблему — консьерж примет заявку
                на расчёт.
              </p>
              <OpenConciergeButton className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-orange-500 px-5 text-[13px] font-medium text-slate-900 transition-colors hover:bg-orange-400 whitespace-nowrap">
                <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
                Получить расчёт
              </OpenConciergeButton>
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
                Почему нам доверяют
              </h2>
            </div>
            <p className="max-w-[420px] text-[14px] leading-[1.6] text-slate-600">
              Работаем с 2014 года: ТО, диагностика, шиномонтаж и детейлинг в одном боксе.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {advantageCards.map((item) => (
              <div key={item.title} className="rounded-2xl border border-slate-200 p-6">
                <item.icon size={20} strokeWidth={1.7} className="text-orange-600" aria-hidden="true" />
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
        Живой виджет. Демо-ключ sk_demo_auto включён в lib/pilot-clients.ts:
        серверный демо-режим отвечает из content/demos/auto.json, без Supabase.
      */}
      <WidgetLauncher apiKey={demo.api_key} />
    </div>
  );
}
