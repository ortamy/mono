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
 * Раньше подвал повторял шапку по размеру бизнеса (малый / средний / крупный +
 * «Компания») и прятал «Отрасли» и «Ресурсы» вложенными блоками внутри колонок.
 * Из-за этого колонки были разной высоты (10 / 4 / 4 / 10 ссылок), а в двух из
 * них жил второй уровень заголовков с разделителями. Теперь подвал — своя карта
 * из четырёх равных колонок:
 *
 *  1. «Продукты» — продукты студии по офферной лестнице: SMB (консьерж,
 *     голосовой AI, AI-поиск, AI-агенты, магазин агентов), средний бизнес
 *     (Agent OS), enterprise (Enterprise OS, Custom Architecture, A.R.G.U.S.)
 *     и AI Audience, плюс кампанийный лендинг
 *     Agentic AI: `/ai-agents/clinics-hotels` ушёл из меню, поэтому подвал —
 *     его единственный общий вход. С 2026-11-05 там же стоят два входа в
 *     сегментные хабы консалтинга («ИИ-консалтинг» → /for-mid-market,
 *     «Стратегия ИИ» → /for-enterprise): шапка сменила лид-магнит на консалтинг,
 *     и подвал обязан повторять пивот, а не вести только в аудит.
 *     AI-поиск (`/ai-search`) — новый AEO-лендинг с
 *     отдельным тарифом $1,000 setup + $500/мес, а не SMB-оффер из
 *     `data/offers.ts`: подвал просто ведёт на страницу, цену печатает она.
 *     AI Audience стоит здесь один раз: раньше он повторялся в трёх колонках и
 *     читался как три разных продукта. У маркетплейса в подвале нет бейджа:
 *     подвал статусы не печатает, статус живёт в шапке.
 *  2. «Отрасли» — коммерческие лендинги отраслевых AI-сотрудников:
 *     `/for-dental`, `/for-hotels`, `/for-legal`. Демо-сайты (`/demo/*`) с
 *     2026-11-05 — песочница, а не оффер, поэтому в колонке осталась одна
 *     строка-витрина «Демо-сайты»; ниши, для которых продающей страницы ещё
 *     нет (недвижимость, магазины), живут только в витрине `/demo/`.
 *  3. «Компания» — о студии, кейсы, блог, контакт, партнёрская программа
 *     (`/partners`, `tests/affiliate.test.mts`) и цены. `/partners` с 2026-11-01
 *     стоит и в шапке (колонка «Компания»), подвал остаётся вторым входом к
 *     программе; `/pricing` по-прежнему только здесь — из меню он ушёл, поэтому
 *     подвал — его единственный общий вход.
 *  4. «Ресурсы» — только обязательные юридические документы: Privacy и Terms.
 *
 * Английская версия собирается из своих колонок, а не переводом меню на месте:
 * в EN-подвале не может быть ссылки на русскую страницу. Исключение — отраслевые
 * лендинги и демо: английских копий у них пока нет, поэтому ярлыки переведены, а
 * адреса остаются русскими (та же оговорка, что и в меню). Юридические страницы
 * ведут на полные английские копии.
 *
 * Статус систем в колонки не дублируется: он живёт в нижней панели ссылкой на
 * `/api/health` — как у Supabase и как просил заказчик.
 */
const COLUMNS: Record<'ru' | 'en', FooterColumn[]> = {
  ru: [
    {
      // Плоский список по лестнице офферов, без деления на размеры бизнеса:
      // «Малый / Средний / Крупный бизнес» остались заголовками меню, где они
      // и работают. Здесь важна одна лестница, а не копия структуры шапки.
      title: 'Продукты',
      links: [
        { label: 'AI Консьерж', href: '/concierge' },
        { label: 'Голосовой AI', href: '/voice' },
        { label: 'AI-поиск', href: '/ai-search' },
        // 2026-11-05: раздел разработки агентов стал «AI-агентами для бизнеса»
        // (/ai-agents). Подвал ведёт туда явно: меню даёт вход в колонке SMB,
        // а футер — второй сквозной путь, как у остальных продуктов.
        { label: 'AI-агенты', href: '/ai-agents' },
        { label: 'Agent OS', href: '/agent-os' },
        // Enterprise OS — крупный сегмент (мульти-агентные сети, HITL и
        // безопасность, выделенный SLA). Стоит после Agent OS, потому что
        // повторяет офферную лестницу: средний уровень → крупный. Прежняя
        // строка «Агентная система» (/mid-market/agentic-system) снята вместе с
        // пунктом меню: продукт стал Agent OS, а старый адрес отдаёт 301.
        { label: 'Enterprise OS', href: '/enterprise-os' },
        { label: 'Custom Architecture', href: '/enterprise' },
        // 2026-11-05: пивот позиционирования. Средний и крупный сегменты входят
        // в консалтинг, а не в аудит, поэтому подвал даёт второй сквозной вход
        // к сегментным хабам. Две разные подписи на два разных адреса:
        // «ИИ-консалтинг» — средний бизнес, «Стратегия ИИ» — крупный. Обе не
        // длиннее двух слов, как и остальные ссылки.
        { label: 'ИИ-консалтинг', href: '/for-mid-market' },
        { label: 'Стратегия ИИ', href: '/for-enterprise' },
        { label: 'AI Audience', href: '/ai-audience' },
        { label: 'Магазин агентов', href: '/marketplace' },
        { label: 'Agentic AI', href: '/ai-agents/clinics-hotels' },
      ],
    },
    {
      // Коммерческие лендинги отраслей. Демо больше не выдаётся за оффер:
      // строки «Для стоматологий» и т.п. ведут на /for-*, а витрина /demo —
      // отдельной последней строкой.
      title: 'Отрасли',
      links: [
        { label: 'Для стоматологий', href: '/for-dental' },
        { label: 'Для отелей', href: '/for-hotels' },
        { label: 'Для юридических фирм', href: '/for-legal' },
        { label: 'Демо-сайты', href: '/demo/' },
      ],
    },
    {
      // «Партнёрам» держит tests/affiliate.test.mts, «Кейсы» —
      // tests/site-header.test.mts. Контакт ведёт в официальный Telegram, а не
      // на внутреннюю страницу: она остаётся в шапке и меню.
      title: 'Компания',
      links: [
        { label: 'Обо мне', href: '/about' },
        { label: 'Кейсы', href: '/cases' },
        { label: 'Блог', href: '/blog' },
        { label: 'Контакты', href: TELEGRAM, external: true },
        { label: 'Партнёрам', href: '/partners' },
        { label: 'Цены', href: '/pricing' },
      ],
    },
    {
      // Только юридические документы: цены живут в «Компании», Agentic AI — в
      // «Продуктах».
      title: 'Ресурсы',
      links: [
        { label: 'Политика конфиденциальности', href: '/privacy' },
        { label: 'Пользовательское соглашение', href: '/terms' },
      ],
    },
  ],
  en: [
    {
      // Products: the same products as RU, ordered down the offer ladder, plus
      // the Agentic AI campaign landing. AI Audience appears once for the same
      // reason: one product, one entry.
      title: 'Products',
      links: [
        { label: 'AI concierge', href: '/en/concierge' },
        { label: 'Voice AI', href: '/en/voice' },
        { label: 'AI Search', href: '/en/ai-search' },
        { label: 'AI agents', href: '/en/ai-agents' },
        { label: 'Agent OS', href: '/en/agent-os' },
        // Enterprise OS — the large segment (multi-agent networks, HITL &
        // security, dedicated SLA). Mirrors the RU order and the offer ladder.
        // The retired "Agentic System" row is gone: that product is Agent OS
        // now, and the old URL 301s to /agent-os.
        { label: 'Enterprise OS', href: '/en/enterprise-os' },
        { label: 'Custom Architecture', href: '/en/enterprise' },
        // Pivot 2026-11-05: mid-market and enterprise enter through consulting,
        // not audit, so the footer keeps a second path to both segment hubs.
        // Two labels for two different URLs, each within the two-word limit.
        { label: 'AI Consulting', href: '/en/for-mid-market' },
        { label: 'AI Strategy', href: '/en/for-enterprise' },
        { label: 'AI Audience', href: '/en/ai-audience' },
        { label: 'Agent store', href: '/en/marketplace' },
        { label: 'Agentic AI', href: '/en/ai-agents/clinics-hotels' },
      ],
    },
    {
      // Industries: EN labels, RU destinations. English copies of the industry
      // landings do not exist yet, so translated labels lead to the Russian
      // commercial pages — same narrow exception as the demo links used to be.
      // The demo hub stays last: it is the sandbox, not the offer.
      title: 'Industries',
      links: [
        { label: 'For dental clinics', href: '/for-dental' },
        { label: 'For hotels', href: '/for-hotels' },
        { label: 'For law firms', href: '/for-legal' },
        { label: 'Demo sites', href: '/demo/' },
      ],
    },
    {
      // Company. Mirrors the RU column order: the partner programme, then
      // pricing. /en/partners is a real page now that the programme moved to
      // three high-ticket tiers; the RU twin is /partners, and both are declared
      // as a language pair in app/sitemap.ts.
      title: 'Company',
      links: [
        { label: 'About', href: '/en/about' },
        { label: 'Cases', href: '/en/cases' },
        { label: 'Blog', href: '/en/blog' },
        { label: 'Contact', href: TELEGRAM, external: true },
        { label: 'Partner program', href: '/en/partners' },
        { label: 'Pricing', href: '/en/pricing' },
      ],
    },
    {
      // Resources: only the legal documents. Pricing moved to Company and the
      // Agentic AI landing moved to Products.
      title: 'Resources',
      links: [
        { label: 'Privacy policy', href: '/en/privacy' },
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
  'inline-flex rounded-[2px] py-1 text-[13px] leading-[1.5] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg';

const RING_CLASS =
  'rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

/**
 * Единый подвал сайта: бренд с подпиской + четыре плоские колонки + нижняя панель.
 *
 * Верхняя строка — бренд и подписка во всю ширину; ниже — четыре равные колонки.
 * Раньше бренд занимал 4 из 12 колонок, и навигация ютилась в 8/12: при
 * 1024–1100 px на колонку оставалось ~134 px, длинные юридические подписи
 * переносились. Теперь навигация получает всю ширину контейнера (~245 px на
 * колонку) и дышит.
 *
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
                      (10 px подпись подгруппы) в подвале больше нет. */}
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
