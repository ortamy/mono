'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle2, Copy, Map, Wrench } from 'lucide-react';

import { REPORT_MARKDOWN_STYLES, markdownToHtml } from '@/lib/markdown';
import { decorateReportHtml } from '@/lib/markdown-report';
import { cn } from '@/lib/utils';

/**
 * Отчёт агента как документ, а не как исходник Markdown.
 *
 * Безопасность: `markdownToHtml` экранирует весь вход до вставки тегов
 * (`lib/markdown.ts`, `escapeHtml`), а ссылки проходят `safeHref`, который
 * режет `javascript:` и `data:`. Поэтому `dangerouslySetInnerHTML` здесь
 * безопасен: HTML собирает наш парсер, а не модель.
 *
 * Слой представления — `decorateReportHtml` (`lib/markdown-report.ts`):
 * иконки заголовков и списков, статусные бейджи и HTTP-методы в таблицах,
 * терминальный код и callout для приоритетных правок. Иконки — настоящие
 * lucide-компоненты: декоратор оставляет плейсхолдеры, а порталы ниже
 * дорисовывают `Map`/`CheckCircle2`/`Wrench`/`Check` в них.
 *
 * Кнопка копирует **исходный** Markdown: клиенту часто нужно вставить отчёт в
 * Notion/письмо, а не тащить HTML.
 */

const REPORT_ICONS = {
  map: Map,
  check: CheckCircle2,
  'check-small': Check,
  wrench: Wrench,
} as const;

type IconName = keyof typeof REPORT_ICONS;

function ReportIcon({ name }: { name: string }) {
  const Icon = REPORT_ICONS[name as IconName] ?? CheckCircle2;
  return <Icon size={16} strokeWidth={1.8} aria-hidden="true" />;
}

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
  const html = useMemo(
    () => decorateReportHtml(markdownToHtml(content, REPORT_MARKDOWN_STYLES)),
    [content],
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const [iconTargets, setIconTargets] = useState<
    Array<{ element: HTMLElement; name: string }>
  >([]);
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<number | null>(null);

  const copyText = lang === 'en' ? 'Copy' : 'Копировать';
  const copiedText = lang === 'en' ? 'Copied' : 'Скопировано';

  /**
   * После вставки HTML находим плейсхолдеры иконок. Порталы, а не SVG-строки:
   * так используются настоящие lucide-компоненты и их `currentColor`, без
   * `react-dom/server` в клиентском бандле.
   */
  useEffect(() => {
    const root = containerRef.current;
    if (!root) {
      setIconTargets((current) => (current.length === 0 ? current : []));
      return;
    }
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-report-icon]'));
    setIconTargets(
      nodes.map((element) => ({
        element,
        name: element.dataset.reportIcon ?? 'check',
      })),
    );
  }, [html]);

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
        ref={containerRef}
        className={cn(
          'report-markdown overflow-auto p-4',
          // Плотная типографика: первый блок не должен добавлять лишний отступ.
          '[&>*:first-child]:mt-0 [&_em]:italic [&_strong]:font-semibold',
          // Иконки заголовков — слева от текста, по центру строки.
          '[&_.report-heading-icon]:mr-2 [&_.report-heading-icon]:inline-flex [&_.report-heading-icon]:align-[-0.125em] [&_.report-heading-icon]:text-agentos-muted [&_.report-heading-icon_svg]:h-[1.05em] [&_.report-heading-icon_svg]:w-[1.05em]',
          // Маркеры списков: кастомная галочка вместо точки. В ol номера
          // важнее — там иконка скрыта, остаётся десятичный маркер.
          '[&_.report-li]:relative [&_.report-li]:pl-6 [&_.report-li-icon]:absolute [&_.report-li-icon]:left-0 [&_.report-li-icon]:top-[0.3em] [&_.report-li-icon]:inline-flex [&_.report-li-icon]:text-agentos-muted [&_.report-li-icon_svg]:h-3.5 [&_.report-li-icon_svg]:w-3.5 [&_ol_.report-li-icon]:hidden',
          maxHeightClass,
        )}
        // HTML собран markdownToHtml и украшен decorateReportHtml: сырой HTML
        // ответа уже экранирован.
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {/* Порталы живут вне dangerouslySetInnerHTML: React не должен владеть
          детьми блока, который вставляет HTML. */}
      {iconTargets.map((target, index) =>
        createPortal(
          <ReportIcon name={target.name} />,
          target.element,
          `${target.name}-${index}`,
        ),
      )}
    </div>
  );
}
