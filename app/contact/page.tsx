import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import ContactForm from '@/components/shop/contact-form';
import { buildMetadata } from '@/lib/meta';
import { loadDataJSON } from '@/lib/content';
import type { SiteConfig } from '@/lib/data-types';

export const metadata: Metadata = buildMetadata({
  title: 'Контакты',
  description: 'Расскажите о задаче — отвечу в течение рабочего дня. Форма, Telegram или WhatsApp.',
  path: '/contact',
  languages: { ru: '/contact', en: '/en/contact', 'x-default': '/contact' },
});

export default function ContactPage() {
  const site = loadDataJSON<SiteConfig>('site.json');
  const whatsapp = site.contacts.whatsapp ?? 'https://wa.me/995501442150';

  return (
    <>
      <main id="main-content">
      <SiteHeader />

      <section className="page-hero">
        <p className="eyebrow">/ Контакты</p>
        <h1>Расскажите<br /><span>о задаче.</span></h1>
        <p className="page-sub">Отвечу в течение рабочего дня. Удобный формат — форма на сайте, Telegram или WhatsApp.</p>
      </section>

      <section className="mx-auto max-w-[1100px] px-5 sm:px-8 space-y-12">
        <Reveal>
          <div className="contact-info">
            <div className="contact-links">
              <a href={site.contacts.telegram} target="_blank" rel="noreferrer">Telegram <span className="arrow">↗</span></a>
              <a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp {site.contacts.phone ?? '+995 501 442 150'} <span className="arrow">↗</span></a>
            </div>
            <div className="site-panel-status"><span className="status-dot" />Открыт к проектам</div>
          </div>
        </Reveal>
        <Reveal>
          <div id="contact-form" className="contact-form-block">
            <p className="eyebrow">/ Связь</p>
            <h3 className="contact-big-title">Оставьте<br />заявку</h3>
            <p className="contact-big-sub">Имя, контакт и задача — отвечу с планом работ. Если форма не откроется, напишите в Telegram или WhatsApp.</p>
            <ContactForm source="contact" />
          </div>
        </Reveal>
      </section>

      </main>
      <SiteFooter />
    </>
  );
}

