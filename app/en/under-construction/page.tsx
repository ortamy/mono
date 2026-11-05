import SiteHeader from '@/components/site-header-server';
import UnderConstruction from '@/components/UnderConstruction';
import { buildMetadata } from '@/lib/meta';

/**
 * Английская заглушка для страниц, которых в /en ещё нет.
 *
 * В /en переведён только раздел агентов (/en/ai-agents). Всё остальное —
 * /pricing, /about, /product и т.д. — ведёт сюда через переключатель локали
 * (см. lib/locale.ts → switchLocalePath), а не на /en/ai-agents: подменять
 * запрошенную страницу чужой — хуже, чем честно сказать «перевода нет».
 *
 * Шапку рендерит сама страница: у app/en нет общего layout (у /en/ai-agents свой
 * DesignShell со своей шапкой), поэтому тот же приём, что на /pricing.
 *
 * noindex: это не контент, а плашка. В sitemap её нет.
 */
export const metadata = {
  ...buildMetadata({
    title: 'Under Construction',
    description: 'This page is under construction. Redirecting to Russian version...',
    path: '/en/under-construction',
  }),
  robots: { index: false, follow: true },
};

export default function EnUnderConstructionPage() {
  return (
    <>
      <SiteHeader />
      <UnderConstruction lang="en" fallbackHref="/" />
    </>
  );
}
