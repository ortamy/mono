import UnderConstruction from '@/components/UnderConstruction';
import { buildMetadata } from '@/lib/meta';

/**
 * Временная заглушка грузинской главной.
 *
 * Раньше страница рендерила данные из data/site-ka.json как есть: там
 * транслитерация, остатки русских фраз и классы (.badges, .cta-section,
 * .ai-services, .audit-steps), которых нет ни в globals.css, ни в Tailwind, —
 * поэтому вёрстка рассыпалась в голый список. Пока грузинская копия не
 * переведена и не свёрстана, честнее показать одну экранную заглушку и увести
 * посетителя на русскую версию, чем отдавать сломанную страницу.
 *
 * Вёрстка живёт в components/UnderConstruction.tsx — та же плашка стоит на
 * /ka/under-construction и на /en/under-construction. Здесь от неё отличается
 * только заголовок: на опубликованной /ka оставлена уже существующая
 * формулировка (эталонный скриншот), а общая заглушка использует свою.
 *
 * robots: noindex — это не контент, а заглушка. hreflang при этом остаётся:
 * /ka ещё вернётся, а пока альтернативой грузинской главной служит сама /ka.
 */
export const metadata = {
  ...buildMetadata({
    title: 'გვერდი მალე დაემატება',
    description: 'This page is under construction. Redirecting to Russian version...',
    path: '/ka',
    languages: { ru: '/', en: '/en/ai-agents', ka: '/ka' },
  }),
  robots: { index: false, follow: true },
};

export default function KaPlaceholderPage() {
  return (
    <UnderConstruction
      lang="ka"
      fallbackHref="/"
      // Заголовок с уже опубликованной /ka: менять видимый текст главной
      // значит разойтись с эталонным дизайном, который с неё же и снят.
      title="გვერდი მალე დაემატება"
    />
  );
}
