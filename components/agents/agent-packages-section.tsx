/**
 * Карточки пакетов внедрения на /ai-agents и /en/ai-agents.
 * «Стандарт» выделен бейджем и акцентной рамкой; CTA ведут на #contact.
 */
import { CheckCircle } from 'lucide-react';
import type { AgentsLang } from '@/lib/locale';
import { AGENT_PRICING_COPY, getAgentPackages } from '@/data/agent-packages';

export default function AgentPackagesSection({ lang = 'ru' }: { lang?: AgentsLang }) {
  const copy = AGENT_PRICING_COPY[lang];
  const packages = getAgentPackages(lang);

  return (
    <section id="pricing" className="d-surface scroll-mt-20 border-y border-[var(--d-line)]">
      <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
        <p className="text-[11px] uppercase tracking-[0.08em] d-faint">{copy.eyebrow}</p>
        <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          {copy.title}
        </h2>
        <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] d-muted">{copy.lead}</p>

        <div className="mt-8 grid items-stretch gap-5 sm:mt-10 sm:grid-cols-2 xl:grid-cols-4">
          {packages.map((pkg) => (
            <article
              key={pkg.id}
              className={`flex flex-col rounded-lg border p-6 ${
                pkg.featured
                  ? 'border-[var(--d-ink)] bg-[var(--d-soft)]'
                  : 'border-[var(--d-line)] bg-[var(--d-card)]'
              }`}
            >
              <div className="flex min-h-[28px] items-start justify-between gap-2">
                <h3 className="text-[17px] font-semibold text-[var(--d-ink)]">{pkg.title}</h3>
                {pkg.badge ? (
                  <span className="shrink-0 rounded-full bg-[var(--d-inv-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--d-inv-ink)]">
                    {pkg.badge}
                  </span>
                ) : null}
              </div>
              <p className="mt-4 whitespace-nowrap text-[22px] font-bold tabular-nums tracking-[-0.04em] text-[var(--d-ink)]">
                {pkg.price}
              </p>
              {pkg.term ? (
                <p className="mt-2 text-[12px] d-faint">
                  {copy.termLabel}: {pkg.term}
                </p>
              ) : (
                <p className="mt-2 text-[12px] d-faint">&nbsp;</p>
              )}
              <ul className="mt-4 flex-1 space-y-2 border-t border-[var(--d-line)] pt-4">
                {pkg.points.map((point) => (
                  <li key={point} className="flex items-start gap-2 text-[13px] leading-[1.5] d-muted">
                    <CheckCircle size={16} strokeWidth={1.6} className="mt-0.5 shrink-0 text-[var(--d-ink)]" aria-hidden />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <a
                href="#contact"
                className={`d-btn mt-6 h-12 w-full whitespace-nowrap px-4 text-[13px] font-semibold ${
                  pkg.featured ? 'd-btn-primary' : 'd-btn-ghost'
                }`}
              >
                {pkg.cta}
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
