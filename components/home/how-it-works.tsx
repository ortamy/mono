import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';

/**
 * «Как это работает» на главной: три шага от подписки до запуска.
 *
 * Горизонтальная полоса без карточек и иконок — только номера DM Mono,
 * заголовки и волосяные линии между шагами. Это тот же приём, что у полосы
 * процесса на /agent-os: экран читается как спецификация, а не как ещё один
 * набор карточек. Шаги приходят из словаря витрины, чтобы RU и EN не
 * разъезжались по цене и формулировкам.
 */
export default function HowItWorks({ lang }: { lang: MarketplaceLang }) {
  const copy = marketplaceCopy(lang).steps;

  return (
    <section aria-labelledby="how-it-works-title" className="border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.eyebrow}</p>

        <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <h2
            id="how-it-works-title"
            className="max-w-[620px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h2-lg"
          >
            {copy.title}
          </h2>
          <p className="max-w-[420px] text-body leading-[1.65] text-agentos-muted">{copy.lead}</p>
        </div>

        <ol className="mt-10 grid gap-px bg-agentos-line md:grid-cols-3">
          {copy.items.map((step) => (
            <li key={step.num} className="bg-agentos-bg px-5 py-6 sm:px-6 sm:py-8">
              <span className="font-mono text-meta tabular-nums text-agentos-subtle">{step.num}</span>
              <h3 className="mt-4 text-h3 text-agentos-ink">{step.title}</h3>
              <p className="mt-2 max-w-[320px] text-body leading-[1.65] text-agentos-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
