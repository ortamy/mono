import type { ArgusAssuranceItem, ArgusLang } from './copy';
import { argusCopy } from './copy';
import ControlPillars from './control-pillars';
import DataPath from './data-path';
import FinalCta from './final-cta';
import Hero from './hero';
import Pricing from './pricing';
import ThreatLedger from './threat-ledger';

/**
 * Shared A.R.G.U.S. page tree.
 *
 * The routes own `<main>` and the site chrome; this component owns the
 * marketing content only, matching `/enterprise`. Every string comes from
 * `argusCopy(lang)`, so the RU and EN pages cannot drift.
 */
function AssuranceStrip({ items }: { items: readonly ArgusAssuranceItem[] }) {
  return (
    <div className="border-y border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
        <ul className="grid list-none grid-cols-1 gap-x-8 gap-y-4 p-0 py-5 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => (
            <li key={item.label} className="flex items-start gap-2.5">
              <span
                className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-agentos-ink"
                aria-hidden="true"
              />
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
                  {item.label}
                </p>
                <p className="mt-0.5 text-[12px] text-agentos-muted">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function ArgusLanding({ lang }: { lang: ArgusLang }) {
  const copy = argusCopy(lang);

  return (
    <>
      <Hero copy={copy} />
      <AssuranceStrip items={copy.assurance} />
      <ThreatLedger copy={copy.threat} />
      <ControlPillars copy={copy.pillars} />
      <DataPath copy={copy.flow} />
      <Pricing copy={copy.pricing} />
      <FinalCta copy={copy.finalCta} />
    </>
  );
}
