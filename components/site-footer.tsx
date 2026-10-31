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
 * Ссылки сгруппированы по задаче, а не по типу страницы: «Продукт» — что
 * продаём, «Решения» — готовые сценарии для отраслей, «Ресурсы» — материалы,
 * «Компания» — кто мы и обязательные документы. Так посетитель находит нужное
 * за один взгляд, а не сканирует плоский список из двадцати пунктов.
 *
 * Английская версия собирается из своих колонок, а не переводом меню на месте:
 * в EN-подвале не может быть ссылки на русскую страницу, иначе клиент с запада
 * попадает в текст, которого не понимает. Поэтому «Решения» для EN ведут на
 * английские разборы по нишам, а не на русские демо-сайты.
 *
 * Статус систем в колонку «Ресурсы» не дублируется: он живёт в нижней панели
 * ссылкой на /api/health — как у Supabase и как просил заказчик.
 */
const COLUMNS: Record<'ru' | 'en', FooterColumn[]> = {
  ru: [
    {
      title: 'Продукт',
      links: [
        // Флагманский Enterprise-продукт стоит первым: это отдельный оффер,
        // а не ещё один SMB-лендинг.
        { label: 'Agent OS', href: '/agent-os' },
        // /enterprise — отдельный high-ticket лендинг. Стоит сразу под флагманом,
        // повторяя порядок шапки (lib/header-nav.ts): вход в кампанию не теряется
        // в середине списка, а подвал не расходится с меню.
        { label: 'Enterprise', href: '/enterprise' },
        // «Консьерж» ведёт на отдельный сайт продукта (/concierge), а не на
        // главную студии: бренд mono. и продукт AI Concierge разделены.
        { label: 'AI Консьерж', href: '/concierge' },
        { label: 'Голосовой AI', href: '/voice' },
        { label: 'AI Агенты', href: '/agents' },
        // /agentic — кампанийный лендинг Agentic AI; ярлык не дублирует «AI Агенты».
        { label: 'Agentic AI', href: '/agentic' },
        { label: 'Цены', href: '/pricing' },
      ],
    },
    {
      // «Решения» — вход для поисковых запросов «AI-консьерж для
      // стоматологии / отеля». Пока индексируемых /solutions/* нет, ведём на
      // живые демо (они noindex, но показывают продукт). Когда появятся
      // посадочные страницы, меняется только href, структура остаётся.
      title: 'Решения',
      links: [
        { label: 'Для стоматологий', href: '/demo/dental-house/' },
        { label: 'Для отелей', href: '/demo/hotel/' },
        // Новые ниши под средний бизнес: отдельные JSON-конфиги в
        // content/demos, один шаблон app/demo/[niche] и живой демо-лендинг.
        { label: 'Для агентств недвижимости', href: '/demo/real-estate/' },
        { label: 'Для интернет-магазинов', href: '/demo/ecommerce/' },
        { label: 'Для юридических фирм', href: '/demo/legal/' },
        // /solutions — единый хаб решений: лендинг этой колонки и точка входа
        // для отраслевых ссылок выше. Прежний отдельный оффер /system теперь
        // 301-редиректит сюда, поэтому ссылка ведёт на хаб.
        { label: 'Все решения', href: '/solutions/' },
        { label: 'Кейсы', href: '/cases' },
      ],
    },
    {
      title: 'Ресурсы',
      links: [
        { label: 'Блог', href: '/blog' },
        { label: 'Демо-сайты', href: '/demo/' },
        // Отдельной /faq нет и дубль контента не нужен: FAQ живёт блоком на
        // лендинге агентов, где к нему уже ведут якоря шапки.
        { label: 'FAQ', href: '/agents#faq' },
      ],
    },
    {
      title: 'Компания',
      links: [
        { label: 'Обо мне', href: '/about' },
        // Все обращения по проектам идут в официальный Telegram, а не через
        // внутреннюю страницу контактов: она остаётся в шапке и меню.
        { label: 'Контакты', href: TELEGRAM, external: true },
        { label: 'Политика конфиденциальности', href: '/privacy' },
        { label: 'Пользовательское соглашение', href: '/terms' },
        // Партнёрская программа — рабочий канал привлечения, поэтому строка
        // остаётся в подвале даже при сокращении колонок (на неё же ссылается
        // tests/affiliate.test.mts).
        { label: 'Партнёрам', href: '/partners' },
      ],
    },
  ],
  en: [
    {
      title: 'Product',
      links: [
        { label: 'Agent OS', href: '/en/agent-os' },
        // /en/enterprise is the EN twin of the high-ticket campaign. It sits
        // right under the flagship to mirror the header menu order.
        { label: 'Enterprise', href: '/en/enterprise' },
        { label: 'AI concierge', href: '/en/concierge' },
        { label: 'Voice AI', href: '/en/voice' },
        { label: 'AI agents', href: '/en/agents' },
        { label: 'Agentic AI', href: '/en/agentic' },
        { label: 'Pricing', href: '/en/pricing' },
      ],
    },
    {
      // Английских /solutions/* нет, а русские демо-сайты ломают обещание
      // языка. Ведём на английские отраслевые разборы — это тот же вход по
      // запросу «AI receptionist for dental clinic / hotel».
      title: 'Solutions',
      links: [
        { label: 'For dental clinics', href: '/en/blog/missed-calls-dental-clinic-ai-receptionist/' },
        { label: 'For hotels', href: '/en/blog/direct-bookings-vs-booking-com-hotel-commission-ai/' },
        // Английских демо для новых ниш пока нет: ярлыки переведены, но сами
        // страницы русские. Когда появятся /en/demo/*, меняются только href.
        { label: 'For real estate agencies', href: '/demo/real-estate/' },
        { label: 'For online stores', href: '/demo/ecommerce/' },
        { label: 'For law firms', href: '/demo/legal/' },
        // The unified solutions hub now lives at /en/solutions; the old
        // /en/system landing 301s there, so the link stays on the EN twin and
        // keeps the language promise.
        { label: 'All solutions', href: '/en/solutions/' },
        { label: 'Cases', href: '/en/cases' },
      ],
    },
    {
      title: 'Resources',
      links: [
        { label: 'Blog', href: '/en/blog' },
        // Витрина демо общая для RU/EN: отдельной английской нет.
        { label: 'Demo sites', href: '/demo/' },
        { label: 'FAQ', href: '/en/agents#faq' },
      ],
    },
    {
      title: 'Company',
      links: [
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
                    {/* tracking-normal и leading-5 обязательны: глобальное
                        правило `h1,h2` в app/globals.css задаёт
                        letter-spacing:-2.5px и line-height:1.03 для крупных
                        заголовков, и на 13px колонок буквы «слипались».
                        Правим только заголовки подвала, не глобальную
                        типографику. */}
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
