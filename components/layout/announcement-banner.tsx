'use client';

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, X } from 'lucide-react';

import { GlassPanel } from '@/components/ui/glass';
import {
  ANNOUNCEMENT_COPY,
  ANNOUNCEMENT_EVENT,
  ANNOUNCEMENT_ID,
  ANNOUNCEMENT_STORAGE_KEY,
  MARKETPLACE_SEEN_KEY,
  announcementIsOpen,
  announcementLang,
  dismissAnnouncement,
  reconcileAnnouncement,
} from '@/lib/announcement';
import { trackAnnouncementEvent } from '@/lib/announcement-events';

/**
 * Верхний анонс запуска Agent Marketplace.
 *
 * Монтируется один раз в корневом layout, выше страницы (а значит, и выше
 * шапки, которую рендерит каждая страница сама). Бар fixed, поэтому sticky-
 * навигацию не ломает: html[data-announcement="open"] резервирует его высоту
 * в body и сдвигает `header.sticky` ровно на неё (правила — в globals.css).
 *
 * Видимость решают CSS и атрибут на <html>, а не React-состояние: инлайн-скрипт
 * в <head> ставит атрибут до первой отрисовки, поэтому закрытый баннер не
 * мигает, а сдвиг шапки не приходит после гидратации. Здесь остаются только
 * действия (клик, крестик, события) и подписка на атрибут.
 *
 * Стекло — GlassPanel, но как хром, а не как карточка: фон тёмный island в
 * обеих темах, цветная кромка выключена, остаётся blur, верхний блик и одна
 * волосяная нижняя граница. Так верхняя полоса не спорит с шапкой и не
 * нарушает бюджет «одно стеклянное поле на экран» (GLASS.md §3).
 */
export default function AnnouncementBanner() {
  const pathname = usePathname() ?? '/';
  const open = useSyncExternalStore(subscribe, announcementIsOpen, getServerSnapshot);
  const lang = announcementLang(pathname);
  const copy = lang ? ANNOUNCEMENT_COPY[lang] : null;
  /** Один показ на маршрут за жизнь компонента, без дублей при перерендере. */
  const impressions = useRef<Set<string>>(new Set());

  // Init-скрипт срабатывает только при загрузке документа: здесь догоняем
  // мягкую навигацию App Router и синхронизируем атрибут с маршрутом.
  useEffect(() => {
    reconcileAnnouncement(pathname);
  }, [pathname]);

  useEffect(() => {
    if (!open || !copy) return;
    const key = `${ANNOUNCEMENT_ID}:${pathname}`;
    if (impressions.current.has(key)) return;
    impressions.current.add(key);
    trackAnnouncementEvent('banner_impression', pathname);
  }, [copy, open, pathname]);

  const handleClick = useCallback(() => {
    trackAnnouncementEvent('banner_click', pathname);
  }, [pathname]);

  const handleClose = useCallback(() => {
    dismissAnnouncement();
    // Крестик исчезает вместе с баннером: возвращаем фокус в шапку, иначе он
    // проваливается в body и клавиатурный пользователь теряет место.
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('header a, header button')?.focus();
    });
  }, []);

  // На KA баннера нет: грузинской витрины ещё не существует, а русский
  // текст на грузинской странице — хуже, чем отсутствие анонса.
  if (!copy) return null;

  return (
    <GlassPanel className="announcement-banner">
      <div
        role="region"
        aria-label={copy.label}
        data-banner-id={ANNOUNCEMENT_ID}
        className="mx-auto flex h-full max-w-[1100px] items-center gap-2 px-5 sm:gap-3 sm:px-8"
      >
        {/*
          Вся левая часть — одна ссылка: так кликабельна и фраза, и сама
          «кнопка». Крестик — сосед, а не потомок ссылки, поэтому вложенных
          интерактивных элементов нет. Подпись CTA — одно слово (UI §1).
        */}
        <Link
          href={copy.href}
          onClick={handleClick}
          className="group flex h-full min-w-0 flex-1 items-center gap-2 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--agentos-island-ink)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--agentos-island-bg)] sm:gap-3"
        >
          <span className="hidden flex-none items-center rounded-full border border-[var(--agentos-island-line)] bg-[var(--agentos-island-soft)] px-2 py-0.5 font-mono text-meta uppercase text-[var(--agentos-island-muted)] sm:inline-flex">
            {copy.badge}
          </span>
          <span className="min-w-0 truncate text-caption text-[var(--agentos-island-ink)] sm:text-small">
            <span className="hidden md:inline">{copy.desktop}</span>
            <span className="md:hidden">{copy.mobile}</span>
          </span>
          <span className="announcement-banner__cta inline-flex h-7 flex-none items-center gap-1 whitespace-nowrap rounded-control px-2.5 text-meta font-medium sm:text-caption">
            {copy.cta}
            <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </span>
        </Link>

        <button
          type="button"
          onClick={handleClose}
          aria-label={copy.close}
          className="flex h-8 w-8 flex-none items-center justify-center rounded-control text-[var(--agentos-island-muted)] transition-colors hover:bg-[var(--agentos-island-soft)] hover:text-[var(--agentos-island-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--agentos-island-ink)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--agentos-island-bg)]"
        >
          <X size={15} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </GlassPanel>
  );
}

/**
 * Подписка для useSyncExternalStore: атрибут меняют закрытие, мягкая
 * навигация и другая вкладка. Для storage-события сначала пересобираем
 * атрибут — иначе snapshot в этой вкладке остался бы прежним.
 */
function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (
      event.key !== null &&
      event.key !== ANNOUNCEMENT_STORAGE_KEY &&
      event.key !== MARKETPLACE_SEEN_KEY
    ) {
      return;
    }
    reconcileAnnouncement(window.location.pathname);
  };

  window.addEventListener(ANNOUNCEMENT_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(ANNOUNCEMENT_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** На сервере баннер скрыт: атрибут ставит только браузерный init-скрипт. */
function getServerSnapshot(): boolean {
  return false;
}
