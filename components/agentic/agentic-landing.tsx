import type { AgenticLang } from './copy';
import ArchitectureDiagram from './architecture-diagram';
import FaqSection from './faq-section';
import FinalCta from './final-cta';
import Hero from './hero';
import HitlSection from './hitl-section';
import MarketStatsSection from './market-stats-section';
import ProblemSection from './problem-section';
import SolutionSection from './solution-section';
import TrustBar from './trust-bar';
import UseCasesSection from './use-cases-section';

/** Shared page body for /agentic (RU) and /en/agentic (EN). */
export default function AgenticLanding({ lang }: { lang: AgenticLang }) {
  return (
    <>
      <Hero lang={lang} />
      <TrustBar lang={lang} />
      <ProblemSection lang={lang} />
      <ArchitectureDiagram lang={lang} />
      <HitlSection lang={lang} />
      <SolutionSection lang={lang} />
      <UseCasesSection lang={lang} />
      <MarketStatsSection lang={lang} />
      <FaqSection lang={lang} />
      <FinalCta lang={lang} />
    </>
  );
}
