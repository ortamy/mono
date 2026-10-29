import UnderConstruction from '@/components/UnderConstruction';
import { buildMetadata } from '@/lib/meta';

/**
 * /ka/contact раньше отдавал русский текст («Расскажите о задаче», форма) под
 * грузинской шапкой — это не перевод, а имитация. Честнее та же заглушка, что
 * у остальных непереведённых страниц: перевода нет, кнопка ведёт на русскую
 * версию /contact.
 *
 * noindex: заглушка не должна попадать в индекс и в sitemap.
 */
export const metadata = {
  ...buildMetadata({
    title: 'ქართული თარგმანი ჯერ არ არის',
    description: 'ამ გვერდის ქართული ვერსია ჯერ არ არსებობს. რუსული ვერსია იგივე გვერდია.',
    path: '/ka/contact',
  }),
  robots: { index: false, follow: true },
};

export default function KaContactPage() {
  return <UnderConstruction lang="ka" fallbackHref="/contact/" />;
}
