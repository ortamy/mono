import { buildMetadata } from '@/lib/meta';
import ContactForm from '@/components/shop/contact-form';
import siteKa from '@/data/site-ka.json';

export const metadata = buildMetadata({
  title: siteKa.footer.rights,
  description: 'Расскажите о задаче — отвечу в течение рабочего дня. Форма, Telegram или WhatsApp.',
  path: '/ka/contact',
});

export default function ContactPage() {
  return (
    <main id="main-content">
      <h1>Расскажите о задаче</h1>
      <p>Отвечу в течение рабочего дня. Удобный формат — форма на сайте, Telegram или WhatsApp.</p>
      <div>
        <a href="#" target="_blank" rel="noreferrer">Telegram</a>
        <a href="https://wa.me/995501442150" target="_blank" rel="noreferrer">WhatsApp +995 501 442 150</a>
      </div>
      <ContactForm source="contact" />
    </main>
  );
}