import type { Metadata } from 'next';
import { ArrowUpRight } from 'lucide-react';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import ContactForm from '@/components/shop/contact-form';
import { buildMetadata } from '@/lib/meta';
import { loadDataJSON } from '@/lib/content';
import type { SiteConfig } from '@/lib/data-types';
import { EMAIL } from '@/lib/header-nav';

export const metadata: Metadata = buildMetadata({
  title: 'Контакты',
  description: 'Расскажите о задаче — отвечу в течение рабочего дня. Форма, Telegram, WhatsApp или почта.',
  path: '/contact',
  languages: { ru: '/contact', en: '/en/contact', 'x-default': '/contact' },
});

export default function ContactPage() {
  const site = loadDataJSON<SiteConfig>('site.json');
  const whatsapp = site.contacts.whatsapp ?? 'https://wa.me/995501442150';
  // Номер-фолбэк вынесен из JSX: внутри подписи кнопки WhatsApp он читался бы
  // как часть текста действия (4 слова), а это контакт, а не CTA.
  const phoneFallback = '+995 501 442 150';

  return (
    <>
      <main id="main-content">
        <SiteHeader />

        <section className="mx-auto max-w-[1100px] px-5 pb-10 pt-8 sm:px-8 sm:pb-14 sm:pt-12">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:items-start lg:gap-12">
            <Reveal className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ Контакты</p>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-1.4px] text-agentos-ink">
                Расскажите <span className="text-agentos-muted">о задаче.</span>
              </h1>
              <p className="mt-4 max-w-[420px] text-[15px] leading-[1.55] text-agentos-muted">
                Отвечу в течение рабочего дня. Форма на сайте, Telegram или WhatsApp.
              </p>

              <div className="mt-7 flex flex-col gap-2.5">
                <a
                  href={site.contacts.telegram}
                  target="_blank"
                  rel="noreferrer"
                  className="group inline-flex h-11 items-center justify-between gap-4 rounded-control border border-agentos-line bg-agentos-card px-4 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  Telegram
                  <ArrowUpRight
                    size={15}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="text-agentos-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                  />
                </a>
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noreferrer"
                  className="group inline-flex h-11 items-center justify-between gap-4 rounded-control border border-agentos-line bg-agentos-card px-4 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  WhatsApp {site.contacts.phone ?? phoneFallback}
                  <ArrowUpRight
                    size={15}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="text-agentos-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                  />
                </a>
                <a
                  href={`mailto:${EMAIL}`}
                  aria-label="Написать на почту"
                  className="group inline-flex h-11 items-center justify-between gap-4 rounded-control border border-agentos-line bg-agentos-card px-4 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  Почта {EMAIL}
                  <ArrowUpRight
                    size={15}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="text-agentos-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                  />
                </a>
              </div>

              <p className="mt-5 inline-flex items-center gap-2 text-[12px] text-agentos-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
                Открыт к проектам
              </p>
            </Reveal>

            <Reveal className="min-w-0">
              <div id="contact-form" className="scroll-mt-24">
                <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ Связь</p>
                <h2 className="mt-2.5 text-2xl font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink">
                  Оставьте заявку
                </h2>
                <p className="mt-2 max-w-[380px] text-[13px] leading-[1.55] text-agentos-muted">
                  Имя, контакт и задача — отвечу с планом работ.
                </p>
                <div className="mt-5">
                  <ContactForm source="contact" />
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
