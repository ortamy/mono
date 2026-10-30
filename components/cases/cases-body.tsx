import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { TELEGRAM } from '@/lib/header-nav';
import { caseCards, type CasesLang } from '@/lib/cases';

/**
 * Тело страницы /cases: честная витрина живых демо и продуктовых сценариев.
 *
 * Отдельный компонент, чтобы RU- и EN-страницы не разъезжались: данные карточек
 * лежат в lib/cases.ts, шапку/подвал рендерят сами страницы. Никаких клиентских
 * логотипов и выдуманных метрик — только рабочие ссылки.
 */

const COPY: Record<
  CasesLang,
  {
    eyebrow: string;
    title: string;
    lead: string;
    badge: string;
    cta: string;
    note: string;
    contactTitle: string;
    contactText: string;
    contactCta: string;
  }
> = {
  ru: {
    eyebrow: '/ Industry solutions',
    title: 'Кейсы',
    lead: 'Живые демо и продуктовые сценарии, которые можно открыть и проверить прямо сейчас. Без выдуманных клиентов и метрик.',
    badge: 'Демо · не клиентские проекты',
    cta: 'Смотреть демо',
    note: 'Это не портфолио клиентов: у студии пока нет публичных кейсов, поэтому мы показываем работающие демо и сценарии внедрения. Когда появятся клиентские проекты, добавим их отдельно.',
    contactTitle: 'Нужен похожий сценарий?',
    contactText: 'Разберём задачу и предложим формат: готовый консьерж, голосовой AI или внедрение под ключ.',
    contactCta: 'Обсудить проект',
  },
  en: {
    eyebrow: '/ Industry solutions',
    title: 'Cases',
    lead: 'Live demos and product scenarios you can open and test right now. No invented clients and no made-up metrics.',
    badge: 'Demos · not client projects',
    cta: 'View Demo',
    note: 'This is not a client portfolio: the studio has no public client cases yet, so we show working demos and implementation scenarios. Client projects will be added separately when they go public.',
    contactTitle: 'Need a similar scenario?',
    contactText: 'Tell us the task and we will suggest the right format: a ready concierge, voice AI or turnkey implementation.',
    contactCta: 'Discuss project',
  },
};

export default function CasesBody({ lang }: { lang: CasesLang }) {
  const copy = COPY[lang];
  const cards = caseCards(lang);

  return (
    <main id="main-content">
      <section className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
          <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{copy.eyebrow}</p>
          <h1 className="mt-4 text-[38px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[54px]">
            {copy.title}
          </h1>
          <p className="mt-5 max-w-[620px] text-[16px] leading-[1.65] text-agentos-muted sm:text-[17px]">{copy.lead}</p>
          <span className="mt-7 inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
            <Sparkles size={13} strokeWidth={1.7} aria-hidden="true" />
            {copy.badge}
          </span>
        </div>
      </section>

      <section className="border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => (
              <article
                key={card.slug}
                className="group flex h-full flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card transition-colors hover:border-agentos-ink"
              >
                <Link
                  href={card.href}
                  className="relative block aspect-[16/10] overflow-hidden border-b border-agentos-line bg-agentos-soft"
                  aria-label={card.title}
                >
                  <Image
                    src={card.image}
                    alt={card.imageAlt}
                    fill
                    sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <span className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/60 bg-black/25 text-white backdrop-blur-sm">
                    <ArrowUpRight size={15} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                </Link>

                <div className="flex flex-1 flex-col p-5 sm:p-6">
                  <h2 className="text-[19px] font-semibold leading-[1.25] tracking-[-0.4px] text-agentos-ink">
                    {card.title}
                  </h2>
                  <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{card.description}</p>
                  <Link
                    href={card.href}
                    className="mt-6 inline-flex h-10 self-start items-center justify-center gap-2 rounded-control border border-agentos-line px-4 text-[13px] font-medium text-agentos-ink transition-colors hover:border-agentos-ink hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    {copy.cta}
                    <ArrowRight size={14} strokeWidth={1.7} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>

          <p className="mt-8 max-w-[760px] text-[12px] leading-[1.6] text-agentos-faint">{copy.note}</p>
        </div>
      </section>

      <section>
        <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-5 py-14 sm:px-8 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-[26px] font-semibold leading-[1.12] tracking-[-1px] text-agentos-ink sm:text-[34px]">
              {copy.contactTitle}
            </h2>
            <p className="mt-3 max-w-[520px] text-[15px] leading-[1.65] text-agentos-muted">{copy.contactText}</p>
          </div>
          <a
            href={TELEGRAM}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {copy.contactCta}
            <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
          </a>
        </div>
      </section>
    </main>
  );
}
