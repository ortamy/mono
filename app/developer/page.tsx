import type { Metadata } from 'next';
import { loadJSON } from '@/lib/content';
import { buildMetadata } from '@/lib/meta';
import UnifiedHeader from '@/components/navigation/unified-header';
import SiteFooter from '@/components/site-footer';
import HotelDemoPreview from '@/components/developer/hotel-demo-preview';
import DeveloperForm from '@/components/developer/developer-form';

export const dynamic = 'force-static';

export const metadata: Metadata = buildMetadata({
  title: 'Сайты под ключ для гестхаусов Тбилиси',
  description: 'Сайт с прямой бронью, который окупит себя за первый месяц и избавит от комиссии Booking.com',
  path: '/developer/',
});

export default function DeveloperPage() {
  const data = loadJSON<any>('developer/developer.json');
  return (
    <main className="mx-auto max-w-4xl p-6 space-y-10">
      <UnifiedHeader section="web" variant="dark" />
      <section>
        <h1 className="text-3xl md:text-4xl font-bold">Перестаньте платить Booking 20%. Сайт под ключ за 7 дней</h1>
        <p className="text-lg text-neutral-600 mt-2">Проектирую и разрабатываю сайты для гестхаусов. Беру на себя всё: от макета до настройки заявок в WhatsApp</p>
      </section>
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="border p-4 rounded">Комиссия Booking</div>
        <div className="border p-4 rounded">Потеря гостей из Google</div>
        <div className="border p-4 rounded">Рутина с переписками</div>
      </section>
      <section>
        <h2 className="text-2xl font-semibold">Что вы получите</h2>
        <p>Адаптивный дизайн, календарь брони, WhatsApp, SEO. Всё под ключ — от идеи до хостинга.</p>
      </section>
      <section>
        <HotelDemoPreview />
      </section>
      <section>
        <h2 className="text-2xl font-semibold">Пакеты</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {data.packages.map((p: any) => (
            <div key={p.name} className="border p-4 rounded">
              <h3 className="font-semibold">{p.name}</h3>
              <p className="text-xl">{p.price}</p>
              <ul>{p.features.map((f: string) => <li key={f}>{f}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2 className="text-2xl font-semibold">Почему я</h2>
        <p>Я не просто пишу код. Я проектирую интерфейсы, которые продают, и настраиваю аналитику. Сделаю всё под ключ, чтобы вы занимались отелем, а не сайтом.</p>
      </section>
      <section>
        <h2 className="text-2xl font-semibold">FAQ</h2>
        {data.faq.map((f: any) => (
          <div key={f.q}><strong>{f.q}</strong><p>{f.a}</p></div>
        ))}
      </section>
      <section>
        <h2 className="text-2xl font-semibold">Заявка</h2>
        <DeveloperForm />
      </section>
      <SiteFooter />
    </main>
  );
}
