import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * EN twin of `/industries` — the index behind the "All industries" item in the
 * header. The three commercial landings themselves are still RU-only, so the
 * cards keep RU destinations (the same narrow exception as the EN industry
 * links in `lib/header-nav.ts`); all interface copy here is English.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Industries: AI agents for dental clinics, hotels and law firms',
  description:
    'Ready-made AI agents for your industry: a dental administrator, a hotel concierge and a law-firm intake assistant. No build-from-scratch project.',
  path: '/en/industries',
  languages: { ru: '/industries', en: '/en/industries', 'x-default': '/industries' },
});

interface IndustryCard {
  href: string;
  eyebrow: string;
  title: string;
  lead: string;
  price: string;
}

const CARDS: IndustryCard[] = [
  {
    href: '/for-dental',
    eyebrow: 'Dental clinics',
    title: 'Stop losing patients after hours',
    lead: 'An AI administrator answers enquiries in five seconds and books appointments 24/7.',
    price: '$1,000 setup + $300/mo',
  },
  {
    href: '/for-hotels',
    eyebrow: 'Hotels',
    title: 'Automate bookings and guest replies',
    lead: 'The concierge knows rooms, rates and transfers, and answers before the guest opens another tab.',
    price: '$1,000 setup + $300/mo',
  },
  {
    href: '/for-legal',
    eyebrow: 'Law firms',
    title: 'An AI intake assistant for your firm',
    lead: 'Screens new enquiries and prepares a short summary before the first call, so the lawyer starts informed.',
    price: '$1,500 setup + $500/mo',
  },
];

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export default function EnIndustriesPage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 pb-12 pt-10 sm:px-8 sm:pb-16 sm:pt-14">
            <nav aria-label="Breadcrumbs" className="flex flex-wrap items-center gap-2 text-meta text-agentos-subtle">
              <Link
                href="/en/"
                className="rounded-control transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink"
              >
                Home
              </Link>
              <span aria-hidden="true">/</span>
              <span className="text-agentos-ink">Industries</span>
            </nav>

            <p className="mt-8 text-eyebrow uppercase text-agentos-subtle">/ Solutions</p>
            <h1 className="mt-3 max-w-[760px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h1">
              AI agents that already know your industry
            </h1>
            <p className="mt-4 max-w-[620px] text-body leading-[1.65] text-agentos-muted">
              Scenarios for dental clinics, hotels and law firms: the agent answers the enquiry, books
              the client and hands the lead over. No build-from-scratch project.
            </p>
          </div>
        </section>

        <section aria-labelledby="industries-title" className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-12 sm:px-8 sm:py-16">
            <h2 id="industries-title" className="sr-only">
              Industries
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {CARDS.map((card) => (
                <Link
                  key={card.href}
                  href={card.href}
                  className="group flex flex-col rounded-agentos border border-agentos-line p-6 transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  <p className="text-eyebrow uppercase text-agentos-subtle">{card.eyebrow}</p>
                  <h3 className="mt-3 text-balance text-h3 font-semibold text-agentos-ink">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-small leading-[1.55] text-agentos-muted">{card.lead}</p>
                  <p className="mt-4 text-caption text-agentos-subtle">{card.price}</p>
                  <span className="mt-auto flex items-center gap-1 pt-6 text-ui font-medium text-agentos-ink">
                    View offer
                    <ArrowRight size={16} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="industries-cta-title">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-5 py-12 sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-16">
            <div>
              <h2 id="industries-cta-title" className="text-h3 font-semibold text-agentos-ink">
                Not your industry?
              </h2>
              <p className="mt-2 max-w-[520px] text-ui leading-[1.6] text-agentos-muted">
                We will shape a scenario for your business, show what the agent covers in the first
                week and estimate the rollout.
              </p>
            </div>
            <Link href="/en/contact" className={primaryButton}>
              Discuss task
              <ArrowRight size={16} strokeWidth={1.6} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
