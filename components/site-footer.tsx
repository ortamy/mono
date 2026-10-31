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
 * Колонки повторяют логику бургер-меню (lib/header-nav.ts), а не прежнюю смесь
 * «продукт + размер»:
 *
 *  1. «Решения» — офферная лестница по размеру бизнеса: SMB → /solutions,
 *     Mid-market → /agent-os, Enterprise → /enterprise. Адреса и порядок
 *     совпадают с data/offers.ts (OFFER_LADDER) и с первой колонкой меню,
 *     поэтому подвал, меню и прайс не расходятся.
 *  2. «Продукты» — что продаём: консьерж, агенты, Agentic AI, голосовой AI,
 *     цены. Размеры бизнеса сюда не возвращаем: «Enterprise» здесь стоял,
 *     хотя это уровень лестницы, а не инструмент.
 *  3. «Отрасли» — вход по вертикалям (стоматологии, отели, недвижимость,
 *     магазины, юристы). Пока индексируемых /solutions/* нет, ведём на живые
 *     демо; когда появятся посадочные, меняется только href.
 *  4. «Компания» — ресурсы и обязательные документы в одной колонке: отдельная
 *     «Ресурсы» давала пятую колонку, а она на 1024–1100px сжимает столбцы до
 *     ~99px и ломает длинные юридические подписи.
 *
 * Английская версия собирается из своих колонок, а не переводом меню на месте:
 * в EN-подвале не может быть ссылки на русскую страницу, иначе клиент с запада
 * попадает в текст, которого не понимает. Поэтому «Решения» для EN ведут на
 * английские лендинги, а «Отрасли» — на английские разборы по нишам (демо для
 * трёх ниш пока общие: их локализация — отдельная задача).
 *
 * Статус систем в колонку «Компания» не дублируется: он живёт в нижней панели
 * ссылкой на /api/health — как у Supabase и как просил заказчик.
 */
const COLUMNS: Record<'ru' | 'en', FooterColumn[]> = {
  ru: [
    {
      // «Решения» — офферная лестница по размеру бизнеса, а не список
      // продуктов: SMB не знает, чем «Консьерж» отличается от «Agent OS», но
      // знает свой размер. Порядок и адреса совпадают с data/offers.ts и с
      // первой колонкой бургер-меню, поэтому подвал не расходится с меню.
      title: 'Решения',
      links: [
        // SMB ведёт на хаб /solutions: это и есть покупка первого уровня.
        // (/system больше не лендинг, а 301-редирект сюда.)
        { label: 'Малый бизнес (SMB)', href: '/solutions' },
        // Agent OS — средний сегмент, а не Enterprise: так он подписан на
        // хабе решений и в офферной лестнице.
        { label: 'Средний бизнес (Mid-market)', href: '/agent-os' },
        // /enterprise — отдельный high-ticket лендинг с EN-парой /en/enterprise.
        { label: 'Крупный бизнес (Enterprise)', href: '/enterprise' },
      ],
    },
    {
      // «Продукты» — только инструменты. Размеры бизнеса живут выше, в
      // «Решениях»: раньше «Enterprise» стоял здесь, хотя это уровень
      // офферной лестницы, а не продукт.
      title: 'Продукты',
      links: [
        // «Консьерж» ведёт на отдельный сайт продукта (/concierge), а не на
        // главную студии: бренд mono. и продукт AI Concierge разделены.
        { label: 'AI Консьерж', href: '/concierge' },
        { label: 'Агенты', href: '/agents' },
        // /agentic — кампанийный лендинг Agentic AI; ярлык не дублирует «Агенты».
        { label: 'Agentic AI', href: '/agentic' },
        { label: 'Голосовой AI', href: '/voice' },
        { label: 'Цены', href: '/pricing' },
      ],
    },
    {
      // «Отрасли» — вход для поисковых запросов «AI-консьерж для стоматологии /
      // отеля». Пока индексируемых /solutions/* нет, ведём на живые демо (они
      // noindex, но показывают продукт). Когда появятся посадочные страницы,
      // меняется только href, структура остаётся.
      title: 'Отрасли',
      links: [
        { label: 'Для стоматологий', href: '/demo/dental-house/' },
        { label: 'Для отелей', href: '/demo/hotel/' },
        // Новые ниши под средний бизнес: отдельные JSON-конфиги в
        // content/demos, один шаблон app/demo/[niche] и живой демо-лендинг.
        { label: 'Для агентств недвижимости', href: '/demo/real-estate/' },
        { label: 'Для интернет-магазинов', href: '/demo/ecommerce/' },
        { label: 'Для юридических фирм', href: '/demo/legal/' },
        // Витрина демо стоит в этой же колонке: она открывает все ниши сразу.
        { label: 'Демо-сайты', href: '/demo/' },
      ],
    },
    {
      // «Компания» — ресурсы и обязательные документы. Отдельная «Ресурсы»
      // давала пятую колонку, а она на 1024–1100px сжимает столбцы до ~99px и
      // ломает длинные юридические подписи. Колонка же сторожит и «Партнёрам»
      // (tests/affiliate.test.mts), и «Кейсы» (tests/site-header.test.mts).
      title: 'Компания',
      links: [
        { label: 'Блог', href: '/blog' },
        { label: 'Кейсы', href: '/cases' },
        { label: 'Обо мне', href: '/about' },
        // Все обращения по проектам идут в официальный Telegram, а не через
        // внутреннюю страницу контактов: она остаётся в шапке и меню.
        { label: 'Контакты', href: TELEGRAM, external: true },
        // Партнёрская программа — рабочий канал привлечения, поэтому строка
        // остаётся в подвале даже при сокращении колонок.
        { label: 'Партнёрам', href: '/partners' },
        { label: 'Политика конфиденциальности', href: '/privacy' },
        { label: 'Пользовательское соглашение', href: '/terms' },
      ],
    },
  ],
  en: [
    {
      // Size ladder, EN mirror of the RU column: the hrefs come from
      // data/offers.ts (OFFER_LADDER) and match the first menu column, so the
      // footer cannot drift away from the menu or the price ladder.
      title: 'Solutions',
      links: [
        // SMB buys the /en/solutions hub itself; /en/system is a 301 stub now.
        { label: 'Small business (SMB)', href: '/en/solutions' },
        // Agent OS is the mid-market tier, not an enterprise-only product.
        { label: 'Mid-market', href: '/en/agent-os' },
        // /en/enterprise is the EN twin of the high-ticket landing.
        { label: 'Enterprise', href: '/en/enterprise' },
      ],
    },
    {
      // Tools only: business sizes live in «Solutions» above. «Enterprise» used
      // to sit here even though it is a ladder tier, not a product.
      title: 'Products',
      links: [
        { label: 'AI concierge', href: '/en/concierge' },
        { label: 'AI agents', href: '/en/agents' },
        { label: 'Agentic AI', href: '/en/agentic' },
        { label: 'Voice AI', href: '/en/voice' },
        { label: 'Pricing', href: '/en/pricing' },
      ],
    },
    {
      // Английских /solutions/* нет, а русские демо-сайты ломают обещание
      // языка. Ведём на английские отраслевые разборы — это тот же вход по
      // запросу «AI receptionist for dental clinic / hotel».
      title: 'Industries',
      links: [
        { label: 'For dental clinics', href: '/en/blog/missed-calls-dental-clinic-ai-receptionist/' },
        { label: 'For hotels', href: '/en/blog/direct-bookings-vs-booking-com-hotel-commission-ai/' },
        // Английских демо для новых ниш пока нет: ярлыки переведены, но сами
        // страницы русские. Когда появятся /en/demo/*, меняются только href.
        { label: 'For real estate agencies', href: '/demo/real-estate/' },
        { label: 'For online stores', href: '/demo/ecommerce/' },
        { label: 'For law firms', href: '/demo/legal/' },
        // Витрина демо общая для RU/EN: отдельной английской нет.
        { label: 'Demo sites', href: '/demo/' },
      ],
    },
    {
      // Company + Resources in one column: a separate Resources column would be
      // the fifth one, and five columns squeeze to ~99px on 1024–1100px and
      // break the long legal labels.
      title: 'Company',
      links: [
        { label: 'Blog', href: '/en/blog' },
        { label: 'Cases', href: '/en/cases' },
        { label: 'About', href: '/en/about' },
        { label: 'Contact', href: TELEGRAM, external: true },
        { label: 'Privacy policy', href: '/en/privacy' },
        // Английская версия условий — app/en/terms/page.tsx: юридически
        // полный перевод, а не заглушка «перевода нет».
        { label: 'Terms of use', href: '/en/terms' },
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
      'Студия AI-разработки: проектируем и внедряем AI-агентов, автоматизируем бизнес-процессы, создаём сайты, которые считаются в метриках.',
    lettersTitle: 'Письма mono.',
    lettersText: 'Разборы интерфейсов и внедрений AI — раз в месяц.',
    rights: 'Все права защищены.',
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
      'AI engineering studio: we design and ship AI agents, automate business processes and build websites that are measured, not guessed.',
    lettersTitle: 'Letters from mono.',
    lettersText: 'Interface teardowns and AI implementation notes — once a month.',
    rights: 'All rights reserved.',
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
  'inline-flex rounded-[2px] text-[13px] leading-[1.5] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg';

const RING_CLASS =
  'rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

/**
 * Единый подвал сайта: бренд с подпиской + четыре колонки + нижняя панель.
 *
 * Сетка: бренд-блок и колонки в одну колонку на телефоне, колонки 2×2 на
 * планшете, 4+8 на десктопе. На мобильных колонки — нативный аккордеон
 * `<details>`: без JavaScript и без второго набора ссылок в DOM, поэтому все
 * ссылки остаются в серверном HTML. На десктопе те же `<details>` раскрыты
 * всегда (lg:flex на списке), заголовок перестаёт быть кнопкой.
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
  const year = new Date().getFullYear();

  return (
    <footer
      lang={locale}
      className="w-full border-t border-agentos-line bg-agentos-bg text-agentos-ink"
    >
      <div className="mx-auto w-full max-w-[1100px] px-5 pb-8 pt-12 sm:px-8 sm:pb-10 sm:pt-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Бренд-блок: логотип, теглайн и подписка. Форма остаётся главным
              каналом лидов, поэтому живёт в подвале, а не уезжает на /contact. */}
          <div className="lg:col-span-4">
            <Link
              href={homeHref}
              aria-label={copy.logoAria}
              className="inline-flex rounded-[2px] text-[20px] font-semibold tracking-[-0.8px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
            >
              <Logo mutedClassName="text-agentos-faint" />
            </Link>

            <p className="mt-4 max-w-[300px] text-[13px] leading-[1.6] text-agentos-muted">
              {copy.tagline}
            </p>

            <div className="mt-7 max-w-[300px]">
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

          {/* Колонки: mobile — аккордеон, sm — 2×2, lg — четыре столбца. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8 sm:gap-y-8 lg:col-span-8 lg:grid-cols-4 lg:gap-8">
            {columns.map((column) => (
              <nav
                key={column.title}
                aria-label={column.title}
                className="border-b border-agentos-line last:border-b-0 sm:border-0"
              >
                <details className="footer-nav-group group py-3.5 sm:py-0">
                  <summary
                    className={cn(
                      'flex cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-semibold text-agentos-ink transition-colors lg:cursor-default lg:pointer-events-none',
                      RING_CLASS,
                      '[&::-webkit-details-marker]:hidden',
                    )}
                  >
                    {/* tracking-normal и leading-5 заданы явно: витринная
                        типографика `h1,h2` в app/globals.css рассчитана на
                        крупные заголовки, а на 13px колонок нужен обычный
                        трекинг. Правим только заголовки подвала. */}
                    <h2 className="text-[13px] font-semibold leading-5 tracking-normal text-agentos-ink">
                      {column.title}
                    </h2>
                    <Plus
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0 text-agentos-subtle transition-transform duration-200 group-open:rotate-45 lg:hidden"
                    />
                  </summary>
                  <ul className="mt-3 hidden flex-col gap-2.5 pb-1 group-open:flex sm:mt-4 lg:flex lg:pb-0">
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
                </details>
              </nav>
            ))}
          </div>
        </div>

        {/* Нижняя панель: копирайт, статус всех систем и язык+соцсети. */}
        <div className="mt-12 flex flex-col gap-5 border-t border-agentos-line pt-6 text-[12px] text-agentos-subtle sm:mt-16 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="text-[12px] text-agentos-subtle">
            © {year} mono. {copy.rights}
          </p>

          {/* Статус — ссылка на /api/health: у Render это же healthcheck, поэтому
              точка и текст не расходятся с реальностью продакшена. */}
          <a
            href={publicPath('/api/health')}
            target="_blank"
            rel="noreferrer"
            aria-label={copy.statusAria}
            className={cn(
              'inline-flex items-center gap-2 self-start text-[12px] text-agentos-upText transition-colors hover:underline hover:underline-offset-4 sm:self-auto',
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
                    'inline-flex h-8 w-8 items-center justify-center text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink',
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
                    'inline-flex h-8 w-8 items-center justify-center text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink',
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
                    'inline-flex h-8 w-8 items-center justify-center text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink',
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
