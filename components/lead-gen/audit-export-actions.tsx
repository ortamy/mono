'use client';

/**
 * Панель экспорта результата: «Поделиться», «Скачать PDF», «Скачать PNG».
 *
 * Живёт под оценкой — рядом с цифрой, которую человек хочет отправить. Каждая
 * кнопка делает ровно одно действие и не запускает второе: пока идёт
 * генерация, все файловые кнопки заблокированы, иначе два html2canvas-снимка
 * конкурируют за один и тот же узел.
 *
 * Два режима:
 *   • `locked` (гость/клиент без роли админа) — PDF и PNG не рендерятся вовсе,
 *     а «Поделиться» остаётся на месте в состоянии замка: кликабельна,
 *     `aria-disabled`, с иконкой `Lock` и подсказкой «Доступно после покупки».
 *     Это осознанный Locked State: действие не исчезает, но объясняет, что
 *     появится после оплаты, и уводит фокус на «Купить»;
 *   • полный (админ) — прежние три действия и пред-рендер PNG.
 *
 * PNG собирается не из модалки, а из отдельного документа
 * (`audit-export-card.tsx`): в нём нет офферных кнопок, он фиксированной
 * ширины и не зависит от вьюпорта. В нём два раздела — бизнес-отчёт и
 * технический чек-лист, поэтому кнопки PDF/PNG отдают не только вывод для
 * владельца, но и факты для SEO-директора. PDF печатает родитель.
 *
 * Пред-рендер: картинка собирается в простое сразу после появления результата.
 * Это нужно не для скорости, а для Safari — `navigator.share` требует жеста, и
 * ожидание генерации внутри обработчика съедает активацию, после чего системный
 * шит не открывается. В `locked` пред-рендер не запускается: карточки документа
 * у гостя нет, и снимать нечего.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { FileImage, Lock, Printer, Share2 } from 'lucide-react';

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
  /**
   * Гость: файлов нет. PDF/PNG не рендерятся, «Поделиться» остаётся на месте,
   * но в состоянии замка — объясняет, что появится после покупки.
   */
  locked?: boolean;
  /** Клик по заблокированной «Поделиться»: фокус на кнопку «Купить». */
  onLockedClick?: () => void;
}

export default function AuditExportActions({
  lang,
  result,
  domain,
  cardRef,
  onPdf,
  locked = false,
  onLockedClick,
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

    // Гостю снимать нечего: файлов нет, а карточка документа у него не смонтирована,
    // чтобы 24 проверки не лежали в DOM. Пред-рендер в этом режиме — только работа
    // впустую и лишний шанс, что картинка с чек-листом всё-таки появится.
    if (locked) return;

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
  }, [locked, startRender]);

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
    if (busy || locked) return;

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

  /**
   * Клик по замку. Кнопка намеренно не `disabled`: заблокированное действие
   * должно оставаться фокусируемым и объяснять, что сделать, — исчезнувшая
   * кнопка или кнопка без реакции читаются как поломка. Подсказка «Доступно
   * после покупки» живёт в `title`; сам клик уводит модалку в пейволл, поэтому
   * статус-строку здесь не пишем — компонент размонтируется в том же кадре.
   */
  function handleLockedClick() {
    onLockedClick?.();
  }

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={locked ? handleLockedClick : () => void handleShare()}
        disabled={!locked && busy !== null}
        aria-disabled={locked || undefined}
        aria-busy={!locked && busy === 'share'}
        title={locked ? copy.export.locked : undefined}
        className={cn(
          SHARE_BUTTON,
          locked && 'cursor-not-allowed opacity-60 hover:bg-agentos-bg',
        )}
      >
        {locked ? (
          <Lock size={16} strokeWidth={1.8} aria-hidden="true" />
        ) : busy === 'share' ? (
          <ThinkingOrb state="working" size={20} label="Загрузка" />
        ) : (
          <Share2 size={16} strokeWidth={1.8} aria-hidden="true" />
        )}
        {copy.export.share}
      </button>

      {/* Файлы — платный слой: у гостя кнопок нет вовсе, а не «выключены».
          Чек-лист с причинами и есть то, за что платят. */}
      {locked ? null : (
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
      )}

      {locked ? null : (
        <p id={fileNoteId} className="sr-only">
          {copy.export.fileNote}
        </p>
      )}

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
