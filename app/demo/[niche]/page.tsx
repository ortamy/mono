import Link from 'next/link';
import { CheckCircle, Map as MapIcon, Shield, Calendar } from 'lucide-react';
import { loadJSON } from '@/lib/content';
import type { DemoCard, DemoConfig } from '@/lib/data-types';
import DemoBusinessName from '@/components/demo/demo-business-name';
import SiteHeader from '@/components/site-header';
import SiteFooter from '@/components/site-footer';

export const dynamic = 'force-static';

/** Преимущества по умолчанию: у старых ниш своего списка в JSON нет. */
const ADVANTAGES = [
  { id: 'wifi', label: 'Бесплатный Wi-Fi', icon: CheckCircle },
  { id: 'center', label: 'В центре Тбилиси', icon: MapIcon },
  { id: 'breakfast', label: 'Завтрак включен', icon: Shield },
  { id: 'view', label: 'Красивый вид', icon: Calendar },
];

/**
 * Демо-ключ виджета по нише. Консьерж отвечает только там, где рядом лежит его
 * база знаний: dental-house (стоматология), отель и ресторан. Остальные шаблоны
 * остаются статическими — иначе бот говорил бы не по теме страницы.
 */
const WIDGET_KEYS: Record<string, string> = {
  dentist: 'sk_demo_dental',
  hotel: 'sk_demo_hotel',
  restaurant: 'sk_demo_restaurant',
};

export function generateStaticParams() {
  return [
    { niche: 'guesthouse' },
    { niche: 'dentist' },
    { niche: 'autoservice' },
    { niche: 'hotel' },
    { niche: 'restaurant' },
  ];
}

export default async function DemoNichePage({ params }: { params: Promise<{ niche: string }> }) {
  const resolvedParams = await params;

  const niche = resolvedParams?.niche || 'guesthouse';
  const demo = loadJSON<DemoConfig>(`demos/${niche}.json`);

  // Вывеска бизнеса: ?name=TestHotel подставляет клиентский компонент ниже —
  // force-static не отдаёт searchParams на сервере (см. demo-business-name.tsx).
  const businessName = demo.brand || demo.name || 'Demo Hotel';

  /**
   * Карточки: новые конфиги отдают `cards` (номер, блюдо, бокал вина), старые —
   * пакеты `package_*`. Второй вариант оставлен, чтобы guesthouse, dentist и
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
    cards: demo.nav?.cards || 'Номера',
    advantages: demo.nav?.advantages || 'Преимущества',
    booking: demo.nav?.booking || 'Контакты',
  };

  const cardCta = demo.card_cta || 'Забронировать';
  const cardPlaceholder = demo.card_placeholder || 'Фото номера';
  const bookingDatePlaceholder = demo.booking_date_placeholder || 'Даты заезда и выезда';

  return (
    <main id="main-content" className="min-h-screen bg-agentos-bg text-agentos-ink">
      <SiteHeader />

      <section className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
        <div className="mb-12 border-b border-agentos-line pb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <DemoBusinessName
              fallback={businessName}
              className="font-bold text-2xl sm:text-3xl tracking-[-0.5px]"
            />
            <nav className="flex gap-6 mt-4 text-sm text-agentos-muted">
              <Link href="#cards" className="hover:text-agentos-ink transition-colors">{nav.cards}</Link>
              <Link href="#advantages" className="hover:text-agentos-ink transition-colors">{nav.advantages}</Link>
              <Link href="#booking" className="hover:text-agentos-ink transition-colors">{nav.booking}</Link>
            </nav>
          </div>
          <Link
            href="#booking"
            className="inline-flex items-center justify-center rounded-full bg-agentos-ink px-6 py-2 text-sm font-medium text-agentos-bg hover:bg-agentos-graphite transition-colors"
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
          <h2 className="mb-4 text-4xl sm:text-5xl font-bold leading-[1.1] tracking-[-1px] text-agentos-ink">
            {demo?.heading || 'Добро пожаловать'}
          </h2>
          <p className="text-lg leading-[1.5] text-agentos-muted max-w-2xl">
            {demo?.subtitle || 'Комфорт и уют в центре города.'}
          </p>
        </section>

        <section id="cards" className="mb-16">
          <h2 className="mb-6 text-2xl font-medium text-agentos-ink tracking-[-0.5px]">
            {demo.cards_title || 'Наши номера'}
          </h2>
          <div className="space-y-10">
            {Array.from(cardGroups).map(([group, groupCards]) => (
              <div key={group || 'all'}>
                {group ? (
                  <h3 className="mb-4 text-lg font-medium text-agentos-ink tracking-[-0.3px]">{group}</h3>
                ) : null}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {groupCards.map((card, idx) => (
                    <div key={`${group}-${idx}`} className="rounded-xl border border-agentos-line bg-agentos-card p-5 transition-colors hover:border-agentos-ink flex flex-col">
                      <div className="h-48 w-full rounded-lg bg-agentos-soft flex items-center justify-center mb-4">
                        <span className="text-agentos-faint text-sm">{cardPlaceholder}</span>
                      </div>
                      <h4 className="font-semibold text-lg mb-1">{card.title || 'Название'}</h4>
                      {card.meta ? (
                        <p className="mb-2 text-[12px] uppercase tracking-[0.08em] text-agentos-muted">{card.meta}</p>
                      ) : null}
                      <p className="text-agentos-muted text-sm mb-4 flex-grow">{card.desc || 'Описание'}</p>
                      <p className="text-agentos-ink font-medium mb-4">{card.price || 'Цена по запросу'}</p>
                      <Link
                        href="#booking"
                        className="inline-flex items-center justify-center rounded-full bg-agentos-ink px-4 py-2 text-sm font-medium text-agentos-bg hover:bg-agentos-graphite transition-colors"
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

        <section id="advantages" className="mb-16">
          <h2 className="mb-6 text-2xl font-medium text-agentos-ink tracking-[-0.5px]">
            {demo.advantages_title || 'Почему мы'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {advantages.map((adv) => {
              const Icon = adv.icon;
              return (
                <div key={adv.label} className="flex items-center gap-3 p-4 rounded-xl border border-agentos-line bg-agentos-card">
                  <Icon className="h-5 w-5 text-agentos-ink" />
                  <p className="font-medium text-agentos-ink">{adv.label}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section id="booking" className="mb-12">
          <h2 className="mb-6 text-2xl font-medium text-agentos-ink tracking-[-0.5px]">
            {demo.booking_title || 'Забронировать номер'}
          </h2>
          <form className="space-y-4 max-w-md" action="/api/lead/" method="POST">
            <input
              type="text"
              name="name"
              required
              className="w-full rounded-xl border border-agentos-line bg-agentos-card px-4 py-3 text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus:border-agentos-ink transition-colors"
              placeholder="Ваше имя"
            />
            <input
              type="tel"
              name="contact"
              required
              className="w-full rounded-xl border border-agentos-line bg-agentos-card px-4 py-3 text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus:border-agentos-ink transition-colors"
              placeholder="Телефон или WhatsApp"
            />
            <input
              type="text"
              name="dates"
              required
              className="w-full rounded-xl border border-agentos-line bg-agentos-card px-4 py-3 text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus:border-agentos-ink transition-colors"
              placeholder={bookingDatePlaceholder}
            />
            <input type="hidden" name="source" value={`demo_${niche}`} />
            <button
              type="submit"
              className="w-full rounded-full bg-agentos-ink px-6 py-3 text-sm font-medium text-agentos-bg hover:bg-agentos-graphite transition-colors"
            >
              {demo.booking_cta || 'Отправить заявку'}
            </button>
          </form>
        </section>

        <SiteFooter />
      </section>

      {/*
        AI-консьерж подключается только на нишах, для которых есть база знаний:
        стоматология (Dental House), отель и ресторан. Ключ совпадает с
        lib/pilot-clients.ts, база знаний — с content/demos/{niche}.json.
        Скрипт общий — public/widget.js.
      */}
      {WIDGET_KEYS[niche] ? (
        <script src="/widget.js" data-api-key={WIDGET_KEYS[niche]} defer />
      ) : null}
    </main>
  );
}
