import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowUpRight,
  BedDouble,
  Car,
  ChefHat,
  Hotel,
  Scissors,
  Sparkles,
  Stethoscope,
  UtensilsCrossed,
  Wine,
  type LucideIcon,
} from 'lucide-react';
import dentalHouse from '@/content/demos/dental-house.json';
import hotelDemo from '@/content/demos/hotel.json';
import restaurantDemo from '@/content/demos/restaurant.json';
import beautyDemo from '@/content/demos/beauty.json';
import autoDemo from '@/content/demos/auto.json';
import wineryDemo from '@/content/demos/winery.json';
import hotelSupport from '@/content/clients/hotel-support.json';
import kitchenShop from '@/content/clients/kitchen-shop.json';
import SiteHeader from '@/components/site-header';
import ShopFooter from '@/components/shop/shop-footer';

/**
 * Витрина живых демо-сайтов с AI-консьержем.
 *
 * Отдельных отраслевых шаблонов «Демо по нишам» здесь больше нет: витрина
 * показывает только те демо, у которых подключён widget.js и есть база знаний.
 * Названия и подписи берём из тех же JSON, что и сами демо, чтобы витрина не
 * расходилась с содержимым страниц.
 */
const featuredDemos: {
  href: string;
  name: string;
  tagline: string;
  description: string;
  category: string;
  icon: LucideIcon;
}[] = [
  {
    href: '/demo/dental-house',
    name: dentalHouse.name,
    tagline: dentalHouse.tagline,
    description:
      'Цены, услуги и запись на приём. Консьерж отвечает на вопросы пациента и записывает на консультацию 24/7.',
    category: 'Стоматология',
    icon: Stethoscope,
  },
  {
    href: '/demo/hotel-support',
    name: hotelSupport.name,
    tagline: hotelSupport.tagline,
    description:
      'Заезд, парковка, размещение с животными и трансфер. Гость получает ответы без звонка на ресепшен.',
    category: 'Отель',
    icon: Hotel,
  },
  {
    href: '/demo/hotel',
    name: hotelDemo.brand,
    tagline: hotelDemo.eyebrow,
    description:
      'Номера, завтрак и парковка. Консьерж называет цены в GEL и бронирует номер: даты заезда и выезда, гости и телефон.',
    category: 'Бутик-отель',
    icon: BedDouble,
  },
  {
    href: '/demo/restaurant',
    name: restaurantDemo.brand,
    tagline: restaurantDemo.eyebrow,
    description:
      'Меню, винная карта и веранда. Консьерж подбирает блюда и бронирует столик на дату, время и число гостей.',
    category: 'Ресторан',
    icon: UtensilsCrossed,
  },
  {
    href: '/demo/kitchen-shop',
    name: kitchenShop.name,
    tagline: kitchenShop.tagline,
    description:
      'Размеры ручек и креплений, услуги и статус заказа. Консультант подбирает фурнитуру и проверяет заказ.',
    category: 'Кухни и фурнитура',
    icon: ChefHat,
  },
  {
    href: '/demo/beauty',
    name: beautyDemo.brand,
    tagline: beautyDemo.eyebrow,
    description:
      'Маникюр, стрижка и массаж. Консьерж называет цены, подбирает мастера и записывает на удобное время.',
    category: 'Красота и wellness',
    icon: Scissors,
  },
  {
    href: '/demo/auto',
    name: autoDemo.brand,
    tagline: autoDemo.eyebrow,
    description:
      'ТО, диагностика и детейлинг. Консьерж принимает заявку на расчёт по описанию машины и записывает на сервис.',
    category: 'Автосервис',
    icon: Car,
  },
  {
    href: '/demo/winery',
    name: wineryDemo.brand,
    tagline: wineryDemo.eyebrow,
    description:
      'Дегустации в квеври и винный двор. Консьерж подбирает программу и бронирует на дату, время и число гостей.',
    category: 'Винодельня',
    icon: Wine,
  },
];

/** «5 примеров», «2 примера», «1 пример» — счётчик в шапке витрины. */
function examplesCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} пример`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} примера`;
  return `${count} примеров`;
}

export const metadata: Metadata = {
  title: 'Демо-сайты с AI-консьержем | mono',
  description:
    'Живые демо-сайты с AI-консьержем: стоматология, отели, ресторан, кухни, салон красоты, автосервис и винодельня.',
};

export default function DemoPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <section className="mx-auto max-w-[1160px] px-5 pb-12 pt-16 sm:px-8 sm:pb-16 sm:pt-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] font-medium text-agentos-subtle">
            <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
            Живые демо с виджетом
          </span>

          <h1 className="mt-6 max-w-[760px] text-[36px] font-semibold leading-[1.08] tracking-[-1.8px] text-agentos-ink sm:text-[52px]">
            Посмотрите, как сайт отвечает клиентам
          </h1>

          <p className="mt-5 max-w-[600px] text-[16px] leading-[1.65] text-agentos-subtle">
            Восемь демо-сайтов с подключённым AI-консьержем: стоматология, отели, ресторан, кухни,
            салон красоты, автосервис и винодельня. Откройте любое и напишите в чат — виджет ответит
            по базе знаний клиента.
          </p>
        </section>

        <section aria-labelledby="featured-demos" className="mx-auto max-w-[1160px] px-5 pb-20 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-agentos-line pt-10">
            <h2
              id="featured-demos"
              className="text-[24px] font-semibold tracking-[-0.6px] text-agentos-ink"
            >
              Демо с AI-консьержем
            </h2>
            <span className="text-[13px] text-agentos-muted">
              {examplesCount(featuredDemos.length)} · виджет подключён
            </span>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {featuredDemos.map((demo) => (
              <Link
                key={demo.href}
                href={demo.href}
                aria-label={`Открыть демо ${demo.name}`}
                className="group flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 transition-all hover:-translate-y-0.5 hover:border-agentos-graphite/30 hover:shadow-[0_24px_48px_-32px_rgba(10,10,10,0.35)] sm:p-7"
              >
                <div className="flex items-start justify-between gap-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg">
                    <demo.icon size={20} strokeWidth={1.6} className="text-agentos-ink" aria-hidden="true" />
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] font-medium text-agentos-subtle">
                    <span className="h-1.5 w-1.5 rounded-full bg-agentos-ink" aria-hidden="true" />
                    AI-виджет
                  </span>
                </div>

                <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.16em] text-agentos-muted">
                  {demo.category}
                </p>
                <h3 className="mt-2 text-[23px] font-semibold tracking-[-0.6px] text-agentos-ink">
                  {demo.name}
                </h3>
                <p className="mt-1 text-[13px] text-agentos-muted">{demo.tagline}</p>
                <p className="mt-3 flex-1 text-[14px] leading-[1.6] text-agentos-subtle">
                  {demo.description}
                </p>

                <span className="mt-7 inline-flex items-center justify-between border-t border-agentos-line pt-4 text-[14px] font-medium text-agentos-ink">
                  Открыть демо
                  <ArrowUpRight
                    size={16}
                    strokeWidth={1.8}
                    className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <ShopFooter />
    </div>
  );
}
