import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { INDUSTRY_OFFERS, type IndustrySlug } from '@/data/industry-offers';
import { buildMetadata } from '@/lib/meta';

/**
 * `/industries` — индекс отраслевых решений.
 *
 * Появился вместе с новой шапкой 2026-11-10: пункт «Все отрасли» в меню не
 * может вести на удалённый /solutions или на хаб по размеру бизнеса — нужна
 * страница, которая честно показывает все три коммерческих лендинга. Сами
 * офферы не дублируются: тексты, цены и ссылки берутся из
 * data/industry-offers.ts, поэтому карточка и лендинг не могут разойтись.
 *
 * Страница индексируется и стоит в паре с /en/industries (hreflang ниже):
 * это точка входа для запроса «AI-агент для <отрасли>», а не служебная витрина.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Отрасли: AI-агенты для стоматологий, отелей и юристов',
  description:
    'Готовые AI-агенты под вашу отрасль: администратор для стоматологии, консьерж для отеля, помощник для юриста. Внедрение без проекта с нуля.',
  path: '/industries',
  languages: { ru: '/industries', en: '/en/industries', 'x-default': '/industries' },
});

/** Порядок карточек совпадает с порядком пунктов «Решения» в шапке. */
const ORDER: IndustrySlug[] = ['dental', 'hotels', 'legal'];

const primaryButton =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export default function IndustriesPage() {
  const offers = ORDER.map((slug) => INDUSTRY_OFFERS.find((offer) => offer.slug === slug)!);

  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 pb-12 pt-10 sm:px-8 sm:pb-16 sm:pt-14">
            <nav aria-label="Хлебные крошки" className="flex flex-wrap items-center gap-2 text-meta text-agentos-subtle">
              <Link
                href="/"
                className="rounded-control transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink"
              >
                Главная
              </Link>
              <span aria-hidden="true">/</span>
              <span className="text-agentos-ink">Отрасли</span>
            </nav>

            <p className="mt-8 text-eyebrow uppercase text-agentos-subtle">/ Решения</p>
            <h1 className="mt-3 max-w-[760px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h1">
              AI-агенты, которые уже знают вашу отрасль
            </h1>
            <p className="mt-4 max-w-[620px] text-body leading-[1.65] text-agentos-muted">
              Сценарии для стоматологий, отелей и юристов: агент отвечает клиенту, записывает его и
              передаёт заявку. Без проекта с нуля — внедрение на готовом продукте.
            </p>
          </div>
        </section>

        <section aria-labelledby="industries-title" className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-12 sm:px-8 sm:py-16">
            <h2 id="industries-title" className="sr-only">
              Отрасли
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {offers.map((offer) => (
                <Link
                  key={offer.slug}
                  href={offer.path}
                  className="group flex flex-col rounded-agentos border border-agentos-line p-6 transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  <p className="text-eyebrow uppercase text-agentos-subtle">{offer.hero.eyebrow}</p>
                  <h3 className="mt-3 text-balance text-h3 font-semibold text-agentos-ink">
                    {offer.hero.title}
                  </h3>
                  <p className="mt-2 text-small leading-[1.55] text-agentos-muted">{offer.hero.lead}</p>
                  <p className="mt-4 text-caption text-agentos-subtle">
                    {offer.pricing.setup} внедрение + {offer.pricing.monthly}
                  </p>
                  <span className="mt-auto flex items-center gap-1 pt-6 text-ui font-medium text-agentos-ink">
                    Посмотреть
                    <ArrowRight size={16} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="industries-cta-title">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-5 py-12 sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-16">
            <div>
              <h2 id="industries-cta-title" className="text-h3 font-semibold text-agentos-ink">
                Нет вашей отрасли?
              </h2>
              <p className="mt-2 max-w-[520px] text-ui leading-[1.6] text-agentos-muted">
                Соберём сценарий под ваш бизнес: покажем, какие задачи агент закрывает в первую
                неделю, и посчитаем стоимость внедрения.
              </p>
            </div>
            <Link href="/contact" className={primaryButton}>
              Обсудить задачу
              <ArrowRight size={16} strokeWidth={1.6} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
