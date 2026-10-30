import type { AboutLang } from './copy';
import FinalCta from './final-cta';
import Hero from './hero';
import PhilosophySection from './philosophy-section';
import PrinciplesSection from './principles-section';

/** Shared page body for /about (RU) and /en/about (EN). */
export default function AboutLanding({ lang }: { lang: AboutLang }) {
  return (
    <>
      <Hero lang={lang} />
      <PhilosophySection lang={lang} />
      <PrinciplesSection lang={lang} />
      <FinalCta lang={lang} />
    </>
  );
}
