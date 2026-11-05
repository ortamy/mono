import type { AgenticLang } from './copy';
import { agenticCopy } from './copy';
import ArchitectureDiagram from './architecture-diagram';
import AuditSection from './audit-section';
import CtaBand from './cta-band';
import CtaTracking from './cta-tracking';
import DeterministicFlow from './deterministic-flow';
import FaqSection from './faq-section';
import Hero from './hero';
import HitlSection from './hitl-section';
import MarketStatsSection from './market-stats-section';
import ProblemSection from './problem-section';
import RoiCalculator from './roi-calculator';
import SolutionSection from './solution-section';
import StickyAuditBar from './sticky-audit-bar';
import TrustBar from './trust-bar';
import UseCasesSection from './use-cases-section';

/** Shared page body for /ai-agents/clinics-hotels (RU) and /en/ai-agents/clinics-hotels (EN). */
export default function AgenticLanding({ lang }: { lang: AgenticLang }) {
  const copy = agenticCopy(lang);

  return (
    <>
      <Hero lang={lang} />
      <TrustBar lang={lang} />
      <ProblemSection lang={lang} />
      <CtaBand lang={lang} variant="problem" />
      <ArchitectureDiagram lang={lang} />
      <DeterministicFlow lang={lang} />
      <CtaBand lang={lang} variant="architecture" />
      <HitlSection lang={lang} />
      <SolutionSection lang={lang} />
      <UseCasesSection lang={lang} />
      <CtaBand lang={lang} variant="useCases" />
      <MarketStatsSection lang={lang} />
      <RoiCalculator copy={copy.roi} lang={lang} />
      <FaqSection lang={lang} />
      <AuditSection lang={lang} />
      <StickyAuditBar label={copy.sticky.label} note={copy.sticky.note} />
      <CtaTracking lang={lang} />
    </>
  );
}
