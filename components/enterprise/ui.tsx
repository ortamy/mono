import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import Logo from '@/components/logo';
import ThemeToggle from '@/components/theme-toggle';
import { cn } from '@/lib/utils';
import { enterpriseCopy } from './copy';

/**
 * Section header used by every block of the enterprise page: numbered eyebrow,
 * rule, tight H2 and an optional lead. Numbering is decorative (the H2 carries
 * the section name), so it stays in the faint text role.
 */
export function SectionHeading({
  id,
  index,
  label,
  title,
  lead,
}: {
  id: string;
  index: string;
  label: string;
  title: string;
  lead?: string;
}) {
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="text-[11px] font-medium tabular-nums text-agentos-subtle" aria-hidden="true">
          {index}
        </span>
        <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          {label}
        </span>
      </div>
      <h2
        id={id}
        className="mt-6 max-w-[780px] text-balance text-[32px] font-semibold leading-[1.06] tracking-[-1.6px] text-agentos-ink sm:text-[44px]"
      >
        {title}
      </h2>
      {lead ? (
        <p className="mt-5 max-w-[600px] text-pretty text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
          {lead}
        </p>
      ) : null}
    </>
  );
}

/**
 * Campaign chrome for /enterprise.
 *
 * The shared SiteHeader derives its locale from the pathname; on /enterprise
 * that resolves to Russian, which would put a Russian menu and CTA on an
 * English page. This landing page therefore carries focused chrome: brand link,
 * three in-page anchors, theme toggle and one English CTA.
 */
export function EnterpriseHeader() {
  const { nav } = enterpriseCopy;
  const cta = nav.cta;

  return (
    <header className="sticky top-0 z-40 border-b border-agentos-line bg-agentos-bg">
      <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/en"
          aria-label="mono. — home"
          className="whitespace-nowrap text-[16px] font-semibold tracking-[-0.6px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          <Logo
            section="enterprise"
            mutedClassName="text-agentos-subtle"
            sectionClassName="hidden sm:inline"
          />
        </Link>

        <nav aria-label="Enterprise" className="hidden items-center gap-7 lg:flex">
          {nav.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-[13px] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle labelDark={nav.themeDark} labelLight={nav.themeLight} />
          <a
            href={cta.href}
            target="_blank"
            rel="noreferrer"
            className={cn(
              'group inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[13px] font-medium text-agentos-inverseInk',
              'transition-colors hover:bg-agentos-graphite',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
            )}
          >
            {cta.label}
            <ArrowUpRight
              size={14}
              strokeWidth={1.8}
              aria-hidden="true"
              className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </a>
        </div>
      </div>
    </header>
  );
}

/** Minimal English footer for the campaign page: legal + one direct channel. */
export function EnterpriseFooter() {
  const { footer } = enterpriseCopy;
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-agentos-line bg-agentos-bg">
      <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-12">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-[300px]">
            <Link
              href="/en"
              aria-label="mono. — home"
              className="inline-flex whitespace-nowrap text-[16px] font-semibold tracking-[-0.6px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
            >
              <Logo mutedClassName="text-agentos-subtle" />
            </Link>
            <p className="mt-3 text-[12px] leading-[1.6] text-agentos-subtle">{footer.tagline}</p>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-3">
            {footer.links.map((link) => {
              const external = 'external' in link && link.external;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
                  className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
                >
                  {link.label}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-agentos-line pt-5 text-[11px] text-agentos-subtle sm:flex-row sm:items-center sm:justify-between">
          <span>© {year} mono.</span>
          <span>{footer.rights}</span>
        </div>
      </div>
    </footer>
  );
}
