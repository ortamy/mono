import Link from 'next/link';
import { CheckCircle, Map, Shield, Calendar } from 'lucide-react';
import { loadJSON } from '@/lib/content';
import type { DemoConfig } from '@/lib/data-types';
import SiteHeader from '@/components/site-header';
import SiteFooter from '@/components/site-footer';

export const dynamic = 'force-static';

const ADVANTAGES = [
  { id: 'wifi', label: 'Бесплатный Wi-Fi', icon: CheckCircle },
  { id: 'center', label: 'В центре Тбилиси', icon: Map },
  { id: 'breakfast', label: 'Завтрак включен', icon: Shield },
  { id: 'view', label: 'Красивый вид', icon: Calendar },
];

export function generateStaticParams() {
  return [
    { niche: 'guesthouse' },
    { niche: 'dentist' },
    { niche: 'autoservice' },
  ];
}

export default async function DemoNichePage({
  params,
  searchParams,
}: {
  params: Promise<{ niche: string }>;
  searchParams: Promise<{ name?: string }>;
}) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  
  const niche = resolvedParams?.niche || 'guesthouse';
  const businessName = resolvedSearchParams?.name || 'Demo Hotel';
  const demo = loadJSON<DemoConfig>(`demos/${niche}.json`);

  const packages = [
    { name: demo?.package_basic, title: demo?.package_basic_title, desc: demo?.package_basic_desc },
    { name: demo?.package_pro, title: demo?.package_pro_title, desc: demo?.package_pro_desc },
    { name: demo?.package_premium, title: demo?.package_premium_title, desc: demo?.package_premium_desc },
  ];

  return (
    <main id="main-content" className="min-h-screen bg-agentos-bg text-agentos-ink">
      <SiteHeader />
      
      <section className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
        <div className="mb-12 border-b border-agentos-line pb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="font-bold text-2xl sm:text-3xl tracking-[-0.5px]">
              {businessName}
            </h1>
            <nav className="flex gap-6 mt-4 text-sm text-agentos-muted">
              <Link href={`/demo/${niche}?name=${businessName}#rooms`} className="hover:text-agentos-ink transition-colors">Номера</Link>
              <Link href={`/demo/${niche}?name=${businessName}#advantages`} className="hover:text-agentos-ink transition-colors">Преимущества</Link>
              <Link href={`/demo/${niche}?name=${businessName}#booking`} className="hover:text-agentos-ink transition-colors">Контакты</Link>
            </nav>
          </div>
          <Link
            href={`/demo/${niche}?name=${businessName}#booking`}
            className="inline-flex items-center justify-center rounded-full bg-agentos-ink px-6 py-2 text-sm font-medium text-agentos-bg hover:bg-agentos-graphite transition-colors"
          >
            Забронировать
          </Link>
        </div>

        <section className="mb-16">
          <h2 className="mb-4 text-4xl sm:text-5xl font-bold leading-[1.1] tracking-[-1px] text-agentos-ink">
            {demo?.heading || 'Добро пожаловать'}
          </h2>
          <p className="text-lg leading-[1.5] text-agentos-muted max-w-2xl">
            {demo?.subtitle || 'Комфорт и уют в центре города.'}
          </p>
        </section>

        <section id="rooms" className="mb-16">
          <h2 className="mb-6 text-2xl font-medium text-agentos-ink tracking-[-0.5px]">Наши номера</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {packages.map((pkg, idx) => (
              <div key={idx} className="rounded-xl border border-agentos-line bg-agentos-card p-5 transition-colors hover:border-agentos-ink flex flex-col">
                <div className="h-48 w-full rounded-lg bg-agentos-soft flex items-center justify-center mb-4">
                  <span className="text-agentos-faint text-sm">Фото номера</span>
                </div>
                <h3 className="font-semibold text-lg mb-2">{pkg.title || 'Номер'}</h3>
                <p className="text-agentos-muted text-sm mb-4 flex-grow">{pkg.desc || 'Описание номера'}</p>
                <p className="text-agentos-ink font-medium mb-4">{pkg.name || 'от 150 GEL'}</p>
                <Link
                  href={`/demo/${niche}?name=${businessName}#booking`}
                  className="inline-flex items-center justify-center rounded-full bg-agentos-ink px-4 py-2 text-sm font-medium text-agentos-bg hover:bg-agentos-graphite transition-colors"
                >
                  Забронировать
                </Link>
              </div>
            ))}
          </div>
        </section>

        <section id="advantages" className="mb-16">
          <h2 className="mb-6 text-2xl font-medium text-agentos-ink tracking-[-0.5px]">Почему мы</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {ADVANTAGES.map((adv) => {
              const Icon = adv.icon;
              return (
                <div key={adv.id} className="flex items-center gap-3 p-4 rounded-xl border border-agentos-line bg-agentos-card">
                  <Icon className="h-5 w-5 text-agentos-ink" />
                  <p className="font-medium text-agentos-ink">{adv.label}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section id="booking" className="mb-12">
          <h2 className="mb-6 text-2xl font-medium text-agentos-ink tracking-[-0.5px]">Забронировать номер</h2>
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
              placeholder="Даты заезда и выезда"
            />
            <input type="hidden" name="source" value={`demo_${niche}`} />
            <button
              type="submit"
              className="w-full rounded-full bg-agentos-ink px-6 py-3 text-sm font-medium text-agentos-bg hover:bg-agentos-graphite transition-colors"
            >
              Отправить заявку
            </button>
          </form>
        </section>

        <SiteFooter />
      </section>

      {/*
        AI-консьерж подключается только в стоматологическом демо: демо-API
        отдаёт данные Dental House (content/demos/dental-house.json), поэтому
        на чужих нишах (отель, автосервис) он отвечал бы не по теме страницы.
        Скрипт тот же, что и на /demo/dental-house/, — public/widget.js.
      */}
      {niche === 'dentist' && (
        <script src="/widget.js" data-api-key="sk_demo_dental" defer />
      )}
    </main>
  );
}
