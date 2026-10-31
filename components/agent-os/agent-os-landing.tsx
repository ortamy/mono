import type { AgentOsLang } from './copy';
import { agentOsCopy } from './copy';
import Architecture from './architecture';
import FinalCta from './final-cta';
import Hero from './hero';
import Metaphor from './metaphor';
import Problem from './problem';
import Stack from './stack';

/**
 * Full landing body for /agent-os and /en/agent-os. Kept as one component so
 * the two routes cannot drift in section order; only the dictionary changes.
 */
export default function AgentOsLanding({ lang }: { lang: AgentOsLang }) {
  const copy = agentOsCopy(lang);

  return (
    <>
      <Hero copy={copy.hero} />
      <Metaphor copy={copy.metaphor} />
      <Architecture copy={copy.architecture} />
      <Problem copy={copy.problem} />
      <Stack copy={copy.stack} />
      <FinalCta copy={copy.final} />
    </>
  );
}
