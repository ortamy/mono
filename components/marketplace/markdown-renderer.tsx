'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { REPORT_MARKDOWN_STYLES, markdownToHtml } from '@/lib/markdown';
import { cn } from '@/lib/utils';

/**
 * Отчёт агента как документ, а не как исходник Markdown.
 *
 * Безопасность: `markdownToHtml` экранирует весь вход до вставки тегов
 * (`lib/markdown.ts`, `escapeHtml`), а ссылки проходят `safeHref`, который
 * режет `javascript:` и `data:`. Поэтому `dangerouslySetInnerHTML` здесь
 * безопасен: HTML собирает наш парсер, а не модель.
 *
 * Стили — `REPORT_MARKDOWN_STYLES`: плотная версия статьи блога. Таблицы
 * получают тонкие рамки `agentos-line`, шапка — приглушённый текст, тело —
 * основной; код — на `bg-agentos-bg` и моноширинным. Жирный текст парсер
 * отдаёт с `font-semibold`.
 *
 * Кнопка копирует **исходный** Markdown: клиенту часто нужно вставить отчёт в
 * Notion/письмо, а не тащить HTML.
 */
export default function MarkdownRenderer({
  content,
  lang,
  label,
  className,
  maxHeightClass = 'max-h-[60vh]',
}: {
  content: string;
  lang: 'ru' | 'en';
  /** Подпись в шапке блока; без неё остаётся только кнопка копирования. */
  label?: string;
  className?: string;
  /** Потолок высоты контента; модалка передаёт ниже, история — выше. */
  maxHeightClass?: string;
}) {
  const html = useMemo(() => markdownToHtml(content, REPORT_MARKDOWN_STYLES), [content]);
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<number | null>(null);

  const copyText = lang === 'en' ? 'Copy' : 'Копировать';
  const copiedText = lang === 'en' ? 'Copied' : 'Скопировано';

  useEffect(() => {
    return () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => {
        setCopied(false);
        resetTimer.current = null;
      }, 2_000);
    } catch {
      // Буфер обмена может быть запрещён политикой браузера. Текст остаётся
      // на экране: пользователь может выделить его вручную.
    }
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-control border border-agentos-line bg-agentos-card',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 border-b border-agentos-line/60 px-3 py-1.5">
        {label ? (
          <p className="text-meta font-medium text-agentos-muted">{label}</p>
        ) : (
          <span aria-hidden="true" />
        )}
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-live="polite"
          className="inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-2 text-meta text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          {copied ? (
            <Check size={12} strokeWidth={2.2} aria-hidden="true" />
          ) : (
            <Copy size={12} strokeWidth={1.9} aria-hidden="true" />
          )}
          {copied ? copiedText : copyText}
        </button>
      </div>

      <div
        className={cn(
          'report-markdown overflow-auto p-4',
          // Плотная типографика: первый блок не должен добавлять лишний отступ.
          '[&>*:first-child]:mt-0 [&_em]:italic [&_strong]:font-semibold [&_code]:break-words',
          maxHeightClass,
        )}
        // HTML собран markdownToHtml: сырой HTML ответа уже экранирован.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
