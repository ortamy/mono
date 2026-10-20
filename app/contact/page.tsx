import type { Metadata } from 'next';
import UnifiedHeader from '@/components/navigation/unified-header';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import ContactForm from '@/components/shop/contact-form';
import { buildMetadata } from '@/lib/meta';

export const metadata: Metadata = buildMetadata({
  title: 'Контакты',
  description: 'Расскажите о задаче — отвечу в течение рабочего дня. Форма или Telegram.',
  path: '/contact',
});

export default function ContactPage() {
  return (
    <main id="main-content">
      <UnifiedHeader section="contact" variant="dark" requestHref="#contact-form" requestLabel="Оставить заявку" />

      <section className="page-hero">
        <p className="eyebrow">/ Контакты</p>
        <h1>Расскажите<br /><span>о задаче.</span></h1>
        <p className="page-sub">Отвечу в течение рабочего дня. Удобный формат — форма на сайте, Telegram или короткий созвон.</p>
      </section>

      <section className="contact-grid">
        <Reveal>
          <div className="contact-info">
            <div className="contact-links">
              <a href="https://t.me/ortamy" target="_blank" rel="noreferrer">Telegram <span className="arrow">↗</span></a>
            </div>
            <div className="site-panel-status"><span className="status-dot" />Открыт к проектам</div>
          </div>
        </Reveal>
        <Reveal>
          <div id="contact-form" className="contact-form-block">
            <p className="eyebrow">/ Связь</p>
            <h3 className="contact-big-title">Оставьте<br />заявку</h3>
            <p className="contact-big-sub">Имя, контакт и задача — отвечу с планом работ. Если форма не откроется, напишите в Telegram.</p>
            <ContactForm source="contact" />
          </div>
        </Reveal>
      </section>

      <SiteFooter />
    </main>
  );
}
