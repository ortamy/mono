import FinalCta from './final-cta';
import Hero from './hero';
import PricingSection from './pricing-section';
import ProblemSection from './problem-section';
import SolutionSection from './solution-section';
import { EnterpriseFooter, EnterpriseHeader } from './ui';

/** Full English-only enterprise campaign page body. */
export default function EnterpriseLanding() {
  return (
    <>
      <EnterpriseHeader />
      <main id="main-content">
        <Hero />
        <ProblemSection />
        <SolutionSection />
        <PricingSection />
        <FinalCta />
      </main>
      <EnterpriseFooter />
    </>
  );
}
