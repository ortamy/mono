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
  Mic,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCheck,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import SiteHeader from '@/components/site-header-server';
import ShopFooter from '@/components/shop/shop-footer';
import IntegrationsSection from '@/components/web/integrations-section';
import RobotMark from '@/components/brand/robot-mark';
import SiteAuditForm from '@/components/marketing/site-audit-form';
import FounderBlock from '@/components/marketing/founder-block';
import HighTicketBlock from '@/components/concierge/high-ticket-block';
import RefCapture from '@/components/partners/ref-capture';
import { buildMetadata } from '@/lib/meta';
import { siteUrl } from '@/lib/site';
import { MONO_MAIN_API_KEY } from '@/lib/pilot-clients';
import WidgetLauncher from '@/components/widget/widget-launcher';
import { FREEMIUM_COPY, FREE_TRIAL_MESSAGES, WIDGET_PLANS } from '@/data/agent-packages';

/**
 * /concierge — лендинг продукта AI Concierge Widget (mini-SaaS), который
 * откололи от главной студии `mono.` (/). Раньше это была главная страница
 * сайта; после разделения бренда и продукта главная стала витриной студии,
 * а сюда ведёт пункт меню «Консьерж». Поэтому canonical и og:url у страницы
 * свои (path '/concierge'): иначе в индексе она конкурировала бы с '/' за
 * один и тот же запрос. Позиционирование здесь продуктовое — компании и отели,
 * заявки в Telegram, интеграции и голосовой ввод; на студию отсюда ведёт
 * кросс-ссылка внизу страницы.
 */

export const metadata: Metadata = buildMetadata({
  title: 'AI-консьерж для бизнеса — от $49/мес',
  description:
    'AI-консьерж для бизнеса. Заявки в Telegram, интеграции, голосовой ввод. Отвечает 24/7 по вашей базе знаний, собирает заявки и работает без кода. Тарифы в USD: $49 / $99 / $199 в месяц.',
  path: '/concierge',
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
    title: 'Ответ без очереди',
    desc: 'Клиент получает ответ в той же сессии, без «ваш вопрос принят» и ожидания оператора — даже ночью.',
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
    title: 'Сайт и Telegram',
    desc: 'Сейчас работают виджет на сайте и уведомления в Telegram. WhatsApp — в разработке, честно помечен в интеграциях.',
    icons: [Send, MessageSquare],
  },
  {
    icon: CalendarCheck,
    title: 'Запись',
    desc: 'Бот сам проверяет свободное время и записывает клиента. Без звонков и переписок.',
  },
  {
    icon: UserCheck,
    title: 'Передача человеку',
    desc: 'Если вопрос сложный, бот позовёт администратора и передаст ему историю диалога.',
  },
  {
    icon: Languages,
    title: 'Три языка',
    desc: 'Понимает грузинский, русский и английский. Отвечает на языке клиента.',
  },
];

/**
 * Тарифы живут в data/agent-packages.ts (WIDGET_PLANS): лимит бесплатных
 * диалогов читают этот лендинг, /pricing, кабинет и тесты — дублировать
 * строки нельзя.
 */

/** Статичный макет диалога: показывает, как выглядит виджет на сайте. */
function WidgetPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[420px]" aria-hidden="true">
      <div className="absolute -inset-8 -z-10 rounded-[36px] bg-[radial-gradient(circle_at_50%_30%,rgba(10,10,10,0.10),transparent_70%)] blur-2xl" />

      <div className="overflow-hidden rounded-[24px] border border-white/10 bg-[#0A0A0A] text-white shadow-[0_40px_90px_-40px_rgba(10,10,10,0.7)]">
        {/* Шапка: робот-джентльмен, имя консьержа и статус — как в виджете. */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[#141417] ring-1 ring-white/10">
              <RobotMark size={30} ink="#FFFFFF" cutout="#141417" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-semibold leading-tight">AI Консьерж</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] leading-tight text-neutral-400">
                <span className="h-1.5 w-1.5 flex-none rounded-full bg-emerald-500" />
                Всегда на связи
              </p>
            </div>
          </div>
          <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-neutral-500">
            <X size={16} strokeWidth={2} />
          </span>
        </div>

        {/* Сообщения: пузырь бота — #1E1E24, пузырь клиента — белый. */}
        <div className="space-y-2.5 px-4 py-5 text-[13px] leading-[1.5]">
          <p className="mr-auto max-w-[85%] rounded-2xl rounded-tl-[4px] bg-[#1E1E24] px-3.5 py-2.5 text-neutral-100">
            Здравствуйте! Я консьерж Barbershop 21. Чем могу помочь?
          </p>
          <p className="ml-auto max-w-[85%] rounded-2xl rounded-tr-[4px] bg-white px-3.5 py-2.5 text-black">
            Сколько стоит стрижка?
          </p>
          <p className="mr-auto max-w-[85%] rounded-2xl rounded-tl-[4px] bg-[#1E1E24] px-3.5 py-2.5 text-neutral-100">
            Стрижка — от 40 GEL. Могу записать вас на удобное время: +995 XXX XX XX XX.
          </p>

          <div className="space-y-2 pt-1">
            {['Записаться', 'Спросить об услугах', 'Как добраться'].map((label) => (
              <span
                key={label}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/20 px-3.5 py-2.5 text-[12.5px] text-neutral-100"
              >
                {label}
                <ArrowRight size={13} strokeWidth={1.8} className="text-white/30" />
              </span>
            ))}
          </div>
        </div>

        {/* Композер: тёмная «пилюля» с белой кнопкой отправки. */}
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-1.5 rounded-full bg-[#1E1E24] py-1.5 pl-4 pr-1.5">
            <span className="flex-1 text-[13px] text-neutral-500">Сообщение...</span>
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-neutral-500">
              <Mic size={15} strokeWidth={1.8} />
            </span>
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-white text-black">
              <Send size={14} strokeWidth={2} />
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-agentos-faint">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#141417]">
          <RobotMark size={13} ink="#FFFFFF" cutout="#141417" />
        </span>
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

export default function ConciergeLandingPage() {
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

              {/* H1 повторяет позиционирование из title/description («бизнес»):
                  это главный запрос лендинга, и расхождение заголовка
                  с тайтлом размывало бы релевантность. `{' '}` нужен потому,
                  что JSX обрезает перевод строки и слова склеились бы в
                  «AI-консьерждля бизнеса». */}
              <h1 className="mt-7 text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[52px] lg:text-[58px]">
                AI-консьерж{' '}
                <span className="block text-agentos-muted">для бизнеса</span>
              </h1>

              <p className="mt-6 max-w-[540px] text-[16px] leading-[1.6] text-agentos-ink sm:text-[18px]">
                Отвечает на вопросы клиентов, пока вы работаете.
              </p>

              <p className="mt-3 max-w-[520px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[16px]">
                Виджет на ваш сайт: база знаний, голосовой ввод и заявки в Telegram. Подключение за 5 минут, без кода.
              </p>

              <div className="mt-9 flex flex-col items-center gap-4 sm:flex-row">
                <Link
                  href="/register"
                  className="inline-flex h-12 w-full items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite sm:w-auto"
                >
                  Начать бесплатно
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft sm:w-auto"
                >
                  Открыть демо
                  <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>

              <ul className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-agentos-muted">
                {['Без карты', 'Отмена по запросу в Telegram', `${FREE_TRIAL_MESSAGES} бесплатных диалогов`].map((item) => (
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
              lead="Администратор не спит 24/7, теряет заявки в нерабочее время, путается в ценах. Наш AI-консьерж — отвечает 24/7, знает прайс, оформляет запись."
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
                    'Знает прайс и услуги, оформляет запись без потери контакта',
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

            <div className="mt-6 grid overflow-hidden rounded-agentos border border-white/10 bg-[#0A0A0A] text-white md:grid-cols-[190px_minmax(0,1fr)]">
              {/* Тот же робот-джентльмен, что и в шапке виджета: крупный знак
                  продукта рядом со сниппетом установки. */}
              <div className="flex items-center justify-center border-b border-white/10 px-6 py-8 md:border-b-0 md:border-r">
                <RobotMark size={132} ink="#FFFFFF" cutout="#0A0A0A" title="Робот-консьерж mono." />
              </div>
              <div className="min-w-0">
                <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
                  <span className="text-[11px] uppercase tracking-[0.1em] text-neutral-400">widget.js</span>
                  <span className="text-[11px] text-neutral-500">одна строка на сайте</span>
                </div>
                <pre className="overflow-x-auto px-5 py-4 text-[12px] leading-[1.7] text-neutral-300 sm:text-[13px]">
                  <code>{`<script src="${siteUrl}/widget.js" data-api-key="sk_ваш_ключ" defer></script>`}</code>
                </pre>
              </div>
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
                {/* Подпись берём из FREEMIUM_COPY, а href переопределяем на
                    регистрацию: на этом лендинге freemium начинается с аккаунта,
                    а не с демо-кабинета, куда CTA ведёт из исходной копии. */}
                <Link
                  href="/register"
                  className="inline-flex h-12 items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
                >
                  {FREEMIUM_COPY.cta.label}
                </Link>
                <Link
                  href="/product"
                  className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  Скачать шаблон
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
            {/*
              TODO(источник): цифру «$550/мес» убрали — подтверждённого источника
              нет. Вернуть её можно только вместе со ссылкой на вакансии или
              зарплатный обзор Тбилиси. Пока сравнение без числа.
            */}
            <SectionHead
              label="/ Сколько стоит администратор"
              title="Сколько стоит администратор в Тбилиси?"
              lead="Сравнение стоимости: администратор на зарплате стоит заметно дороже подписки."
            />
            <p className="mt-6 max-w-[620px] text-[15px] leading-[1.6] text-agentos-muted">
              Администратор на зарплате стоит заметно дороже подписки: смены, отпуска, больничные и обучение.
              Консьерж — от $49 в месяц: отвечает круглосуточно и не уходит в отпуск. Это сравнение стоимости,
              а не обещание экономии: итог зависит от нагрузки и задач.
            </p>
          </div>
        </section>

        {/* СЛОВО ОСНОВАТЕЛЯ — человек за продуктом перед тарифами: доверие
            должно быть уже сформировано, когда клиент доходит до цены. */}
        <FounderBlock />

        {/* ВНЕДРЕНИЕ ПОД КЛЮЧ — high-ticket оффер перед тарифами: бизнесмен,
            который не хочет разбираться в SaaS, должен увидеть вариант «мы
            сделаем всё за вас» до того, как сравнивать подписки. */}
        <HighTicketBlock />

        {/* ТАРИФЫ */}
        <section id="pricing" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead
              label="/ Тарифы"
              title="Подписка без сюрпризов"
              lead={`Платите за диалоги, а не за «место в очереди». Первые ${FREE_TRIAL_MESSAGES} диалогов бесплатно, карта не нужна.`}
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

            {/* Тарифы — превью, а не витрина: полный список с условиями живёт
                на /pricing, поэтому отсюда два явных выхода — регистрация и
                страница тарифов, а не только CTA внутри карточек. */}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/register"
                className="inline-flex h-12 items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
              >
                Попробовать бесплатно
              </Link>
              <Link
                href="/pricing"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
              >
                Все тарифы
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>

            <p className="mt-8 max-w-[640px] text-[13px] leading-[1.6] text-agentos-faint">
              Оплата в USD: переводом по счёту, по ссылке банка (карта) или криптовалютой (USDT/USDC — в
              кабинете). Бесплатно — {FREE_TRIAL_MESSAGES} диалогов: когда лимит исчерпан, консьерж
              останавливается, а после подключения тарифа продолжает отвечать. На платных тарифах лимита
              диалогов нет; отдельной платы за диалог сверх лимита тоже нет.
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
                href="/register"
                className="inline-flex h-12 w-full items-center justify-center whitespace-nowrap rounded-control bg-agentos-inverseInk px-6 text-[15px] font-medium text-agentos-inverse transition-colors hover:opacity-85 sm:w-auto"
              >
                Начать бесплатно
              </Link>
              <Link
                href="/login"
                className="inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control border border-[var(--mono-inverse-line)] px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-[var(--mono-inverse-soft)] sm:w-auto"
              >
                Открыть демо
                <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* КРОСС-ССЫЛКА НА СТУДИЮ: продукт и бренд разделены. Логотип и так
            ведёт на '/' (главную студии), но из середины лендинга это неочевидно,
            поэтому здесь есть явный переход «нужно под ключ» — к услугам студии. */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-4 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <p className="text-[14px] leading-[1.6] text-agentos-muted">
              Нужен сайт, дизайн или внедрение ИИ-агента под ключ? Это делает студия mono.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[14px] font-medium text-agentos-ink underline underline-offset-4"
            >
              Разработать AI-решение под ключ
              <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <ShopFooter />

      {/*
        Виджет на лендинге продукта — тот же public/widget.js, что на демо-страницах.
        Ключ и сценарий живут в lib/pilot-clients.ts (MONO_MAIN): домены
        Render и localhost, режим заявки с кнопкой «Оставить заявку». Заявки
        уходят в тот же Telegram (TELEGRAM_CHAT_ID), что и демо.
      */}
      <WidgetLauncher apiKey={MONO_MAIN_API_KEY} />
    </div>
  );
}
