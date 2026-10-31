import Link from 'next/link';
import { ArrowRight, Check, Download, Gift } from 'lucide-react';

import { FREEMIUM_COPY, FREE_TRIAL_MESSAGES } from '@/data/agent-packages';
import { publicPath } from '@/lib/site';
import { solutionsCopy, type SolutionsLang } from './copy';

/**
 * Freemium + knowledge-base template — rescued from the retired /product page.
 *
 * Why it lives here: it is the only self-serve onramp on the site (try the
 * concierge before paying, and a copy-paste knowledge base), and it is the
 * block that tests/marketing-freemium.test.mts pins. When /product became a
 * 301 stub the block moved into the hub instead of dying with the page.
 *
 * Two details are load-bearing and should not be "cleaned up":
 *  1. `TEMPLATE_HREF` is built by publicPath(): a bare <a href> is not rewritten
 *     under basePath, so on GitHub Pages the file would 404.
 *  2. `download={TEMPLATE_NAME}` gives the browser a filename — without it the
 *     exported .txt opens in a tab on some browsers.
 *
 * Russian title, lead and CTA come from the shared subscription catalogue
 * (data/agent-packages.ts), not from the solutions dictionary: the free-dialog
 * limit is counted there for the dashboard, and a second copy of the number
 * would drift. English has its own strings because there is no EN catalogue.
 */

const TEMPLATE_HREF = publicPath('/templates/business-base.txt');
const TEMPLATE_NAME = 'business-base.txt';

/**
 * RU bullets are inline: one of them is a contract with the freemium test
 * (`бесплатных диалогов до оплаты`), and the limit has to stay interpolated
 * from FREE_TRIAL_MESSAGES rather than typed as a number.
 */
const BULLETS_RU = [
  `${FREE_TRIAL_MESSAGES} бесплатных диалогов до оплаты`,
  'Карта не нужна на старте',
  'Остаток лимита виден в кабинете',
] as const;

const BULLETS_EN = [
  `${FREE_TRIAL_MESSAGES} free dialogs before you pay`,
  'No card needed to start',
  'The remaining limit is visible in the dashboard',
] as const;

/**
 * RU-подпись кнопки держим здесь, а не только в словаре: tests/marketing-
 * freemium.test.mts ищет именно эту строку в файле блока. Английская подпись
 * берётся из словаря — там своей копии нет.
 */
const TEMPLATE_CTA_RU = 'Скачать шаблон';

const TEMPLATE_BULLETS_RU = [
  'Услуги, цены, часы работы',
  'Правила записи и переноса',
  'Формат, который понимает консьерж',
] as const;

const TEMPLATE_BULLETS_EN = [
  'Services, prices and working hours',
  'Booking and rescheduling rules',
  'The format the concierge understands',
] as const;

export default function FreemiumBlock({ lang }: { lang: SolutionsLang }) {
  const copy = solutionsCopy(lang).freemium;
  const isEn = lang === 'en';

  const freemiumTitle = isEn ? copy.title : FREEMIUM_COPY.title;
  const freemiumLead = isEn ? copy.lead : FREEMIUM_COPY.lead;
  const freemiumCta = isEn ? copy.cta : FREEMIUM_COPY.cta;
  const freemiumBullets = isEn ? BULLETS_EN : BULLETS_RU;
  const templateBullets = isEn ? TEMPLATE_BULLETS_EN : TEMPLATE_BULLETS_RU;
  const templateCta = isEn ? copy.template.cta : TEMPLATE_CTA_RU;

  return (
    <section id="free" className="scroll-mt-20 border-b border-agentos-line">
      <div className="mx-auto grid max-w-[1100px] gap-4 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-2">
        <article className="flex flex-col rounded-agentos border border-agentos-ink bg-agentos-card p-6 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <span
              className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
              aria-hidden="true"
            >
              <Gift size={18} strokeWidth={1.5} />
            </span>
            <span className="whitespace-nowrap rounded-full bg-agentos-ink px-2.5 py-1 text-[11px] font-medium text-agentos-inverseInk">
              {copy.eyebrow}
            </span>
          </div>

          <h2 className="mt-5 text-[22px] font-semibold leading-[1.2] tracking-[-0.7px] text-agentos-ink sm:text-[26px]">
            {freemiumTitle}
          </h2>
          <p className="mt-3 text-[14px] leading-[1.65] text-agentos-muted">{freemiumLead}</p>

          <ul className="mt-5 flex-1 space-y-2.5">
            {freemiumBullets.map((item) => (
              <li key={item} className="flex gap-2.5 text-[14px] leading-[1.5] text-agentos-muted">
                <Check
                  size={14}
                  strokeWidth={2}
                  className="mt-1 shrink-0 text-agentos-ink"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <Link
            href={freemiumCta.href}
            className="mt-7 inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite"
          >
            {freemiumCta.label}
            <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </article>

        <article className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <span
              className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
              aria-hidden="true"
            >
              <Download size={18} strokeWidth={1.5} />
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-agentos-faint">
              {copy.template.label}
            </span>
          </div>

          <h2 className="mt-5 text-[22px] font-semibold leading-[1.2] tracking-[-0.7px] text-agentos-ink sm:text-[26px]">
            {copy.template.title}
          </h2>
          <p className="mt-3 text-[14px] leading-[1.65] text-agentos-muted">
            {copy.template.lead}
          </p>

          <ul className="mt-5 flex-1 space-y-2.5">
            {templateBullets.map((item) => (
              <li key={item} className="flex gap-2.5 text-[14px] leading-[1.5] text-agentos-muted">
                <Check
                  size={14}
                  strokeWidth={2}
                  className="mt-1 shrink-0 text-agentos-ink"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <a
            href={TEMPLATE_HREF}
            download={TEMPLATE_NAME}
            className="mt-7 inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line px-5 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
          >
            <Download size={14} strokeWidth={1.5} aria-hidden="true" />
            {templateCta}
          </a>
        </article>
      </div>
    </section>
  );
}
