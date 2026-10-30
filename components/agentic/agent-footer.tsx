import Link from 'next/link';

const FOOTER_LINKS = [
  { label: 'Privacy', href: '/en/privacy' },
  { label: 'Terms', href: '/en/terms' },
  { label: 'Contact', href: '/en/contact' },
];

export default function AgentFooter() {
  return (
    <footer className="ag-footer">
      <div className="ag-container ag-footer-inner">
        <div className="ag-footer-brand">
          <Link href="/" className="ag-logo" aria-label="mono. — home">
            mono<span className="ag-logo-dot">.</span>
          </Link>
          <span className="ag-footer-sep" aria-hidden="true" />
          <span className="ag-footer-note">Autonomous AI employees.</span>
        </div>

        <nav className="ag-footer-links" aria-label="Legal">
          {FOOTER_LINKS.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>

        <span className="ag-footer-note">© {new Date().getFullYear()} mono.</span>
      </div>
    </footer>
  );
}
