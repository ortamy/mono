import UnderConstruction from '@/components/UnderConstruction';
import { buildMetadata } from '@/lib/meta';

/**
 * Грузинская заглушка для страниц, которых в /ka ещё нет.
 *
 * Сюда ведёт переключатель локали: если у текущей страницы нет грузинской
 * копии, он отправляет на этот адрес, а не на /ka/agents и не на 404
 * (см. lib/locale.ts → switchLocalePath). Через 5 секунд страница сама уводит
 * на русскую версию — кнопка делает то же самое и работает без JS.
 *
 * Шапку рендерит app/ka/layout.tsx, поэтому второй <SiteHeader /> здесь не
 * нужен: он дал бы две шапки подряд.
 *
 * noindex: это не контент, а плашка. В sitemap её тоже нет.
 */
export const metadata = {
  ...buildMetadata({
    title: 'მშენებლობის პროცესში',
    description: 'This page is under construction. Redirecting to Russian version...',
    path: '/ka/under-construction',
  }),
  robots: { index: false, follow: true },
};

export default function KaUnderConstructionPage() {
  return <UnderConstruction lang="ka" fallbackHref="/" />;
}
