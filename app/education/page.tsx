import type { Metadata } from 'next';
import Link from 'next/link';

import { LearningHub } from '@/components/education/learning-hub';
import SiteHeader from '@/components/site-header-server';
import { EDUCATION_META } from '@/data/education';
import { buildMetadata } from '@/lib/meta';

/**
 * Personal AI engineering hub.
 *
 * A documentation-style page, not a marketing landing: a short intro with an
 * overall progress bar, a jump navigation and one card per module. Content
 * still comes from `data/education.ts`; this route stays a server component for
 * metadata and the shared header, while the interactive part (lesson
 * checkboxes + localStorage progress) lives in `LearningHub`.
 *
 * The design is deliberately monochrome and typography-led — no images, no
 * gradients — to stay close to /docs.
 */
export const metadata: Metadata = buildMetadata({
  title: EDUCATION_META.title,
  description: EDUCATION_META.subtitle,
  path: '/education',
});

export default function EducationPage() {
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
        <LearningHub />
      </main>

      <footer lang="en" className="border-t border-agentos-line">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-8">
          <p className="font-mono text-[11px] text-agentos-subtle">/education — personal notes</p>
          <nav
            aria-label="Related pages"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-agentos-muted"
          >
            <Link href="/ai-agents/clinics-hotels" className="transition-colors hover:text-agentos-ink">
              Agentic landing
            </Link>
            <Link href="/admin/docs" className="transition-colors hover:text-agentos-ink">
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
