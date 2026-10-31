'use client';

import * as React from 'react';
import { List } from 'lucide-react';

import SiteHeader from '@/components/site-header';
import { Sidebar } from './Sidebar';
import { DocContent } from './Content';
import type { DocGroup } from '@/lib/docs-types';

interface DocsBrowserProps {
  groups: DocGroup[];
}

/**
 * Двухпанельный просмотр документации: слева вертикальное оглавление, справа
 * markdown. Данные целиком приходят из Server Component — `fs` в клиент не
 * попадает, а статический экспорт получает готовый HTML.
 *
 * Сверху — общая шапка сайта (как на всех страницах). Высота рабочей области
 * считается от неё, поэтому 100dvh минус 65px (64px шапки + 1px бордер).
 *
 * На мобильных сайдбар превращается в шторку: иначе `w-64` съедал бы полэкрана
 * и появлялся горизонтальный скролл. Кнопка шторки подписана «Содержание»,
 * чтобы её не путали с бургером сайта.
 */
const DocsBrowser: React.FC<DocsBrowserProps> = ({ groups }) => {
  const docs = React.useMemo(() => groups.flatMap((group) => group.docs), [groups]);
  const slugs = React.useMemo(() => docs.map((doc) => doc.slug), [docs]);

  const [activeSlug, setActiveSlug] = React.useState(docs[0]?.slug ?? '');
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const activeDoc = docs.find((doc) => doc.slug === activeSlug) ?? docs[0];

  /**
   * Deep link на конкретный документ: у страницы документации один маршрут
   * (`/docs`), поэтому выбранный файл кодируется в hash —
   * `/docs#01-product/AUTONOMOUS_VISION` (или с `.md`). Так из админки и из
   * внешних ссылок можно открыть нужный документ, а не первый в дереве.
   * Hash читается на монтировании, а не на сервере, иначе статический экспорт
   * упал бы на отсутствии `window`.
   */
  React.useEffect(() => {
    const applyHash = () => {
      let slug = window.location.hash.replace(/^#/, '');
      try {
        slug = decodeURIComponent(slug);
      } catch {
        return;
      }
      if (!slug) return;

      // Slug'ом считается путь с `.md`; принимаем и короткую форму без расширения.
      const match = [slug, `${slug}.md`, slug.replace(/\.md$/i, '')].find((candidate) =>
        slugs.includes(candidate),
      );
      if (match) setActiveSlug(match);
    };

    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [slugs]);

  const select = (slug: string) => {
    setActiveSlug(slug);
    setMobileOpen(false);

    const nextHash = `#${slug}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  };

  return (
    <>
      <SiteHeader />
      <div className="flex h-[calc(100dvh-65px)] w-full overflow-hidden bg-agentos-bg font-agentos text-agentos-ink antialiased">
        <div className="hidden h-full md:flex">
          <Sidebar groups={groups} activeSlug={activeDoc?.slug ?? ''} onSelect={select} />
        </div>

        {mobileOpen && (
          <div
            role="presentation"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 z-40 bg-agentos-ink/20 md:hidden"
          />
        )}

        <div
          className={`fixed inset-y-0 left-0 z-50 h-full shadow-xl md:hidden ${
            mobileOpen ? 'flex' : 'hidden'
          }`}
        >
          <Sidebar
            groups={groups}
            activeSlug={activeDoc?.slug ?? ''}
            onSelect={select}
            onClose={() => setMobileOpen(false)}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center gap-3 border-b border-agentos-line bg-agentos-card px-4 md:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Открыть содержание документации"
              aria-expanded={mobileOpen}
              aria-controls="docs-sidebar"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line px-2.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <List size={15} strokeWidth={1.8} aria-hidden="true" />
              Содержание
            </button>
            <p className="min-w-0 truncate text-[13px] font-medium text-agentos-ink">
              {activeDoc?.title ?? 'Документация'}
            </p>
          </div>

          <main id="main-content" className="flex min-h-0 flex-1 flex-col">
            {activeDoc ? (
              <DocContent doc={activeDoc} slugs={slugs} onSelect={select} />
            ) : (
              <div className="flex flex-1 items-center justify-center p-8">
                <p className="text-[14px] text-agentos-muted">В папке docs/ пока нет markdown-файлов.</p>
              </div>
            )}
          </main>
        </div>
      </div>
    </>
  );
};

export { DocsBrowser };
export type { DocsBrowserProps };
