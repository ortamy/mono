'use client';

/**
 * Готовые файлы правок: llms.txt, meta и JSON-LD.
 *
 * Агент не публикует их сам: клиент/разработчик копирует файл в проект и
 * проверяет данные. Поэтому здесь только copy/download и явная подпись, а не
 * «магия». Кнопки `print:hidden`: в PDF остаётся содержимое, но не интерфейс.
 */

import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

import { AUDIT_CHECK_META, type AuditLang } from '@/data/ai-audit';
import type { AeoArtifact } from '@/lib/admin/aeo/types';
import { copyTextToClipboard, saveBlob } from '@/lib/audit-export';
import { cn } from '@/lib/utils';

const COPY: Record<
  AuditLang,
  {
    title: string;
    subtitle: string;
    copy: string;
    copied: string;
    copyFailed: string;
    download: string;
    note: string;
  }
> = {
  ru: {
    title: 'Готовые файлы для внедрения',
    subtitle: 'Скопируйте в проект и проверьте данные — агент не публикует их сам.',
    copy: 'Копировать',
    copied: 'Скопировано',
    copyFailed: 'Не получилось',
    download: 'Скачать',
    note: 'Файлы собраны из фактов сайта. Если данных не было, поле не добавлено.',
  },
  en: {
    title: 'Ready-to-use files',
    subtitle: 'Copy into the project and verify the data — the agent does not publish them.',
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Copy failed',
    download: 'Download',
    note: 'Files are built from site facts. Missing data is omitted, not invented.',
  },
};

function fileName(artifact: AeoArtifact): string {
  const { artifact: fix, checkId } = artifact;
  if (fix.kind === 'llms_txt') return 'llms.txt';
  if (fix.kind === 'jsonld') return `${fix.schemaType.toLowerCase()}.json`;
  return `${checkId}.html`;
}

function mimeOf(artifact: AeoArtifact): string {
  if (artifact.artifact.kind === 'jsonld') return 'application/ld+json;charset=utf-8';
  if (artifact.artifact.kind === 'meta') return 'text/html;charset=utf-8';
  return 'text/plain;charset=utf-8';
}

function kindLabel(artifact: AeoArtifact, lang: AuditLang): string {
  const fix = artifact.artifact;
  if (fix.kind === 'llms_txt') return 'llms.txt';
  if (fix.kind === 'jsonld') return fix.schemaType;
  return lang === 'ru' ? 'Мета-тег' : 'Meta tag';
}

export interface AeoArtifactsBlockProps {
  artifacts: readonly AeoArtifact[] | undefined;
  lang?: AuditLang;
  className?: string;
}

export default function AeoArtifactsBlock({
  artifacts,
  lang = 'ru',
  className,
}: AeoArtifactsBlockProps) {
  const [status, setStatus] = useState<{ checkId: string; text: string; error: boolean } | null>(
    null,
  );

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), status.error ? 6000 : 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  if (!artifacts || artifacts.length === 0) return null;

  const copy = COPY[lang];

  async function handleCopy(item: AeoArtifact) {
    try {
      await copyTextToClipboard(item.artifact.content);
      setStatus({ checkId: item.checkId, text: copy.copied, error: false });
    } catch {
      setStatus({ checkId: item.checkId, text: copy.copyFailed, error: true });
    }
  }

  function handleDownload(item: AeoArtifact) {
    try {
      const blob = new Blob([item.artifact.content], { type: mimeOf(item) });
      saveBlob(blob, fileName(item));
    } catch {
      setStatus({ checkId: item.checkId, text: copy.copyFailed, error: true });
    }
  }

  return (
    <section
      className={cn(
        'rounded-agentos border border-agentos-line bg-agentos-card p-5',
        className,
      )}
      aria-label={copy.title}
    >
      <header>
        <h3 className="text-eyebrow uppercase text-agentos-subtle">{copy.title}</h3>
        <p className="mt-1 text-meta text-agentos-muted">{copy.subtitle}</p>
      </header>

      <div className="mt-3 space-y-3">
        {artifacts.map((item) => {
          const label = AUDIT_CHECK_META[item.checkId].label[lang];
          const current = status?.checkId === item.checkId ? status : null;

          return (
            <article
              key={item.checkId}
              className="rounded-control border border-agentos-line bg-agentos-bg p-3 break-inside-avoid"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-small font-medium text-agentos-ink">{label}</p>
                  <p className="mt-0.5 font-mono text-meta text-agentos-subtle">
                    {kindLabel(item, lang)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  {current ? (
                    <span
                      role="status"
                      className={cn(
                        'inline-flex items-center gap-1 text-meta',
                        current.error ? 'text-agentos-downText' : 'text-agentos-upText',
                      )}
                    >
                      {current.error ? null : (
                        <Check size={12} strokeWidth={2} aria-hidden="true" />
                      )}
                      {current.text}
                    </span>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
                    {copy.copy}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    <Download size={14} strokeWidth={1.8} aria-hidden="true" />
                    {copy.download}
                  </button>
                </div>
              </div>

              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-control border border-agentos-line bg-agentos-card p-2 font-mono text-caption text-agentos-ink print:max-h-none">
                {item.artifact.content}
              </pre>
            </article>
          );
        })}
      </div>

      <p className="mt-3 text-meta leading-snug text-agentos-subtle">{copy.note}</p>
    </section>
  );
}
