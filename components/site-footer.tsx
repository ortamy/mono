import Link from 'next/link';
import { Plus } from 'lucide-react';
import Logo from '@/components/logo';
import FooterNewsletter from '@/components/footer-newsletter';
import FooterLocaleSwitch from '@/components/footer-locale-switch';
import { EmailIcon, TelegramIcon, WhatsAppIcon } from '@/components/brand/social-icons';
import { EMAIL, TELEGRAM, WHATSAPP } from '@/lib/header-nav';
import { publicPath } from '@/lib/site';
import { cn } from '@/lib/utils';
import type { Lang } from '@/lib/locale';

interface FooterLink {
  label: string;
  href: string;
  /** Внешняя ссылка (например, Telegram): target=_blank + rel. */
  external?: boolean;
}

interface FooterColumn {
  title: string;
  links: FooterLink[];
}

/**
 * Четыре навигационные колонки подвала.
 *
 * 2026-11-07: подвал пересобран вокруг экосистемы, а не вокруг инвентаризации
 * продуктов. Колонки:
 *
 *  1. «Маркетплейс» — готовые продукты: каталог агентов и четыре лендинга,
 *     которые продаются как продукты (консьерж, голос, AI-поиск, AI Audience).
 *     «Все агенты» — единственный вход в каталог; бейджи в подвале не печатаются.
 *  2. «Решения» — сегментные хабы и отраслевые лендинги: малый/средний/крупный
 *     бизнес плюс стоматологии, отели и юрфирмы. Это коммерческие входы, а не
 *     копия меню: размерные хабы остаются первыми строками меню, а подвал даёт
 *     второй сквозной путь.
 *  3. «Платформа» — оркестраторы и развёртывание: Agent OS, Enterprise OS,
 *     Custom Architecture, разработка агентов и A.R.G.U.S.
 *  4. «Компания» — о студии, кейсы, блог, партнёрская программа, цены и контакт.
 *
 * Юридические документы вынесены в нижнюю панель: это утилита, а не раздел
 * навигации. Раньше под них была отдельная колонка «Ресурсы», из-за чего
 * приходилось жать четыре колонки в 1100 px.
 *
 * Agentic AI в подвале больше нет: 2026-11-07 он переехал в полосу «Отрасли»
 * меню (`lib/header-nav.ts`), иначе после чистки подвала страница осталась бы
 * без сквозного входа.
 *
 * EN-подвал собирается из своих колонок, а не переводом меню на месте: в нём не
 * может быть ссылки на русскую страницу. Исключение — отраслевые лендинги и
 * демо: английских копий у них пока нет, поэтому ярлыки переведены, а адреса
 * остаются русскими (та же оговорка, что и в меню).
 *
 * Статус систем в колонки не дублируется: он живёт в нижней панели ссылкой на
 * `/api/health` — как у Supabase и как просил заказчик.
 */
const COLUMNS: Record<'ru' | 'en', FooterColumn[]> = {
  ru: [
    {
      title: 'Маркетплейс',
      links: [
        { label: 'Все агенты', href: '/marketplace' },
        { label: 'AI Консьерж', href: '/concierge' },
        { label: 'Голосовой AI', href: '/voice' },
        { label: 'AI-поиск', href: '/ai-search' },
        { label: 'AI Audience', href: '/ai-audience' },
      ],
    },
    {
      title: 'Решения',
      links: [
        { label: 'Малый бизнес', href: '/for-small-business' },
        { label: 'Средний бизнес', href: '/for-mid-market' },
        { label: 'Крупный бизнес', href: '/for-enterprise' },
        { label: 'Стоматологии', href: '/for-dental' },
        { label: 'Отели', href: '/for-hotels' },
        { label: 'Юрфирмы', href: '/for-legal' },
      ],
    },
    {
      title: 'Платформа',
      links: [
        { label: 'Agent OS', href: '/agent-os' },
        { label: 'Enterprise OS', href: '/enterprise-os' },
        { label: 'Custom Architecture', href: '/enterprise' },
        { label: 'Разработка агентов', href: '/ai-agents' },
        { label: 'A.R.G.U.S.', href: '/enterprise/argus' },
      ],
    },
    {
      title: 'Компания',
      links: [
        { label: 'Обо мне', href: '/about' },
        { label: 'Кейсы', href: '/cases' },
        { label: 'Блог', href: '/blog' },
        { label: 'Партнёрам', href: '/partners' },
        { label: 'Цены', href: '/pricing' },
        { label: 'Контакты', href: TELEGRAM, external: true },
      ],
    },
  ],
  en: [
    {
      title: 'Marketplace',
      links: [
        { label: 'All agents', href: '/en/marketplace' },
        { label: 'AI concierge', href: '/en/concierge' },
        { label: 'Voice AI', href: '/en/voice' },
        { label: 'AI Search', href: '/en/ai-search' },
        { label: 'AI Audience', href: '/en/ai-audience' },
      ],
    },
    {
      // Industries: EN labels, RU destinations. English copies of the industry
      // landings do not exist yet, so translated labels lead to the Russian
      // commercial pages — same narrow exception as in the menu.
      title: 'Solutions',
      links: [
        { label: 'Small business', href: '/en/for-small-business' },
        { label: 'Mid-market', href: '/en/for-mid-market' },
        { label: 'Enterprise', href: '/en/for-enterprise' },
        { label: 'For dental clinics', href: '/for-dental' },
        { label: 'For hotels', href: '/for-hotels' },
        { label: 'For law firms', href: '/for-legal' },
      ],
    },
    {
      title: 'Platform',
      links: [
        { label: 'Agent OS', href: '/en/agent-os' },
        { label: 'Enterprise OS', href: '/en/enterprise-os' },
        { label: 'Custom Architecture', href: '/en/enterprise' },
        { label: 'Agent development', href: '/en/ai-agents' },
        { label: 'A.R.G.U.S.', href: '/en/enterprise/argus' },
      ],
    },
    {
      title: 'Company',
      links: [
        { label: 'About', href: '/en/about' },
        { label: 'Cases', href: '/en/cases' },
        { label: 'Blog', href: '/en/blog' },
        { label: 'Partner program', href: '/en/partners' },
        { label: 'Pricing', href: '/en/pricing' },
        { label: 'Contact', href: TELEGRAM, external: true },
      ],
    },
  ],
};

/** Подписи подвала, зависящие от языка. */
const COPY: Record<
  'ru' | 'en',
  {
    logoAria: string;
    tagline: string;
    lettersTitle: string;
    lettersText: string;
    rights: string;
    privacy: string;
    terms: string;
    status: string;
    statusAria: string;
    langLabel: string;
    telegram: string;
    whatsapp: string;
    email: string;
  }
> = {
  ru: {
    logoAria: 'mono. — на главную',
    tagline:
      'Студия AI-агентов: готовые агенты, Agent OS для команд и Custom Architecture для своего контура.',
    lettersTitle: 'Письма mono.',
    lettersText: 'Разборы интерфейсов и внедрений AI — раз в месяц.',
    rights: 'Все права защищены.',
    privacy: 'Политика конфиденциальности',
    terms: 'Пользовательское соглашение',
    status: 'Все системы работают',
    statusAria: 'Статус систем — открыть /api/health',
    langLabel: 'Язык сайта',
    telegram: 'Написать в Telegram',
    whatsapp: 'Написать в WhatsApp',
    email: 'Написать на почту',
  },
  en: {
    logoAria: 'mono. — home',
    tagline:
      'An AI agent studio: ready-made agents, Agent OS for teams, and Custom Architecture for your own perimeter.',
    lettersTitle: 'Letters from mono.',
    lettersText: 'Interface teardowns and AI implementation notes — once a month.',
    rights: 'All rights reserved.',
    privacy: 'Privacy policy',
    terms: 'Terms of use',
    status: 'All systems operational',
    statusAria: 'System status — open /api/health',
    langLabel: 'Site language',
    telegram: 'Message on Telegram',
    whatsapp: 'Message on WhatsApp',
    email: 'Send an email',
  },
};

interface SiteFooterProps {
  /**
   * Язык подвала. Русские страницы не передают проп и получают 'ru'; английские
   * — lang="en", иначе подвал уводил бы клиента на русские разделы.
   */
  lang?: Lang;
}

const LINK_CLASS =
  'inline-flex rounded-[2px] py-1 text-[13px] leading-[1.5] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg';

const RING_CLASS =
  'rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const LEGAL_CLASS =
  'rounded-[2px] transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

/**
 * Единый подвал сайта: бренд с подпиской + четыре плоские колонки + нижняя панель.
 *
 * Верхняя строка — бренд и подписка во всю ширину; ниже — четыре равные колонки.
 * На мобильных колонки — нативный аккордеон `<details>`: без JavaScript и без
 * второго набора ссылок в DOM, поэтому все ссылки остаются в серверном HTML. На
 * десктопе те же `<details>` раскрыты всегда (`lg:block`), заголовок перестаёт
 * быть кнопкой.
 *
 * Цвета берутся только из agentos-токенов, поэтому подвал одинаково работает
 * в светлой и тёмной теме и не спорит с фоном страницы. Никаких градиентов и
 * свечений: глубина — линией и поверхностью, как в docs/ui/TOKENS.md.
 */
export default function SiteFooter({ lang = 'ru' }: SiteFooterProps) {
  const locale: 'ru' | 'en' = lang === 'en' ? 'en' : 'ru';
  const copy = COPY[locale];
  const columns = COLUMNS[locale];
  // Логотип ведёт на главную того же языка: с /en/* клиент не должен попадать
  // на русскую главную — это выглядело бы как потеря языка при переходе.
  const homeHref = locale === 'en' ? '/en/' : '/';
  const privacyHref = locale === 'en' ? '/en/privacy' : '/privacy';
  const termsHref = locale === 'en' ? '/en/terms' : '/terms';
  const year = new Date().getFullYear();

  return (
    <footer
      lang={locale}
      className="w-full border-t border-agentos-line bg-agentos-bg text-agentos-ink"
    >
      <div className="mx-auto w-full max-w-[1100px] px-5 pb-20 pt-12 sm:px-8 sm:pb-12 sm:pt-16">
        {/* Бренд и подписка — отдельной строкой во всю ширину, чтобы колонки
            ниже получили всю ширину контейнера и длинные юридические подписи
            не переносились. Форма остаётся главным каналом лидов, поэтому живёт
            в подвале, а не уезжает на /contact. */}
        <div className="flex flex-col gap-8 border-b border-agentos-line pb-10 lg:flex-row lg:items-start lg:justify-between lg:gap-16 lg:pb-12">
          <div className="max-w-[440px]">
            <Link
              href={homeHref}
              aria-label={copy.logoAria}
              className="inline-flex rounded-[2px] text-[20px] font-semibold tracking-[-0.8px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
            >
              <Logo mutedClassName="text-agentos-faint" />
            </Link>

            <p className="mt-4 max-w-[380px] text-[13px] leading-[1.6] text-agentos-muted">
              {copy.tagline}
            </p>
          </div>

          <div className="max-w-[320px] lg:w-[300px] lg:shrink-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-muted">
              {copy.lettersTitle}
            </p>
            <p className="mt-2 text-[12px] leading-[1.55] text-agentos-subtle">
              {copy.lettersText}
            </p>
            <div className="mt-4">
              <FooterNewsletter lang={locale} />
            </div>
          </div>
        </div>

        {/* Четыре равные колонки: mobile — аккордеон, sm — 2×2, lg — четыре. */}
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8 sm:gap-y-8 lg:mt-12 lg:grid-cols-4 lg:gap-10">
          {columns.map((column) => (
            <nav
              key={column.title}
              aria-label={column.title}
              className="border-b border-agentos-line last:border-b-0 sm:border-0"
            >
              <details className="footer-nav-group group py-3.5 sm:py-0">
                <summary
                  className={cn(
                    'flex cursor-pointer list-none items-center justify-between gap-3 lg:cursor-default lg:pointer-events-none',
                    RING_CLASS,
                    '[&::-webkit-details-marker]:hidden',
                  )}
                >
                  {/* Заголовок колонки — единственный уровень: 11 px uppercase
                      как в меню (components/site-menu.tsx). Второго уровня
                      (10 px подпись подгруппы) в подвале нет. */}
                  <h2 className="text-[11px] font-medium uppercase leading-5 tracking-[0.08em] text-agentos-muted">
                    {column.title}
                  </h2>
                  <Plus
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 text-agentos-subtle transition-transform duration-200 group-open:rotate-45 lg:hidden"
                  />
                </summary>
                <div className="mt-4 hidden pb-1 group-open:block lg:block lg:pb-0">
                  <ul className="flex flex-col gap-2.5">
                    {column.links.map((link) => (
                      <li key={link.href}>
                        {link.external ? (
                          <a
                            href={link.href}
                            target="_blank"
                            rel="noreferrer"
                            className={LINK_CLASS}
                          >
                            {link.label}
                          </a>
                        ) : (
                          <Link href={link.href} className={LINK_CLASS}>
                            {link.label}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            </nav>
          ))}
        </div>

        {/* Нижняя панель: копирайт и юр. документы, статус, язык и соцсети. */}
        <div className="mt-12 flex flex-col gap-5 border-t border-agentos-line pt-6 text-[12px] text-agentos-subtle sm:mt-16 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-[12px] text-agentos-subtle">
              © {year} mono. {copy.rights}
            </p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-agentos-subtle">
              <Link href={privacyHref} className={LEGAL_CLASS}>
                {copy.privacy}
              </Link>
              <span aria-hidden="true">·</span>
              <Link href={termsHref} className={LEGAL_CLASS}>
                {copy.terms}
              </Link>
            </p>
          </div>

          {/* Статус — ссылка на /api/health: у Render это же healthcheck, поэтому
              точка и текст не расходятся с реальностью продакшена. */}
          <a
            href={publicPath('/api/health')}
            target="_blank"
            rel="noreferrer"
            aria-label={copy.statusAria}
            className={cn(
              'inline-flex items-center gap-2 self-start py-1 text-[12px] text-agentos-upText transition-colors hover:underline hover:underline-offset-4 sm:self-auto',
              RING_CLASS,
            )}
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-agentos-up" aria-hidden="true" />
            {copy.status}
          </a>

          <div className="flex flex-wrap items-center gap-4">
            <FooterLocaleSwitch label={copy.langLabel} />

            <ul className="flex items-center gap-1">
              <li>
                <a
                  href={TELEGRAM}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={copy.telegram}
                  className={cn(
                    'inline-flex h-9 w-9 items-center justify-center text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink',
                    RING_CLASS,
                  )}
                >
                  <TelegramIcon className="h-4 w-4" />
                </a>
              </li>
              <li>
                <a
                  href={WHATSAPP}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={copy.whatsapp}
                  className={cn(
                    'inline-flex h-9 w-9 items-center justify-center text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink',
                    RING_CLASS,
                  )}
                >
                  <WhatsAppIcon className="h-4 w-4" />
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${EMAIL}`}
                  aria-label={copy.email}
                  className={cn(
                    'inline-flex h-9 w-9 items-center justify-center text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink',
                    RING_CLASS,
                  )}
                >
                  <EmailIcon className="h-4 w-4" />
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
