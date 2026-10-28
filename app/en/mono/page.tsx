import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import { buildMetadata } from '@/lib/meta';

/**
 * /en/mono — английская версия витрины e-commerce (карточки маркетплейсов,
 * визуальные воронки, A/B-тесты).
 *
 * Разметка повторяет app/mono/page.tsx и использует те же глобальные классы
 * (page-hero, service-card, cta-strip, button): они живут в app/globals.css и
 * читают токены темы, поэтому английская страница выглядит и ведёт себя так же,
 * как русская. Отличаются только тексты, ссылки (/en/*) и canonical.
 */

const SERVICES = [
  {
    num: '01',
    title: 'Cover image',
    desc: 'The first impression that stops the scroll and leads to a purchase.',
  },
  {
    num: '02',
    title: 'Eight-slide funnel',
    desc: 'A consistent product story: from attention to a confident decision.',
  },
  {
    num: '03',
    title: 'A/B tests',
    desc: 'We test hypotheses and find the visual approach that earns more clicks.',
  },
];

export const metadata: Metadata = buildMetadata({
  title: 'E-commerce visuals that sell — marketplace cards and funnels',
  description:
    'Cover images, visual funnels and a consistent visual language for online stores and marketplaces. Design that helps the buyer choose your product.',
  path: '/en/mono',
  languages: { ru: '/mono', en: '/en/mono', 'x-default': '/en/mono' },
});

export default function EnMonoPage() {
  return (
    <div lang="en">
      <main id="main-content">
        <SiteHeader />

        <section className="page-hero">
          <p className="eyebrow">/ E-COMMERCE</p>
          <h1>
            Cards
            <span>that sell.</span>
          </h1>
          <p className="page-sub">
            Cover images, funnels and a visual language for marketplaces and online stores. Design that helps the buyer
            choose your product.
          </p>
          <div className="hero-actions">
            <a className="button button-light" href="/en/contact">
              Discuss project <span className="arrow">↗</span>
            </a>
            <a className="button button-ghost" href="#services">
              What’s included <span className="arrow">↓</span>
            </a>
          </div>
        </section>

        <section className="section services" id="services">
          <Reveal>
            <div className="section-heading">
              <p className="eyebrow">/ WHAT WE DO</p>
              <h2>
                Visuals
                <em>that work.</em>
              </h2>
            </div>
          </Reveal>
          <div className="mx-auto max-w-[1100px] space-y-12 px-5 sm:px-8">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {SERVICES.map((item) => (
                <Reveal key={item.num}>
                  <article className="service-card">
                    <span className="card-number">{item.num}</span>
                    <h3>{item.title}</h3>
                    <p>{item.desc}</p>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section className="contact section-line">
          <div className="contact-main">
            <p className="eyebrow">/ SHALL WE START?</p>
            <h2>
              Let us make your cards
              <em>stronger.</em>
            </h2>
            <p>Send a product link or tell us about the task.</p>
            <a className="button button-light" href="/en/contact">
              Discuss project <span className="arrow">↗</span>
            </a>
          </div>
        </section>

        <SiteFooter lang="en" />
      </main>
    </div>
  );
}
