import type { Metadata } from 'next';
import { ArrowUpRight } from 'lucide-react';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import EnContactForm from '@/components/en/en-contact-form';
import { buildMetadata } from '@/lib/meta';
import { loadDataJSON } from '@/lib/content';
import type { SiteConfig } from '@/lib/data-types';
import { EMAIL } from '@/lib/header-nav';

/**
 * /en/contact — английская страница контактов с работающей формой.
 *
 * Разметка повторяет /contact: одна секция с сеткой, слева заголовок,
 * короткий подзаголовок и прямые каналы (Telegram/WhatsApp), справа — форма
 * с уменьшенным заголовком. На мобильных колонки складываются в прежнем
 * порядке. Форма — components/en/en-contact-form.tsx с source='en_landing'.
 * Контакты берутся из data/site.json: Telegram и WhatsApp у сайта одни для
 * всех локалей.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Contact',
  description:
    'Tell me about the task — I reply within one business day. Use the form, Telegram, WhatsApp or email.',
  path: '/en/contact',
  languages: { ru: '/contact', en: '/en/contact', 'x-default': '/contact' },
});

export default function EnContactPage() {
  const site = loadDataJSON<SiteConfig>('site.json');
  const whatsapp = site.contacts.whatsapp ?? 'https://wa.me/995501442150';
  // Номер-фолбэк вынесен из JSX: внутри подписи кнопки WhatsApp он читался бы
  // как часть текста действия (4 слова), а это контакт, а не CTA.
  const phoneFallback = '+995 501 442 150';

  return (
    <div lang="en">
      <SiteHeader />

      <main id="main-content">
        <section className="mx-auto max-w-[1100px] px-5 pb-10 pt-8 sm:px-8 sm:pb-14 sm:pt-12">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:items-start lg:gap-12">
            <Reveal className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ Contact</p>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-1.4px] text-agentos-ink">
                Tell me <span className="text-agentos-muted">about the task.</span>
              </h1>
              <p className="mt-4 max-w-[420px] text-[15px] leading-[1.55] text-agentos-muted">
                I reply within one business day. Form, Telegram, WhatsApp or email — whatever is easier.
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
                  aria-label="Send an email"
                  className="group inline-flex h-11 items-center justify-between gap-4 rounded-control border border-agentos-line bg-agentos-card px-4 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  Email {EMAIL}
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
                Open to projects
              </p>
            </Reveal>

            <Reveal className="min-w-0">
              <div id="contact-form" className="scroll-mt-24">
                <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ Get in touch</p>
                <h2 className="mt-2.5 text-2xl font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink">
                  Leave a request
                </h2>
                <p className="mt-2 max-w-[380px] text-[13px] leading-[1.55] text-agentos-muted">
                  Name, contact and task — I&apos;ll reply with a plan of work.
                </p>
                <div className="mt-5">
                  <EnContactForm source="en_landing" />
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
