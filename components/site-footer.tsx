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
  /**
   * Заголовок подгруппы внутри колонки: печатается перед этой ссылкой и
   * открывает новый блок списка. Так «Отрасли» и «Ресурсы» остаются в подвале,
   * не требуя пятой и шестой колонки в сетке 4× — та же механика, что у меню
   * (components/site-menu.tsx → linkBlocks).
   */
  subgroup?: string;
}

interface FooterColumn {
  title: string;
  links: FooterLink[];
}

/**
 * Четыре навигационные колонки подвала.
 *
 * Колонки повторяют структуру меню (lib/header-nav.ts) — размер бизнеса плюс
 * «Компания», а не прежняя смесь «Решения + Продукты»:
 *
 *  1. «Малый бизнес» — продукты SMB и подгруппа «Отрасли» с нишевыми демо:
 *     пять вертикалей остаются в подвале, потому что это вход для поисковых
 *     запросов «AI-консьерж для стоматологии / отеля», а отдельной пятой
 *     колонкой они сжали бы остальные до обрезки подписей.
 *  2. «Средний бизнес» — три заглушки «В разработке» (lib/dev-pages.ts):
 *     страницы существуют и ведут в /contact, а не в 404. AI Audience стоит
 *     здесь же: страница живая, платный тариф считается по запросу.
 *  3. «Крупный бизнес» — Agent OS, Custom Architecture (/enterprise),
 *     A.R.G.U.S. (/enterprise/argus) и AI Audience.
 *  4. «Компания» — ресурсы и обязательные документы в одной колонке плюс
 *     подгруппа «Ресурсы»: /pricing, /agentic и юридические страницы из меню
 *     ушли, но из подвала не пропадают — здесь их единственный общий вход.
 *
 * Английская версия собирается из своих колонок, а не переводом меню на месте:
 * в EN-подвале не может быть ссылки на русскую страницу, иначе клиент с запада
 * попадает в текст, которого не понимает. Поэтому «Industries» для EN ведут на
 * английские разборы по нишам, а демо для трёх ниш пока русские — та же
 * осознанная оговорка, что и в меню (ярлыки переведены, локализация отдельно).
 *
 * Статус систем в колонку «Компания» не дублируется: он живёт в нижней панели
 * ссылкой на /api/health — как у Supabase и как просил заказчик.
 */
const COLUMNS: Record<'ru' | 'en', FooterColumn[]> = {
  ru: [
    {
      // «Малый бизнес» — продукты SMB плюс подгруппа «Отрасли». Ниши остаются
      // здесь, а не отдельной колонкой: пять вертикалей — это вход для SMB, а
      // пятая колонка на 1024–1100px сжала бы остальные до обрезки подписей.
      // Ссылки на демо живые (сами демо показывают продукт), индексируемых
      // посадочных /solutions/* пока нет — когда появятся, меняется только href.
      title: 'Малый бизнес',
      links: [
        // «AI Консьерж» ведёт на отдельный сайт продукта (/concierge), а не на
        // главную студии: бренд mono. и продукт AI Concierge разделены.
        { label: 'AI Консьерж', href: '/concierge' },
        { label: 'Голосовой AI', href: '/voice' },
        { label: 'Agents', href: '/agents' },
        // AI Audience — новый продукт: бесплатный тариф для SMB. Платные
        // планы стоят в колонках среднего и крупного бизнеса ниже.
        { label: 'AI Audience', href: '/ai-audience' },
        // Подгруппа «Отрасли»: тот же вход для поисковых запросов «AI-консьерж
        // для стоматологии / отеля», что и раньше, но внутри колонки SMB.
        { subgroup: 'Отрасли', label: 'Для стоматологий', href: '/demo/dental-house/' },
        { label: 'Для отелей', href: '/demo/hotel/' },
        // Новые ниши под средний бизнес: отдельные JSON-конфиги в
        // content/demos, один шаблон app/demo/[niche] и живой демо-лендинг.
        { label: 'Для агентств недвижимости', href: '/demo/real-estate/' },
        { label: 'Для интернет-магазинов', href: '/demo/ecommerce/' },
        { label: 'Для юридических фирм', href: '/demo/legal/' },
        // Витрина демо открывает все ниши сразу и остаётся в этой же группе.
        { label: 'Демо-сайты', href: '/demo/' },
      ],
    },
    {
      // «Средний бизнес» — три заглушки «В разработке» (lib/dev-pages.ts):
      // страницы существуют и уводят лид в /contact, поэтому ссылка в подвале
      // не бьётся в 404, даже пока лендингов нет.
      title: 'Средний бизнес',
      links: [
        { label: 'Агентная система', href: '/mid-market/agentic-system' },
        { label: 'Customer AI Team', href: '/mid-market/customer-ai-team' },
        { label: 'Growth AI Team', href: '/mid-market/growth-ai-team' },
        { label: 'AI Audience', href: '/ai-audience' },
      ],
    },
    {
      // «Крупный бизнес» — Agent OS (флагман), Custom Architecture
      // (high-ticket лендинг /enterprise), A.R.G.U.S. (/enterprise/argus)
      // и AI Audience с Enterprise-планом.
      title: 'Крупный бизнес',
      links: [
        { label: 'Agent OS', href: '/agent-os' },
        { label: 'Custom Architecture', href: '/enterprise' },
        { label: 'A.R.G.U.S.', href: '/enterprise/argus' },
        { label: 'AI Audience', href: '/ai-audience' },
      ],
    },
    {
      // «Компания» — ресурсы и обязательные документы. Сюда же переехали
      // ссылки, которым не хватило места в четырёх колонках меню: цены,
      // Agentic AI и юридические страницы. Подгруппа «Ресурсы» печатает их
      // отдельным блоком, чтобы длинные юридические подписи не спорили с
      // названиями разделов. Колонка же сторожит «Партнёрам»
      // (tests/affiliate.test.mts) и «Кейсы» (tests/site-header.test.mts).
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
        // Подгруппа «Ресурсы»: единственный общий вход к ценам и кампанийному
        // лендингу Agentic AI — из меню они ушли вместе с колонкой «Продукты».
        { subgroup: 'Ресурсы', label: 'Цены', href: '/pricing' },
        { label: 'Agentic AI', href: '/agentic' },
        { label: 'Политика конфиденциальности', href: '/privacy' },
        { label: 'Пользовательское соглашение', href: '/terms' },
      ],
    },
  ],
  en: [
    {
      // Small business — the first size column, mirroring the menu. Industries
      // stay a subgroup: the niche demos are the SMB entry. The demos for real
      // estate, stores and law firms are Russian only — the same deliberate
      // exception the header menu makes (labels translated, localisation
      // pending). When /en/demo/* appears, only the hrefs change.
      title: 'Small business',
      links: [
        { label: 'AI concierge', href: '/en/concierge' },
        { label: 'Voice AI', href: '/en/voice' },
        { label: 'AI agents', href: '/en/agents' },
        // AI Audience is free for SMB; the paid plans sit in the two columns
        // below. Keeping the same label in all three columns makes the product
        // read as one offer, not three different products.
        { label: 'AI Audience', href: '/en/ai-audience' },
        { subgroup: 'Industries', label: 'For dental clinics', href: '/en/blog/missed-calls-dental-clinic-ai-receptionist/' },
        { label: 'For hotels', href: '/en/blog/direct-bookings-vs-booking-com-hotel-commission-ai/' },
        { label: 'For real estate agencies', href: '/demo/real-estate/' },
        { label: 'For online stores', href: '/demo/ecommerce/' },
        { label: 'For law firms', href: '/demo/legal/' },
        // Витрина демо общая для RU/EN: отдельной английской нет.
        { label: 'Demo sites', href: '/demo/' },
      ],
    },
    {
      // Mid-market — in-development placeholders (lib/dev-pages.ts): the pages
      // exist and send the lead to /en/contact instead of a 404.
      title: 'Mid-market',
      links: [
        { label: 'Agentic System', href: '/en/mid-market/agentic-system' },
        { label: 'Customer AI Team', href: '/en/mid-market/customer-ai-team' },
        { label: 'Growth AI Team', href: '/en/mid-market/growth-ai-team' },
        { label: 'AI Audience', href: '/en/ai-audience' },
      ],
    },
    {
      // Enterprise — the flagship Agent OS, Custom Architecture, A.R.G.U.S.
      // and AI Audience with its Enterprise plan.
      title: 'Enterprise',
      links: [
        { label: 'Agent OS', href: '/en/agent-os' },
        { label: 'Custom Architecture', href: '/en/enterprise' },
        { label: 'A.R.G.U.S.', href: '/en/enterprise/argus' },
        { label: 'AI Audience', href: '/en/ai-audience' },
      ],
    },
    {
      // Company + Resources in one column: a separate Resources column would be
      // the fifth one, and five columns squeeze to ~99px on 1024–1100px and
      // break the long legal labels. The subgroup carries the links the four
      // menu columns no longer hold (pricing, Agentic AI).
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
        { subgroup: 'Resources', label: 'Pricing', href: '/en/pricing' },
        { label: 'Agentic AI', href: '/en/agentic' },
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

/**
 * Делит пункты колонки на блоки по `subgroup`.
 *
 * Копия механики меню (components/site-menu.tsx): подгруппа начинает новый блок
 * с заголовком, ссылки без `subgroup` идут одним блоком без заголовка. Без этого
 * «Отрасли» и «Ресурсы» пришлось бы выносить в отдельные колонки, а сетка
 * подвала 4× на 1024–1100px уже сжата до ~99px.
 */
function linkBlocks(links: FooterLink[]): Array<{ title?: string; links: FooterLink[] }> {
  const blocks: Array<{ title?: string; links: FooterLink[] }> = [];
  for (const link of links) {
    const last = blocks[blocks.length - 1];
    if (last && last.title === link.subgroup) last.links.push(link);
    else blocks.push({ title: link.subgroup, links: [link] });
  }
  return blocks;
}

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
                  <div className="mt-3 hidden flex-col gap-3 pb-1 group-open:flex sm:mt-4 lg:flex lg:pb-0">
                    {linkBlocks(column.links).map((block, index) => (
                      <div
                        key={block.title ?? `block-${index}`}
                        className={cn(index > 0 && 'border-t border-agentos-line pt-3')}
                      >
                        {block.title ? (
                          <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">
                            {block.title}
                          </p>
                        ) : null}
                        <ul className={cn('flex flex-col gap-2.5', block.title ? 'mt-2' : 'mt-0')}>
                          {block.links.map((link) => (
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
                    ))}
                  </div>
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
