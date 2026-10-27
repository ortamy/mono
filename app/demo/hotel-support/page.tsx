import type { Metadata } from 'next';
import {
  Car,
  Check,
  Clock,
  KeyRound,
  MapPin,
  MessageCircle,
  PawPrint,
  Phone,
  Plane,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import demo from '@/content/clients/hotel-support.json';
import OpenConciergeButton from '@/components/demo/open-concierge-button';
import WidgetLauncher from '@/components/widget/widget-launcher';

/**
 * Демо-сайт сервиса для гостей Hotel Support с живым AI-консьержем.
 *
 * Как и /demo/dental-house/, это выставочный макет «сайта клиента»: светлая
 * тема, собственные тексты и виджет (public/widget.js) на демо-ключе
 * sk_demo_hotel_support. В демо-режиме API виджета не ходит в Supabase — данные
 * берутся из content/clients/hotel-support.json (см. lib/pilot-clients.ts).
 *
 * Страница закрыта от индексации: это не сайт реального отеля.
 */
export const metadata: Metadata = {
  title: 'Hotel Support — сервис для гостей в Тбилиси (демо)',
  description:
    'Демо-сайт отельного сервиса с AI-консьержем: время заезда, парковка, размещение с животными и трансфер из аэропорта.',
  robots: { index: false, follow: false },
};

const guestInfoIcons = [KeyRound, Car, PawPrint, Plane] as const;

export default function HotelSupportDemoPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 antialiased">
      {/* Плашка для показа: сразу объясняет, что это демо и где виджет. */}
      <div className="bg-slate-900 px-4 py-2 text-center text-[12px] leading-[1.4] text-slate-200">
        Демо-страница · так сайт отеля выглядит с AI-консьержем. Откройте чат кнопкой{' '}
        <span className="inline-flex h-4 w-4 translate-y-[3px] items-center justify-center rounded-full bg-sky-500 text-white">
          <Sparkles size={10} strokeWidth={2.5} aria-hidden="true" />
        </span>{' '}
        в правом нижнем углу.
      </div>

      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-600 text-[13px] font-semibold text-white">
              HS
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
            <a
              href={`tel:${demo.phone.replace(/\s/g, '')}`}
              className="inline-flex items-center gap-1.5 hover:text-slate-900"
            >
              <Phone size={14} strokeWidth={1.8} aria-hidden="true" />
              {demo.phone}
            </a>
          </div>

          <OpenConciergeButton className="inline-flex h-10 items-center justify-center rounded-full bg-sky-600 px-5 text-[13px] font-medium text-white transition-colors hover:bg-sky-700 whitespace-nowrap">
            Написать консьержу
          </OpenConciergeButton>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-sky-800">
              <MapPin size={12} strokeWidth={2} aria-hidden="true" />
              Тбилиси · {demo.hours}
            </span>

            <h1 className="mt-6 text-[40px] font-semibold leading-[1.05] tracking-[-2px] text-slate-900 sm:text-[54px]">
              Всё о проживании
              <span className="block text-slate-500">в одном чате</span>
            </h1>

            <p className="mt-5 max-w-[520px] text-[16px] leading-[1.6] text-slate-600">
              Заезд, парковка, питомцы и трансфер из аэропорта — консьерж отвечает сразу и в любое
              время, без звонков на ресепшен и ожидания на линии.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <OpenConciergeButton className="inline-flex h-12 items-center justify-center rounded-full bg-sky-600 px-7 text-[15px] font-medium text-white transition-colors hover:bg-sky-700 whitespace-nowrap">
                Спросить консьержа
              </OpenConciergeButton>
              <a
                href={`tel:${demo.phone.replace(/\s/g, '')}`}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-slate-300 px-6 text-[15px] font-medium text-slate-700 transition-colors hover:bg-white whitespace-nowrap"
              >
                <Phone size={15} strokeWidth={1.8} aria-hidden="true" />
                {demo.phone}
              </a>
            </div>

            <ul className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-slate-600">
              {['Заезд с 14:00', 'Парковка бесплатная', 'Трансфер от аэропорта — 50 GEL'].map(
                (item) => (
                  <li key={item} className="inline-flex items-center gap-1.5">
                    <Check size={13} strokeWidth={2.4} className="text-sky-600" aria-hidden="true" />
                    {item}
                  </li>
                ),
              )}
            </ul>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_24px_60px_-48px_rgba(15,23,42,0.6)]">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">
              Что часто спрашивают
            </p>
            <div className="mt-4 space-y-3 text-[14px] leading-[1.45] text-slate-700">
              <p className="rounded-2xl rounded-tl-sm bg-slate-100 px-4 py-3">
                {demo.faq[0].question}
              </p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-sky-600 px-4 py-3 text-white">
                {demo.faq[0].answer}
              </p>
              <p className="rounded-2xl rounded-tl-sm bg-slate-100 px-4 py-3">
                {demo.faq[1].question}
              </p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-sky-600 px-4 py-3 text-white">
                {demo.faq[1].answer}
              </p>
            </div>
            <OpenConciergeButton className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-[13px] font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap">
              <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
              Открыть чат
            </OpenConciergeButton>
            <p className="mt-3 text-center text-[11px] leading-[1.4] text-slate-500">
              Отвечает 24/7 · без ожидания на линии
            </p>
          </div>
        </section>

        <section id="guest-info" className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">
                  Для гостей
                </p>
                <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-slate-900 sm:text-[38px]">
                  Всё, что нужно знать до заезда
                </h2>
              </div>
              <p className="max-w-[420px] text-[14px] leading-[1.6] text-slate-600">
                Коротко о главном. Если нужны подробности — спросите консьержа, он на связи круглосуточно.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {demo.guest_info.map((item, index) => {
                const Icon = guestInfoIcons[index] ?? Sparkles;
                return (
                  <article
                    key={item.label}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50 p-6 transition-shadow hover:shadow-[0_18px_40px_-28px_rgba(15,23,42,0.45)]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-800 whitespace-nowrap">
                      <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <p className="mt-4 text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">
                      {item.label}
                    </p>
                    <h3 className="mt-1 text-[18px] font-semibold tracking-[-0.3px] text-slate-900">
                      {item.value}
                    </h3>
                    <p className="mt-2 text-[13px] leading-[1.6] text-slate-600">{item.note}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">
                Частые вопросы
              </p>
              <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-slate-900 sm:text-[38px]">
                Отвечаем сразу
              </h2>

              <div className="mt-8 space-y-3">
                {demo.faq.map((item) => (
                  <div key={item.question} className="rounded-2xl border border-slate-200 bg-white p-5">
                    <p className="text-[15px] font-semibold text-slate-900">{item.question}</p>
                    <p className="mt-2 text-[13px] leading-[1.6] text-slate-600">{item.answer}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-900 p-6 text-slate-200">
              <ShieldCheck size={20} strokeWidth={1.7} className="text-sky-400" aria-hidden="true" />
              <h3 className="mt-4 text-[17px] font-semibold text-white">Консьерж на связи 24/7</h3>
              <p className="mt-2 text-[13px] leading-[1.6] text-slate-400">
                Не нужно ждать утра или звонить на ресепшен. Напишите в чат — ответим на вопрос о
                заезде, парковке, питомцах и трансфере.
              </p>
              <OpenConciergeButton className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 text-[13px] font-medium text-white transition-colors hover:bg-sky-400 whitespace-nowrap">
                <MessageCircle size={14} strokeWidth={1.8} aria-hidden="true" />
                Задать вопрос
              </OpenConciergeButton>
            </div>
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
          Демо-макет для показа AI-консьержа · {demo.name}
        </div>
      </footer>

      {/*
        Реальный виджет. Демо-ключ sk_demo_hotel_support включён в
        lib/pilot-clients.ts: серверный демо-режим отвечает из
        content/clients/hotel-support.json, без Supabase.
      */}
      <WidgetLauncher apiKey="sk_demo_hotel_support" />
    </div>
  );
}
