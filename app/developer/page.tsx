import { loadJSON } from '@/lib/content';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import HotelDemoPreview from '@/components/developer/hotel-demo-preview';
import DeveloperForm from '@/components/developer/developer-form';
import FounderBlock from '@/components/marketing/founder-block';
import { buildMetadata } from '@/lib/meta';

// /developer — отдельный нишевый лендинг для отелей. Без своего metadata он
// наследовал дефолтный title /about, поэтому страницы было не отличить в выдаче.
export const metadata = buildMetadata({
  title: 'Сайты для отелей под ключ за 7 дней',
  description:
    'Сайт гостевого дома или отеля под ключ: структура, дизайн, бронирование и заявки в WhatsApp. Меньше комиссии Booking, больше прямых броней.',
  path: '/developer',
});

// force-static снят: шапка читает HttpOnly-сессию (SiteHeaderServer), а
// force-static запрещает динамические API и валил бы сборку. На Render страница
// становится динамической; в статическом экспорте шапка честно рисует гостя.

/** Пакет из content/developer/developer.json. */
interface DeveloperPackage {
  name: string;
  price: string;
  price_usd: number;
  features: string[];
}

/** Данные страницы /developer. */
interface DeveloperData {
  packages: DeveloperPackage[];
  faq: { q: string; a: string }[];
}

export default function DeveloperPage() {
  const data = loadJSON<DeveloperData>('developer/developer.json');
  return (
    <>
      <main id="main-content" className="min-h-screen bg-agentos-bg text-agentos-ink">
      <SiteHeader />
      <section className="mx-auto max-w-[1100px] px-5 pb-10 pt-10 sm:px-8 sm:pb-16 sm:pt-16 space-y-12">
        {/* Hero */}
        <section className="mb-12">
          <h1 className="mt-6 text-balance text-3xl font-bold leading-[1.15] tracking-[-1px] text-[var(--d-ink)] sm:text-4xl lg:text-5xl lg:leading-[1.06] lg:tracking-[-1.8px]">
            Перестаньте платить Booking 20%. Сайт под ключ за 7 дней
          </h1>
          <p className="mt-6 max-w-[36rem] text-lg leading-[1.45] text-[var(--d-muted)] max-sm:text-[14.5px] max-sm:tracking-[-0.02em] sm:text-xl">
            Проектирую и разрабатываю сайты для гестхаусов. Беру на себя всё: от макета до настройки заявок в WhatsApp
          </p>
        </section>

        {/* Плашки преимуществ */}
        <section className="mb-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {['Комиссия Booking', 'Потеря гостей из Google', 'Рутина с переписками'].map((t) => (
              <div key={t} className="rounded-xl border border-agentos-line p-4 text-left">
                <p className="text-sm text-agentos-subtle uppercase tracking-wider">{t}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Что вы получите */}
        <section className="mb-12">
          <h2 className="text-2xl font-medium mb-6 text-[var(--d-ink)]">Что вы получите</h2>
          <p className="text-[var(--d-muted)]">Адаптивный дизайн, календарь брони, WhatsApp, SEO. Всё под ключ — от идеи до хостинга.</p>
        </section>

        {/* Демо-превью */}
        <section className="mb-12">
          <HotelDemoPreview />
        </section>

        {/* Слово основателя — до пакетов: личная ответственность снимает
            главный страх «отдам деньги и останусь один с сайтом». Блок
            embedded: страница уже даёт контейнер и вертикальный ритм. */}
        <section className="mb-12">
          <FounderBlock embedded />
        </section>

        {/* Пакеты */}
        <section className="mb-12">
          <h2 className="text-2xl font-medium mb-6 text-[var(--d-ink)]">Пакеты</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {data.packages.map((p, i) => (
              <div key={p.name} className="rounded-xl border border-agentos-line p-4 relative flex flex-col">
                {i === 1 && <span className="absolute top-2 right-2 text-xs bg-agentos-ink text-agentos-bg px-2 py-1 rounded">Популярный</span>}
                <h3 className="font-semibold mb-2">{p.name}</h3>
                <div className="mb-3">
                  <p className="text-3xl font-bold text-[var(--d-ink)]">${p.price_usd}</p>
                  <p className="text-sm text-agentos-subtle">≈ {p.price}</p>
                </div>
                <ul className="text-agentos-muted text-sm">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
              </div>
            ))}
          </div>
        </section>

        {/* Почему я */}
        <section className="mb-12">
          <h2 className="text-2xl font-medium text-[var(--d-ink)]">Почему я</h2>
          <p className="text-[var(--d-muted)]">Я не просто пишу код. Я проектирую интерфейсы, которые продают, и настраиваю аналитику. Сделаю всё под ключ, чтобы вы занимались отелем, а не сайтом.</p>
        </section>

        {/* FAQ */}
        <section className="mb-12">
          <h2 className="text-2xl font-medium text-[var(--d-ink)]">FAQ</h2>
          {data.faq.map((f) => (
            <details key={f.q} className="border border-agentos-line rounded p-3 mb-2">
              <summary className="cursor-pointer">{f.q}</summary>
              <p className="text-[var(--d-muted)] mt-2">{f.a}</p>
            </details>
          ))}
        </section>

        {/* Форма */}
        <section>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
            <div>
              <h2 className="text-2xl font-medium text-[var(--d-ink)]">Забронируйте 15-минутный созвон</h2>
              <p className="text-[var(--d-muted)]">Обсудим ваш гестхаус и план запуска сайта.</p>
            </div>
            <div className="max-w-md">
              <DeveloperForm />
            </div>
          </div>
        </section>
      </section>
      </main>
      <SiteFooter />
    </>
  );
}