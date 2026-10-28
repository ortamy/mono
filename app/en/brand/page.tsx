import type { Metadata } from 'next';
import Link from 'next/link';
import SiteHeader from '@/components/site-header';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import PageHero from '@/components/page-hero';
import { buildMetadata } from '@/lib/meta';

/**
 * /en/brand — английская версия страницы айдентики.
 *
 * Повторяет app/brand/page.tsx: тот же PageHero, та же сетка mini-card и
 * cta-strip из app/globals.css. Ссылки ведут только на /en/*, чтобы клиент не
 * проваливался в русскую версию из середины английского сайта.
 */

const SERVICES = [
  { num: '01', title: 'Logo', desc: 'A mark that is easy to recognise and remember in any medium.' },
  { num: '02', title: 'Identity system', desc: 'Colours, typography and graphics — one coherent visual language.' },
  { num: '03', title: 'Guidelines', desc: 'Usage rules so the identity stays consistent as the team grows.' },
  { num: '04', title: 'Packaging', desc: 'Packaging design that stands out on the shelf and in a photo.' },
];

export const metadata: Metadata = buildMetadata({
  title: 'Brand identity that people remember',
  description:
    'Logo, identity system, guidelines and packaging: one coherent image that builds trust across product, website and retail.',
  path: '/en/brand',
  languages: { ru: '/brand', en: '/en/brand', 'x-default': '/en/brand' },
});

export default function EnBrandPage() {
  return (
    <div lang="en">
      <main id="main-content">
        <SiteHeader />
        <PageHero
          eyebrow="/ Brand"
          title={
            <>
              A brand
              <br />
              <span>people remember</span>
            </>
          }
          sub="Identity and visual system — one coherent image that builds trust."
          cta={{ href: '/en/contact', label: 'Discuss project', primary: true }}
        />

        <section className="page-cards">
          <Reveal>
            <div className="section-heading">
              <p className="eyebrow">/ What I do</p>
              <h2>
                An image
                <br />
                <em>that stays with you.</em>
              </h2>
            </div>
          </Reveal>
          <div className="mx-auto max-w-[1100px] space-y-12 px-5 sm:px-8">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {SERVICES.map((item) => (
                <Reveal key={item.num}>
                  <div className="mini-card">
                    <span className="card-number">{item.num}</span>
                    <h3>{item.title}</h3>
                    <p>{item.desc}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section className="cta-strip">
          <Reveal>
            <h2>Shall we build a brand?</h2>
          </Reveal>
          <Reveal>
            <Link className="button button-light" href="/en/contact">
              Discuss project <span className="arrow">↗</span>
            </Link>
          </Reveal>
        </section>

        <SiteFooter lang="en" />
      </main>
    </div>
  );
}
