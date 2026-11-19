'use client';

/**
 * CRUD-действия датасета: переименовать, отменить прогон, повторить ошибки,
 * удалить. Один компонент на список и детальную страницу, чтобы правила
 * («активный нельзя удалить», «повтор только для строк Error») не разъехались.
 *
 * Удаление и отмена спрашивают подтверждение в Radix Dialog, а не через
 * `window.confirm`: браузерный confirm блокирует поток и выглядит чужим в
 * админке.
 */

import * as Dialog from '@radix-ui/react-dialog';
import { Pencil, RotateCcw, Trash2, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import {
  cancelAdminDataset,
  deleteAdminDataset,
  renameAdminDataset,
  retryAdminDataset,
} from '@/lib/admin/client';
import type { AdminDatasetSummary } from '@/lib/datasets/admin-types';

import { useAdminI18n } from '../i18n';

export interface DatasetActionsProps {
  dataset: AdminDatasetSummary;
  onChanged: () => void;
  onDeleted?: () => void;
  onRetried?: (dataset: AdminDatasetSummary) => void;
}

type DialogId = 'rename' | 'delete' | 'cancel';

const BUTTON =
  'inline-flex h-8 items-center gap-1 rounded-control border border-agentos-line px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60';
const DANGER =
  'inline-flex h-8 items-center gap-1 rounded-control border border-agentos-downLine px-2.5 text-meta font-medium text-agentos-downText transition-colors hover:bg-agentos-downSoft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60';

const DIALOG_OVERLAY = 'fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]';
const DIALOG_CONTENT =
  'fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-agentos border border-agentos-line bg-agentos-card p-5 shadow-lift focus:outline-none';

export default function DatasetActions({
  dataset,
  onChanged,
  onDeleted,
  onRetried,
}: DatasetActionsProps) {
  const { t } = useAdminI18n();
  const copy = t.datasets;

  const [dialog, setDialog] = useState<DialogId | null>(null);
  const [niche, setNiche] = useState(dataset.niche);
  const [busy, setBusy] = useState<'rename' | 'delete' | 'cancel' | 'retry' | null>(null);
  const [error, setError] = useState('');

  const active = dataset.status === 'pending' || dataset.status === 'running';

  function openRename() {
    setNiche(dataset.niche);
    setError('');
    setDialog('rename');
  }

  function closeDialog() {
    if (busy) return;
    setDialog(null);
    setError('');
  }

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = niche.trim();
    if (!next || busy) return;

    setBusy('rename');
    setError('');
    try {
      const result = await renameAdminDataset(dataset.id, next);
      if (!result.ok) {
        setError(result.error || copy.actionFailed);
        return;
      }
      setDialog(null);
      onChanged();
    } catch {
      setError(copy.actionFailed);
    } finally {
      setBusy(null);
    }
  }

  async function handleCancel() {
    if (busy) return;
    setBusy('cancel');
    setError('');
    try {
      const result = await cancelAdminDataset(dataset.id);
      if (!result.ok) {
        setError(result.error || copy.actionFailed);
        return;
      }
      setDialog(null);
      onChanged();
    } catch {
      setError(copy.actionFailed);
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete() {
    if (busy) return;
    setBusy('delete');
    setError('');
    try {
      const result = await deleteAdminDataset(dataset.id);
      if (!result.ok) {
        setError(result.error || copy.actionFailed);
        return;
      }
      setDialog(null);
      onDeleted?.();
      onChanged();
    } catch {
      setError(copy.actionFailed);
    } finally {
      setBusy(null);
    }
  }

  async function handleRetry() {
    if (busy) return;
    setBusy('retry');
    setError('');
    try {
      const result = await retryAdminDataset(dataset.id);
      if (!result.ok) {
        setError(result.error || copy.actionFailed);
        return;
      }
      onRetried?.(result.dataset);
      onChanged();
    } catch {
      setError(copy.actionFailed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-meta text-agentos-subtle">{copy.actions}</span>

        <button type="button" onClick={openRename} disabled={Boolean(busy)} className={BUTTON}>
          <Pencil size={13} strokeWidth={1.9} aria-hidden="true" />
          {copy.rename}
        </button>

        {active ? (
          <button
            type="button"
            onClick={() => {
              setError('');
              setDialog('cancel');
            }}
            disabled={Boolean(busy)}
            className={BUTTON}
          >
            <XCircle size={13} strokeWidth={1.9} aria-hidden="true" />
            {copy.cancelRun}
          </button>
        ) : null}

        {!active && dataset.errored > 0 ? (
          <button type="button" onClick={() => void handleRetry()} disabled={Boolean(busy)} className={BUTTON}>
            <RotateCcw size={13} strokeWidth={1.9} aria-hidden="true" />
            {copy.retryErrors}
          </button>
        ) : null}

        {!active ? (
          <button
            type="button"
            onClick={() => {
              setError('');
              setDialog('delete');
            }}
            disabled={Boolean(busy)}
            className={DANGER}
          >
            <Trash2 size={13} strokeWidth={1.9} aria-hidden="true" />
            {copy.delete}
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-meta text-agentos-downText">
          {error}
        </p>
      ) : null}

      <Dialog.Root open={dialog === 'rename'} onOpenChange={(open) => {
          if (!open) closeDialog();
        }}>
        <Dialog.Portal>
          <Dialog.Overlay className={DIALOG_OVERLAY} />
          <Dialog.Content className={DIALOG_CONTENT}>
            <Dialog.Title className="text-h3 text-agentos-ink">{copy.renameTitle}</Dialog.Title>
            <Dialog.Description className="mt-1 text-small text-agentos-muted">
              {copy.renameHint}
            </Dialog.Description>
            <form onSubmit={handleRename} className="mt-4">
              <label htmlFor="dataset-rename" className="text-caption font-medium text-agentos-muted">
                {copy.nicheLabel}
              </label>
              <input
                id="dataset-rename"
                value={niche}
                onChange={(event) => setNiche(event.target.value)}
                maxLength={80}
                autoFocus
                className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-small text-agentos-ink focus:border-agentos-ink/40 focus:outline-none"
              />
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={closeDialog} disabled={Boolean(busy)} className={BUTTON}>
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busy) || !niche.trim()}
                  className="inline-flex h-8 items-center rounded-control bg-agentos-ink px-3 text-meta font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy === 'rename' ? copy.saving : copy.save}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={dialog === 'cancel'} onOpenChange={(open) => {
          if (!open) closeDialog();
        }}>
        <Dialog.Portal>
          <Dialog.Overlay className={DIALOG_OVERLAY} />
          <Dialog.Content className={DIALOG_CONTENT}>
            <Dialog.Title className="text-h3 text-agentos-ink">{copy.cancelTitle}</Dialog.Title>
            <Dialog.Description className="mt-1 text-small text-agentos-muted">
              {copy.cancelHint}
            </Dialog.Description>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={closeDialog} disabled={Boolean(busy)} className={BUTTON}>
                {t.common.close}
              </button>
              <button type="button" onClick={() => void handleCancel()} disabled={Boolean(busy)} className={BUTTON}>
                {copy.cancelConfirm}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={dialog === 'delete'} onOpenChange={(open) => {
          if (!open) closeDialog();
        }}>
        <Dialog.Portal>
          <Dialog.Overlay className={DIALOG_OVERLAY} />
          <Dialog.Content className={DIALOG_CONTENT}>
            <Dialog.Title className="text-h3 text-agentos-ink">{copy.deleteTitle}</Dialog.Title>
            <Dialog.Description className="mt-1 text-small text-agentos-muted">
              {copy.deleteHint}
            </Dialog.Description>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={closeDialog} disabled={Boolean(busy)} className={BUTTON}>
                {t.common.cancel}
              </button>
              <button type="button" onClick={() => void handleDelete()} disabled={Boolean(busy)} className={DANGER}>
                <Trash2 size={13} strokeWidth={1.9} aria-hidden="true" />
                {copy.deleteConfirm}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
