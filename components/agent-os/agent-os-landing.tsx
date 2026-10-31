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
 * Order: promise → OS model → architecture → problem → engagement → stack →
 * founder/demo → final CTA. The engagement block sits right after the SaaS
 * problem and before the infrastructure proof, so price follows the "why".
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
      <Stack copy={copy.stack} />
      <FounderDemo copy={copy.founderDemo} />
      <FinalCta copy={copy.final} />
    </>
  );
}
