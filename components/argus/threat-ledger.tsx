import Reveal from '@/components/enterprise/motion';
import { SectionHeading } from '@/components/enterprise/ui';
import type { ArgusCopy } from './copy';

/**
 * Section 01: the data path is the perimeter.
 *
 * A ledger, not three cards: numbered rows on hairlines, with the attack
 * surface as a small monospaced tag on the right. It reads like a finding list
 * a CISO would scan, and it does not repeat the bento geometry below.
 */
export default function ThreatLedger({ copy }: { copy: ArgusCopy['threat'] }) {
  return (
    <section
      id="threat-model"
      aria-labelledby="argus-threat-title"
      className="scroll-mt-24 border-t border-agentos-line"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-28">
        <Reveal>
          <SectionHeading
            id="argus-threat-title"
            index={copy.index}
            label={copy.label}
            title={copy.title}
            lead={copy.lead}
          />
        </Reveal>

        <ol className="mt-12 list-none border-t border-agentos-line p-0">
          {copy.rows.map((row, position) => (
            <li key={row.title} className="border-b border-agentos-line">
              <Reveal delay={0.06 + position * 0.07}>
                <div className="grid gap-2 py-6 sm:grid-cols-[48px_minmax(0,1fr)_auto] sm:items-start sm:gap-6 sm:py-7">
                  <span
                    className="font-['DM_Mono'] text-caption tabular-nums text-agentos-subtle"
                    aria-hidden="true"
                  >
                    {String(position + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[20px] font-semibold leading-[1.2] tracking-[-0.4px] text-agentos-ink">
                      {row.title}
                    </h3>
                    <p className="mt-2 max-w-[620px] text-pretty text-[14px] leading-[1.65] text-agentos-muted">
                      {row.text}
                    </p>
                  </div>
                  <span className="justify-self-start font-['DM_Mono'] text-meta uppercase tracking-[0.12em] text-agentos-subtle sm:justify-self-end sm:pt-1">
                    {row.tag}
                  </span>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>

        <Reveal delay={0.24}>
          <p className="mt-8 text-[13px] leading-[1.6] text-agentos-subtle">{copy.footnote}</p>
        </Reveal>
      </div>
    </section>
  );
}
