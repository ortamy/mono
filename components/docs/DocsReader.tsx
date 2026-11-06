'use client';

import * as React from 'react';
import { List } from 'lucide-react';

import { Sidebar } from './Sidebar';
import { DocContent } from './Content';
import type { DocGroup } from '@/lib/docs-types';

interface DocsReaderProps {
  groups: DocGroup[];
}

/**
 * Читалка документации без собственного хрома.
 *
 * Раньше `/docs` рендерил `DocsBrowser`: публичную шапку сайта, высоту
 * `100dvh − 65px` под неё и вложенный `<main id="main-content">`. Внутри админки
 * всё это конфликтует с её каркасом (вторая sticky-шапка, дубль landmark'а,
 * двойной скролл), поэтому читалка стала чистым компонентом: её встраивает
 * панель `/admin/docs`, а хром, заголовок страницы и прокрутку даёт админка.
 *
 * Разметка: дерево документов и статья — колонки. Постоянное дерево живёт
 * только с `xl` (1280 px): на 1024–1279 рядом с 268-пиксельным сайдбаром
 * админки оно оставляло бы статье ~500 px. Ниже — шторка «Содержание».
 *
 * Deep link сохранён: `/admin/docs#01-product/PRICING`. Hash читается на
 * монтировании, а не на сервере, иначе статический экспорт упал бы на
 * отсутствии `window`.
 */
const DocsReader: React.FC<DocsReaderProps> = ({ groups }) => {
  const docs = React.useMemo(() => groups.flatMap((group) => group.docs), [groups]);
  const slugs = React.useMemo(() => docs.map((doc) => doc.slug), [docs]);

  const [activeSlug, setActiveSlug] = React.useState(docs[0]?.slug ?? '');
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const activeDoc = docs.find((doc) => doc.slug === activeSlug) ?? docs[0];

  /**
   * Deep link на конкретный документ: у раздела один маршрут, поэтому файл
   * кодируется в hash — `/admin/docs#ui/TOKENS`. Принимаем и короткую форму без
   * `.md`.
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

      const match = [slug, `${slug}.md`, slug.replace(/\.md$/i, '')].find((candidate) =>
        slugs.includes(candidate),
      );
      if (match) setActiveSlug(match);
    };

    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [slugs]);

  // Страница админки скроллится документом, а не своей областью: при смене
  // документа возвращаем читателя к началу статьи.
  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeDoc?.slug]);

  // Шторка — модальный слой: Escape закрывает её, как остальные оверлеи админки.
  React.useEffect(() => {
    if (!mobileOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const select = (slug: string) => {
    setActiveSlug(slug);
    setMobileOpen(false);

    const nextHash = `#${slug}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  };

  return (
    <div className="w-full">
      <div className="mb-4 flex items-center gap-2 xl:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Открыть содержание документации"
          aria-expanded={mobileOpen}
          aria-controls="docs-sidebar"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border border-agentos-line px-2.5 text-small font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <List size={15} strokeWidth={1.8} aria-hidden="true" />
          Содержание
        </button>
        <p className="min-w-0 truncate text-small font-medium text-agentos-ink">
          {activeDoc?.title ?? 'Документация'}
        </p>
      </div>

      <div className="flex flex-col xl:flex-row xl:items-start">
        <div className="sticky top-[45px] hidden h-[calc(100dvh-45px)] shrink-0 xl:block">
          <Sidebar
            id="docs-sidebar-desktop"
            groups={groups}
            activeSlug={activeDoc?.slug ?? ''}
            onSelect={select}
          />
        </div>

        <div className="min-w-0 flex-1 xl:pl-6">
          {activeDoc ? (
            <DocContent doc={activeDoc} slugs={slugs} onSelect={select} />
          ) : (
            <div className="flex flex-1 items-center justify-center p-8">
              <p className="text-ui text-agentos-muted">В папке docs/ пока нет markdown-файлов.</p>
            </div>
          )}
        </div>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex xl:hidden">
          <button
            type="button"
            aria-label="Закрыть содержание"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-[color:var(--mono-scrim)]"
          />
          <div className="relative h-full shadow-xl">
            <Sidebar
              id="docs-sidebar"
              groups={groups}
              activeSlug={activeDoc?.slug ?? ''}
              onSelect={select}
              onClose={() => setMobileOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export { DocsReader };
export type { DocsReaderProps };
