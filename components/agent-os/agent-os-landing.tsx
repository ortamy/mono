import type { AgentOsLang } from './copy';
import { agentOsCopy } from './copy';
import Architecture from './architecture';
import Engagements from './engagements';
import FinalCta from './final-cta';
import FounderDemo from './founder-demo';
import Hero from './hero';
import Metaphor from './metaphor';
import Problem from './problem';
import Stack from './stack';

/**
 * Full landing body for /agent-os and /en/agent-os. Kept as one component so
 * the two routes cannot drift in section order; only the dictionary changes.
 *
 * Order: promise → OS model → architecture → problem → engagement →
 * founder/demo → final CTA → stack. The infrastructure proof sits last, right
 * above the footer: it answers the CTO's question after the business case, not
 * before it.
 */
export default function AgentOsLanding({ lang }: { lang: AgentOsLang }) {
  const copy = agentOsCopy(lang);

  return (
    <>
      <Hero copy={copy.hero} />
      <Metaphor copy={copy.metaphor} />
      <Architecture copy={copy.architecture} />
      <Problem copy={copy.problem} />
      <Engagements copy={copy.engagements} />
      <FounderDemo copy={copy.founderDemo} />
      <FinalCta copy={copy.final} />
      <Stack copy={copy.stack} />
    </>
  );
}
