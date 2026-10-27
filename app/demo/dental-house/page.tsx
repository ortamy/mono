import type { Metadata } from 'next';
import { Check, Clock, MapPin, Phone, ShieldCheck, Sparkles } from 'lucide-react';
import demo from '@/content/demos/dental-house.json';
import OpenConciergeButton from '@/components/demo/open-concierge-button';
import WidgetLauncher from '@/components/widget/widget-launcher';

/**
 * Демо-сайт клиники Dental House с живым AI-консьержем.
 *
 * Это не страница студии, а пример «как будет выглядеть сайт клиента»: отдельная
 * светлая тема, собственные тексты и виджет (public/widget.js) на демо-ключе
 * sk_demo_dental. API виджета в демо-режиме не ходит в Supabase — данные берутся
 * из content/demos/dental-house.json (см. app/api/widget/*).
 *
 * Страница закрыта от индексации: это выставочный макет, а не сайт реальной
 * клиники, и в поиске ему делать нечего.
 */
export const metadata: Metadata = {
  title: 'Dental House — стоматология в Тбилиси (демо)',
  description:
    'Демо-сайт стоматологии с AI-консьержем: отвечает на вопросы о ценах и записывает на приём 24/7.',
  robots: { index: false, follow: false },
};

export default function DentalHouseDemoPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 antialiased">
      {/* Плашка для показа: сразу объясняет, что это демо и где виджет. */}
      <div className="bg-slate-900 px-4 py-2 text-center text-[12px] leading-[1.4] text-slate-200">
        Демо-страница · так сайт клиники выглядит с AI-консьержем. Откройте чат кнопкой{' '}
        <span className="inline-flex h-4 w-4 translate-y-[3px] items-center justify-center rounded-full bg-white text-slate-900">
          <Sparkles size={10} strokeWidth={2.5} aria-hidden="true" />
        </span>{' '}
        в правом нижнем углу. Скажите консьержу «Хочу к человеку» — он запишет на приём или
        переведёт на живого менеджера.
      </div>

      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-600 text-[13px] font-semibold text-white">
              DH
            </span>
            <div>
              <p className="text-[15px] font-semibold leading-tight tracking-[-0.2px]">{demo.name}</p>
              <p className="text-[11px] text-slate-500">{demo.tagline}</p>
            </div>
          </div>

          <div className="hidden items-center gap-5 text-[13px] text-slate-600 md:flex">
            <span className="inline-flex items-center gap-1.5">
              <Clock size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.hours}
            </span>
            <a href={`tel:${demo.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1.5 hover:text-slate-900">
              <Phone size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.phone}
            </a>
          </div>

          <OpenConciergeButton className="inline-flex h-10 items-center justify-center rounded-full bg-teal-600 px-5 text-[13px] font-medium text-white transition-colors hover:bg-teal-700 whitespace-nowrap">
            Записаться
          </OpenConciergeButton>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-teal-800">
              <MapPin size={12} strokeWidth={2} aria-hidden="true" />
              Тбилиси · {demo.hours}
            </span>

            <h1 className="mt-6 text-[40px] font-semibold leading-[1.05] tracking-[-2px] text-slate-900 sm:text-[54px]">
              Стоматология
              <span className="block text-slate-500">без страха и очередей</span>
            </h1>

            <p className="mt-5 max-w-[520px] text-[16px] leading-[1.6] text-slate-600">
              Лечим бережно и объясняем каждый шаг. Запишитесь онлайн за минуту — консьерж ответит на вопросы о
              ценах и подберёт удобное время, даже если клиника уже закрыта.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <OpenConciergeButton className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-full bg-teal-600 px-7 text-[15px] font-medium text-white transition-colors hover:bg-teal-700">
                Записаться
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
              {['Консультация — бесплатно', 'Гарантия на импланты 5 лет', 'Работаем Пн–Сб'].map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <Check size={13} strokeWidth={2.4} className="text-teal-600" aria-hidden="true" />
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
              <p className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">
                Можно ли записаться сегодня вечером?
              </p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-teal-600 px-4 py-3 text-white">
                Да, есть окна до 20:00. Подскажу свободное время и запишу вас.
              </p>
              <p className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">
                Сколько стоит чистка?
              </p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-teal-600 px-4 py-3 text-white">
                Профессиональная чистка — от 100 GEL, занимает 45 минут.
              </p>
            </div>
            <OpenConciergeButton className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-[13px] font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap">
              <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
              Спросить консьержа
            </OpenConciergeButton>
            <p className="mt-3 text-center text-[11px] leading-[1.4] text-slate-500">
              Отвечает 24/7 · без ожидания на линии
            </p>
          </div>
        </section>

        <section id="services" className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">Услуги</p>
                <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-slate-900 sm:text-[38px]">
                  Прозрачные цены
                </h2>
              </div>
              <p className="max-w-[420px] text-[14px] leading-[1.6] text-slate-600">
                Точную стоимость называем после осмотра — и фиксируем в смете до начала лечения.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {demo.services.map((service) => (
                <article
                  key={service.name}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 transition-shadow hover:shadow-[0_18px_40px_-28px_rgba(15,23,42,0.45)]"
                >
                  <h3 className="text-[17px] font-semibold tracking-[-0.3px] text-slate-900">{service.name}</h3>
                  <p className="mt-2 flex-1 text-[13px] leading-[1.6] text-slate-600">{service.description}</p>
                  <div className="mt-5 flex items-baseline justify-between border-t border-slate-100 pt-4">
                    <span className="text-[15px] font-semibold text-teal-700">{service.price}</span>
                    <span className="text-[12px] text-slate-500">{service.duration}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="grid gap-6 sm:grid-cols-3">
            {[
              {
                icon: ShieldCheck,
                title: 'Гарантия 5 лет',
                text: 'На импланты и коронки — письменная гарантия, а не обещание на словах.',
              },
              {
                icon: Clock,
                title: 'Без ожидания',
                text: 'Приём по записи: приходите к своему времени, а не сидите в очереди.',
              },
              {
                icon: Sparkles,
                title: 'Ответы 24/7',
                text: 'Консьерж на сайте подскажет цены и запишет на приём в любое время.',
              },
            ].map((item) => (
              <div key={item.title} className="rounded-2xl border border-slate-200 p-6">
                <item.icon size={20} strokeWidth={1.7} className="text-teal-700" aria-hidden="true" />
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
            <p className="text-[15px] font-semibold text-white">{demo.name}</p>
            <p className="mt-1 text-[13px] text-slate-400">{demo.tagline}</p>
          </div>
          <div className="flex flex-col gap-2 text-[13px] sm:items-end">
            <a href={`tel:${demo.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-2 hover:text-white">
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
          Демо-макет для показа AI-консьержа · {demo.name}
        </div>
      </footer>

      {/*
        Реальный виджет вместо прежнего фейкового AiWidget. Демо-ключ
        sk_demo_dental включает серверный демо-режим: данные из JSON, без Supabase.
      */}
      <WidgetLauncher apiKey="sk_demo_dental" />
    </div>
  );
}
