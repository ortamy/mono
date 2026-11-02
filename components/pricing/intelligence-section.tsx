import Link from 'next/link';
import { ArrowUpRight, Check, MessageSquare } from 'lucide-react';

import { Card, Eyebrow } from '@/components/dashboard/ui';
import { IntelligenceBadge } from '@/components/ui/intelligence-badge';

/**
 * Секция «Уровни интеллекта» на /pricing и /en/pricing.
 *
 * Один компонент на две страницы: тексты уровней не должны разъехаться между
 * языками, а цены и состав живут здесь, а не в разметке каждой страницы.
 * Продуктовые имена (Standard / Mindful / Super Smart) не переводятся — это те
 * же слова, которые видит модель в промпте и оператор в карточке агента.
 *
 * Цены намеренно не придуманы: Mindful входит в Mid-Market, Super Smart — в
 * Enterprise, а как аддон к SMB оба продаются по счёту. Числа появятся здесь
 * только после решения по упаковке; выдуманная цифра в прайсе хуже «по запросу».
 */

const CONTACT_URL = 'https://t.me/mono_supporty';

type Lang = 'ru' | 'en';

const COPY: Record<Lang, {
  eyebrow: string;
  title: string;
  intro: string;
  cta: string;
  contact: string;
  note: string;
  levels: Array<{
    id: 'standard' | 'mindful' | 'super-smart';
    name: string;
    summary: string;
    price: string;
    features: string[];
  }>;
}> = {
  ru: {
    eyebrow: 'Уровни интеллекта',
    title: 'Глубина анализа — отдельная настройка',
    intro:
      'Standard входит в SMB. Mindful и Super Smart — аддон к любому тарифу: кабинет не меняется, меняется глубина разбора. Уровень выдаёт команда после счёта.',
    cta: 'Обсудить',
    contact: 'Контакты',
    note: 'Уровень не меняет тариф и не продлевает подписку: это отдельная настройка глубины. Визуальный аудит и конкуренты появляются в кабинете по мере готовности пайплайна.',
    levels: [
      {
        id: 'standard',
        name: 'Standard',
        summary: 'Короткий разбор: одна конкретная боль и AI-видимость.',
        price: 'Входит в SMB',
        features: [
          'Одна боль по фактам сайта',
          'Проверка, рекомендует ли ChatGPT',
          'Письмо на три предложения',
        ],
      },
      {
        id: 'mindful',
        name: 'Mindful',
        summary: 'Детальный разбор: визуальный аудит первого экрана.',
        price: 'Входит в Mid-Market',
        features: [
          'Всё из Standard',
          'Аудит мобильного первого экрана',
          'Одна сильнейшая находка в письме',
        ],
      },
      {
        id: 'super-smart',
        name: 'Super Smart',
        summary: 'Глубокий разбор: конкуренты и план следующего касания.',
        price: 'Входит в Enterprise',
        features: [
          'Всё из Mindful',
          'Сравнение с одним-двумя конкурентами',
          'План следующего касания в карточке',
        ],
      },
    ],
  },
  en: {
    eyebrow: 'Intelligence levels',
    title: 'Analysis depth is a separate setting',
    intro:
      'Standard is included in SMB. Mindful and Super Smart are add-ons on any plan: the dashboard stays the same, the depth of analysis changes. The team enables a level after an invoice.',
    cta: 'Discuss',
    contact: 'Contact',
    note: 'A level does not change your plan or extend a subscription: it is a separate depth setting. Visual audits and competitor data appear in the dashboard as the pipeline ships.',
    levels: [
      {
        id: 'standard',
        name: 'Standard',
        summary: 'Brief analysis: one concrete pain point and AI visibility.',
        price: 'Included in SMB',
        features: [
          'One pain point from site facts',
          'Whether ChatGPT recommends the business',
          'A three-sentence message',
        ],
      },
      {
        id: 'mindful',
        name: 'Mindful',
        summary: 'Detailed analysis: a visual audit of the first screen.',
        price: 'Included in Mid-Market',
        features: [
          'Everything in Standard',
          'Mobile first-screen audit',
          'The strongest finding in the message',
        ],
      },
      {
        id: 'super-smart',
        name: 'Super Smart',
        summary: 'Deep analysis: competitors and the next-touch plan.',
        price: 'Included in Enterprise',
        features: [
          'Everything in Mindful',
          'Comparison with one or two competitors',
          'A next-touch plan on the card',
        ],
      },
    ],
  },
};

export default function IntelligenceSection({ lang = 'ru' }: { lang?: Lang }) {
  const copy = COPY[lang];

  return (
    <section id="intelligence" aria-labelledby="intelligence-title" className="mt-16 scroll-mt-24">
      <div className="mx-auto max-w-[720px] text-center">
        <Eyebrow>{copy.eyebrow}</Eyebrow>
        <h2
          id="intelligence-title"
          className="mt-3 text-[26px] font-semibold leading-[1.15] tracking-[-0.8px] text-agentos-ink sm:text-[30px]"
        >
          {copy.title}
        </h2>
        <p className="mt-3 text-[14px] leading-[1.65] text-agentos-muted">{copy.intro}</p>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {copy.levels.map((level) => (
          <Card key={level.id} className="flex flex-col p-5">
            <div className="flex items-center justify-between gap-2">
              <IntelligenceBadge level={level.id} size="sm" />
              <span className="text-right text-[11px] leading-[1.4] text-agentos-subtle">
                {level.price}
              </span>
            </div>

            <h3 className="mt-3 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {level.name}
            </h3>
            <p className="mt-1.5 text-[12.5px] leading-[1.6] text-agentos-muted">
              {level.summary}
            </p>

            <ul className="mt-3 space-y-1.5 border-t border-agentos-line pt-3">
              {level.features.map((feature) => (
                <li key={feature} className="flex items-start gap-1.5 text-[12px] leading-[1.5] text-agentos-graphite">
                  <Check
                    size={12}
                    strokeWidth={2}
                    aria-hidden="true"
                    className="mt-[3px] shrink-0 text-agentos-upText"
                  />
                  {feature}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <p className="mx-auto mt-5 max-w-[760px] text-[12px] leading-[1.6] text-agentos-subtle">
        {copy.note}
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <a
          href={CONTACT_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          <MessageSquare size={14} strokeWidth={1.8} aria-hidden="true" />
          {copy.cta}
        </a>
        <Link
          href={lang === 'ru' ? '/contact' : '/en/contact'}
          className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          {copy.contact}
          <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
