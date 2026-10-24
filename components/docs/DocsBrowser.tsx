'use client';

import * as React from 'react';
import { Menu } from 'lucide-react';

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
 * На мобильных сайдбар превращается в шторку: иначе `w-64` съедал бы полэкрана
 * и появлялся горизонтальный скролл.
 */
const DocsBrowser: React.FC<DocsBrowserProps> = ({ groups }) => {
  const docs = React.useMemo(() => groups.flatMap((group) => group.docs), [groups]);
  const slugs = React.useMemo(() => docs.map((doc) => doc.slug), [docs]);

  const [activeSlug, setActiveSlug] = React.useState(docs[0]?.slug ?? '');
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const activeDoc = docs.find((doc) => doc.slug === activeSlug) ?? docs[0];

  const select = (slug: string) => {
    setActiveSlug(slug);
    setMobileOpen(false);
  };

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-agentos-bg font-agentos text-agentos-ink antialiased">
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
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-agentos-line bg-agentos-card px-4 md:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Открыть меню документации"
            aria-expanded={mobileOpen}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <Menu size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <p className="min-w-0 truncate text-[13px] font-medium text-agentos-ink">
            {activeDoc?.title ?? 'Документация'}
          </p>
        </header>

        {activeDoc ? (
          <DocContent doc={activeDoc} slugs={slugs} onSelect={select} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8">
            <p className="text-[14px] text-agentos-muted">В папке docs/ пока нет markdown-файлов.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export { DocsBrowser };
export type { DocsBrowserProps };
