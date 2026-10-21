import fs from 'node:fs';
import path from 'node:path';
import { buildMetadata } from '@/lib/meta';

export const dynamic = 'force-static';
export const metadata = buildMetadata({

  title: 'SEO-пайплайн — mono.',
  description: 'Как я строю автономные SEO-пайплайны: данные → LLM → PR → merge.',
  path: '/agents/pipeline',
});

type LastRun = {
  runAt: string;
  dryRun: boolean;
  changes: { slug: string; action: string; reason: string }[];
};

function readLastRun(): LastRun | null {
  const p = path.join(process.cwd(), 'data/seo-agent/last-run.json');
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

export default function PipelinePage() {
  const lastRun = readLastRun();
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <main className="mx-auto max-w-[1160px] px-5 py-14 sm:px-8 sm:py-20">
        <p className="text-[11px] uppercase tracking-[0.08em] text-agentos-faint">Кейс</p>
        <h1 className="mt-3 text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] sm:text-[54px]">
          Автономный SEO-пайплайн
        </h1>
        <p className="mt-4 max-w-[640px] text-[15px] leading-[1.6] text-agentos-muted">
          Как я строю системы, которые сами обновляют контент — с человеком в контуре.
        </p>

        <section className="mt-12">
          <h2 className="text-[20px] font-semibold text-agentos-ink">Как это работает</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-4">
            {['Данные', 'LLM', 'PR', 'Merge'].map((s, i) => (
              <div key={s} className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
                <div className="text-[12px] font-semibold tabular-nums text-agentos-faint">0{i + 1}</div>
                <div className="mt-2 text-[16px] font-semibold text-agentos-ink">{s}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-[20px] font-semibold text-agentos-ink">Последний прогон</h2>
          {!lastRun ? (
            <p className="mt-4 text-[15px] text-agentos-muted">
              Первый прогон запланирован на 1-е число следующего месяца.
            </p>
          ) : (
            <div className="mt-6 overflow-x-auto">
              <table className="w-full border-collapse text-[14px]">
                <thead>
                  <tr>
                    <th className="border border-agentos-line bg-agentos-soft px-3 py-2 text-left font-semibold text-agentos-ink">Статья</th>
                    <th className="border border-agentos-line bg-agentos-soft px-3 py-2 text-left font-semibold text-agentos-ink">Действие</th>
                    <th className="border border-agentos-line bg-agentos-soft px-3 py-2 text-left font-semibold text-agentos-ink">Причина</th>
                    <th className="border border-agentos-line bg-agentos-soft px-3 py-2 text-left font-semibold text-agentos-ink">Дата</th>
                  </tr>
                </thead>
                <tbody>
                  {lastRun.changes.map((c) => (
                    <tr key={c.slug}>
                      <td className="border border-agentos-line px-3 py-2 text-agentos-muted">{c.slug}</td>
                      <td className="border border-agentos-line px-3 py-2 text-agentos-muted">{c.action}</td>
                      <td className="border border-agentos-line px-3 py-2 text-agentos-muted">{c.reason}</td>
                      <td className="border border-agentos-line px-3 py-2 text-agentos-muted">
                        {new Date(lastRun.runAt).toLocaleDateString('ru-RU')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="mt-12 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8">
          <h2 className="text-[20px] font-semibold text-agentos-ink">Хочу такой же пайплайн</h2>
          <p className="mt-2 text-[15px] text-agentos-muted">Для своего сайта — обсудим задачу.</p>
          <a
            href="/audit/"
            className="mt-5 inline-flex h-12 items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite"
          >
            Записаться на аудит
          </a>
        </section>
      </main>
    </div>
  );
}
