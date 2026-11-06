'use client';

import * as React from 'react';

import type { DocEntry } from '@/lib/docs-types';

interface DocContentProps {
  doc: DocEntry;
  /** Все slug'и — чтобы отличать внутреннюю ссылку `.md` от битой. */
  slugs: string[];
  onSelect: (slug: string) => void;
}

/**
 * Разрешает относительную ссылку из markdown в slug документа.
 * `../05-archive/002.md` из `01-product/PRICING.md` → `05-archive/002.md`.
 */
function resolveDocSlug(currentSlug: string, href: string): string | null {
  const pathPart = href.split('#')[0].split('?')[0].trim();
  if (!/\.md$/i.test(pathPart)) return null;

  const parts = pathPart.startsWith('/')
    ? []
    : currentSlug.split('/').slice(0, -1);

  for (const part of pathPart.replace(/^\//, '').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      parts.pop();
      continue;
    }
    parts.push(part);
  }

  return parts.join('/');
}

/**
 * Содержимое выбранного документа. HTML собран на сервере при сборке
 * (`lib/docs.ts` → `markdownToHtml`), поэтому здесь только вывод и перехват
 * ссылок между `.md`-файлами.
 *
 * Своей прокрутки у статьи нет: в админке скроллится документ целиком, а
 * читалка лишь возвращает страницу наверх при смене файла (`DocsReader`).
 * Вложенный скролл давал бы второй скроллбар внутри панели и неверную высоту.
 */
const DocContent: React.FC<DocContentProps> = ({ doc, slugs, onSelect }) => {
  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement).closest('a');
    if (!anchor) return;

    const href = anchor.getAttribute('href');
    if (!href || /^(https?:|mailto:|tel:|#)/i.test(href)) return;

    const target = resolveDocSlug(doc.slug, href);
    if (!target || !slugs.includes(target)) return;

    event.preventDefault();
    onSelect(target);
  };

  return (
    <div className="min-w-0">
      <article className="mx-auto w-full max-w-[860px] px-1 py-6 sm:px-2 sm:py-8 lg:px-4">
        <p className="text-meta font-medium uppercase tracking-[0.16em] text-agentos-faint">
          {doc.groupTitle}
        </p>
        <h1 className="mt-3 text-balance text-[32px] font-semibold leading-[1.12] tracking-[-1.2px] text-agentos-ink sm:text-[38px]">
          {doc.title}
        </h1>

        <div
          className="mt-8"
          onClick={handleClick}
          dangerouslySetInnerHTML={{ __html: doc.html }}
        />

        <footer className="mt-16 border-t border-agentos-line pt-5">
          <p className="font-mono text-meta text-agentos-faint">docs/{doc.slug}</p>
        </footer>
      </article>
    </div>
  );
};

export { DocContent };
export type { DocContentProps };
