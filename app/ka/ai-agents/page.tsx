import UnderConstruction from '@/components/UnderConstruction';
import { buildMetadata } from '@/lib/meta';

/**
 * /ka/ai-agents раньше показывал русский текст под грузинской шапкой и заголовок
 * транслитом («საიტები და II-agentebi p'r khul») — это не перевод, а имитация.
 * Честнее показать ту же заглушку, что и для остальных непереведённых страниц:
 * перевода нет, кнопка ведёт на русскую версию /ai-agents.
 *
 * noindex: страница-заглушка не должна попадать в индекс и в sitemap.
 */
export const metadata = {
  ...buildMetadata({
    title: 'ქართული თარგმანი ჯერ არ არის',
    description: 'ამ გვერდის ქართული ვერსია ჯერ არ არსებობს. რუსული ვერსია იგივე გვერდია.',
    path: '/ka/ai-agents',
    languages: { ru: '/ai-agents', en: '/en/ai-agents', ka: '/ka/ai-agents' },
  }),
  robots: { index: false, follow: true },
};

export default function KaAgentsPage() {
  return <UnderConstruction lang="ka" fallbackHref="/ai-agents/" />;
}