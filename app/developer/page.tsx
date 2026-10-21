import { loadJSON } from '@/lib/content';
import HotelDemoPreview from '@/components/developer/hotel-demo-preview';
import DeveloperForm from '@/components/developer/developer-form';

export const dynamic = 'force-static';

export default function DeveloperPage() {
  const data = loadJSON<any>('developer/developer.json');
  return (
    <main className="mx-auto max-w-4xl p-6 space-y-10 text-[var(--d-ink)]">
      <section className="space-y-4">
        <h1 className="text-3xl md:text-4xl font-bold">Перестаньте платить Booking 20%. Сайт под ключ за 7 дней</h1>
        <p className="text-lg text-[var(--d-muted)]">Проектирую и разрабатываю сайты для гестхаусов. Беру на себя всё: от макета до настройки заявок в WhatsApp</p>
      </section>
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {['Комиссия Booking', 'Потеря гостей из Google', 'Рутина с переписками'].map((t) => (
          <div key={t} className="rounded-xl border border-[var(--d-line)] bg-[var(--d-card)] p-4">{t}</div>
        ))}
      </section>
      <section>
        <h2 className="text-2xl font-semibold">Что вы получите</h2>
        <p className="text-[var(--d-muted)]">Адаптивный дизайн, календарь брони, WhatsApp, SEO. Всё под ключ — от идеи до хостинга.</p>
      </section>
      <section>
        <HotelDemoPreview />
      </section>
      <section>
        <h2 className="text-2xl font-semibold">Пакеты</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {data.packages.map((p: any, i: number) => (
            <div key={p.name} className="rounded-xl border border-[var(--d-line)] bg-[var(--d-card)] p-4 relative">
              {i === 1 && <span className="absolute top-2 right-2 text-xs bg-[var(--d-ink)] text-[var(--d-bg)] px-2 py-1 rounded">Популярный</span>}
              <h3 className="font-semibold">{p.name}</h3>
              <p className="text-xl">{p.price}</p>
              <ul className="text-[var(--d-muted)]">{p.features.map((f: string) => <li key={f}>{f}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2 className="text-2xl font-semibold">Почему я</h2>
        <p className="text-[var(--d-muted)]">Я не просто пишу код. Я проектирую интерфейсы, которые продают, и настраиваю аналитику. Сделаю всё под ключ, чтобы вы занимались отелем, а не сайтом.</p>
      </section>
      <section>
        <h2 className="text-2xl font-semibold">FAQ</h2>
        {data.faq.map((f: any) => (
          <details key={f.q} className="border border-[var(--d-line)] rounded p-3 mb-2">
            <summary className="cursor-pointer">{f.q}</summary>
            <p className="text-[var(--d-muted)] mt-2">{f.a}</p>
          </details>
        ))}
      </section>
      <section>
        <h2 className="text-2xl font-semibold">Заявка</h2>
        <DeveloperForm />
      </section>
    </main>
  );
}
