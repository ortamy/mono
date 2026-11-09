import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Boxes,
  Check,
  Code2,
  Hotel,
  MessageSquare,
  Mic,
  Scissors,
  Send,
  Stethoscope,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import SiteHeader from '@/components/site-header-server';
import ShopFooter from '@/components/shop/shop-footer';
import RefCapture from '@/components/partners/ref-capture';
import AuditWidget from '@/components/lead-gen/audit-widget';
import FounderBlock from '@/components/marketing/founder-block';
import FeaturedAgents from '@/components/marketplace/featured-agents';
import ProductTiers from '@/components/home/product-tiers';
import { FaqJsonLd } from '@/components/seo/json-ld';
import Beam from '@/components/ui/motion/beam';
import Reveal from '@/components/ui/motion/reveal';
import SpotlightCard from '@/components/ui/motion/spotlight-card';
import { AEO_AUDIT_PROOF } from '@/data/ai-audit';
import { buildMetadata } from '@/lib/meta';
import { TELEGRAM } from '@/lib/header-nav';
import { cn } from '@/lib/utils';

/**
 * Главная страница студии mono.: разработка AI-решений под ключ.
 *
 * Продуктовый лендинг AI-консьержа живёт на /concierge (глобальный виджет
 * подключается на всех публичных страницах — см. lib/widget-route.ts),
 * тарифы — на /concierge и /pricing. Здесь — витрина студии:
 * услуги и собственный продукт. Блок портфолио с главной убран, кейсы агентов
 * живут в разделе /ai-agents (#work), ссылка на них — в hero и в блоке метрик.
 *
 * Композиция hero после редизайна (ноябрь 2026): центрированная колонка и
 * единственное действие первого экрана — поле AEO-аудита. Тот же паттерн уже
 * работает на /ai-search (components/lead-gen/landing.tsx), поэтому главная и
 * продуктовый лендинг читаются как одна система, а не как два разных сайта.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Команда AI-агентов для вашего бизнеса',
  description:
    'Готовые специалисты в Маркетплейсе или своя связка на Agent OS: продажи, поддержка и маркетинг работают 24/7, а сайт можно проверить на видимость в AI за 10 секунд.',
  path: '/',
  languages: { ru: '/', en: '/en', 'x-default': '/' },
});

/** Три направления студии: каждая карточка ведёт в свой раздел сайта. */
const SERVICES: {
  icon: LucideIcon;
  title: string;
  desc: string;
  points: string[];
  href: string;
  cta: string;
}[] = [
  {
    icon: Bot,
    title: 'Кастомная разработка AI-агентов',
    desc: 'Агенты поддержки, продаж, контента и аналитики: сценарий, база знаний, инструменты и контроль качества ответов.',
    points: ['RAG по вашим данным', 'Tools и вызовы API', 'Оценка и эскалации'],
    href: '/ai-agents',
    cta: 'Про агентов',
  },
  {
    icon: Boxes,
    title: 'Интеграции (CRM, 1C, API)',
    desc: 'Подключаем агента к тому, чем вы уже пользуетесь: заявки уходят в CRM и 1C, данные читаются по API.',
    points: ['amoCRM и Битрикс24', '1C и склад', 'Webhooks и API'],
    href: '/stack',
    cta: 'Смотреть стек',
  },
  {
    icon: Code2,
    title: 'Веб-разработка (Next.js)',
    desc: 'Сайты и интерфейсы на Next.js: быстрые, индексируемые, с аналитикой и заявками — метрики считаются, а не обсуждаются.',
    points: ['App Router и SSR/SSG', 'SEO и метаданные', 'Аналитика и лид-формы'],
    href: '/web',
    cta: 'Про веб',
  },
];

/**
 * Ниши для блока «Для кого»: клиники, отели и салоны — самые понятные
 * сценарии AI-консьержа. Ведём на живые демо, чтобы посетитель сразу видел
 * продукт в своей отрасли, а не читал абстрактное описание.
 */
const AUDIENCES: { icon: LucideIcon; title: string; desc: string; href: string; cta: string }[] = [
  {
    icon: Stethoscope,
    title: 'Клиники',
    desc: 'Запись на процедуры, ответы по прайсу и напоминания — без пропущенных заявок.',
    href: '/demo/dental-house/',
    cta: 'Демо клиники',
  },
  {
    icon: Hotel,
    title: 'Отели',
    desc: 'Прямые брони, ответы гостям 24/7 и меньше комиссии агрегаторов.',
    href: '/demo/hotel/',
    cta: 'Демо отеля',
  },
  {
    icon: Scissors,
    title: 'Салоны',
    desc: 'Онлайн-запись, свободные слоты и ответы на частые вопросы без администратора.',
    href: '/demo/beauty/',
    cta: 'Демо салона',
  },
];

/**
 * Как устроена работа студии: проверка → сценарий → внедрение → метрики.
 *
 * Шаг 01 — аудит: он продолжает действие первого экрана (поле URL), поэтому
 * полоса процесса стоит сразу под hero. Раньше первым шагом шло
 * проектирование, и блок спорил с кнопкой «Проверить сайт».
 */
const PROCESS: { num: string; title: string; desc: string }[] = [
  { num: '01', title: 'Проверяем', desc: 'Аудит за 10 секунд' },
  { num: '02', title: 'Проектируем', desc: 'Сценарий, данные, метрики' },
  { num: '03', title: 'Внедряем', desc: 'RAG, tools, CRM, 1C' },
  { num: '04', title: 'Считаем', desc: 'Метрики в цифрах' },
];

/**
 * Целевые ориентиры и результаты демо-сценариев, а не результаты клиентов.
 * Сценарии — на /ai-agents; там же пометка «демо-сценарий».
 */
const STATS: { value: string; label: string }[] = [
  { value: '−68%', label: 'меньше ручных ответов · цель' },
  { value: '8 сек', label: 'первый ответ · демо' },
  { value: '74%', label: 'диалогов без человека · цель' },
];

/** Что даёт AI-консьерж бизнесу и отелям — собственный продукт студии. */
const CONCIERGE_FEATURES: { icon: LucideIcon; title: string; desc: string }[] = [
  {
    icon: MessageSquare,
    title: 'Ответы 24/7',
    desc: 'По базе знаний компании или отеля — без выдумок',
  },
  {
    icon: Send,
    title: 'Заявки в Telegram',
    desc: 'Прямо в чат администратора, без потери контакта',
  },
  {
    icon: Mic,
    title: 'Голосовой ввод',
    desc: 'Гость нажал, сказал, получил ответ',
  },
];

/**
 * FAQ главной: те же вопросы рендерит блок перед финальным CTA и повторяет
 * FAQPage JSON-LD. Ответы — факты из офферной лестницы (data/offers.ts) и
 * условий запуска, а не обещания: цифры и сроки здесь обязаны совпадать с
 * /pricing и /agent-os.
 */
const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: 'Что такое Agent OS?',
    a: 'Agent OS — платформа автоматизации для среднего бизнеса: несколько AI-агентов (продажи и поддержка), интеграция с CRM (Bitrix24, Altegio) и панель управления. Пилот стартует от $5,000.',
  },
  {
    q: 'Сколько стоит?',
    a: 'Три уровня: «Клиентский поток» — $1,000 setup + $300/мес, Agent OS — пилот от $5,000, Enterprise AI — от $100,000. Итоговая смета зависит от сценариев и интеграций: точную цифру называем после разбора задачи.',
  },
  {
    q: 'Как работает ИИ-консьерж?',
    a: 'Отвечает на вопросы клиентов по вашей базе знаний — услуги, цены, часы работы, правила записи. Заявку с контактом сразу отправляет в Telegram администратора, работает 24/7 и понимает голосовой ввод.',
  },
  {
    q: 'Сколько занимает запуск?',
    a: 'Пилот AI-консьержа — 5–7 дней: сценарий, база знаний и заявки в Telegram. Проект с интеграциями и кастомными агентами — от 2 до 6 недель, срок фиксируем в договоре.',
  },
  {
    q: 'Чем AI-агент отличается от чат-бота?',
    a: 'Чат-бот отвечает по скрипту, агент — по базе знаний (RAG), вызывает tools и API, а сложные случаи передаёт человеку вместе с контекстом диалога. Качество ответов проверяется на тестах, а не на глаз.',
  },
  {
    q: 'Можно ли подключить агента к CRM и 1C?',
    a: 'Да. Интегрируем amoCRM, Битрикс24, 1C и Altegio: заявки уходят в CRM, данные читаются по API, статусы и события передаются через webhooks.',
  },
  {
    q: 'Что если агент не знает ответ?',
    a: 'Он не выдумывает: если в базе знаний нет ответа или вопрос требует человека, диалог эскалируется оператору вместе с историей. Клиент не получает ложную информацию.',
  },
];

/** Фокус и nowrap — общие для всех ручных CTA главной: кнопки собраны вручную,
 *  поэтому повторяют то, что уже содержат base-кнопки и карточки тарифов. */
const CTA_FOCUS =
  'whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';
/** Кольцо на инверсной поверхности: ink там невидим, нужен inverseInk. */
const CTA_FOCUS_INVERSE =
  'whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-inverseInk focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-inverse';
/** Карточка-ссылка: фокус рисуем на всей карточке, а не на подписи внизу. */
const CARD_FOCUS =
  'focus-within:ring-2 focus-within:ring-agentos-ink focus-within:ring-offset-2 focus-within:ring-offset-agentos-bg';

/**
 * Подпись большого CTA в каталог — ровно та формулировка, которую утвердил
 * заказчик. Обычные кнопки не длиннее двух слов (docs/ui/RULES.md §1), поэтому
 * здесь оформлено узкое исключение для контента, а не для действия: подпись
 * живёт константой, чтобы исключение было видно в одном месте и не расползалось
 * по разметке.
 */
const CATALOG_CTA = 'Смотреть всех агентов';

/**
 * Премиальный hover: подъём на 2–4 px. Тени нет: белая/цветная тень на тёмной
 * теме читается как неон, поэтому глубину дают рамка и смена поверхности.
 * `motion-safe:` здесь принципиален: при `prefers-reduced-motion` кнопка и
 * карточка не прыгают, остаётся только смена цвета. `transition` вместо
 * `transition-colors` нужен, потому что анимируется ещё transform.
 */
const CTA_LIFT = 'transition duration-200 motion-safe:hover:-translate-y-0.5';
const CARD_LIFT = 'transition duration-200 motion-safe:hover:-translate-y-1';

/** Шапка секции: без своего контейнера — используется внутри уже отбитого
 *  контейнера секции, поэтому заголовок выровнен с сеткой карточек ниже. */
function SectionHead({
  id,
  label,
  title,
  lead,
}: {
  id?: string;
  label: string;
  title: React.ReactNode;
  lead?: string;
}) {
  return (
    <>
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">{label}</p>
      <h2
        id={id}
        className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]"
      >
        {title}
      </h2>
      {lead && <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">{lead}</p>}
    </>
  );
}

export default function HomePage() {
  const marketAverage = AEO_AUDIT_PROOF.calibration.averageScore;
  const heroFacts = [
    'Без регистрации',
    '24 проверки',
    ...(marketAverage !== null ? [`Средний балл рынка: ${marketAverage}/100`] : []),
  ];

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      {/* Счётчик переходов по партнёрской ссылке: cookie ставит proxy.ts, здесь
          только клик. Ничего не рендерит. */}
      <RefCapture />

      <main id="main-content">
        {/* HERO — центрированная колонка: заголовок, три проверяемых факта и
            единственное действие первого экрана — поле AEO-аудита. Композиция,
            сетка и ритм те же, что у /ai-search (components/lead-gen/landing.tsx):
            главная и продуктовый лендинг должны читаться как одна система.
            Стекло в hero не возвращаем: экран держится линией и воздухом
            (docs/ui/GLASS.md §3), а полю ввода нужна сухая поверхность. */}
        <section className="relative isolate overflow-hidden border-b border-agentos-line">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(to_right,var(--mono-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--mono-grid)_1px,transparent_1px)] [background-size:80px_80px] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_38%,black,transparent_100%)]"
          />

          <div className="mx-auto flex max-w-[1100px] flex-col items-center px-5 pb-20 pt-24 text-center sm:px-8 sm:pb-24 sm:pt-28 lg:pb-28 lg:pt-32">
            <Reveal>
              {/* Цвет задан явно у каждого span: legacy-правило в globals.css
                  (`h1 span { color: var(--mono-muted) }`) иначе делает muted
                  всю первую строку, а не только акцент. */}
              <h1 className="max-w-[1040px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h1 lg:text-display">
                <span className="block text-agentos-ink">Наймите команду AI-агентов</span>
                <span className="block text-agentos-muted">для вашего бизнеса</span>
              </h1>
            </Reveal>

            <Reveal delay={0.07}>
              <p className="mt-5 max-w-[620px] text-balance text-body-lg text-agentos-muted sm:text-lead">
                Выберите готовых специалистов в Маркетплейсе или соберите свою связку с Agent OS. Они берут на себя
                продажи, поддержку и маркетинг, работая 24/7
              </p>
            </Reveal>

            {/* Три факта за один взгляд: без регистрации, 24 проверки и реальный
                средний балл калибровки из AEO_AUDIT_PROOF — не выдуманная цифра.
                Без пилюль и галочек: строка читается как спецификация, а не как
                набор бейджей. */}
            <Reveal delay={0.14}>
              <p className="mt-7 flex flex-wrap items-center justify-center gap-x-2 gap-y-2 text-caption text-agentos-muted">
                {heroFacts.map((fact, index) => (
                  <span
                    key={fact}
                    className={cn(
                      'whitespace-nowrap tabular-nums',
                      // Разделитель только с sm: на узком экране строка переносится,
                      // и точка-разделитель оставалась в начале строки.
                      index > 0 && "sm:before:mr-2 sm:before:content-['·']",
                    )}
                  >
                    {fact}
                  </span>
                ))}
              </p>
            </Reveal>

            {/* Единственное действие первого экрана: поле URL + «Проверить
                сайт». Модалку результата виджет подгружает отдельным чанком
                (components/lead-gen/audit-widget.tsx), поэтому hero не тянет
                отчёт и чекаут в первый экран. */}
            <Reveal delay={0.21} className="mt-10 w-full max-w-2xl">
              <AuditWidget lang="ru" />
            </Reveal>

            {/* Вторичный путь — текстовой ссылкой, а не второй кнопкой: залитая
                кнопка на экране одна. Для тех, кому аудит не нужен. */}
            <Reveal delay={0.28} className="mt-6">
              <p className="text-small text-agentos-muted">
                Нужен проект под ключ?{' '}
                <a
                  href={TELEGRAM}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-agentos-ink underline underline-offset-4 hover:text-agentos-graphite"
                >
                  Обсудить в Telegram
                </a>
              </p>
            </Reveal>
          </div>
        </section>

        {/* ПРОЦЕСС — горизонтальная полоса сразу под hero. Она продолжает
            действие первого экрана (проверка → сценарий → внедрение → метрики),
            а не конкурирует с ним. Без карточек, иконок и стекла: только числа
            DM Mono, заголовки и волосяные линии между шагами. */}
        <section aria-labelledby="process-title" className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-12">
            <Reveal className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <h2 id="process-title" className="text-eyebrow uppercase text-agentos-subtle">
                / Как мы работаем
              </h2>
              <Link
                href="/ai-agents#work"
                className="inline-flex items-center gap-1.5 text-small text-agentos-muted transition-colors hover:text-agentos-ink"
              >
                Смотреть сценарии
                <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </Reveal>

            <Reveal delay={0.06} className="mt-8">
              <ol className="grid grid-cols-2 gap-px bg-agentos-line md:grid-cols-4">
                {PROCESS.map((step) => (
                  <li key={step.num} className="bg-agentos-bg px-4 py-5 sm:px-5">
                    <span className="font-mono text-meta tabular-nums text-agentos-subtle">{step.num}</span>
                    <span className="mt-2 block text-h3 font-semibold text-agentos-ink">{step.title}</span>
                    <span className="mt-1 block text-small text-agentos-muted">{step.desc}</span>
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </section>

        {/* ОРИЕНТИРЫ — целевые цифры и демо-замеры, а не результаты клиентов */}
        <section aria-label="Ориентиры внедрения" className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-12">
            <Reveal>
              <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-agentos border border-agentos-line bg-agentos-line sm:grid-cols-3">
                {STATS.map((stat) => (
                  <div key={stat.label} className="flex flex-col-reverse gap-2 bg-agentos-bg px-5 py-6">
                    <dt className="text-[13px] leading-snug text-agentos-muted">{stat.label}</dt>
                    <dd className="text-[28px] font-semibold leading-none tracking-[-1px] text-agentos-ink tabular-nums">
                      {stat.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Reveal>
            <Reveal delay={0.06} className="mt-4">
              <p className="text-[12px] leading-[1.5] text-agentos-subtle">
                Целевые ориентиры и результаты демо-сценариев. Это не результаты клиентов. Набираем первых клиентов
                на пилот — сценарии можно посмотреть в{' '}
                <Link href="/ai-agents#work" className="underline underline-offset-4 hover:text-agentos-ink">
                  примерах на /ai-agents
                </Link>
                .
              </p>
            </Reveal>
            <Reveal delay={0.12} className="mt-4 flex flex-wrap items-center gap-4">
              <a
                href={TELEGRAM}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  'inline-flex h-11 items-center justify-center gap-2 rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-agentos-inverseInk hover:bg-agentos-graphite',
                  CTA_LIFT,
                  CTA_FOCUS,
                )}
              >
                <Send size={16} strokeWidth={1.5} aria-hidden="true" />
                Обсудить пилот
                <span className="sr-only">— откроется Telegram в новой вкладке</span>
              </a>
            </Reveal>
          </div>
        </section>

        {/* УСЛУГИ — три направления, каждое ведёт в свой раздел */}
        <section id="services" aria-labelledby="services-title" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <Reveal>
              <SectionHead
                id="services-title"
                label="/ Услуги"
                title="Что берём на себя"
                lead="Три направления, которые работают вместе: агент отвечает клиентам, интеграции доводят заявку до CRM, сайт приводит трафик."
              />
            </Reveal>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {SERVICES.map((service, index) => (
                <Reveal key={service.title} delay={index * 0.07} className="h-full">
                  <SpotlightCard
                    className={cn(
                      'flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 hover:border-agentos-ink sm:p-7',
                      CARD_LIFT,
                      CARD_FOCUS,
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                        aria-hidden="true"
                      >
                        <service.icon size={18} strokeWidth={1.5} />
                      </span>
                      <ArrowUpRight
                        size={16}
                        strokeWidth={1.5}
                        className="text-agentos-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-agentos-ink"
                        aria-hidden="true"
                      />
                    </div>

                    <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">{service.title}</h3>
                    <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{service.desc}</p>

                    <ul className="mt-5 space-y-2.5">
                      {service.points.map((point) => (
                        <li key={point} className="flex gap-2.5 text-[13px] leading-[1.5] text-agentos-muted">
                          <Check size={16} strokeWidth={2} className="mt-1 shrink-0 text-agentos-ink" aria-hidden="true" />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Подпись — единственная ссылка карточки; after растягивает
                        её на всю карточку, поэтому имя ссылки остаётся коротким
                        («Про агентов»), а кликабельна вся площадь. */}
                    <span className="mt-auto inline-flex items-center gap-1.5 pt-6 text-[13px] font-medium text-agentos-ink">
                      <Link
                        href={service.href}
                        className="rounded-[2px] after:absolute after:inset-0 focus-visible:outline-none"
                      >
                        {service.cta}
                      </Link>
                      <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                    </span>
                  </SpotlightCard>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ДЛЯ КОГО — ниши, где AI-консьерж даёт быстрый и понятный результат.
            Ведём на живые демо: это ближе к покупке, чем описание возможностей. */}
        <section id="audiences" aria-labelledby="audiences-title" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <Reveal>
              <SectionHead
                id="audiences-title"
                label="/ Для кого"
                title="Один сценарий — под вашу нишу"
                lead="Посмотрите, как консьерж работает в клинике, отеле и салоне. Каждое демо — живой сайт с базой знаний и заявками в Telegram."
              />
            </Reveal>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {AUDIENCES.map(({ icon: Icon, title, desc, href, cta }, index) => (
                <Reveal key={href} delay={index * 0.07} className="h-full">
                  <SpotlightCard
                    className={cn(
                      'flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 hover:border-agentos-ink sm:p-7',
                      CARD_LIFT,
                      CARD_FOCUS,
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                        aria-hidden="true"
                      >
                        <Icon size={18} strokeWidth={1.5} />
                      </span>
                      <ArrowUpRight
                        size={16}
                        strokeWidth={1.5}
                        className="text-agentos-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-agentos-ink"
                        aria-hidden="true"
                      />
                    </div>

                    <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">{title}</h3>
                    <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{desc}</p>

                    <span className="mt-auto inline-flex items-center gap-1.5 pt-6 text-[13px] font-medium text-agentos-ink">
                      <Link href={href} className="rounded-[2px] after:absolute after:inset-0 focus-visible:outline-none">
                        {cta}
                      </Link>
                      <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                    </span>
                  </SpotlightCard>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* НАШ ПРОДУКТ — AI-консьерж: продуктовый сайт живёт на /concierge */}
        <section aria-labelledby="product-title" className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <Reveal>
              <SectionHead
                id="product-title"
                label="/ Наш продукт"
                title="AI-консьерж для бизнеса"
                lead="Собственный продукт студии: отвечает на вопросы клиентов и гостей, пока вы работаете, собирает заявки и не теряет контакт в нерабочее время."
              />
            </Reveal>

            <Reveal className="mt-12">
              <SpotlightCard className="grid gap-8 rounded-agentos border border-agentos-ink bg-agentos-bg p-6 sm:p-7 lg:grid-cols-[1.35fr_1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-agentos-ink px-2.5 py-1 text-[11px] font-medium text-agentos-inverseInk">
                      Продукт студии
                    </span>
                    <span className="rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] text-agentos-muted">
                      для бизнеса
                    </span>
                  </div>

                  <h3 className="mt-5 text-[22px] font-semibold leading-[1.2] tracking-[-0.7px] text-agentos-ink sm:text-[26px]">
                    Консьерж, который знает ваши услуги и цены
                  </h3>
                  <p className="mt-3 max-w-[520px] text-[14px] leading-[1.65] text-agentos-muted">
                    Отвечает по вашей базе знаний: услуги, цены, часы работы, правила записи. Заявку с контактом сразу
                    отправляет в Telegram администратора — без почты и потерянных сообщений.
                  </p>

                  <ul className="mt-6 space-y-2.5">
                    {[
                      'Отвечает 24/7 по базе знаний — без выдумок',
                      'Собирает заявки и отправляет их в Telegram',
                      'Голосовой ввод: клиенту не нужно печатать',
                      'Работает на сайте и в Telegram, WhatsApp — в разработке',
                    ].map((item) => (
                      <li key={item} className="flex gap-2.5 text-[14px] leading-[1.5] text-agentos-muted">
                        <Check size={16} strokeWidth={2} className="mt-1 shrink-0 text-agentos-ink" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                    <Link
                      href="/concierge"
                      className={cn(
                        'inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk hover:bg-agentos-graphite',
                        CTA_LIFT,
                        CTA_FOCUS,
                      )}
                    >
                      Открыть продукт
                      <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
                    </Link>
                    <Link
                      href="/concierge#start"
                      className={cn(
                        'inline-flex h-12 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                        CTA_LIFT,
                      )}
                    >
                      Демо
                    </Link>
                  </div>

                  {/* Явная текстовая ссылка на витрину в сыром HTML: меню и
                      карточки FeaturedAgents живут в JS, а answer engine должен
                      видеть путь к каталогу без выполнения скриптов. */}
                  <p className="mt-6 text-[13px] leading-[1.6] text-agentos-muted">
                    Нужен готовый агент, а не кастомная разработка? Цены и оплата — в{' '}
                    <Link
                      href="/agents"
                      className="font-medium text-agentos-ink underline underline-offset-4 hover:text-agentos-graphite"
                    >
                      каталоге агентов
                    </Link>
                    .
                  </p>
                </div>

                <div className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
                  <div className="flex items-center justify-between border-b border-agentos-line px-5 py-4">
                    <span className="text-[12px] uppercase tracking-[0.1em] text-agentos-subtle">Внутри консьержа</span>
                    <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] text-agentos-muted">
                      24/7
                    </span>
                  </div>
                  <ul className="divide-y divide-agentos-line">
                    {CONCIERGE_FEATURES.map((feature) => (
                      <li key={feature.title} className="flex gap-4 px-5 py-4">
                        <span
                          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                          aria-hidden="true"
                        >
                          <feature.icon size={16} strokeWidth={1.5} />
                        </span>
                        <span>
                          <span className="block text-[14px] font-semibold text-agentos-ink">{feature.title}</span>
                          <span className="mt-0.5 block text-[13px] leading-snug text-agentos-muted">
                            {feature.desc}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="border-t border-agentos-line px-5 py-4 text-[11px] leading-snug text-agentos-subtle">
                    Подключение — одна строка на сайте. База знаний загружается в кабинете.
                  </p>
                </div>
              </SpotlightCard>
            </Reveal>
          </div>
        </section>

        {/* ГОТОВЫЕ АГЕНТЫ — витрина маркетплейса на главной. Три карточки из
            публичного API каталога: покупатель видит товар, не уходя со
            страницы. Секция не стеклянная: стекло на экране одно (hero). */}
        <FeaturedAgents lang="ru" limit={3} showCta={false} />

        {/* КАТАЛОГ — большой CTA на отдельную страницу: полный каталог с
            поиском, фильтрами и ценами живёт на /agents, а не на главной.
            Кнопка здесь одна: залитых CTA на экране больше одной не ставим. */}
        <section aria-labelledby="catalog-cta-title" className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <Reveal>
              <SectionHead
                id="catalog-cta-title"
                label="/ Каталог"
                title="Все агенты"
                lead="Полный каталог с поиском, фильтрами и ценами"
              />
            </Reveal>

            <Reveal delay={0.06} className="mt-8">
              <Link
                href="/agents"
                className={cn(
                  'inline-flex h-14 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk hover:bg-agentos-graphite sm:h-16 sm:px-8 sm:text-[17px]',
                  CTA_LIFT,
                  CTA_FOCUS,
                )}
              >
                {CATALOG_CTA}
                <ArrowRight size={18} strokeWidth={1.7} aria-hidden="true" />
              </Link>
            </Reveal>
          </div>
        </section>

        {/* УРОВНИ АВТОМАТИЗАЦИИ — три продукта (SMB / Mid-Market / Enterprise)
            после AI-консьержа: клиент сам выбирает уровень по цене и составу,
            не дожидаясь звонка менеджера. Это «упаковка» продукта, поэтому
            стоит рядом с ним и до блока доверия. */}
        <ProductTiers />

        {/* СЛОВО ОСНОВАТЕЛЯ — лицо и личная ответственность перед финальной
            формой: последний аргумент доверия перед «Обсудить проект». */}
        <FounderBlock />

        {/* FAQ — возражения перед финальным CTA. Вопросы стоят в <h3>, чтобы
            answer engine видел их без JS; тот же набор уходит в FAQPage JSON-LD
            из одного источника — расходиться блоку и разметке негде. */}
        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <Reveal>
              <SectionHead
                id="faq-title"
                label="/ FAQ"
                title="Частые вопросы"
                lead="Что такое Agent OS, сколько стоит и как запускается консьерж. Если вопроса нет в списке — напишите в Telegram."
              />
            </Reveal>

            <div className="mt-12 grid gap-4 md:grid-cols-2">
              {FAQ_ITEMS.map((item, index) => (
                <Reveal key={item.q} delay={(index % 2) * 0.05} className="h-full">
                  <article className="h-full rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-7">
                    <h3 className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">{item.q}</h3>
                    <p className="mt-3 text-[14px] leading-[1.65] text-agentos-muted">{item.a}</p>
                  </article>
                </Reveal>
              ))}
            </div>

            <FaqJsonLd items={FAQ_ITEMS} />
          </div>
        </section>

        {/* CTA — инверсный блок: в светлой теме тёмный, в тёмной светлый.
            Цвета на инверсной поверхности — свои токены, иначе в тёмной теме
            текст оставался бы серым на светлом фоне. */}
        <section
          id="cta"
          aria-labelledby="cta-title"
          className="relative scroll-mt-20 overflow-hidden border-b border-agentos-line bg-agentos-inverse text-agentos-inverseInk"
        >
          {/* Блик по инверсной поверхности: медленная полоса света под контентом.
              Декор — вне дерева доступности и вне табуляции. */}
          <Beam />
          <div className="relative mx-auto flex max-w-[1100px] flex-col gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
            <Reveal>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-inverseMuted">/ Обсуждение</p>
              <h2
                id="cta-title"
                className="mt-4 max-w-[620px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] sm:text-[42px]"
              >
                Обсудим ваш проект
                <span className="block text-agentos-inverseMuted">и скажем, что даст результат быстрее</span>
              </h2>
              <p className="mt-5 max-w-[520px] text-[15px] leading-[1.65] text-agentos-inverseMuted">
                Разберём задачу, предложим сценарий и оценим сроки. Если задача не наша — скажем прямо.
              </p>
            </Reveal>

            <Reveal delay={0.1} className="flex flex-col gap-3 sm:flex-row">
              <a
                href={TELEGRAM}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  'inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-inverseInk px-6 text-[15px] font-medium text-agentos-inverse transition duration-200 hover:opacity-85 motion-safe:hover:-translate-y-0.5',
                  CTA_FOCUS_INVERSE,
                )}
              >
                <Send size={16} strokeWidth={1.5} aria-hidden="true" />
                Обсудить проект
                <span className="sr-only">— откроется Telegram в новой вкладке</span>
              </a>
            </Reveal>
          </div>
        </section>
      </main>

      <ShopFooter />
    </div>
  );
}
