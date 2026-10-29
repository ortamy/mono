import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import Logo from '@/components/logo';
import FooterNewsletter from '@/components/footer-newsletter';
import { EMAIL, TELEGRAM } from '@/lib/header-nav';
import type { Lang } from '@/lib/locale';

interface FooterLink {
  label: string;
  href: string;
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
 * «Компания и право» — кто мы и обязательные документы. Так посетитель находит
 * нужное за один взгляд, а не сканирует плоский список из двенадцати пунктов.
 *
 * Английская версия собирается из своих колонок, а не переводом меню на месте:
 * в EN-подвале не может быть ссылки на русскую страницу (/demo/*, /stack,
 * /terms), иначе клиент с запада попадает в текст, которого не понимает.
 */
const COLUMNS: Record<'ru' | 'en', FooterColumn[]> = {
  ru: [
    {
      title: 'Продукт',
      links: [
        // «Консьерж» ведёт на отдельный сайт продукта (/concierge), а не на
        // главную студии: бренд mono. и продукт AI Concierge Widget разделены,
        // и подвал это показывает так же, как шапка.
        { label: 'Консьерж', href: '/concierge' },
        { label: 'Агенты', href: '/agents' },
        { label: 'Голосовой AI', href: '/voice' },
        { label: 'Цены', href: '/pricing' },
      ],
    },
    {
      title: 'Решения',
      links: [
        { label: 'Для бизнеса', href: '/demo/dentist/' },
        { label: 'Для отелей', href: '/demo/hotel/' },
        { label: 'Для ресторанов', href: '/demo/restaurant/' },
        { label: 'Для салонов', href: '/demo/beauty/' },
      ],
    },
    {
      title: 'Ресурсы',
      links: [
        { label: 'Блог', href: '/blog' },
        // «AI Development» — новое имя направления /web (бывшее «Web»).
        { label: 'AI Development', href: '/web' },
        { label: 'Аудит', href: '/audit' },
        // Коммерческие точки, которые раньше жили только в шапке/на /concierge.
        { label: 'Кейсы', href: '/agents#work' },
        { label: 'Демо', href: '/demo/' },
      ],
    },
    {
      title: 'Компания и право',
      links: [
        { label: 'Обо мне', href: '/about' },
        // «Портфолио» переименовано в «Дизайн»: адрес /design не меняется.
        { label: 'Дизайн', href: '/design' },
        { label: 'Партнёрам', href: '/partners' },
        { label: 'Политика конфиденциальности', href: '/privacy' },
        { label: 'Условия использования', href: '/terms' },
        { label: 'Telegram @mono_supporty', href: TELEGRAM, external: true },
      ],
    },
  ],
  en: [
    {
      title: 'Product',
      links: [
        { label: 'Concierge', href: '/en/concierge' },
        { label: 'AI agents', href: '/en/agents' },
        { label: 'Voice AI', href: '/en/voice' },
        { label: 'Pricing', href: '/en/pricing' },
      ],
    },
    {
      // Бывшая колонка «Services»: E-commerce и Brand удалены из навигации,
      // поэтому колонка собрана из направлений, которые остались в меню.
      title: 'Work',
      links: [
        { label: 'AI Development', href: '/en/web' },
        { label: 'Cases', href: '/en/agents#work' },
      ],
    },
    {
      title: 'Resources',
      links: [
        { label: 'Blog', href: '/en/blog' },
        { label: 'Contact', href: '/en/contact' },
        // Демо-хаб общий для RU/EN: отдельной английской витрины демо нет.
        { label: 'Demo', href: '/demo/' },
      ],
    },
    {
      title: 'Company & legal',
      links: [
        { label: 'About', href: '/en/about' },
        { label: 'Privacy policy', href: '/en/privacy' },
        { label: 'Telegram @mono_supporty', href: TELEGRAM, external: true },
      ],
    },
  ],
};

/** Подписи подвала, зависящие от языка. */
const COPY: Record<'ru' | 'en', {
  logoAria: string;
  tagline: string;
  lettersTitle: string;
  lettersText: string;
  rights: string;
  currencyNote: string;
}> = {
  ru: {
    logoAria: 'mono. — на главную',
    tagline:
      'Студия AI-разработки: проектируем и внедряем AI-агентов, автоматизируем бизнес-процессы, создаём сайты, которые считаются в метриках.',
    lettersTitle: 'Письма mono.',
    lettersText: 'Разборы интерфейсов и внедрений AI — раз в месяц.',
    rights: 'Все права защищены.',
    currencyNote: 'Цены в USD. Ориентир в GEL — по курсу 1 USD ≈ 3 GEL.',
  },
  en: {
    logoAria: 'mono. — home',
    tagline:
      'AI engineering studio: we design and ship AI agents, automate business processes and build websites that are measured, not guessed.',
    lettersTitle: 'Letters from mono.',
    lettersText: 'Interface teardowns and AI implementation notes — once a month.',
    rights: 'All rights reserved.',
    currencyNote: 'Prices in USD. GEL equivalents are indicative at 1 USD ≈ 3 GEL.',
  },
};

interface SiteFooterProps {
  /**
   * Язык подвала. Русские страницы не передают проп и получают 'ru'; английские
   * — lang="en", иначе подвал уводил бы клиента на русские разделы.
   */
  lang?: Lang;
}

/**
 * Единый подвал сайта: бренд с подпиской + четыре колонки ссылок.
 *
 * Сетка: одна колонка на телефоне, две на планшете (бренд занимает обе),
 * пять на десктопе. Названия колонок намеренно мелкие и приглушённые — это
 * ориентиры, а не заголовки, поэтому вес отдан самим ссылкам.
 *
 * Цвета берутся только из agentos-токенов, поэтому подвал одинаково работает
 * в светлой и тёмной теме и не спорит с фоном страницы.
 */
export default function SiteFooter({ lang = 'ru' }: SiteFooterProps) {
  const locale: 'ru' | 'en' = lang === 'en' ? 'en' : 'ru';
  const copy = COPY[locale];
  const columns = COLUMNS[locale];
  // Логотип ведёт на главную того же языка: с /en/* клиент не должен попадать
  // на русскую главную — это выглядело бы как потеря языка при переходе.
  const homeHref = locale === 'en' ? '/en/' : '/';

  return (
    <footer className="relative w-full overflow-hidden border-t border-agentos-line bg-agentos-bg text-agentos-ink">
      {/* Мягкое свечение сверху связывает подвал с контентом и убирает
          ощущение плоской серой полосы. В тёмной теме работает так же. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,var(--agentos-soft),transparent_65%)]"
      />

      <div className="relative mx-auto w-full max-w-[1100px] px-5 pb-8 pt-14 sm:px-8 sm:pb-10 sm:pt-16">
        <div className="grid grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-5">
          <div className="sm:col-span-2 lg:col-span-1">
            <Link
              href={homeHref}
              aria-label={copy.logoAria}
              className="inline-flex rounded-[2px] text-[20px] font-semibold tracking-[-0.8px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
            >
              <Logo mutedClassName="text-agentos-faint" />
            </Link>

            <p className="mt-4 max-w-[280px] text-[13px] leading-[1.6] text-agentos-muted">{copy.tagline}</p>

            {/* На планшете бренд занимает всю ширину, поэтому описание и форма
                встают в две колонки — иначе правая половина строки пустует.
                На десктопе и телефоне блок снова вертикальный. */}
            <div className="mt-7 grid gap-6 sm:grid-cols-2 sm:gap-10 lg:grid-cols-1 lg:gap-0">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-muted">
                  {copy.lettersTitle}
                </p>
                <p className="mt-2 text-[12px] leading-[1.55] text-agentos-subtle">{copy.lettersText}</p>
              </div>
              <div className="w-full sm:max-w-[300px] lg:mt-4">
                <FooterNewsletter lang={locale} />
              </div>
            </div>
          </div>

          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title} className="block">
              <h2 className="text-xs font-medium uppercase tracking-wider text-agentos-muted">{column.title}</h2>
              <ul className="mt-4 flex flex-col gap-3">
                {column.links.map((link) => (
                  <li key={link.href}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                        className="group inline-flex items-start gap-1.5 rounded-[2px] text-[13px] leading-[1.5] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
                      >
                        {link.label}
                        <ArrowUpRight
                          size={11}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="mt-[3px] shrink-0 text-agentos-faint transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                        />
                      </a>
                    ) : (
                      <Link
                        href={link.href}
                        className="inline-flex rounded-[2px] text-[13px] leading-[1.5] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
                      >
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-agentos-line pt-6 text-[12px] text-agentos-subtle sm:mt-14 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} mono. {copy.rights}</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a
              href={`mailto:${EMAIL}`}
              className="rounded-[2px] transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
            >
              {EMAIL}
            </a>
            <a
              href={TELEGRAM}
              target="_blank"
              rel="noreferrer"
              className="rounded-[2px] transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
            >
              Telegram
            </a>
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-[1.5] text-agentos-faint">{copy.currencyNote}</p>
      </div>
    </footer>
  );
}
