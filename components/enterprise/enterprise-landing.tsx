import { enterpriseCopy, type EnterpriseLang } from './copy';
import FinalCta from './final-cta';
import Hero from './hero';
import PricingSection from './pricing-section';
import ProblemSection from './problem-section';
import SolutionSection from './solution-section';

/**
 * Enterprise campaign body: sections only.
 *
 * One component serves both /enterprise (RU) and /en/enterprise (EN), so the
 * pair cannot drift in section order; only the dictionary changes. Page chrome
 * (header, main landmark, footer) is owned by the route, which renders the
 * shared `SiteHeader` and `SiteFooter` — the same chrome as every other page.
 */
export default function EnterpriseLanding({ lang }: { lang: EnterpriseLang }) {
  const copy = enterpriseCopy(lang);

  return (
    <>
      <Hero copy={copy.hero} />
      <ProblemSection copy={copy.problem} />
      <SolutionSection copy={copy.solution} />
      <PricingSection copy={copy.pricing} />
      <FinalCta copy={copy.finalCta} />
    </>
  );
}
