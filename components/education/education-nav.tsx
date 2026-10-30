import type { EducationModule } from '@/data/education';

interface EducationNavProps {
  modules: EducationModule[];
}

/**
 * Jump navigation for the learning path.
 *
 * Desktop: a sticky contents column next to the card grid, like the docs
 * sidebar. Mobile: a single horizontally scrollable row of chips above the
 * cards — a full sidebar would eat half the screen and bring back horizontal
 * page scroll.
 *
 * Both variants are plain anchors, so jumping works without JavaScript.
 */
export function EducationNav({ modules }: EducationNavProps) {
  return (
    <>
      {/* py-2 keeps the scroll container from clipping the chips' focus ring. */}
      <nav
        aria-label="Modules"
        className="-mx-5 mb-6 overflow-x-auto px-5 py-2 [-ms-overflow-style:none] [scrollbar-width:none] sm:-mx-8 sm:px-8 lg:hidden [&::-webkit-scrollbar]:hidden"
      >
        <ul className="flex w-max gap-2">
          {modules.map((module) => (
            <li key={module.id}>
              <a
                href={`#${module.id}`}
                className="inline-flex whitespace-nowrap rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] font-medium text-agentos-muted transition-colors hover:border-agentos-muted hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                {module.navLabel ?? module.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <aside className="hidden lg:block">
        {/*
          `flex flex-col gap-0` is not decorative: globals.css sets a legacy
          `nav { display: flex; gap: 32px }` for the header, which would lay the
          "Contents" label and the module list out side by side here.
        */}
        <nav aria-label="Modules" className="sticky top-20 flex flex-col gap-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-agentos-subtle">
            Contents
          </p>
          <ul className="mt-3 space-y-1">
            {modules.map((module) => (
              <li key={module.id}>
                <a
                  href={`#${module.id}`}
                  className="block rounded-control px-2.5 py-2 text-[12.5px] leading-snug text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink"
                >
                  {module.navLabel ?? module.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
    </>
  );
}
