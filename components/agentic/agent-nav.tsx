import Link from 'next/link';

/**
 * Page-local navigation for the campaign landing.
 *
 * Deliberately not `SiteHeader`: that header is a light glass surface shared by
 * the rest of the site, and the brief forbids touching global UI. This bar only
 * renders here, keeps the brand mark, adds in-page anchors and a short CTA.
 */
const SECTION_LINKS = [
  { label: 'Problem', href: '#problem' },
  { label: 'Solution', href: '#solution' },
  { label: 'Use cases', href: '#use-cases' },
  { label: 'FAQ', href: '#faq' },
];

export default function AgentNav() {
  return (
    <header className="ag-nav">
      <div className="ag-nav-inner">
        <Link href="/" className="ag-logo" aria-label="mono. — home">
          mono<span className="ag-logo-dot">.</span>
        </Link>

        <nav className="ag-nav-links" aria-label="Page sections">
          {SECTION_LINKS.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>

        <Link href="/en/contact" className="ag-btn ag-btn--sm">
          Book audit
        </Link>
      </div>
    </header>
  );
}
