import Link from 'next/link';
import { FINAL_CTA } from './copy';
import Reveal from './reveal';
import { Accent } from './typography';

export default function FinalCta() {
  return (
    <section id="book" className="ag-cta-section" aria-labelledby="agentic-cta-title">
      <div className="ag-container">
        <Reveal>
          <div className="ag-cta">
            <div className="ag-cta-grid" aria-hidden="true" />

            <div className="relative z-10">
              <p className="ag-eyebrow justify-center">
                <span className="ag-eyebrow-num">{FINAL_CTA.index}</span>
                <span className="ag-eyebrow-line" aria-hidden="true" />
                <span>{FINAL_CTA.label}</span>
              </p>

              <h3 id="agentic-cta-title" className="ag-cta-title">
                <Accent text={FINAL_CTA.title} accent={FINAL_CTA.accent} />
              </h3>

              <p className="ag-cta-sub">{FINAL_CTA.subtext}</p>

              <Link href={FINAL_CTA.ctaHref} className="ag-btn">
                {FINAL_CTA.cta}
              </Link>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
