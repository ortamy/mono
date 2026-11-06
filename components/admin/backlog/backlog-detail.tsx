'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { ArrowLeft, Check, FileText, Link2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import type { AdminMessages } from '@/lib/admin-i18n';
import type { BacklogItemView } from '@/lib/backlog/types';
import { cn } from '@/lib/utils';
import { formatDate } from './backlog-ui';

/**
 * Деталь пункта бэклога.
 *
 * Один и тот же контент рендерится:
 *   • в правой колонке на десктопе (≥ xl);
 *   • в полноэкранном Radix Dialog на планшете и мобильном.
 *
 * Тело приходит с сервера уже HTML (`bodyHtml`) и собрано из markdown
 * экранирующим `markdownToHtml`; исходный HTML в `dangerouslySetInnerHTML`
 * не попадает. Ссылки в теле уже переписаны в docs-читалку.
 */

interface StatusVisual {
  dot: string;
  badgeClassName?: string;
  tone: 'success' | 'neutral' | 'muted';
}

const STATUS_VISUAL: Record<BacklogItemView['status'], StatusVisual> = {
  done: { dot: 'bg-agentos-up', tone: 'success' },
  in_progress: { dot: 'bg-agentos-warn', tone: 'neutral', badgeClassName: 'text-agentos-ink' },
  todo: { dot: 'bg-agentos-faint', tone: 'muted' },
  icebox: {
    dot: 'border border-agentos-faint bg-agentos-bg',
    tone: 'neutral',
    badgeClassName: 'border-dashed text-agentos-subtle',
  },
};

function StatusBadge({ status, label }: { status: BacklogItemView['status']; label: string }) {
  const visual = STATUS_VISUAL[status];
  return (
    <Badge
      tone={visual.tone}
      dot
      dotClassName={visual.dot}
      className={visual.badgeClassName}
    >
      {label}
    </Badge>
  );
}

function CopyLinkButton({ copy }: { copy: AdminMessages['backlog'] }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Буфер обмена может быть запрещён политикой браузера; ссылка остаётся в адресной строке.
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
    >
      {copied ? (
        <Check size={13} strokeWidth={1.9} aria-hidden="true" />
      ) : (
        <Link2 size={13} strokeWidth={1.7} aria-hidden="true" />
      )}
      {copied ? copy.detail.copied : copy.detail.copyLink}
    </button>
  );
}

function DetailMeta({ item, copy }: { item: BacklogItemView; copy: AdminMessages['backlog'] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <StatusBadge status={item.status} label={copy.status[item.status]} />
      <span className="text-meta text-agentos-muted">{copy.type[item.type]}</span>
      <span className="font-mono text-meta tabular-nums text-agentos-subtle">{item.priority}</span>
      {item.updatedAt && (
        <span className="text-meta tabular-nums text-agentos-subtle">{formatDate(item.updatedAt)}</span>
      )}
    </div>
  );
}

function DetailBody({ item, copy, showTitle }: { item: BacklogItemView; copy: AdminMessages['backlog']; showTitle: boolean }) {
  return (
    <>
      {showTitle && (
        <h2
          id="backlog-detail-title"
          className="mt-3 text-h3 font-semibold tracking-[-0.02em] text-agentos-ink"
        >
          {item.title}
        </h2>
      )}

      <p className={cn('text-small leading-[1.6] text-agentos-muted', showTitle ? 'mt-2' : 'mt-3')}>
        {item.summary}
      </p>

      {item.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label={copy.detail.tags}>
          {item.tags.map((tag) => (
            <Badge key={tag} size="sm" tone="neutral">
              {copy.tags[tag]}
            </Badge>
          ))}
        </div>
      )}

      <div className="mt-5 border-t border-agentos-line pt-4">
        {item.bodyHtml ? (
          <div
            className="max-w-[68ch] text-body text-agentos-muted [&>*:first-child]:mt-0 [&_a]:text-agentos-ink [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-6 [&_h2]:text-h3 [&_h2]:font-semibold [&_h2]:text-agentos-ink [&_h3]:mt-5 [&_h3]:text-body-lg [&_h3]:font-semibold [&_h3]:text-agentos-ink [&_li]:text-body [&_li]:leading-[1.6] [&_ol]:mt-4 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mt-4 [&_p]:text-body [&_p]:leading-[1.7] [&_pre]:mt-5 [&_pre]:overflow-x-auto [&_pre]:rounded-agentos [&_pre]:border [&_pre]:border-agentos-line [&_pre]:bg-agentos-soft [&_pre]:p-4 [&_table]:w-full [&_table]:border-collapse [&_table]:text-small [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:pl-5"
            // bodyHtml собран на сервере из markdown; исходный HTML экранирован.
            dangerouslySetInnerHTML={{ __html: item.bodyHtml }}
          />
        ) : (
          <p className="text-small text-agentos-subtle">{copy.detail.noBody}</p>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-agentos-line pt-4">
        <a
          href={item.sourceHref}
          className="inline-flex items-center gap-1.5 rounded-[3px] text-meta text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          <FileText size={13} strokeWidth={1.7} aria-hidden="true" />
          {copy.detail.source}
        </a>
        <CopyLinkButton copy={copy} />
      </div>
      <p className="mt-2 font-mono text-meta text-agentos-subtle">{item.sourceLabel}</p>
    </>
  );
}

/** Деталь в правой колонке десктопа. */
export function BacklogDetail({ item, copy }: { item: BacklogItemView; copy: AdminMessages['backlog'] }) {
  return (
    <article aria-labelledby="backlog-detail-title" className="min-w-0">
      <DetailMeta item={item} copy={copy} />
      <DetailBody item={item} copy={copy} showTitle />
    </article>
  );
}

/** Полноэкранная деталь для планшета и мобильного. */
export function BacklogDetailDialog({
  item,
  copy,
  onClose,
}: {
  item: BacklogItemView | null;
  copy: AdminMessages['backlog'];
  onClose: () => void;
}) {
  return (
    <Dialog.Root
      open={Boolean(item)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-agentos-ink/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col bg-agentos-bg focus:outline-none sm:inset-4 sm:rounded-agentos sm:border sm:border-agentos-line"
        >
          <div className="flex h-12 shrink-0 items-center gap-2 border-b border-agentos-line px-2">
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={copy.detail.close}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <ArrowLeft size={17} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
            <Dialog.Title className="min-w-0 flex-1 truncate text-ui font-semibold text-agentos-ink">
              {item?.title ?? ''}
            </Dialog.Title>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-4">
            {item && (
              <>
                <DetailMeta item={item} copy={copy} />
                <DetailBody item={item} copy={copy} showTitle={false} />
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
