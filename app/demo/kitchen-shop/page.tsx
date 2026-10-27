import type { Metadata } from 'next';
import {
  Check,
  Clock,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Ruler,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import demo from '@/content/clients/kitchen-shop.json';
import OpenConciergeButton from '@/components/demo/open-concierge-button';
import WidgetLauncher from '@/components/widget/widget-launcher';

/**
 * Демо-сайт кухонного магазина Kitchen Shop с живым AI-консьержем.
 *
 * Как и /demo/dental-house/, это выставочный макет «сайта клиента»: светлая
 * тема, собственные тексты и виджет (public/widget.js) на демо-ключе
 * sk_demo_kitchen. В демо-режиме API виджета не ходит в Supabase — данные
 * берутся из content/clients/kitchen-shop.json (см. lib/pilot-clients.ts).
 *
 * Страница закрыта от индексации: это не сайт реального магазина.
 */
export const metadata: Metadata = {
  title: 'Kitchen Shop — кухни на заказ и фурнитура (демо)',
  description:
    'Демо-сайт кухонного магазина с AI-консультантом: размеры ручек и креплений, услуги, статус заказа.',
  robots: { index: false, follow: false },
};

const serviceIcons = [Wrench, Package] as const;
const processSteps = [
  {
    icon: Ruler,
    title: 'Замер',
    text: 'Приезжаем, снимаем размеры помещения и обсуждаем планировку.',
  },
  {
    icon: Wrench,
    title: 'Производство',
    text: 'Изготавливаем кухню и подбираем фурнитуру под ваши фасады.',
  },
  {
    icon: Package,
    title: 'Установка',
    text: 'Собираем, подключаем технику и убираем за собой.',
  },
] as const;

export default function KitchenShopDemoPage() {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 antialiased">
      {/* Плашка для показа: сразу объясняет, что это демо и где виджет. */}
      <div className="bg-stone-900 px-4 py-2 text-center text-[12px] leading-[1.4] text-stone-200">
        Демо-страница · так сайт магазина выглядит с AI-консультантом. Откройте чат кнопкой{' '}
        <span className="inline-flex h-4 w-4 translate-y-[3px] items-center justify-center rounded-full bg-amber-500 text-stone-900">
          <Sparkles size={10} strokeWidth={2.5} aria-hidden="true" />
        </span>{' '}
        в правом нижнем углу. Скажите консультанту «Хочу к человеку» — он подберёт кухню или
        переведёт на живого менеджера.
      </div>

      <header className="border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-600 text-[13px] font-semibold text-white">
              KS
            </span>
            <div>
              <p className="text-[15px] font-semibold leading-tight tracking-[-0.2px]">{demo.name}</p>
              <p className="text-[11px] text-stone-500">{demo.tagline}</p>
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

          <OpenConciergeButton className="inline-flex h-10 items-center justify-center rounded-full bg-amber-600 px-5 text-[13px] font-medium text-white transition-colors hover:bg-amber-700 whitespace-nowrap">
            Заказать замер
          </OpenConciergeButton>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-amber-800">
              <MapPin size={12} strokeWidth={2} aria-hidden="true" />
              Тбилиси · {demo.hours}
            </span>

            <h1 className="mt-6 text-[40px] font-semibold leading-[1.05] tracking-[-2px] text-stone-900 sm:text-[54px]">
              Кухня, которая
              <span className="block text-stone-500">встаёт по миллиметру</span>
            </h1>

            <p className="mt-5 max-w-[520px] text-[16px] leading-[1.6] text-stone-600">
              Проектируем и производим кухни под размеры вашего помещения. Подбираем ручки, петли и
              крепления — консультант на сайте подскажет совместимость и ответит на вопросы о заказе
              в любое время.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <OpenConciergeButton className="inline-flex h-12 items-center justify-center rounded-full bg-amber-600 px-7 text-[15px] font-medium text-white transition-colors hover:bg-amber-700 whitespace-nowrap">
                Заказать замер
              </OpenConciergeButton>
              <a
                href={`tel:${demo.phone.replace(/\s/g, '')}`}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-stone-300 px-6 text-[15px] font-medium text-stone-700 transition-colors hover:bg-white whitespace-nowrap"
              >
                <Phone size={15} strokeWidth={1.8} aria-hidden="true" />
                {demo.phone}
              </a>
            </div>

            <ul className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-stone-600">
              {['Замер бесплатно', 'Изготовление 2–3 недели', 'Гарантия на фурнитуру'].map((item) => (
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
              <p className="rounded-2xl rounded-tl-sm bg-stone-100 px-4 py-3">
                {demo.faq[0].question}
              </p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-amber-600 px-4 py-3 text-white">
                {demo.faq[0].answer}
              </p>
              <p className="rounded-2xl rounded-tl-sm bg-stone-100 px-4 py-3">
                {demo.faq[1].question}
              </p>
              <p className="ml-6 rounded-2xl rounded-tr-sm bg-amber-600 px-4 py-3 text-white">
                {demo.faq[1].answer}
              </p>
            </div>
            <OpenConciergeButton className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-stone-900 text-[13px] font-medium text-white transition-colors hover:bg-stone-800 whitespace-nowrap">
              <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
              Спросить консультанта
            </OpenConciergeButton>
            <p className="mt-3 text-center text-[11px] leading-[1.4] text-stone-500">
              Отвечает 24/7 · без ожидания на линии
            </p>
          </div>
        </section>

        <section id="services" className="border-y border-stone-200 bg-white">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500">
                  Услуги
                </p>
                <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-stone-900 sm:text-[38px]">
                  Кухня и фурнитура
                </h2>
              </div>
              <p className="max-w-[420px] text-[14px] leading-[1.6] text-stone-600">
                От замера до установки — одна команда. Фурнитуру можно купить отдельно, без заказа
                кухни.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              {demo.services.map((service, index) => {
                const Icon = serviceIcons[index] ?? Package;
                return (
                  <article
                    key={service.name}
                    className="flex flex-col rounded-2xl border border-stone-200 bg-stone-50 p-6 transition-shadow hover:shadow-[0_18px_40px_-28px_rgba(41,37,36,0.45)]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800 whitespace-nowrap">
                      <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-[18px] font-semibold tracking-[-0.3px] text-stone-900">
                      {service.name}
                    </h3>
                    <p className="mt-2 flex-1 text-[13px] leading-[1.6] text-stone-600">
                      {service.description}
                    </p>
                    <div className="mt-5 flex items-baseline justify-between border-t border-stone-200 pt-4">
                      <span className="text-[14px] font-semibold text-amber-800">{service.price}</span>
                      <span className="text-[12px] text-stone-500">{service.duration}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500">
                Размеры
              </p>
              <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-stone-900 sm:text-[38px]">
                Что есть в наличии
              </h2>
            </div>
            <p className="max-w-[420px] text-[14px] leading-[1.6] text-stone-600">
              Не уверены, подойдёт ли деталь к вашему шкафу? Спросите консультанта — он подскажет по
              размеру.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {demo.sizes.map((size) => (
              <div
                key={size.label}
                className="rounded-2xl border border-stone-200 bg-white p-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-stone-500">
                      {size.label}
                    </p>
                    <p className="mt-2 text-[22px] font-semibold tracking-[-0.6px] text-stone-900">
                      {size.values}
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 whitespace-nowrap">
                    <Ruler size={19} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-[13px] leading-[1.6] text-stone-600">{size.note}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-col items-start gap-3 rounded-2xl bg-amber-50 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] leading-[1.6] text-amber-900">
              Подойдёт ли ручка 96 мм к шкафу 60 см? Да, это стандартное крепление.
            </p>
            <OpenConciergeButton className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-stone-900 px-5 text-[13px] font-medium text-white transition-colors hover:bg-stone-800 whitespace-nowrap">
              <MessageCircle size={14} strokeWidth={1.8} aria-hidden="true" />
              Уточнить совместимость
            </OpenConciergeButton>
          </div>
        </section>

        <section className="border-y border-stone-200 bg-white">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500">
              Как мы работаем
            </p>
            <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-stone-900 sm:text-[38px]">
              Три шага до готовой кухни
            </h2>

            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {processSteps.map((step, index) => (
                <div key={step.title} className="rounded-2xl border border-stone-200 p-6">
                  <div className="flex items-center justify-between">
                    <step.icon size={20} strokeWidth={1.7} className="text-amber-700" aria-hidden="true" />
                    <span className="text-[12px] font-medium text-stone-400">0{index + 1}</span>
                  </div>
                  <h3 className="mt-4 text-[16px] font-semibold text-stone-900">{step.title}</h3>
                  <p className="mt-2 text-[13px] leading-[1.6] text-stone-600">{step.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500">
                Частые вопросы
              </p>
              <h2 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-1.2px] text-stone-900 sm:text-[38px]">
                Отвечаем сразу
              </h2>

              <div className="mt-8 space-y-3">
                {demo.faq.map((item) => (
                  <div key={item.question} className="rounded-2xl border border-stone-200 bg-white p-5">
                    <p className="text-[15px] font-semibold text-stone-900">{item.question}</p>
                    <p className="mt-2 text-[13px] leading-[1.6] text-stone-600">{item.answer}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-stone-900 p-6 text-stone-200">
              <ShieldCheck size={20} strokeWidth={1.7} className="text-amber-400" aria-hidden="true" />
              <h3 className="mt-4 text-[17px] font-semibold text-white">Статус заказа — в чате</h3>
              <p className="mt-2 text-[13px] leading-[1.6] text-stone-400">
                Напишите номер заказа консультанту: он проверит статус и подскажет, на каком этапе
                производство.
              </p>
              <OpenConciergeButton className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-[13px] font-medium text-stone-900 transition-colors hover:bg-amber-400 whitespace-nowrap">
                <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
                Проверить заказ
              </OpenConciergeButton>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200 bg-stone-900 text-stone-300">
        <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <p className="text-[15px] font-semibold text-white">{demo.name}</p>
            <p className="mt-1 text-[13px] text-stone-400">{demo.tagline}</p>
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
          Демо-макет для показа AI-консультанта · {demo.name}
        </div>
      </footer>

      {/*
        Реальный виджет. Демо-ключ sk_demo_kitchen включён в lib/pilot-clients.ts:
        серверный демо-режим отвечает из content/clients/kitchen-shop.json, без Supabase.
      */}
      <WidgetLauncher apiKey="sk_demo_kitchen" />
    </div>
  );
}
