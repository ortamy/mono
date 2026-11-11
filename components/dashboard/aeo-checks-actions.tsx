'use client';

/**
 * Экспорт технического чек-листа из кабинета: Markdown и CSV.
 *
 * Ровно те же данные, что в таблице ниже: 24 проверки со статусом, evidence и
 * баллами. Никаких бизнес-графиков и оффера. CSV с BOM — иначе Excel открывает
 * кириллицу мусором. Кнопки только на экране (`print:hidden`), в PDF не идут.
 */

import { useEffect, useState } from 'react';
import { Check, Copy, FileDown } from 'lucide-react';

import { AUDIT_TECH_UI, type AuditLang } from '@/data/ai-audit';
import { clientChecksAsAudit } from '@/lib/admin/aeo/checks';
import type { AeoClientReport } from '@/lib/admin/aeo/types';
import { auditTechCsv, auditTechCsvFileName, auditTechMarkdown } from '@/lib/audit-tech';
import { copyTextToClipboard, saveBlob } from '@/lib/audit-export';
import { cn } from '@/lib/utils';

const BUTTON =
  'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50';

export interface AeoChecksActionsProps {
  client: AeoClientReport;
  lang: AuditLang;
  /** Домен для имени CSV; finalUrl может быть длинным URL. */
  siteOrigin?: string;
  className?: string;
}

export default function AeoChecksActions({
  client,
  lang,
  siteOrigin = '',
  className,
}: AeoChecksActionsProps) {
  const copy = AUDIT_TECH_UI[lang];
  const [busy, setBusy] = useState<'copy' | 'csv' | null>(null);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), status.error ? 6000 : 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  if ((client.checks?.length ?? 0) === 0) return null;

  const audit = clientChecksAsAudit(client, siteOrigin);
  const domain = siteOrigin || client.meta.finalUrl || client.meta.requestedUrl || 'site';

  async function handleCopy() {
    if (busy) return;
    setBusy('copy');
    setStatus(null);

    try {
      await copyTextToClipboard(auditTechMarkdown(audit, lang));
      setStatus({ text: copy.copied, error: false });
    } catch {
      setStatus({ text: copy.copyFailed, error: true });
    } finally {
      setBusy(null);
    }
  }

  function handleCsv() {
    if (busy) return;
    setBusy('csv');
    setStatus(null);

    try {
      // BOM нужен Excel: без него кириллица в CSV открывается как мусор.
      const blob = new Blob(['\uFEFF', auditTechCsv(audit, lang)], {
        type: 'text/csv;charset=utf-8',
      });
      saveBlob(blob, auditTechCsvFileName(domain));
      setStatus({ text: copy.csvSaved, error: false });
    } catch {
      setStatus({ text: copy.csvFailed, error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={cn('flex flex-wrap items-center justify-end gap-2 print:hidden', className)}>
      {status ? (
        <span
          role="status"
          className={cn(
            'mr-auto inline-flex items-center gap-1 text-meta',
            status.error ? 'text-agentos-downText' : 'text-agentos-upText',
          )}
        >
          {status.error ? null : <Check size={12} strokeWidth={2} aria-hidden="true" />}
          {status.text}
        </span>
      ) : null}

      <button
        type="button"
        onClick={() => void handleCopy()}
        disabled={busy !== null}
        aria-busy={busy === 'copy'}
        className={BUTTON}
      >
        <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
        {copy.copy}
      </button>

      <button type="button" onClick={handleCsv} disabled={busy !== null} aria-busy={busy === 'csv'} className={BUTTON}>
        <FileDown size={14} strokeWidth={1.8} aria-hidden="true" />
        {copy.downloadCsv}
      </button>
    </div>
  );
}
