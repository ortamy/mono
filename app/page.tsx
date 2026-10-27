import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  Check,
  Code2,
  Languages,
  LineChart,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCheck,
  UserPlus,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import SiteHeader from '@/components/site-header';
import ShopFooter from '@/components/shop/shop-footer';
import IntegrationsSection from '@/components/web/integrations-section';
import SiteAuditForm from '@/components/marketing/site-audit-form';
import RefCapture from '@/components/partners/ref-capture';
import { buildMetadata } from '@/lib/meta';
import { publicPath, siteUrl } from '@/lib/site';
import { MONO_MAIN_API_KEY } from '@/lib/pilot-clients';
import { FREEMIUM_COPY, FREE_TRIAL_MESSAGES, WIDGET_PLANS } from '@/data/agent-packages';

export const metadata: Metadata = buildMetadata({
  title: 'AI-консьерж для сайта — виджет, который отвечает 24/7',
  description:
    'AI-виджет для сайта: отвечает клиентам по вашей базе знаний, собирает заявки и работает без кода. Подключение за 5 минут, тарифы от 100 GEL в месяц.',
  path: '/',
});

const STEPS: { num: string; icon: LucideIcon; title: string; desc: string }[] = [
  {
    num: '01',
    icon: UserPlus,
    title: 'Регистрация',
    desc: 'Создайте аккаунт в личном кабинете: почта и пароль. Без карты, звонков и менеджеров.',
  },
  {
    num: '02',
    icon: Upload,
    title: 'Загрузка базы знаний',
    desc: 'Вставьте текст, ссылку на сайт или документы. Агент отвечает только по вашим данным — без выдумок.',
  },
  {
    num: '03',
    icon: Code2,
    title: 'Вставка скрипта',
    desc: 'Одна строка кода на сайте — и в правом нижнем углу появляется консьерж, готовый к диалогу.',
  },
];

const FEATURES: { icon: LucideIcon; title: string; desc: string; icons?: LucideIcon[] }[] = [
  {
    icon: Zap,
    title: 'Ответ за 8 секунд',
    desc: 'Без очередей и «ваш вопрос принят». Клиент получает ответ сразу, даже ночью.',
  },
  {
    icon: MessageSquare,
    title: 'Заявки в Telegram',
    desc: 'Каждый диалог с контактом приходит вам в чат — ничего не теряется в почте.',
  },
  {
    icon: ShieldCheck,
    title: 'Только правда',
    desc: 'Агент опирается на вашу базу знаний и не придумывает цены и сроки.',
  },
  {
    icon: LineChart,
    title: 'Аналитика',
    desc: 'Видно, о чём спрашивают, какие ответы работают и где теряются заявки.',
  },
  {
    icon: MessageSquare,
    title: 'Омниканальность',
    desc: 'Один и тот же AI-консьерж работает в Telegram, WhatsApp и на вашем сайте (виджет).',
    icons: [Send, MessageSquare],
  },
  {
    icon: CalendarCheck,
    title: 'Запись на приём',
    desc: 'Бот сам проверяет свободное время и записывает пациента. Без звонков и переписок.',
  },
  {
    icon: UserCheck,
    title: 'Передача человеку',
    desc: 'Если вопрос сложный, бот позовёт администратора и передаст ему историю диалога.',
  },
  {
    icon: Languages,
    title: 'Три языка',
    desc: 'Понимает грузинский, русский и английский. Отвечает на языке пациента.',
  },
];

/**
 * Тарифы живут в data/agent-packages.ts (WIDGET_PLANS): лимит бесплатных
 * диалогов читают и главная, и кабинет, и тесты — дублировать строки нельзя.
 */

/** Статичный макет диалога: показывает, как выглядит виджет на сайте. */
function WidgetPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[420px]" aria-hidden="true">
      <div className="absolute -inset-8 -z-10 rounded-[36px] bg-[radial-gradient(circle_at_50%_30%,rgba(10,10,10,0.10),transparent_70%)] blur-2xl" />

      <div className="overflow-hidden rounded-[20px] border border-white/10 bg-[#0A0A0A] text-white shadow-[0_40px_90px_-40px_rgba(10,10,10,0.65)]">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-[13px] font-medium">AI Консьерж</span>
          </div>
          <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] text-neutral-400">
            24/7
          </span>
        </div>

        <div className="space-y-3 px-4 py-4 text-[13px] leading-[1.45]">
          <p className="mr-auto max-w-[85%] rounded-2xl rounded-tl-sm bg-white/10 px-3.5 py-2.5 text-neutral-100">
            Здравствуйте! Я консьерж Dental House. Чем могу помочь?
          </p>
          <p className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-white px-3.5 py-2.5 text-black">
            Сколько стоит имплантация?
          </p>
          <p className="mr-auto max-w-[85%] rounded-2xl rounded-tl-sm bg-white/10 px-3.5 py-2.5 text-neutral-100">
            Имплантация — от 800 GEL. Могу записать вас на консультацию: +995 595 77 48 55.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {['Записаться', 'Прайс-лист'].map((label) => (
              <span
                key={label}
                className="rounded-full border border-white/20 px-3 py-1 text-[11px] text-neutral-200"
              >
                {label}
              </span>
            ))}
          </div>
        </div>

        <div className="border-t border-white/10 bg-black/30 p-3">
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
            <span className="flex-1 text-[13px] text-neutral-500">Сообщение...</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black">
              <Send size={14} strokeWidth={2} />
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-agentos-faint">
        <Sparkles size={13} strokeWidth={1.5} className="text-agentos-muted" />
        Так виджет выглядит на сайте клиента
      </div>
    </div>
  );
}

function SectionHead({ label, title, lead }: { label: string; title: React.ReactNode; lead?: string }) {
  return (
    <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{label}</p>
      <h2 className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]">
        {title}
      </h2>
      {lead && <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">{lead}</p>}
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      {/* Счётчик переходов по партнёрской ссылке: cookie ставит proxy.ts, здесь
          только клик. Ничего не рендерит. */}
      <RefCapture />

      <main id="main-content">
        {/* HERO */}
        <section className="relative overflow-hidden border-b border-agentos-line">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-32 -top-40 h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle_at_center,rgba(10,10,10,0.07),transparent_65%)]"
          />

          <div className="mx-auto grid max-w-[1100px] items-center gap-14 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_420px] lg:py-24">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
                <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
                Mini-SaaS для AI-виджетов
              </span>

              <h1 className="mt-7 text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[52px] lg:text-[58px]">
                AI-консьерж
                <span className="block text-agentos-muted">для вашего сайта</span>
              </h1>

              <p className="mt-6 max-w-[540px] text-[16px] leading-[1.6] text-agentos-ink sm:text-[18px]">
                Отвечает 24/7, собирает заявки, экономит на поддержке.
              </p>

              <p className="mt-3 max-w-[520px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[16px]">
                Подключите виджет за 5 минут. Без кода. С базой знаний и аналитикой в личном кабинете.
              </p>

              <div className="mt-9 flex flex-col items-center gap-4 sm:flex-row">
                <Link
                  href="/register"
                  className="inline-flex h-12 w-full items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite sm:w-auto"
                >
                  Попробовать бесплатно
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft sm:w-auto"
                >
                  Посмотреть демо-кабинет
                  <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>

              <ul className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-agentos-muted">
                {['Без карты', 'Отмена в один клик', `${FREE_TRIAL_MESSAGES} диалогов бесплатно`].map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5">
                    <Check size={13} strokeWidth={2} className="text-agentos-ink" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <WidgetPreview />
          </div>
        </section>

        {/* ПРОБЛЕМА / РЕШЕНИЕ */}
        <section id="problem-solution" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24 lg:py-32">
            <SectionHead
              label="/ Проблема / Решение"
              title="Реальность vs AI-консьерж"
              lead="Администратор не спит 24/7, теряет заявки в нерабочее время, путается в ценах. Наш AI-консьерж — отвечает 24/7, знает прайс, записывает на приём."
            />

            <div className="mt-12 grid gap-6 lg:grid-cols-2">
              {/* СЛЕВА — РЕАЛЬНОСТЬ */}
              <article className="rounded-agentos border border-agentos-line bg-agentos-bg p-7">
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-agentos-muted">/ Реальность</p>
                <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">Администратор</h3>
                <ul className="mt-5 space-y-3">
                  {[
                    'Не спит 24/7 — ночные обращения теряются без ответа',
                    'Заявки уходят в переписку/почту и теряются в нерабочее время',
                    'Путается в ценах и сроках, обещает лишнее',
                  ].map((t) => (
                    <li key={t} className="flex gap-2.5 text-[14px] leading-[1.6] text-agentos-muted">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-agentos-ink" aria-hidden="true" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </article>

              {/* СПРАВА — НАШ AI-КОНСЬЕРЖ */}
              <article className="rounded-agentos border border-agentos-ink bg-agentos-bg p-7">
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-agentos-muted">/ Наш AI-консьерж</p>
                <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">24/7 на службе</h3>
                <ul className="mt-5 space-y-3">
                  {[
                    'Отвечает круглосуточно — заявка получает ответ в течение секунд',
                    'Знает прайс и услуги, записывает на приём без потери контакта',
                    'Работает по базе знаний клиента — без выдумок и «маски»',
                  ].map((t) => (
                    <li key={t} className="flex gap-2.5 text-[14px] leading-[1.6] text-agentos-muted">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-agentos-ink" aria-hidden="true" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* КАК ЭТО РАБОТАЕТ */}
        <section id="how" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead
              label="/ Как это работает"
              title="Три шага до первого ответа"
              lead="От регистрации до работающего виджета — меньше десяти минут. Код не нужен: всё настраивается в кабинете."
            />

            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map((step) => (
                <li key={step.num} className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg p-6 sm:p-7">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink" aria-hidden="true">
                      <step.icon size={18} strokeWidth={1.5} />
                    </span>
                    <span className="text-[13px] font-medium tabular-nums text-agentos-faint">{step.num}</span>
                  </div>
                  <h3 className="mt-5 text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">{step.title}</h3>
                  <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{step.desc}</p>
                </li>
              ))}
            </ol>

            <div className="mt-6 overflow-hidden rounded-agentos border border-white/10 bg-[#0A0A0A] text-white">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
                <span className="text-[11px] uppercase tracking-[0.1em] text-neutral-400">widget.js</span>
                <span className="text-[11px] text-neutral-500">одна строка на сайте</span>
              </div>
              <pre className="overflow-x-auto px-5 py-4 text-[12px] leading-[1.7] text-neutral-300 sm:text-[13px]">
                <code>{`<script src="${siteUrl}/widget.js" data-api-key="sk_ваш_ключ" defer></script>`}</code>
              </pre>
            </div>
          </div>
        </section>

        {/* ЧТО ВНУТРИ */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="grid grid-cols-1 gap-px overflow-hidden rounded-agentos border border-agentos-line bg-agentos-line sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <article key={f.title} className="flex h-full flex-col bg-agentos-card p-6">
                  {f.icons ? (
                    <div className="flex items-center gap-2 text-[12px]">
                      {f.icons.map((Icon, i) => (
                        <Icon
                          key={`${f.title}-${i}`}
                          size={16}
                          strokeWidth={1.5}
                          className="text-agentos-ink"
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                  ) : (
                    <f.icon size={18} strokeWidth={1.5} className="text-agentos-ink" aria-hidden="true" />
                  )}
                  <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">{f.title}</h3>
                  <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{f.desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ИНТЕГРАЦИИ — честные статусы: работает / в разработке / по запросу */}
        <IntegrationsSection />

        {/* FREEMIUM + ЛИД-МАГНИТ «АУДИТ САЙТА» */}
        <section id="audit" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto grid max-w-[1100px] gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[0.95fr_1.05fr] lg:items-center lg:gap-14">
            <div>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ {FREEMIUM_COPY.eyebrow}</p>
              <h2 className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]">
                {FREEMIUM_COPY.title}
              </h2>
              <p className="mt-5 max-w-[480px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
                {FREEMIUM_COPY.lead}
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row items-stretch">
                <Link
                  href={FREEMIUM_COPY.cta.href}
                  className="inline-flex h-12 items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
                >
                  {FREEMIUM_COPY.cta.label}
                </Link>
                <Link
                  href="/product"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  Скачать шаблон базы знаний
                  <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>

              <p className="mt-4 text-[12px] leading-[1.5] text-agentos-faint">{FREEMIUM_COPY.dashboardHint}</p>
            </div>

            <SiteAuditForm />
          </div>
        </section>

        {/* СТАТИЧЕСКИЙ БЛОК С СРАВНЕНИЕМ ЗАРПЛАТЫ */}
        <section id="salary-comparison" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead
              label="/ Сколько стоит администратор"
              title="Сколько стоит администратор в Тбилиси?"
              lead="От 1500 GEL/мес. Наш AI-консьерж — от 100 GEL/мес."
            />
            <p className="mt-6 max-w-[620px] text-[15px] leading-[1.6] text-agentos-muted">
              Администратор в Тбилиси — от 1500 GEL в месяц. Наши клиники экономят до 90% на зарплате и получают 24/7 поддержку без перерывов.
            </p>
          </div>
        </section>

        {/* ТАРИФЫ */}
        <section id="pricing" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead
              label="/ Тарифы"
              title="Подписка без сюрпризов"
              lead={`Платите за сообщения, а не за «место в очереди». Первые ${FREE_TRIAL_MESSAGES} диалогов — бесплатно, карта не нужна.`}
            />

            <div className="mt-12 grid gap-4 lg:grid-cols-3">
              {WIDGET_PLANS.map((plan) => (
                <article
                  key={plan.id}
                  className={`flex flex-col rounded-agentos border bg-agentos-bg p-6 sm:p-7 ${
                    plan.popular ? 'border-agentos-ink' : 'border-agentos-line'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-agentos-ink">{plan.title}</h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {plan.free_messages ? (
                        <span className="rounded-full border border-agentos-line bg-agentos-soft px-2.5 py-1 text-[11px] font-medium text-agentos-graphite">
                          {plan.free_messages} диалогов бесплатно
                        </span>
                      ) : null}
                      {plan.popular && (
                        <span className="rounded-full bg-agentos-ink px-2.5 py-1 text-[11px] font-medium text-white">Популярный</span>
                      )}
                    </div>
                  </div>

                  <p className="mt-6 flex items-baseline gap-1.5">
                    <span className="text-[34px] font-semibold leading-none tracking-[-1.4px] text-agentos-ink tabular-nums">
                      {plan.price}
                    </span>
                    <span className="text-[13px] text-agentos-faint">{plan.term}</span>
                  </p>
                  <p className="mt-3 text-[13px] leading-[1.6] text-agentos-muted">{plan.desc}</p>

                  <ul className="mt-6 flex-1 space-y-2.5">
                    {plan.features.map((f) => (
                      <li key={f} className="flex gap-2.5 text-[14px] leading-[1.5] text-agentos-muted">
                        <Check size={14} strokeWidth={2} className="mt-1 shrink-0 text-agentos-ink" aria-hidden="true" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>

                  <Link
                    href={plan.cta.href}
                    className={`mt-8 inline-flex h-11 items-center justify-center rounded-control px-5 text-[14px] font-medium transition-colors ${
                      plan.popular
                        ? 'bg-agentos-ink text-white hover:bg-agentos-graphite'
                        : 'border border-agentos-line text-agentos-ink hover:bg-agentos-soft'
                    }`}
                  >
                    {plan.cta.label}
                  </Link>
                </article>
              ))}
            </div>

            <p className="mt-8 max-w-[640px] text-[13px] leading-[1.6] text-agentos-faint">
              Оплата в GEL картой или переводом. Сообщения сверх лимита — по 0,10 GEL за диалог, без автопродления пакетов.
            </p>
          </div>
        </section>

        {/* CTA — инверсный блок: в светлой теме тёмный, в тёмной светлый.
            Цвета на инверсной поверхности — свои токены, иначе в тёмной теме
            текст оставался бы серым на светлом фоне. */}
        <section id="start" className="scroll-mt-20 border-b border-agentos-line bg-agentos-inverse text-agentos-inverseInk">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-inverseMuted">/ Начать</p>
              <h2 className="mt-4 max-w-[620px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] sm:text-[42px]">
                Пусть консьерж отвечает,
                <span className="block text-agentos-inverseMuted">пока вы занимаетесь бизнесом</span>
              </h2>
              <p className="mt-5 max-w-[520px] text-[15px] leading-[1.65] text-agentos-inverseMuted">
                Зарегистрируйтесь, загрузите базу знаний и вставьте скрипт. Первые {FREE_TRIAL_MESSAGES} диалогов бесплатно.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href="/demo/dental-house/"
                className="inline-flex h-12 items-center justify-center rounded-control bg-agentos-inverseInk px-6 text-[15px] font-medium text-agentos-inverse transition-colors hover:opacity-85"
              >
                Попробовать
              </Link>
              <Link
                href="/dashboard/"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-[var(--mono-inverse-line)] px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-[var(--mono-inverse-soft)]"
              >
                Кабинет (демо)
                <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* КРОСС-ССЫЛКА НА УСЛУГИ */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-4 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <p className="text-[14px] leading-[1.6] text-agentos-muted">
              Нужен сайт, дизайн или внедрение ИИ-агента под ключ?
            </p>
            <Link
              href="/product"
              className="inline-flex items-center gap-1.5 text-[14px] font-medium text-agentos-ink underline underline-offset-4"
            >
              Услуги и кейсы
              <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <ShopFooter />

      {/*
        Виджет на главной — тот же public/widget.js, что на демо-страницах.
        Ключ и сценарий живут в lib/pilot-clients.ts (MONO_MAIN): домены
        Render и localhost, режим заявки с кнопкой «Оставить заявку». Заявки
        уходят в тот же Telegram (TELEGRAM_CHAT_ID), что и демо.
      */}
      <script src={publicPath('/widget.js')} data-api-key={MONO_MAIN_API_KEY} defer />
    </div>
  );
}
