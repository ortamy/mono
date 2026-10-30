import { agenticCopy, type AgenticLang } from './copy';

/**
 * Thin trust strip under the hero: the four integrations most leads already
 * run. Deliberately text-only — no vendor logos — so the monochrome page stays
 * quiet and the row reads as one sentence instead of a logo wall.
 */
export default function TrustBar({ lang }: { lang: AgenticLang }) {
  const { trustBar } = agenticCopy(lang);

  return (
    <section aria-label={trustBar.ariaLabel} className="border-y border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-4 sm:px-8">
        <p className="text-center text-sm text-agentos-subtle">
          {trustBar.label} {trustBar.items.join(', ')}
        </p>
      </div>
    </section>
  );
}
