import UnderConstruction from '@/components/UnderConstruction';
import { buildMetadata } from '@/lib/meta';

/**
 * Грузинская заглушка для страниц, которых в /ka ещё нет.
 *
 * Сюда ведёт переключатель локали: если у текущей страницы нет грузинской
 * копии, он отправляет на этот адрес с `?from=<русский путь>`, а не на
 * /ka/ai-agents и не на 404 (см. lib/locale.ts → switchLocalePath). Кнопка и
 * авто-переход ведут на русскую версию **той же** страницы; без `from` —
 * на главную. `from` принимаем только как локальный путь: иначе заглушка
 * стала бы открытым редиректом.
 *
 * Шапку рендерит app/ka/layout.tsx, поэтому второй <SiteHeader /> здесь не
 * нужен: он дал бы две шапки подряд.
 *
 * noindex: это не контент, а плашка. В sitemap её тоже нет.
 */
export const metadata = {
  ...buildMetadata({
    title: 'ქართული თარგმანი ჯერ არ არის',
    description: 'ამ გვერდის ქართული ვერსია ჯერ არ არსებობს. რუსული ვერსია იგივე გვერდია.',
    path: '/ka/under-construction',
  }),
  robots: { index: false, follow: true },
};

/** Локальный путь из `?from=`; всё остальное (внешние URL, /ka, //host) — на главную. */
function safeFromPath(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/ka')) return '/';
  return value;
}

export default async function KaUnderConstructionPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const params = await searchParams;
  return <UnderConstruction lang="ka" fallbackHref={safeFromPath(params.from)} />;
}
