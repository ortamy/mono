'use client';

import * as React from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';

import { cn } from '@/lib/utils';
import type { DocGroup } from '@/lib/docs-types';

interface SidebarTocItem {
  id: string;
  text: string;
}

interface SidebarProps {
  groups: DocGroup[];
  activeSlug: string;
  /** Оглавление открытого документа: H2-якоря. На индексе не передаётся. */
  toc?: readonly SidebarTocItem[];
  /** Выбор документа без перехода: режим админки (один маршрут + hash). */
  onSelect?: (slug: string) => void;
  /**
   * Префикс адреса документа, например `/docs`. Задан — пункт становится
   * ссылкой на отдельную страницу (публичный /docs), не задан — прежней кнопкой
   * с onSelect (админка). Именно строка, а не функция: Sidebar — клиентский
   * компонент, и функцию из серверного layout'а передать нельзя.
   */
  hrefBase?: string;
  /** Закрыть мобильную шторку. На десктопе не нужен. */
  onClose?: () => void;
  className?: string;
  /**
   * id контейнера списка. Нужен, чтобы в доке не было двух `docs-sidebar`:
   * постоянная колонка и шторка монтируются одновременно.
   */
  id?: string;
}

/**
 * Вертикальное оглавление документации в стиле Notion: фиксированная ширина,
 * группы с подписями, активный пункт подсвечен. Скроллится только список,
 * шапка и подвал остаются на месте.
 */
const Sidebar: React.FC<SidebarProps> = ({
  groups,
  activeSlug,
  toc,
  onSelect,
  hrefBase,
  onClose,
  className,
  id,
}) => {
  const total = groups.reduce((sum, group) => sum + group.docs.length, 0);
  const linkBase = hrefBase ? `${hrefBase.replace(/\/+$/, '')}/` : null;

  return (
    <aside
      id={id}
      className={cn(
        'flex h-full w-64 shrink-0 flex-col border-r border-agentos-line bg-agentos-card',
        className,
      )}
    >
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-agentos-line px-5">
        {/* Логотип живёт в шапке сайта (она над сайдбаром), поэтому здесь —
            название панели: два «mono. / docs» подряд выглядели дублем. */}
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">
          Документация
        </p>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть содержание"
            className="inline-flex h-8 w-8 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        )}
      </div>

      <nav
        aria-label="Документация"
        className="flex flex-1 flex-col gap-0 overflow-y-auto overflow-x-hidden px-3 py-5"
      >
        {groups.map((group) => (
          <div key={group.id} className="mb-6 last:mb-0">
            <p className="px-2.5 text-[10px] font-medium uppercase tracking-[0.16em] text-agentos-faint">
              {group.title}
            </p>
            <ul className="mt-2 space-y-0.5">
              {group.docs.map((doc) => {
                const active = doc.slug === activeSlug;
                const itemClass = cn(
                  'flex w-full items-start gap-2 rounded-control border-l-2 px-2.5 py-1.5 text-left text-[13px] leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                  active
                    ? 'border-agentos-ink bg-agentos-soft font-medium text-agentos-ink'
                    : 'border-transparent text-agentos-muted hover:bg-agentos-soft/70 hover:text-agentos-ink',
                );
                return (
                  <li key={doc.slug}>
                    {linkBase ? (
                      <Link
                        href={`${linkBase}${doc.slug}/`}
                        aria-current={active ? 'page' : undefined}
                        className={itemClass}
                      >
                        {doc.title}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelect?.(doc.slug)}
                        aria-current={active ? 'page' : undefined}
                        className={itemClass}
                      >
                        {doc.title}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {toc && toc.length > 0 ? (
          <div className="mt-2 border-t border-agentos-line pt-5">
            <p className="px-2.5 text-[10px] font-medium uppercase tracking-[0.16em] text-agentos-faint">
              На этой странице
            </p>
            <ul className="mt-2 space-y-0.5">
              {toc.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className="block rounded-control px-2.5 py-1 text-[12.5px] leading-snug text-agentos-muted transition-colors hover:bg-agentos-soft/70 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                  >
                    {item.text}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </nav>

      <div className="shrink-0 border-t border-agentos-line px-5 py-3">
        <p className="text-[11px] leading-snug text-agentos-faint">
          {total} файлов · markdown
        </p>
      </div>
    </aside>
  );
};

export { Sidebar };
export type { SidebarProps };
