import { loadJSON } from '@/lib/content';
import UnifiedHeader from '@/components/navigation/unified-header';
import SiteFooter from '@/components/site-footer';
import HotelDemoPreview from '@/components/developer/hotel-demo-preview';
import DeveloperForm from '@/components/developer/developer-form';

export const dynamic = 'force-static';

export default function DeveloperPage() {
  const data = loadJSON<any>('developer/developer.json');
  return (
    <main className="min-h-screen bg-white text-neutral-900">
      <UnifiedHeader section="web" variant="light" />
      <div className="mx-auto max-w-[1100px] px-5 py-10 space-y-12">
        <section className="max-w-3xl space-y-4">
          <h1 className="text-4xl font-bold">Перестаньте платить Booking 20%. Сайт под ключ за 7 дней</h1>
          <p className="text-lg text-neutral-600">Проектирую и разрабатываю сайты для гестхаусов. Беру на себя всё: от макета до настройки заявок в WhatsApp</p>
        </section>
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {['Комиссия Booking', 'Потеря гостей из Google', 'Рутина с переписками'].map((t) => (
            <div key={t} className="rounded-xl border border-neutral-200 p-4 text-left">{t}</div>
          ))}
        </section>
        <section className="max-w-3xl">
          <h2 className="text-2xl font-semibold">Что вы получите</h2>
          <p className="text-neutral-600">Адаптивный дизайн, календарь брони, WhatsApp, SEO. Всё под ключ — от идеи до хостинга.</p>
        </section>
        <section>
          <HotelDemoPreview />
          <p className="mt-3 text-sm text-neutral-500">Пример того, как мог бы выглядеть ваш сайт</p>
        </section>
        <section>
          <h2 className="text-2xl font-semibold mb-4">Пакеты</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {data.packages.map((p: any, i: number) => (
              <div key={p.name} className="rounded-xl border border-neutral-200 p-4 relative flex flex-col">
                {i === 1 && <span className="absolute top-2 right-2 text-xs bg-neutral-900 text-white px-2 py-1 rounded">Популярный</span>}
                <h3 className="font-semibold">{p.name}</h3>
                <p className="text-xl">{p.price}</p>
                <ul className="text-neutral-600 mt-2">{p.features.map((f: string) => <li key={f}>{f}</li>)}</ul>
              </div>
            ))}
          </div>
        </section>
        <section className="max-w-3xl">
          <h2 className="text-2xl font-semibold">Почему я</h2>
          <p className="text-neutral-600">Я не просто пишу код. Я проектирую интерфейсы, которые продают, и настраиваю аналитику. Сделаю всё под ключ, чтобы вы занимались отелем, а не сайтом.</p>
        </section>
        <section className="max-w-3xl">
          <h2 className="text-2xl font-semibold">FAQ</h2>
          {data.faq.map((f: any) => (
            <details key={f.q} className="border border-neutral-200 rounded p-3 mb-2">
              <summary className="cursor-pointer">{f.q}</summary>
              <p className="text-neutral-600 mt-2">{f.a}</p>
            </details>
          ))}
        </section>
        <section className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
          <div>
            <h2 className="text-2xl font-semibold">Забронируйте 15-минутный созвон</h2>
            <p className="text-neutral-600">Обсудим ваш гестхаус и план запуска сайта.</p>
          </div>
          <div className="max-w-md">
            <DeveloperForm />
          </div>
        </section>
      </div>
      <SiteFooter />
    </main>
  );
}


