import { CANONICAL_HOST } from '@/lib/site';
import { b2aAuditJsonLd, type B2aLang } from '@/lib/b2a-offer';
import { ogImageUrl, SITE_DESCRIPTION_DEFAULT } from '@/lib/meta';
import { EMAIL, TELEGRAM, WHATSAPP } from '@/lib/header-nav';
import { leadGenCopy, type LeadGenLang } from '@/data/lead-gen';

/**
 * Schema.org разметка сайта.
 *
 * Раньше JSON-LD был только «глобальный Service» в app/layout.tsx: поисковик
 * видел услугу, но не знал, кто её оказывает и где. Для локального бизнеса в
 * Тбилиси это Organisation + LocalBusiness (адрес, телефон, гео, профили), а
 * для страниц с вопросами — FAQPage из тех же данных, что видит пользователь.
 *
 * Экранируем «<» при сериализации: иначе значение с тегом в данных (например,
 * в ответе FAQ) способно закрыть тег script и сломать страницу.
 */
function renderJsonLd(id: string, data: unknown) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <script id={id} type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
  );
}

/**
 * Телефон, Telegram, WhatsApp и почта — подтверждённые контакты (data/site.json,
 * lib/header-nav). Адрес намеренно на уровне города: точного адреса офиса на
 * сайте нет, а выдумывать улицу в структурированных данных нельзя.
 *
 * sameAs — только реальные публичные профили. Страниц студии в LinkedIn и X
 * пока нет, поэтому URL не выдумываем; когда профили появятся, добавьте их
 * сюда, и он попадут в Organization и ProfessionalService сразу.
 *
 * Гео — центр Тбилиси, а не координаты офиса. Когда появится точный адрес,
 * заменить address и geo здесь — других мест нет.
 */
const PHONE = '+995501442150';
const TBILISI_GEO = { latitude: 41.7151, longitude: 44.8271 };
/** Профили студии: Telegram и WhatsApp — единственные подтверждённые каналы. */
const SOCIAL_PROFILES = [TELEGRAM, WHATSAPP];

const organizationId = `${CANONICAL_HOST}/#organization`;
const localBusinessId = `${CANONICAL_HOST}/#localbusiness`;

/** Organization + LocalBusiness: кто мы, где мы и как связаться. */
export function OrganizationJsonLd() {
  return renderJsonLd('mono-organization-jsonld', {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organizationId,
        name: 'mono.',
        url: `${CANONICAL_HOST}/`,
        logo: `${CANONICAL_HOST}/icon.svg`,
        description: SITE_DESCRIPTION_DEFAULT,
        email: EMAIL,
        sameAs: SOCIAL_PROFILES,
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'sales',
          telephone: PHONE,
          email: EMAIL,
          availableLanguage: ['ru', 'en', 'ka'],
        },
      },
      {
        '@type': 'ProfessionalService',
        '@id': localBusinessId,
        // Позиционирование — маркетплейс AI-агентов, а не веб-студия: та же
        // формулировка, что в og:title главной. Старое «продуктовый дизайн и
        // AI-автоматизация» оставалось в структурированных данных после
        // переупаковки сайта и расходилось с превью и видимым оффером.
        name: 'mono. — маркетплейс AI-агентов',
        url: `${CANONICAL_HOST}/`,
        image: ogImageUrl(),
        telephone: PHONE,
        priceRange: '$49-$100000',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Tbilisi',
          addressCountry: 'GE',
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: TBILISI_GEO.latitude,
          longitude: TBILISI_GEO.longitude,
        },
        areaServed: [
          { '@type': 'City', name: 'Tbilisi' },
          { '@type': 'Country', name: 'Georgia' },
          { '@type': 'Country', name: 'Russia' },
        ],
        parentOrganization: { '@id': organizationId },
        sameAs: SOCIAL_PROFILES,
      },
    ],
  });
}

export interface FaqJsonLdItem {
  q: string;
  a: string;
}

/** FAQPage из тех же вопросов, что рендерит блок FAQ на странице. */
export function FaqJsonLd({ items, id = 'mono-faq-jsonld' }: { items: readonly FaqJsonLdItem[]; id?: string }) {
  if (items.length === 0) return null;

  return renderJsonLd(id, {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  });
}

/**
 * Оффер B2A Readiness Audit на главной: Service + Offer 149 USD.
 *
 * Зачем отдельный блок, а не поле в глобальном Service из layout: сканер B2A
 * (lib/site-facts/b2a.ts) читает цену из JSON-LD главной и берёт первый Offer
 * документа. Глобальный Service рекламирует сборку агентов ($600–$4,000), и
 * автономный покупатель принял бы $600 за цену аудита. Здесь — оффер именно
 * B2A-аудита; цена и продукт описаны в lib/b2a-offer.ts.
 *
 * EN-страница рендерит тот же блок с `lang="en"`, чтобы разметка не отставала
 * от локали.
 */
export function B2aOfferJsonLd({ lang = 'ru', id }: { lang?: B2aLang; id?: string }) {
  return renderJsonLd(id ?? `mono-b2a-offer-jsonld-${lang}`, b2aAuditJsonLd(lang));
}

/**
 * Отзыв в разметке: ровно те данные, что человек видит в карточке блока
 * «Отзывы» на главной. `quote` — видимый текст, `rating` — оценка карточки.
 */
export interface ReviewJsonLdItem {
  quote: string;
  name: string;
  role: string;
  rating: number;
}

/**
 * Review-разметка блока «Отзывы».
 *
 * Отзывы привязаны к `Organization` по `@id` — тому же узлу, который рендерит
 * layout, поэтому schema не создаёт вторую организацию, а дополняет её
 * (в RDF узлы с одинаковым `@id` склеиваются). AggregateRating намеренно не
 * ставим: Google не показывает rich results для отзывов организации о себе, а
 * средний балл, посчитанный по трём отзывам, читается как накрученный рейтинг.
 * Текст, автор и оценка приходят из массива, который рендерит карточки, — схема
 * не может разойтись с видимым блоком.
 */
export function ReviewsJsonLd({
  items,
  id = 'mono-reviews-jsonld',
}: {
  items: readonly ReviewJsonLdItem[];
  id?: string;
}) {
  if (items.length === 0) return null;

  return renderJsonLd(id, {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': organizationId,
    name: 'mono.',
    review: items.map((item) => ({
      '@type': 'Review',
      author: {
        '@type': 'Person',
        name: item.name,
        jobTitle: item.role,
      },
      reviewBody: item.quote,
      reviewRating: {
        '@type': 'Rating',
        ratingValue: item.rating,
        bestRating: 5,
        worstRating: 1,
      },
    })),
  });
}

/**
 * Service + OfferCatalog для /ai-search.
 *
 * Цены и ссылки берутся из того же словаря, что рендерит тарифную карточку:
 * schema не может разойтись с тем, что видит человек. Это подписки, а не
 * разовая оплата — `url` ведёт на кабинет или карточку агента, поэтому никаких
 * `BuyAction` и фейковых рейтингов.
 */
export function AiSearchServiceJsonLd({
  lang,
  id,
}: {
  lang: LeadGenLang;
  id?: string;
}) {
  const copy = leadGenCopy(lang);
  const pagePath = lang === 'en' ? '/en/ai-search/' : '/ai-search/';
  const offers = copy.pricing.offer.plans.map((plan, index) => ({
    '@type': 'Offer',
    position: index + 1,
    name: plan.name,
    description: plan.note,
    price: Number(plan.price.replace(/[^\d.]/g, '')),
    priceCurrency: 'USD',
    url: `${CANONICAL_HOST}${plan.href}`,
    availability: 'https://schema.org/InStock',
  }));

  return renderJsonLd(id ?? `mono-ai-search-service-${lang}`, {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${CANONICAL_HOST}${pagePath}#service`,
    name: lang === 'ru' ? 'AEO-аудит и AEO-агент для AI-поиска' : 'AEO audit and the AEO agent for AI search',
    description: copy.meta.description,
    url: `${CANONICAL_HOST}${pagePath}`,
    serviceType: lang === 'ru' ? 'AEO-аудит' : 'AEO audit',
    provider: { '@id': organizationId },
    areaServed: [
      { '@type': 'Country', name: 'Georgia' },
      { '@type': 'Country', name: 'Russia' },
    ],
    offers: {
      '@type': 'OfferCatalog',
      name: lang === 'ru' ? 'Подписки Agent OS и AEO-агент' : 'Agent OS and AEO agent subscriptions',
      itemListElement: offers,
    },
  });
}
