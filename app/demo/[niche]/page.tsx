import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { Calendar, CheckCircle, Map as MapIcon, Phone, Shield } from 'lucide-react';
import { loadJSON } from '@/lib/content';
import { buildMetadata } from '@/lib/meta';
import type { DemoCard, DemoConfig } from '@/lib/data-types';
import DemoBusinessName from '@/components/demo/demo-business-name';
import DemoBookingForm from '@/components/demo/demo-booking-form';
import DemoUpsellBanner from '@/components/demo/demo-upsell-banner';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import { demoUpsellHref } from '@/lib/demo-upsell';

export const dynamic = 'force-static';
/** Ниши фиксированы: неизвестный slug — 404, а не 500 на чтении JSON. */
export const dynamicParams = false;

/**
 * Демо-нишевые лендинги живут на одном шаблоне: JSON → hero, сетка услуг,
 * преимущества и форма заявки. Новые ниши (real-estate, ecommerce, legal)
 * добавляются файлом в content/demos и строкой в generateStaticParams.
 *
 * Стоматология и живые демо (hotel, restaurant, auto, beauty, winery) остаются
 * на отдельных страницах app/demo/*: у них свой дизайн и подключённый виджет.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ niche: string }>;
}): Promise<Metadata> {
  const { niche } = await params;
  let demo: DemoConfig | null = null;
  try {
    demo = loadJSON<DemoConfig>(`demos/${niche}.json`);
  } catch {
    demo = null;
  }
  const name = demo?.name || demo?.brand || 'Демо-сайт';

  return buildMetadata({
    title: `${name} — демо-сайт с AI-консьержем`,
    description:
      demo?.description ||
      demo?.subtitle ||
      'Демо-сайт с AI-консьержем: отвечает на вопросы, собирает заявки в Telegram и работает круглосуточно.',
    path: `/demo/${niche}`,
  });
}

/** Преимущества по умолчанию: у старых ниш своего списка в JSON нет. */
const ADVANTAGES = [
  { id: 'wifi', label: 'Бесплатный Wi-Fi', icon: CheckCircle },
  { id: 'center', label: 'В центре Тбилиси', icon: MapIcon },
  { id: 'breakfast', label: 'Завтрак включен', icon: Shield },
  { id: 'view', label: 'Красивый вид', icon: Calendar },
];

/**
 * Шаблонные ниши без собственной страницы. Список явный, потому что
 * dynamicParams=false: новый JSON без строки здесь отдаст 404.
 *
 * Живые демо с отдельными страницами (hotel, restaurant, auto, beauty,
 * winery, dental-house) сюда не входят — у каждого свой дизайн и виджет.
 */
export function generateStaticParams() {
  return [
    { niche: 'guesthouse' },
    { niche: 'autoservice' },
    { niche: 'real-estate' },
    { niche: 'ecommerce' },
    { niche: 'legal' },
  ];
}

/**
 * Палитра ниши поверх токенов студии.
 *
 * JSON задаёт фон и акцент демо-сайта, а Tailwind-классы страницы построены на
 * CSS-переменных `--mono-*`. Поэтому переопределяем переменные на контейнере:
 * так светлая тема ниши не зависит от тёмной темы mono. и остаётся читаемой.
 * Без темы (guesthouse, autoservice) страница выглядит как раньше.
 */
function themeStyle(demo: DemoConfig): CSSProperties | undefined {
  if (!demo.theme) return undefined;
  const { primaryColor, bgColor, textColor = '#0f172a' } = demo.theme;

  return {
    '--mono-bg': bgColor,
    '--mono-surface': '#ffffff',
    '--mono-card': '#ffffff',
    '--mono-soft': '#f1f5f9',
    '--mono-line': '#e2e8f0',
    '--mono-ink': textColor,
    '--mono-muted': '#475569',
    '--mono-subtle': '#475569',
    '--mono-faint': '#64748b',
    '--mono-graphite': '#1e293b',
    '--mono-accent-bg': primaryColor,
    '--mono-accent-ink': '#ffffff',
    '--mono-accent-hover': primaryColor,
    backgroundColor: bgColor,
    color: textColor,
  } as CSSProperties;
}

export default async function DemoNichePage({ params }: { params: Promise<{ niche: string }> }) {
  const resolvedParams = await params;

  const niche = resolvedParams?.niche || 'guesthouse';
  const demo = loadJSON<DemoConfig>(`demos/${niche}.json`);

  // Вывеска бизнеса: ?name=TestHotel подставляет клиентский компонент ниже —
  // force-static не отдаёт searchParams на сервере (см. demo-business-name.tsx).
  const businessName = demo.brand || demo.name || 'Demo Hotel';

  // Плашка внизу ведёт на коммерческий лендинг отрасли (или на /ai-agents,
  // если отдельной продающей страницы у ниши ещё нет). См. lib/demo-upsell.ts.
  const upsellHref = demoUpsellHref(niche);

  // Сервисные ниши (недвижимость, магазин, юристы) описывают услуги списком,
  // а не карточками с фото: у них нет «номера» или «блюда» для заглушки.
  const services = demo.services ?? [];
  const primaryColor = demo.theme?.primaryColor;
  const primaryFill = primaryColor
    ? ({ backgroundColor: primaryColor, color: '#ffffff' } as CSSProperties)
    : undefined;
  const primaryText = primaryColor ? ({ color: primaryColor } as CSSProperties) : undefined;

  /**
   * Карточки: новые конфиги отдают `cards` (номер, блюдо, бокал вина), старые —
   * пакеты `package_*`. Второй вариант оставлен, чтобы guesthouse и
   * autoservice не меняли вид.
   */
  const cards: DemoCard[] = demo.cards?.length
    ? demo.cards
    : [
        { title: demo.package_basic_title ?? '', desc: demo.package_basic_desc ?? '', price: demo.package_basic ?? '' },
        { title: demo.package_pro_title ?? '', desc: demo.package_pro_desc ?? '', price: demo.package_pro ?? '' },
        { title: demo.package_premium_title ?? '', desc: demo.package_premium_desc ?? '', price: demo.package_premium ?? '' },
      ];

  // Группы сохраняют порядок из JSON: «Кухня» идёт до «Винной карты».
  const cardGroups = new Map<string, DemoCard[]>();
  for (const card of cards) {
    const group = card.group?.trim() || '';
    const list = cardGroups.get(group);
    if (list) list.push(card);
    else cardGroups.set(group, [card]);
  }

  const advantages = demo.advantages?.length
    ? demo.advantages.map((label) => ({ label, icon: CheckCircle }))
    : ADVANTAGES.map(({ label, icon }) => ({ label, icon }));

  const nav = {
    cards: demo.nav?.cards || (services.length ? 'Услуги' : 'Номера'),
    advantages: demo.nav?.advantages || 'Преимущества',
    booking: demo.nav?.booking || 'Контакты',
  };

  const cardCta = demo.card_cta || (services.length ? 'Оставить заявку' : 'Забронировать');
  const cardPlaceholder = demo.card_placeholder || 'Фото номера';
  const bookingDatePlaceholder = demo.booking_date_placeholder || 'Даты заезда и выезда';
  const bookingTitle =
    demo.booking_title || (services.length ? 'Оставить заявку' : 'Забронировать номер');

  return (
    <>
      <main id="main-content" className="min-h-screen bg-agentos-bg text-agentos-ink" style={themeStyle(demo)}>
        <SiteHeader />

        <section className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
          <div className="mb-12 flex flex-col items-start justify-between gap-4 border-b border-agentos-line pb-6 sm:flex-row sm:items-center">
            <div>
              <DemoBusinessName
                fallback={businessName}
                className="text-2xl font-bold tracking-[-0.5px] sm:text-3xl"
              />
              {demo.description || demo.eyebrow ? (
                <p className="mt-1 text-sm text-agentos-muted">{demo.description || demo.eyebrow}</p>
              ) : null}
              <nav className="mt-4 flex gap-6 text-sm text-agentos-muted">
                <Link href="#cards" className="transition-colors hover:text-agentos-ink">
                  {nav.cards}
                </Link>
                <Link href="#advantages" className="transition-colors hover:text-agentos-ink">
                  {nav.advantages}
                </Link>
                <Link href="#booking" className="transition-colors hover:text-agentos-ink">
                  {nav.booking}
                </Link>
              </nav>
            </div>
            <Link
              href="#booking"
              className="inline-flex items-center justify-center rounded-full bg-agentos-ink px-6 py-2 text-sm font-medium text-agentos-bg transition-opacity hover:opacity-90"
              style={primaryFill}
            >
              {demo.header_cta || 'Забронировать'}
            </Link>
          </div>

          <section className="mb-16">
            {demo.eyebrow ? (
              <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-agentos-muted">
                {demo.eyebrow}
              </p>
            ) : null}
            <h1 className="mb-4 text-4xl font-bold leading-[1.1] tracking-[-1px] text-agentos-ink sm:text-5xl">
              {demo.heading || 'Добро пожаловать'}
            </h1>
            <p className="max-w-2xl text-lg leading-[1.5] text-agentos-muted">
              {demo.subtitle || demo.description || 'Комфорт и уют в центре города.'}
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="#booking"
                className="inline-flex h-12 items-center justify-center rounded-full px-7 text-[15px] font-medium transition-opacity hover:opacity-90"
                style={primaryFill}
              >
                {demo.header_cta || 'Оставить заявку'}
              </Link>
              {demo.phone ? (
                <a
                  href={`tel:${demo.phone.replace(/\s/g, '')}`}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-agentos-line px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  <Phone size={15} strokeWidth={1.8} aria-hidden="true" />
                  {demo.phone}
                </a>
              ) : null}
            </div>

            <ul className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-agentos-muted">
              {advantages.slice(0, 3).map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.label} className="inline-flex items-center gap-1.5">
                    <Icon size={13} strokeWidth={2.4} style={primaryText} aria-hidden="true" />
                    {item.label}
                  </li>
                );
              })}
            </ul>
          </section>

          {services.length ? (
            <section id="cards" className="mb-16">
              <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <h2 className="text-2xl font-medium tracking-[-0.5px] text-agentos-ink">
                  {demo.cards_title || 'Услуги и цены'}
                </h2>
                <p className="max-w-md text-sm leading-[1.6] text-agentos-muted">
                  Стоимость и сроки фиксируем до начала работы — без доплат в процессе.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                {services.map((service) => (
                  <article
                    key={service.name}
                    className="flex flex-col rounded-xl border border-agentos-line bg-agentos-card p-6"
                  >
                    <h3 className="text-lg font-semibold text-agentos-ink">{service.name}</h3>
                    {service.description ? (
                      <p className="mt-2 flex-grow text-sm leading-[1.6] text-agentos-muted">
                        {service.description}
                      </p>
                    ) : null}
                    <div className="mt-5 flex items-baseline justify-between border-t border-agentos-line pt-4">
                      <span className="text-[15px] font-semibold" style={primaryText}>
                        {service.price}
                      </span>
                      {service.duration ? (
                        <span className="text-[12px] text-agentos-muted">{service.duration}</span>
                      ) : null}
                    </div>
                    <Link
                      href="#booking"
                      className="mt-4 inline-flex items-center justify-center rounded-full border border-agentos-line px-4 py-2 text-sm font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                    >
                      {cardCta}
                    </Link>
                  </article>
                ))}
              </div>
            </section>
          ) : (
            <section id="cards" className="mb-16">
              <h2 className="mb-6 text-2xl font-medium tracking-[-0.5px] text-agentos-ink">
                {demo.cards_title || 'Наши номера'}
              </h2>
              <div className="space-y-10">
                {Array.from(cardGroups).map(([group, groupCards]) => (
                  <div key={group || 'all'}>
                    {group ? (
                      <h3 className="mb-4 text-lg font-medium tracking-[-0.3px] text-agentos-ink">
                        {group}
                      </h3>
                    ) : null}
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                      {groupCards.map((card, idx) => (
                        <div
                          key={`${group}-${idx}`}
                          className="flex flex-col rounded-xl border border-agentos-line bg-agentos-card p-5 transition-colors hover:border-agentos-ink"
                        >
                          <div className="mb-4 flex h-48 w-full items-center justify-center rounded-lg bg-agentos-soft">
                            <span className="text-sm text-agentos-faint">{cardPlaceholder}</span>
                          </div>
                          <h4 className="mb-1 text-lg font-semibold">{card.title || 'Название'}</h4>
                          {card.meta ? (
                            <p className="mb-2 text-[12px] uppercase tracking-[0.08em] text-agentos-muted">
                              {card.meta}
                            </p>
                          ) : null}
                          <p className="mb-4 flex-grow text-sm text-agentos-muted">
                            {card.desc || 'Описание'}
                          </p>
                          <p className="mb-4 font-medium text-agentos-ink">
                            {card.price || 'Цена по запросу'}
                          </p>
                          <Link
                            href="#booking"
                            className="inline-flex items-center justify-center rounded-full bg-agentos-ink px-4 py-2 text-sm font-medium text-agentos-bg transition-colors hover:bg-agentos-graphite"
                            style={primaryFill}
                          >
                            {cardCta}
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section id="advantages" className="mb-16">
            <h2 className="mb-6 text-2xl font-medium tracking-[-0.5px] text-agentos-ink">
              {demo.advantages_title || 'Почему мы'}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {advantages.map((adv) => {
                const Icon = adv.icon;
                return (
                  <div
                    key={adv.label}
                    className="flex items-center gap-3 rounded-xl border border-agentos-line bg-agentos-card p-4"
                  >
                    <Icon className="h-5 w-5 text-agentos-ink" style={primaryText} />
                    <p className="font-medium text-agentos-ink">{adv.label}</p>
                  </div>
                );
              })}
            </div>
          </section>

          <section id="booking" className="mb-12">
            <h2 className="mb-6 text-2xl font-medium tracking-[-0.5px] text-agentos-ink">
              {bookingTitle}
            </h2>
            <DemoBookingForm
              cta={demo.booking_cta || 'Отправить заявку'}
              datePlaceholder={bookingDatePlaceholder}
            />
          </section>
        </section>
      </main>
      <DemoUpsellBanner href={upsellHref} />
      <SiteFooter />
    </>
  );
}
