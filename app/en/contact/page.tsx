import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import EnContactForm from '@/components/en/en-contact-form';
import { buildMetadata } from '@/lib/meta';
import { loadDataJSON } from '@/lib/content';
import type { SiteConfig } from '@/lib/data-types';

/**
 * /en/contact — английская страница контактов с работающей формой.
 *
 * Разметка повторяет /contact (contact-info, contact-form-block), форма —
 * components/en/en-contact-form.tsx с source='en_landing'. Контакты берутся из
 * data/site.json: Telegram и WhatsApp у сайта одни для всех локалей.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Contact',
  description:
    'Tell me about the task — I reply within one business day. Use the form, Telegram or WhatsApp.',
  path: '/en/contact',
  languages: { ru: '/contact', en: '/en/contact', 'x-default': '/en/contact' },
});

export default function EnContactPage() {
  const site = loadDataJSON<SiteConfig>('site.json');
  const whatsapp = site.contacts.whatsapp ?? 'https://wa.me/995501442150';

  return (
    <div lang="en">
      <SiteHeader />

      <main id="main-content">
        <section className="page-hero">
          <p className="eyebrow">/ Contact</p>
          <h1>Tell me<br /><span>about the task.</span></h1>
          <p className="page-sub">
            I reply within one business day. Use the form on this page, Telegram or WhatsApp —
            whatever is easier for you.
          </p>
        </section>

        <section className="mx-auto max-w-[1100px] px-5 sm:px-8 space-y-12">
          <Reveal>
            <div className="contact-info">
              <div className="contact-links">
                <a href={site.contacts.telegram} target="_blank" rel="noreferrer">
                  Telegram <span className="arrow">↗</span>
                </a>
                <a href={whatsapp} target="_blank" rel="noreferrer">
                  WhatsApp {site.contacts.phone ?? '+995 501 442 150'} <span className="arrow">↗</span>
                </a>
              </div>
              <div className="site-panel-status"><span className="status-dot" />Open to projects</div>
            </div>
          </Reveal>
          <Reveal>
            <div id="contact-form" className="contact-form-block">
              <p className="eyebrow">/ Get in touch</p>
              <h3 className="contact-big-title">Leave a<br />request</h3>
              <p className="contact-big-sub">
                Name, contact and task — I&apos;ll reply with a plan of work. If the form fails,
                message me on Telegram or WhatsApp.
              </p>
              <EnContactForm source="en_landing" />
            </div>
          </Reveal>
        </section>
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
