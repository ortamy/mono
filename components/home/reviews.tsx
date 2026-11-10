import { Star } from 'lucide-react';

import type { MarketplaceLang } from '@/components/marketplace/copy';
import { ReviewsJsonLd } from '@/components/seo/json-ld';

/**
 * «Отзывы» на главной — социальное доказательство между тарифами и словом
 * основателя.
 *
 * Зачем блок: витрина продаёт подписку, и перед FAQ человеку нужен ответ
 * «кому это уже помогло». Три карточки по ролям — основатель SEO-агентства,
 * маркетолог, владелец клиники — показывают один и тот же сюжет: сканер нашёл
 * провал, правка вернула сайт в ответы AI. Стиль — волосяные карточки
 * `bg-agentos-card` без теней и стекла (docs/ui/RULES.md §2), кнопок нет,
 * поэтому лимит §1 не задействован.
 *
 * Server Component: данных и обработчиков нет, блок остаётся в сыром HTML —
 * это важно и для answer engine (видимый текст «Отзывы» — сигнал проверки
 * `reviews`), и для статического экспорта.
 *
 * **Перед публичным запуском** тексты нужно заменить реальными отзывами с
 * согласием авторов: сейчас это демонстрационные цитаты под скриншот кейса.
 * Структура `items` намеренно совпадает с `ReviewJsonLdItem`, чтобы видимая
 * карточка и Schema.org-разметка не разъезжались.
 */
interface ReviewCopy {
  quote: string;
  name: string;
  role: string;
  initials: string;
  rating: number;
  /** Оценка в формате локали: `5,0` в RU и `5.0` в EN. */
  ratingLabel: string;
}

const COPY: Record<MarketplaceLang, {
  eyebrow: string;
  title: string;
  lead: string;
  ratingMax: string;
  items: readonly ReviewCopy[];
}> = {
  ru: {
    eyebrow: '/ Отзывы',
    title: 'Отзывы клиентов',
    lead: 'Три истории о том, как сайт перестал быть невидимым для AI-поиска: нашли провал, исправили разметку, получили цитирование.',
    ratingMax: '5',
    items: [
      {
        quote:
          '«Клиенты всё чаще спрашивают, почему ChatGPT рекомендует конкурентов. Аудит показал: дело не в ссылках, а в разметке и структуре ответов. Первые правки заняли вечер, а не квартал.»',
        name: 'Анна Ковалёва',
        role: 'Основатель SEO-агентства',
        initials: 'АК',
        rating: 5,
        ratingLabel: '5,0',
      },
      {
        quote:
          '«Раньше видимость мерили только в Google. Теперь вижу, попадает ли бренд в ответы ChatGPT и Perplexity, где теряется цитируемость и что править первым.»',
        name: 'Дмитрий Соколов',
        role: 'Маркетолог',
        initials: 'ДС',
        rating: 5,
        ratingLabel: '5,0',
      },
      {
        quote:
          '«Сайт был красивым для людей и нечитаемым для AI-поиска: ни FAQ, ни структурированных данных. После правок клиника начала появляться в ответах по запросам о лечении.»',
        name: 'Ирина Геладзе',
        role: 'Владелец клиники',
        initials: 'ИГ',
        rating: 5,
        ratingLabel: '5,0',
      },
    ],
  },
  en: {
    eyebrow: '/ Reviews',
    title: 'Client reviews',
    lead: 'Three stories of a site that stopped being invisible to AI search: find the gap, fix the markup, earn the citation.',
    ratingMax: '5',
    items: [
      {
        quote:
          '“Clients keep asking why ChatGPT recommends their competitors. The audit showed the problem is not links but markup and answer structure. The first fixes took an evening, not a quarter.”',
        name: 'Anna Kovaleva',
        role: 'SEO agency founder',
        initials: 'AK',
        rating: 5,
        ratingLabel: '5.0',
      },
      {
        quote:
          '“We used to measure visibility in Google only. Now I can see whether the brand shows up in ChatGPT and Perplexity answers, where citations are lost and what to fix first.”',
        name: 'Dmitry Sokolov',
        role: 'Marketer',
        initials: 'DS',
        rating: 5,
        ratingLabel: '5.0',
      },
      {
        quote:
          '“The clinic site looked good to people and was unreadable to AI search: no FAQ, no structured data. After the fixes the clinic started appearing in answers about treatment.”',
        name: 'Irina Geladze',
        role: 'Clinic owner',
        initials: 'IG',
        rating: 5,
        ratingLabel: '5.0',
      },
    ],
  },
};

export default function Reviews({ lang }: { lang: MarketplaceLang }) {
  const copy = COPY[lang];

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="scroll-mt-20 border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.eyebrow}</p>

        <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <h2
            id="reviews-title"
            className="max-w-[620px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h2-lg"
          >
            {copy.title}
          </h2>
          <p className="max-w-[440px] text-body leading-[1.65] text-agentos-muted">{copy.lead}</p>
        </div>

        {/* Ряд из трёх карточек: на 375 px — одна колонка, действие и подпись
            автора прижаты к низу (`mt-auto`), чтобы подписи стояли на одной
            линии при разной длине цитаты (RULES §6.1). */}
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {copy.items.map((item) => (
            <figure
              key={item.name}
              className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-6"
            >
              <p className="flex items-center gap-1.5 text-caption text-agentos-muted">
                {/* Заливка иконок запрещена (RULES §5): звезда — только обводка. */}
                <Star size={16} strokeWidth={1.6} className="text-agentos-ink" aria-hidden="true" />
                <span className="tabular-nums text-agentos-ink">{item.ratingLabel}</span>
                <span aria-hidden="true">/ {copy.ratingMax}</span>
              </p>

              <blockquote className="mt-4 flex-1 text-body leading-[1.65] text-agentos-ink">
                <p>{item.quote}</p>
              </blockquote>

              <figcaption className="mt-6 flex items-center gap-3 border-t border-agentos-line pt-4">
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-soft font-mono text-meta uppercase tracking-wider text-agentos-ink"
                >
                  {item.initials}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="font-mono text-meta uppercase tracking-wider text-agentos-ink">{item.name}</span>
                  <span className="mt-1 text-caption text-agentos-subtle">{item.role}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>

        <ReviewsJsonLd id={`mono-reviews-jsonld-${lang}`} items={copy.items} />
      </div>
    </section>
  );
}
