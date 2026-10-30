import type { Metadata } from 'next';
import Link from 'next/link';

import { EducationNav } from '@/components/education/education-nav';
import { ModuleCard } from '@/components/education/module-card';
import SiteHeader from '@/components/site-header-server';
import { EDUCATION_META, EDUCATION_MODULES } from '@/data/education';
import { buildMetadata } from '@/lib/meta';

/**
 * Personal AI engineering hub.
 *
 * A documentation-style page, not a marketing landing: a short intro, a jump
 * navigation and one card per module. All content comes from `data/education.ts`
 * so the page never has to be edited to add or reword a module. The design is
 * deliberately monochrome and typography-led — no images, no gradients, no
 * animation — to stay close to /docs.
 */
export const metadata: Metadata = buildMetadata({
  title: EDUCATION_META.title,
  description: EDUCATION_META.subtitle,
  path: '/education',
});

export default function EducationPage() {
  const topicCount = EDUCATION_MODULES.reduce((total, module) => total + module.topics.length, 0);

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      {/*
        The page content is English while the document root is `lang="ru"`
        (the site default). Spelling out the language here keeps screen readers
        and translation tools from pronouncing it as Russian; the site header
        above stays in the document language and is left untouched.
      */}
      <main id="main-content" lang="en">
        <section className="mx-auto max-w-[1080px] px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-agentos-subtle">
            {EDUCATION_META.eyebrow}
          </p>
          <h1 className="mt-4 max-w-[760px] text-balance text-[clamp(32px,4.6vw,48px)] font-semibold leading-[1.08] tracking-[-1.6px] text-agentos-ink sm:tracking-[-1.8px]">
            {EDUCATION_META.title}
          </h1>
          <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[16px]">
            {EDUCATION_META.subtitle}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[11px] uppercase tracking-[0.12em] text-agentos-subtle">
            <span>{String(EDUCATION_MODULES.length).padStart(2, '0')} modules</span>
            <span aria-hidden="true">·</span>
            <span>{topicCount} topics</span>
          </div>
        </section>

        <section className="mx-auto max-w-[1080px] px-5 pb-20 sm:px-8 sm:pb-24">
          {/* No `lg:items-start`: the aside must stretch to the card row so the
              sticky contents column has room to stick while the cards scroll. */}
          <div className="lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12">
            <EducationNav modules={EDUCATION_MODULES} />

            <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
              {EDUCATION_MODULES.map((module) => (
                <ModuleCard key={module.id} module={module} />
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer lang="en" className="border-t border-agentos-line">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-8">
          <p className="font-mono text-[11px] text-agentos-subtle">/education — personal notes</p>
          <nav
            aria-label="Related pages"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-agentos-muted"
          >
            <Link href="/agentic" className="transition-colors hover:text-agentos-ink">
              Agentic landing
            </Link>
            <Link href="/docs" className="transition-colors hover:text-agentos-ink">
              Documentation
            </Link>
            <Link href="/stack" className="transition-colors hover:text-agentos-ink">
              Stack
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
