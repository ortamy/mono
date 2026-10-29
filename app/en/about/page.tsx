import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import { buildMetadata } from '@/lib/meta';

/**
 * /en/about — английская копия /about.
 *
 * Разметка и классы те же, что у русской страницы (.page-hero, .page-cards,
 * .mini-card, .cta-strip, .tags): стили живут в app/globals.css и учитывают
 * тему, поэтому переводится только текст. Все внутренние ссылки — /en/*.
 */
export const metadata: Metadata = buildMetadata({
  title: 'About — design that works',
  description:
    'A product designer with a data bias: interfaces for e-commerce and SaaS that grow conversion and cut support cost.',
  path: '/en/about',
  languages: { ru: '/about', en: '/en/about', 'x-default': '/en/about' },
});

const PRINCIPLES = [
  {
    num: '01',
    title: 'A clear task',
    desc: 'I start with the product, the competition and the audience — then I get to design.',
  },
  {
    num: '02',
    title: 'Fast iterations',
    desc: 'I show interim options and adjust them based on your feedback.',
  },
  {
    num: '03',
    title: 'Revisions included',
    desc: 'I take the result to an exact match with the task, with no extra charges for small changes.',
  },
  {
    num: '04',
    title: 'Honest timelines',
    desc: 'I name realistic deadlines and keep them — predictability matters more than loud promises.',
  },
];

const TOOLS = ['Figma', 'Marketplaces', 'Infographics', 'AI tools', 'Prototyping', 'A/B tests'];

export default function EnAboutPage() {
  return (
    <div lang="en">
      <SiteHeader />

      <main id="main-content">
        <section className="page-hero about-hero">
          <p className="eyebrow">/ About</p>
          <h1>Design is<br /><span>not decoration.</span></h1>
          <p className="page-sub">
            I combine visual taste, marketing and attention to detail so that every piece solves a
            specific task: attracts attention, explains the product and leads to a purchase.
          </p>
        </section>

        <section className="page-cards">
          <Reveal>
            <div className="section-heading">
              <p className="eyebrow">/ Principles</p>
              <h2>How I work.</h2>
            </div>
          </Reveal>
          <div className="mx-auto max-w-[1100px] px-5 sm:px-8 space-y-12">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {PRINCIPLES.map((p) => (
                <Reveal key={p.num}>
                  <div className="mini-card">
                    <span className="card-number">{p.num}</span>
                    <h3>{p.title}</h3>
                    <p>{p.desc}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
          <Reveal>
            <div className="tools-line">
              <p className="eyebrow">/ Tools</p>
              <div className="tags">
                {TOOLS.map((tool) => (
                  <span key={tool}>{tool}</span>
                ))}
              </div>
            </div>
          </Reveal>
        </section>

        <section className="cta-strip">
          <Reveal><h2>Want to work together?</h2></Reveal>
          <Reveal><a className="button button-light" href="/en/contact/">Contact me <span className="arrow">↗</span></a></Reveal>
        </section>
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
