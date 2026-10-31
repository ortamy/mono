import FinalCta from './final-cta';
import Hero from './hero';
import PricingSection from './pricing-section';
import ProblemSection from './problem-section';
import SolutionSection from './solution-section';

/**
 * Enterprise campaign body: sections only.
 *
 * Page chrome (header, main landmark, footer) is owned by
 * app/enterprise/page.tsx, which renders the shared `SiteHeader` instead of the
 * old page-local header.
 */
export default function EnterpriseLanding() {
  return (
    <>
      <Hero />
      <ProblemSection />
      <SolutionSection />
      <PricingSection />
      <FinalCta />
    </>
  );
}
