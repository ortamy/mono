import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CalendarCheck,
  CalendarDays,
  Check,
  Code2,
  CodeXml,
  Database,
  Languages,
  LineChart,
  MessageCircle,
  MessageSquare,
  Mic,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  SquareKanban,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  UtensilsCrossed,
  Webhook,
  X,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import EnContactForm from '@/components/en/en-contact-form';
import RobotMark from '@/components/brand/robot-mark';
import FounderBlock from '@/components/marketing/founder-block';
import HighTicketBlock from '@/components/concierge/high-ticket-block';
import RefCapture from '@/components/partners/ref-capture';
import WidgetLauncher from '@/components/widget/widget-launcher';
import { loadJSON } from '@/lib/content';
import { buildMetadata } from '@/lib/meta';
import { siteUrl } from '@/lib/site';
import { MONO_MAIN_EN_API_KEY } from '@/lib/pilot-clients';
import { FREE_TRIAL_MESSAGES, WIDGET_PLANS_EN } from '@/data/agent-packages';

/**
 * /en/concierge — английский двойник продуктового лендинга AI Concierge Widget.
 *
 * Страница повторяет структуру и визуальный язык русского /concierge один в
 * один: тот же порядок блоков, те же классы и токены, те же якоря (#how,
 * #pricing, #audit). Отличаются только тексты (английские, в
 * content/en/concierge.json), тарифы (WIDGET_PLANS_EN, USD) и ссылки — все
 * внутренние ведут в /en/*, кроме /register и /login: это общие точки входа,
 * и переводить их незачем.
 *
 * Отличия от RU-версии, которые важны при правках:
 *  1. Интеграции собраны здесь же, а не через components/web/integrations-section:
 *     тот компонент русский внутри (статусы и подписи в коде), и пропса lang у
 *     него нет. Копировать его целиком ради двух слов дороже, чем собрать три
 *     честные группы инлайн.
 *  2. В блоке «аудит сайта» стоит EnContactForm с source='en_concierge', а не
 *     SiteAuditForm: русская форма лид-магнита пока мокает бэкенд и не имеет
 *     английских подписей, а заявка с лендинга должна уходить в Telegram и
 *     отличаться от заявок /en/contact (en_landing) и /en/web (en_web).
 *  3. Подключён MONO_MAIN_EN_API_KEY, а не русский ключ: язык и база знаний
 *     виджета выбираются по ключу, а не по странице.
 */

export const metadata: Metadata = buildMetadata({
  title: 'AI concierge for business — from $49/mo',
  description:
    'AI concierge for business. Leads to Telegram, integrations, voice input. Answers 24/7 from your knowledge base, collects leads and runs without code. USD plans: $49 / $99 / $199 per month.',
  path: '/en/concierge',
  languages: { ru: '/concierge', en: '/en/concierge', 'x-default': '/en/concierge' },
});

/* ------------------------------- типы контента ------------------------------ */

interface CtaLink {
  label: string;
  href: string;
}

interface ConciergeContent {
  hero: {
    eyebrow: string;
    titleLine1: string;
    titleLine2: string;
    lead: string;
    sub: string;
    primaryCta: CtaLink;
    secondaryCta: CtaLink;
    bullets: string[];
  };
  widgetPreview: {
    title: string;
    status: string;
    greeting: string;
    question: string;
    answer: string;
    quickReplies: string[];
    composerPlaceholder: string;
    caption: string;
  };
  problemSolution: {
    label: string;
    title: string;
    lead: string;
    reality: { label: string; title: string; items: string[] };
    solution: { label: string; title: string; items: string[] };
  };
  how: {
    label: string;
    title: string;
    lead: string;
    steps: { id: string; num: string; title: string; desc: string }[];
    snippetNote: string;
  };
  features: { id: string; title: string; desc: string }[];
  integrations: {
    label: string;
    title: string;
    lead: string;
    groups: {
      id: 'live' | 'dev' | 'request';
      title: string;
      note: string;
      items: { id: string; name: string; desc: string }[];
    }[];
    cta: CtaLink;
  };
  freemium: {
    eyebrow: string;
    title: string;
    lead: string;
    primaryCta: CtaLink;
    secondaryCta: CtaLink;
    hint: string;
  };
  audit: {
    label: string;
    title: string;
    lead: string;
    items: string[];
    cta: CtaLink;
    hint: string;
  };
  salary: { label: string; title: string; lead: string; body: string };
  pricing: {
    label: string;
    title: string;
    lead: string;
    freeBadge: string;
    popularBadge: string;
    primaryCta: CtaLink;
    secondaryCta: CtaLink;
    footnote: string;
  };
  finalCta: {
    label: string;
    title: string;
    titleAccent: string;
    lead: string;
    primaryCta: CtaLink;
    secondaryCta: CtaLink;
  };
  crossLink: { text: string; cta: CtaLink };
}

/* ------------------------------- иконки и статусы --------------------------- */

/** Иконки шагов по id из JSON: тексты живут в контенте, иконка — в коде. */
const STEP_ICONS: Record<string, LucideIcon> = {
  signup: UserPlus,
  knowledge: Upload,
  snippet: Code2,
};

/** Иконки карточек возможностей. */
const FEATURE_ICONS: Record<string, LucideIcon> = {
  speed: Zap,
  telegram: MessageSquare,
  truth: ShieldCheck,
  analytics: LineChart,
  omnichannel: MessageSquare,
  booking: CalendarCheck,
  handoff: UserCheck,
  languages: Languages,
};

/**
 * Статусы интеграций — это план продукта, а не состояние кода (как и в
 * components/web/integrations-section.tsx). Оставляем те же три статуса и те же
 * цвета: зелёный из семантического токена, поэтому работает в обеих темах.
 */
type StatusId = 'live' | 'dev' | 'request';

const STATUS: Record<StatusId, { label: string; dot: string }> = {
  live: { label: 'Live', dot: 'var(--agentos-up)' },
  dev: { label: 'In development', dot: '#f59e0b' },
  request: { label: 'On request', dot: 'var(--agentos-faint)' },
};

/** Логотип-иконка и брендовый цвет строки интеграции: цвет только на иконке. */
const INTEGRATION_MARKS: Record<string, { icon: LucideIcon; brand: string }> = {
  telegram: { icon: Send, brand: '#2AABEE' },
  supabase: { icon: Database, brand: '#3ECF8E' },
  widget: { icon: CodeXml, brand: 'var(--agentos-ink)' },
  webhook: { icon: Webhook, brand: '#7C3AED' },
  gcal: { icon: CalendarDays, brand: '#4285F4' },
  whatsapp: { icon: MessageCircle, brand: '#25D366' },
  ical: { icon: Calendar, brand: '#8E8E93' },
  amocrm: { icon: Users, brand: '#339DCB' },
  bitrix24: { icon: SquareKanban, brand: '#2FC7F7' },
  iiko: { icon: UtensilsCrossed, brand: '#E4002B' },
};

/**
 * Подставляет бесплатный лимит диалогов в строки копии.
 *
 * В JSON цифры нет намеренно: она живёт в WIDGET_PLANS_EN/FREE_TRIAL_MESSAGES,
 * иначе тексты разъехались бы с каталогом тарифов после первой же правки цены.
 */
function withFreeTrial(text: string): string {
  return text.replace(/\{freeMessages\}/g, String(FREE_TRIAL_MESSAGES));
}

/** Бейдж «N диалогов бесплатно»: N берём у конкретного тарифа, а не у старта. */
function planFreeBadge(pattern: string, count: number): string {
  return pattern.replace(/\{count\}/g, String(count));
}

/* --------------------------------- блоки ----------------------------------- */

/** Статичный макет диалога: показывает, как выглядит виджет на сайте. */
function WidgetPreview({ preview }: { preview: ConciergeContent['widgetPreview'] }) {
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
              <p className="truncate text-[13.5px] font-semibold leading-tight">{preview.title}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] leading-tight text-neutral-400">
                <span className="h-1.5 w-1.5 flex-none rounded-full bg-emerald-500" />
                {preview.status}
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
            {preview.greeting}
          </p>
          <p className="ml-auto max-w-[85%] rounded-2xl rounded-tr-[4px] bg-white px-3.5 py-2.5 text-black">
            {preview.question}
          </p>
          <p className="mr-auto max-w-[85%] rounded-2xl rounded-tl-[4px] bg-[#1E1E24] px-3.5 py-2.5 text-neutral-100">
            {preview.answer}
          </p>

          <div className="space-y-2 pt-1">
            {preview.quickReplies.map((label) => (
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
            <span className="flex-1 text-[13px] text-neutral-500">{preview.composerPlaceholder}</span>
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
        {preview.caption}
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

/** Строка интеграции: иконка с брендовым цветом, название, описание и статус. */
function IntegrationRow({
  item,
  status,
}: {
  item: { id: string; name: string; desc: string };
  status: StatusId;
}) {
  const mark = INTEGRATION_MARKS[item.id] ?? { icon: CodeXml, brand: 'var(--agentos-ink)' };

  return (
    <li className="flex items-start gap-3 px-5 py-4">
      <span
        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card"
        aria-hidden="true"
      >
        <mark.icon size={15} strokeWidth={1.7} style={{ color: mark.brand }} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium leading-[1.35] text-agentos-ink">{item.name}</p>
        <p className="mt-1 text-[12.5px] leading-[1.5] text-agentos-muted">{item.desc}</p>
      </div>

      <span className="mt-0.5 flex shrink-0 items-center gap-1.5">
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: STATUS[status].dot }}
          aria-hidden="true"
        />
        <span className="text-[11px] font-medium text-agentos-subtle">{STATUS[status].label}</span>
      </span>
    </li>
  );
}

/* --------------------------------- страница -------------------------------- */

export default function EnConciergeLandingPage() {
  const copy = loadJSON<ConciergeContent>('en/concierge.json');

  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      {/* Счётчик переходов по партнёрской ссылке: cookie ставит proxy.ts, здесь
          только клик. Ничего не рендерит и не зависит от языка. */}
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
                {copy.hero.eyebrow}
              </span>

              {/* `{' '}` обязателен: JSX обрезает перевод строки, и без него
                  «concierge» склеился бы со «for business». */}
              <h1 className="mt-7 text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[52px] lg:text-[58px]">
                {copy.hero.titleLine1}{' '}
                <span className="block text-agentos-muted">{copy.hero.titleLine2}</span>
              </h1>

              <p className="mt-6 max-w-[540px] text-[16px] leading-[1.6] text-agentos-ink sm:text-[18px]">
                {copy.hero.lead}
              </p>

              <p className="mt-3 max-w-[520px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[16px]">
                {copy.hero.sub}
              </p>

              <div className="mt-9 flex flex-col items-center gap-4 sm:flex-row">
                <Link
                  href={copy.hero.primaryCta.href}
                  className="inline-flex h-12 w-full items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite sm:w-auto"
                >
                  {copy.hero.primaryCta.label}
                </Link>
                <Link
                  href={copy.hero.secondaryCta.href}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft sm:w-auto"
                >
                  {copy.hero.secondaryCta.label}
                  <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>

              <ul className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-agentos-muted">
                {copy.hero.bullets.map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5">
                    <Check size={13} strokeWidth={2} className="text-agentos-ink" aria-hidden="true" />
                    {withFreeTrial(item)}
                  </li>
                ))}
              </ul>
            </div>

            <WidgetPreview preview={copy.widgetPreview} />
          </div>
        </section>

        {/* PROBLEM / SOLUTION */}
        <section id="problem-solution" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24 lg:py-32">
            <SectionHead label={copy.problemSolution.label} title={copy.problemSolution.title} lead={copy.problemSolution.lead} />

            <div className="mt-12 grid gap-6 lg:grid-cols-2">
              {/* СЛЕВА — РЕАЛЬНОСТЬ */}
              <article className="rounded-agentos border border-agentos-line bg-agentos-bg p-7">
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-agentos-muted">
                  {copy.problemSolution.reality.label}
                </p>
                <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">
                  {copy.problemSolution.reality.title}
                </h3>
                <ul className="mt-5 space-y-3">
                  {copy.problemSolution.reality.items.map((text) => (
                    <li key={text} className="flex gap-2.5 text-[14px] leading-[1.6] text-agentos-muted">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-agentos-ink" aria-hidden="true" />
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>
              </article>

              {/* СПРАВА — НАШ AI-КОНСЬЕРЖ */}
              <article className="rounded-agentos border border-agentos-ink bg-agentos-bg p-7">
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-agentos-muted">
                  {copy.problemSolution.solution.label}
                </p>
                <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">
                  {copy.problemSolution.solution.title}
                </h3>
                <ul className="mt-5 space-y-3">
                  {copy.problemSolution.solution.items.map((text) => (
                    <li key={text} className="flex gap-2.5 text-[14px] leading-[1.6] text-agentos-muted">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-agentos-ink" aria-hidden="true" />
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead label={copy.how.label} title={copy.how.title} lead={copy.how.lead} />

            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {copy.how.steps.map((step) => {
                const StepIcon = STEP_ICONS[step.id] ?? Code2;

                return (
                  <li key={step.num} className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg p-6 sm:p-7">
                    <div className="flex items-center justify-between">
                      <span
                        className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                        aria-hidden="true"
                      >
                        <StepIcon size={18} strokeWidth={1.5} />
                      </span>
                      <span className="text-[13px] font-medium tabular-nums text-agentos-faint">{step.num}</span>
                    </div>
                    <h3 className="mt-5 text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">{step.title}</h3>
                    <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{step.desc}</p>
                  </li>
                );
              })}
            </ol>

            <div className="mt-6 grid overflow-hidden rounded-agentos border border-white/10 bg-[#0A0A0A] text-white md:grid-cols-[190px_minmax(0,1fr)]">
              {/* Тот же робот-джентльмен, что и в шапке виджета: крупный знак
                  продукта рядом со сниппетом установки. */}
              <div className="flex items-center justify-center border-b border-white/10 px-6 py-8 md:border-b-0 md:border-r">
                <RobotMark size={132} ink="#FFFFFF" cutout="#0A0A0A" title="mono. concierge robot" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
                  <span className="text-[11px] uppercase tracking-[0.1em] text-neutral-400">widget.js</span>
                  <span className="text-[11px] text-neutral-500">{copy.how.snippetNote}</span>
                </div>
                <pre className="overflow-x-auto px-5 py-4 text-[12px] leading-[1.7] text-neutral-300 sm:text-[13px]">
                  {/* Ключ здесь — заглушка для примера: реальный ключ клиент
                      забирает в кабинете, как и в русской версии страницы. */}
                  <code>{`<script src="${siteUrl}/widget.js" data-api-key="sk_your_key" defer></script>`}</code>
                </pre>
              </div>
            </div>
          </div>
        </section>

        {/* WHAT IS INSIDE */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <div className="grid grid-cols-1 gap-px overflow-hidden rounded-agentos border border-agentos-line bg-agentos-line sm:grid-cols-2 lg:grid-cols-4">
              {copy.features.map((feature) => {
                const FeatureIcon = FEATURE_ICONS[feature.id] ?? Zap;

                return (
                  <article key={feature.id} className="flex h-full flex-col bg-agentos-card p-6">
                    {/* «Омниканальность» — единственная карточка с двумя знаками:
                        Telegram и чат, иначе иконка врёт про один канал. */}
                    {feature.id === 'omnichannel' ? (
                      <div className="flex items-center gap-2 text-[12px]">
                        {[Send, MessageSquare].map((Icon, index) => (
                          <Icon
                            key={`${feature.id}-${index}`}
                            size={16}
                            strokeWidth={1.5}
                            className="text-agentos-ink"
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                    ) : (
                      <FeatureIcon size={18} strokeWidth={1.5} className="text-agentos-ink" aria-hidden="true" />
                    )}
                    <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">{feature.title}</h3>
                    <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{feature.desc}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* INTEGRATIONS — честные статусы: live / in development / on request */}
        <section id="integrations" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead label={copy.integrations.label} title={copy.integrations.title} lead={copy.integrations.lead} />

            <div className="mt-12 grid gap-4 lg:grid-cols-3">
              {copy.integrations.groups.map((group) => (
                <article
                  key={group.id}
                  className="flex flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg"
                >
                  <header className="flex items-center justify-between gap-3 border-b border-agentos-line px-5 py-4">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: STATUS[group.id].dot }}
                        aria-hidden="true"
                      />
                      <h3 className="text-[13px] font-semibold text-agentos-ink">{group.title}</h3>
                    </div>
                    <span className="text-[11px] tabular-nums text-agentos-faint" aria-hidden="true">
                      {String(group.items.length).padStart(2, '0')}
                    </span>
                  </header>

                  <ul className="flex-1 divide-y divide-agentos-line">
                    {group.items.map((item) => (
                      <IntegrationRow key={item.id} item={item} status={group.id} />
                    ))}
                  </ul>

                  <p className="border-t border-agentos-line bg-agentos-soft px-5 py-3 text-[12px] leading-[1.5] text-agentos-subtle">
                    {group.note}
                  </p>
                </article>
              ))}
            </div>

            <div className="mt-6 flex justify-end border-t border-agentos-line pt-6">
              <Link
                href={copy.integrations.cta.href}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-agentos-ink sm:w-auto"
              >
                {copy.integrations.cta.label}
                <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* FREEMIUM + SITE AUDIT */}
        <section id="audit" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto grid max-w-[1100px] gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[0.95fr_1.05fr] lg:items-center lg:gap-14">
            <div>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ {copy.freemium.eyebrow}</p>
              <h2 className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]">
                {withFreeTrial(copy.freemium.title)}
              </h2>
              <p className="mt-5 max-w-[480px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
                {withFreeTrial(copy.freemium.lead)}
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row items-stretch">
                <Link
                  href={copy.freemium.primaryCta.href}
                  className="inline-flex h-12 items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
                >
                  {copy.freemium.primaryCta.label}
                </Link>
                <Link
                  href={copy.freemium.secondaryCta.href}
                  className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  {copy.freemium.secondaryCta.label}
                  <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>

              <p className="mt-4 text-[12px] leading-[1.5] text-agentos-faint">{copy.freemium.hint}</p>
            </div>

            {/* Карточка аудита вместо русской формы лид-магнита: сама форма
                не переведена и мокает бэкенд, а обещание аудита на английской
                странице должно работать — отсюда ссылка на /en/contact. */}
            <article className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8">
              <div className="flex items-start gap-3">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink"
                  aria-hidden="true"
                >
                  <Search size={16} strokeWidth={1.6} />
                </span>
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                    {copy.audit.label}
                  </p>
                  <h3 className="mt-1 text-[17px] font-semibold leading-[1.3] tracking-[-0.4px] text-agentos-ink">
                    {copy.audit.title}
                  </h3>
                  <p className="mt-2 max-w-[440px] text-[13px] leading-[1.6] text-agentos-muted">{copy.audit.lead}</p>
                </div>
              </div>

              <ul className="mt-6 space-y-3">
                {copy.audit.items.map((item) => (
                  <li key={item} className="flex gap-2.5 text-[13px] leading-[1.6] text-agentos-graphite">
                    <Check size={14} strokeWidth={2} className="mt-1 shrink-0 text-agentos-up" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 border-t border-agentos-line pt-6">
                <Link
                  href={copy.audit.cta.href}
                  className="inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-white transition-colors hover:bg-agentos-graphite sm:w-auto"
                >
                  {copy.audit.cta.label}
                  <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
                </Link>
                <p className="mt-3 text-[11px] leading-[1.5] text-agentos-faint">{copy.audit.hint}</p>
              </div>
            </article>
          </div>
        </section>

        {/* ЗАЯВКА НА АУДИТ — единственная форма лендинга.
            source='en_concierge' отделяет эти лиды от английских контактов
            (en_landing) и витрины услуг (en_web): в Telegram видно, что клиент
            пришёл с продуктового лендинга, а не с /en/contact. */}
        <section id="audit-form" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto grid max-w-[1100px] gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[0.95fr_1.05fr] lg:items-start lg:gap-14">
            <div>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ {copy.audit.label}</p>
              <h2 className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[38px]">
                {copy.audit.title}
              </h2>
              <p className="mt-5 max-w-[480px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[16px]">
                {copy.audit.lead}
              </p>

              <ul className="mt-7 space-y-3">
                {copy.audit.items.map((item) => (
                  <li key={item} className="flex gap-2.5 text-[14px] leading-[1.6] text-agentos-graphite">
                    <Check size={14} strokeWidth={2} className="mt-1 shrink-0 text-agentos-up" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <p className="mt-6 text-[12px] leading-[1.55] text-agentos-faint">{copy.audit.hint}</p>
            </div>

            <EnContactForm source="en_concierge" />
          </div>
        </section>

        {/* SALARY COMPARISON */}
        <section id="salary-comparison" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            {/*
              TODO(источник): цифру «$550/mo» убрали — подтверждённого источника
              нет (см. app/concierge/page.tsx). Вернуть только со ссылкой на
              вакансии/зарплатный обзор. Копия живёт в content/en/concierge.json.
            */}
            <SectionHead label={copy.salary.label} title={copy.salary.title} lead={copy.salary.lead} />
            <p className="mt-6 max-w-[620px] text-[15px] leading-[1.6] text-agentos-muted">{copy.salary.body}</p>
          </div>
        </section>

        {/* СЛОВО ОСНОВАТЕЛЯ — человек за продуктом перед тарифами: доверие
            должно быть сформировано, когда клиент доходит до цены. Английская
            цитата живёт внутри FounderBlock (lang="en"), поэтому в JSON её нет. */}
        <FounderBlock lang="en" />

        {/* TURNKEY IMPLEMENTATION — high-ticket оффер перед тарифами. Тот же
            компонент, что на русском /concierge, только lang="en": тексты,
            ссылка на /en/privacy/ и тег заявки source=high_ticket_en живут в
            components/concierge/high-ticket-copy.ts. Без этого блока английская
            версия продавала только подписку и теряла клиентов, которым нужен
            вариант «сделайте всё за меня». */}
        <HighTicketBlock lang="en" />

        {/* PRICING */}
        <section id="pricing" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
            <SectionHead
              label={copy.pricing.label}
              title={copy.pricing.title}
              lead={withFreeTrial(copy.pricing.lead)}
            />

            <div className="mt-12 grid gap-4 lg:grid-cols-3">
              {WIDGET_PLANS_EN.map((plan) => (
                <article
                  key={plan.id}
                  className={`flex flex-col rounded-agentos border bg-agentos-bg p-6 sm:p-7 ${
                    plan.popular ? 'border-agentos-ink' : 'border-agentos-line'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-agentos-ink">{plan.title}</h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {typeof plan.free_messages === 'number' ? (
                        <span className="rounded-full border border-agentos-line bg-agentos-soft px-2.5 py-1 text-[11px] font-medium text-agentos-graphite">
                          {planFreeBadge(copy.pricing.freeBadge, plan.free_messages)}
                        </span>
                      ) : null}
                      {plan.popular && (
                        <span className="rounded-full bg-agentos-ink px-2.5 py-1 text-[11px] font-medium text-white">
                          {copy.pricing.popularBadge}
                        </span>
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
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex gap-2.5 text-[14px] leading-[1.5] text-agentos-muted">
                        <Check size={14} strokeWidth={2} className="mt-1 shrink-0 text-agentos-ink" aria-hidden="true" />
                        <span>{feature}</span>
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
                на /en/pricing, поэтому отсюда два явных выхода — регистрация и
                английская страница тарифов. */}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href={copy.pricing.primaryCta.href}
                className="inline-flex h-12 items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
              >
                {copy.pricing.primaryCta.label}
              </Link>
              <Link
                href={copy.pricing.secondaryCta.href}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
              >
                {copy.pricing.secondaryCta.label}
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>

            <p className="mt-8 max-w-[640px] text-[13px] leading-[1.6] text-agentos-faint">{copy.pricing.footnote}</p>
          </div>
        </section>

        {/* FINAL CTA — инверсный блок: в светлой теме тёмный, в тёмной светлый. */}
        <section id="start" className="scroll-mt-20 border-b border-agentos-line bg-agentos-inverse text-agentos-inverseInk">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-inverseMuted">{copy.finalCta.label}</p>
              <h2 className="mt-4 max-w-[620px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] sm:text-[42px]">
                {copy.finalCta.title}
                <span className="block text-agentos-inverseMuted">{copy.finalCta.titleAccent}</span>
              </h2>
              <p className="mt-5 max-w-[520px] text-[15px] leading-[1.65] text-agentos-inverseMuted">
                {withFreeTrial(copy.finalCta.lead)}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href={copy.finalCta.primaryCta.href}
                className="inline-flex h-12 w-full items-center justify-center whitespace-nowrap rounded-control bg-agentos-inverseInk px-6 text-[15px] font-medium text-agentos-inverse transition-colors hover:opacity-85 sm:w-auto"
              >
                {copy.finalCta.primaryCta.label}
              </Link>
              <Link
                href={copy.finalCta.secondaryCta.href}
                className="inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control border border-[var(--mono-inverse-line)] px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-[var(--mono-inverse-soft)] sm:w-auto"
              >
                {copy.finalCta.secondaryCta.label}
                <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* CROSS-LINK НА СТУДИЮ: продукт и бренд разделены, поэтому из середины
            лендинга нужен явный переход «нужно под ключ» — на английскую
            главную студии (/en/), а не на русскую «/». */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-4 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <p className="text-[14px] leading-[1.6] text-agentos-muted">{copy.crossLink.text}</p>
            <Link
              href={copy.crossLink.cta.href}
              className="inline-flex items-center gap-1.5 text-[14px] font-medium text-agentos-ink underline underline-offset-4"
            >
              {copy.crossLink.cta.label}
              <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter lang="en" />

      {/* Виджет английского лендинга: тот же public/widget.js, но ключ
          MONO_MAIN_EN_API_KEY — по ключу /api/widget/config отдаёт английский
          сценарий и базу знаний в USD (lib/pilot-clients.ts). */}
      <WidgetLauncher apiKey={MONO_MAIN_EN_API_KEY} lang="en" />
    </div>
  );
}
