'use client';

/**
 * Панель экспорта результата: «Поделиться», «Скачать PDF», «Скачать PNG».
 *
 * Живёт под оценкой — рядом с цифрой, которую человек хочет отправить. Каждая
 * кнопка делает ровно одно действие и не запускает второе: пока идёт
 * генерация, все три заблокированы, иначе два html2canvas-снимка конкурируют
 * за один и тот же узел.
 *
 * PNG собирается не из модалки, а из отдельного документа
 * (`audit-export-card.tsx`): в нём нет офферных кнопок, он фиксированной
 * ширины и не зависит от вьюпорта. С недавних пор в нём два раздела — бизнес-
 * отчёт и технический чек-лист, поэтому кнопки PDF/PNG отдают не только вывод
 * для владельца, но и факты для SEO-директора. PDF печатает родитель: документ
 * отчёта выводится по `#printable-audit-report`, поэтому кнопка только зовёт
 * `onPdf`.
 *
 * Пред-рендер: картинка собирается в простое сразу после появления результата.
 * Это нужно не для скорости, а для Safari — `navigator.share` требует жеста, и
 * ожидание генерации внутри обработчика съедает активацию, после чего системный
 * шит не открывается.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { FileImage, Printer, Share2 } from 'lucide-react';

import { ThinkingOrb } from '../admin/ThinkingOrb';

import { AUDIT_REPORT_UI, AUDIT_UI, type AuditLang } from '@/data/ai-audit';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import {
  auditShareUrl,
  renderAuditPngFile,
  saveBlob,
  shareAudit,
  type AuditPngFile,
} from '@/lib/audit-export';
import { cn } from '@/lib/utils';

/** «Поделиться» — главное действие: широкая кнопка, как secondary CTA модалки. */
const SHARE_BUTTON =
  'inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-4 text-small font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50';

/** PDF и PNG — утилиты: тише по цвету, та же высота и тот же focus-ring. */
const FILE_BUTTON =
  'inline-flex h-9 w-full min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-2 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-50';

type BusyAction = 'png' | 'share' | null;

interface ExportStatus {
  text: string;
  error: boolean;
}

export interface AuditExportActionsProps {
  lang: AuditLang;
  result: AuditResponse;
  /** Короткий домен: имя файла и текст «Поделиться». */
  domain: string;
  /** Узел документа, который снимает html2canvas. */
  cardRef: RefObject<HTMLDivElement | null>;
  /** Печать отчёта: маршрут (переход к отчёту + print) задаёт модалка. */
  onPdf: () => void;
}

export default function AuditExportActions({
  lang,
  result,
  domain,
  cardRef,
  onPdf,
}: AuditExportActionsProps) {
  const copy = AUDIT_UI[lang];
  const reportCopy = AUDIT_REPORT_UI[lang];
  /** Для скринридера: файл содержит и бизнес-отчёт, и технический чек-лист. */
  const fileNoteId = useId();

  const [busy, setBusy] = useState<BusyAction>(null);
  const [status, setStatus] = useState<ExportStatus | null>(null);
  /** Готовый PNG: и пред-рендер, и `navigator.share` берут его отсюда. */
  const fileRef = useRef<AuditPngFile | null>(null);
  /**
   * Идущая генерация. Один html2canvas на документ: пред-рендер в простое и
   * клик по кнопке не должны снимать узел параллельно.
   */
  const pendingRef = useRef<Promise<AuditPngFile> | null>(null);

  const score = result.score ?? 0;

  const startRender = useCallback((): Promise<AuditPngFile> => {
    if (fileRef.current) return Promise.resolve(fileRef.current);

    const pending = pendingRef.current;
    if (pending) return pending;

    const started = renderAuditPngFile(cardRef.current, domain)
      .then((file) => {
        fileRef.current = file;
        return file;
      })
      .finally(() => {
        pendingRef.current = null;
      });

    pendingRef.current = started;
    return started;
  }, [cardRef, domain]);

  /**
   * Снимок в простое. Ошибку здесь не показываем: это подготовка, а не действие
   * человека. Если генерация упадёт, кнопка повторит её по клику и тогда уже
   * покажет статус.
   */
  useEffect(() => {
    fileRef.current = null;
    pendingRef.current = null;

    const prepare = () => {
      void startRender().catch(() => undefined);
    };

    const idle =
      typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback(prepare, { timeout: 1500 })
        : undefined;
    const timer = idle === undefined ? window.setTimeout(prepare, 300) : undefined;

    return () => {
      if (idle !== undefined) window.cancelIdleCallback?.(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [startRender]);

  /** Статус живёт недолго: это подтверждение действия, а не сообщение чата. */
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), status.error ? 6000 : 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function handlePng(): Promise<void> {
    if (busy) return;

    setBusy('png');
    setStatus(null);

    try {
      const file = await startRender();
      saveBlob(file.blob, file.fileName);
      setStatus({ text: copy.export.saved, error: false });
    } catch {
      setStatus({ text: copy.export.failed, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function handleShare(): Promise<void> {
    if (busy) return;

    setBusy('share');
    setStatus(null);

    const text = copy.export.shareText
      .replace(/\{domain\}/g, domain)
      .replace(/\{score\}/g, String(score));

    try {
      const outcome = await shareAudit({
        title: copy.export.shareTitle,
        text,
        url: auditShareUrl(lang),
        renderImage: startRender,
      });

      // Отмена системного шита — не ошибка: человек передумал, молчим.
      if (outcome === 'cancelled') return;

      setStatus({
        text: outcome === 'copied' ? copy.export.copied : copy.export.shared,
        error: false,
      });
    } catch {
      setStatus({ text: copy.export.failed, error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => void handleShare()}
        disabled={busy !== null}
        aria-busy={busy === 'share'}
        className={SHARE_BUTTON}
      >
        {busy === 'share' ? (
          <ThinkingOrb state="working" size={20} label="Загрузка" />
        ) : (
          <Share2 size={16} strokeWidth={1.8} aria-hidden="true" />
        )}
        {copy.export.share}
      </button>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onPdf}
          disabled={busy !== null}
          aria-describedby={fileNoteId}
          className={FILE_BUTTON}
        >
          <Printer size={16} strokeWidth={1.8} aria-hidden="true" />
          {reportCopy.downloadPdf}
        </button>

        <button
          type="button"
          onClick={() => void handlePng()}
          disabled={busy !== null}
          aria-busy={busy === 'png'}
          aria-describedby={fileNoteId}
          className={FILE_BUTTON}
        >
          {busy === 'png' ? (
            <ThinkingOrb state="working" size={20} label="Загрузка" />
          ) : (
            <FileImage size={16} strokeWidth={1.8} aria-hidden="true" />
          )}
          {copy.export.png}
        </button>
      </div>

      <p id={fileNoteId} className="sr-only">
        {copy.export.fileNote}
      </p>

      {/* Высота зарезервирована: появление статуса не сдвигает кнопки. */}
      <p
        role={status?.error ? 'alert' : 'status'}
        aria-live={status?.error ? 'assertive' : 'polite'}
        className={cn(
          'mt-2 min-h-4 text-meta',
          status?.error ? 'text-agentos-down' : 'text-agentos-muted',
        )}
      >
        {status?.text ?? ''}
      </p>
    </div>
  );
}
