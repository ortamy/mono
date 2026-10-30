import type { Metadata } from 'next';
import AboutLanding from '@/components/about/about-landing';
import { aboutCopy } from '@/components/about/copy';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';

/**
 * /about — «манифест основателя».
 *
 * Канонический адрес пары: английская копия живёт в app/en/about, hreflang
 * объявляет обе локали. Копирайт — в components/about/copy.ts, чтобы обе
 * версии не разъезжались. Страница — серверная: ни одного клиентского
 * состояния, весь текст попадает в статический HTML.
 */
const copy = aboutCopy('ru');

export const metadata: Metadata = buildMetadata({
  title: copy.meta.title,
  description: copy.meta.description,
  path: '/about',
  languages: { ru: '/about', en: '/en/about', 'x-default': '/about' },
});

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        <AboutLanding lang="ru" />
      </main>

      <SiteFooter />
    </div>
  );
}
