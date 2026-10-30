import { ArrowRight, Check, Send } from 'lucide-react';

import { TELEGRAM } from '@/lib/header-nav';
import AuditForm from './audit-form';
import { agenticCopy, type AgenticLang } from './copy';

/**
 * Final conversion section: the audit offer, the three deliverables, the
 * honest "first pilot clients" note, and a real request form. Telegram stays
 * as a secondary channel; the form is the primary path because it captures
 * attribution and gives the visitor a non-DM option.
 */
export default function AuditSection({ lang }: { lang: AgenticLang }) {
  const { audit } = agenticCopy(lang);

  return (
    <section
      id="audit"
      className="scroll-mt-20 border-b border-agentos-line bg-agentos-soft"
      aria-labelledby="agentic-audit-title"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12">
          <div>
            <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">/ {audit.label}</p>
            <h2
              id="agentic-audit-title"
              className="mt-4 max-w-[620px] text-[30px] font-semibold leading-[1.1] tracking-[-1.4px] text-agentos-ink sm:text-[40px]"
            >
              {audit.title}
            </h2>
            <p className="mt-5 max-w-[560px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
              {audit.lead}
            </p>

            <p className="mt-8 text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
              {audit.bulletsLabel}
            </p>
            <ul className="mt-3 space-y-2.5">
              {audit.bullets.map((item) => (
                <li key={item} className="flex items-start gap-3 text-[14px] leading-[1.55] text-agentos-ink">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-card">
                    <Check size={12} strokeWidth={2} className="text-agentos-ink" aria-hidden="true" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>

            <div className="mt-8 rounded-agentos border border-agentos-line bg-agentos-card p-4">
              <p className="text-[12px] leading-[1.6] text-agentos-muted">{audit.pilotNote}</p>
            </div>

            <div className="mt-6">
              <p className="text-[12px] text-agentos-subtle">{audit.telegramNote}</p>
              <a
                href={TELEGRAM}
                target="_blank"
                rel="noreferrer"
                data-cta="audit-telegram"
                className="mt-2 inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-4 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-soft"
              >
                <Send size={15} strokeWidth={1.7} aria-hidden="true" />
                {audit.telegramCta}
                <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
              </a>
            </div>
          </div>

          <AuditForm copy={audit.form} lang={lang} />
        </div>
      </div>
    </section>
  );
}
