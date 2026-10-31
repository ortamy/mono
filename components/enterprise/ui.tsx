import Link from 'next/link';
import Logo from '@/components/logo';
import { enterpriseCopy, type EnterpriseLang } from './copy';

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
 * Minimal campaign footer: legal + one direct channel.
 *
 * Both locales render the same component; `lang` selects the dictionary and the
 * home link, so the RU page points at `/` and the EN page at `/en`.
 */
export function EnterpriseFooter({ lang }: { lang: EnterpriseLang }) {
  const { footer } = enterpriseCopy(lang);
  const year = new Date().getFullYear();
  const home = lang === 'ru' ? '/' : '/en';
  const homeLabel = lang === 'ru' ? 'mono. — на главную' : 'mono. — home';
  const navLabel = lang === 'ru' ? 'Подвал' : 'Footer';

  return (
    <footer className="border-t border-agentos-line bg-agentos-bg">
      <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-12">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-[300px]">
            <Link
              href={home}
              aria-label={homeLabel}
              className="inline-flex whitespace-nowrap text-[16px] font-semibold tracking-[-0.6px] text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
            >
              <Logo mutedClassName="text-agentos-subtle" />
            </Link>
            <p className="mt-3 text-[12px] leading-[1.6] text-agentos-subtle">{footer.tagline}</p>
          </div>

          <nav aria-label={navLabel} className="flex flex-wrap gap-x-6 gap-y-3">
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
