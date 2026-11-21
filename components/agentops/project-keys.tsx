'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';

/**
 * Ключи ingest проекта: список, выпуск и отзыв.
 *
 * Секрет приходит только в ответе на выпуск и живёт в состоянии компонента:
 * `GET` отдаёт исключительно префиксы, а в БД хранится SHA-256. Поэтому
 * «показать старый ключ» здесь невозможно by design — можно только выпустить
 * новый и отозвать старый.
 */

interface KeyRow {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

function dateLabel(value: string | null): string {
  if (!value) return '—';
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
}

export function ProjectKeys({ projectId }: { projectId: string }) {
  const [keys, setKeys] = useState<KeyRow[] | null>(null);
  const [error, setError] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/agentops/projects/${projectId}/keys/`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        keys?: KeyRow[];
      };
      if (!response.ok || !payload.ok) {
        setError(payload.error || 'Не удалось прочитать ключи');
        return;
      }
      setKeys(payload.keys ?? []);
      setError('');
    } catch {
      setError('Сеть недоступна. Повторите.');
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function issue() {
    setBusy('issue');
    setError('');
    setCopied(false);
    try {
      const response = await fetch(`/api/agentops/projects/${projectId}/keys/`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ label: label.trim() || 'default' }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        key?: { value?: string };
      };
      if (!response.ok || !payload.ok) {
        setError(payload.error || 'Не удалось выпустить ключ');
        return;
      }
      setSecret(payload.key?.value ?? null);
      setLabel('');
      await load();
    } catch {
      setError('Сеть недоступна. Повторите.');
    } finally {
      setBusy(null);
    }
  }

  async function revoke(id: string) {
    const confirmed = window.confirm(
      'Отозвать ключ? Приложения с ним перестанут отправлять события. Это нельзя отменить.',
    );
    if (!confirmed) return;

    setBusy(id);
    setError('');
    try {
      const response = await fetch(`/api/agentops/projects/${projectId}/keys/${id}/`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setError(payload.error || 'Не удалось отозвать ключ');
        return;
      }
      await load();
    } catch {
      setError('Сеть недоступна. Повторите.');
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mt-3 border-t border-agentos-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-agentos-graphite">
          <KeyRound size={12} strokeWidth={1.8} aria-hidden="true" />
          Ключи ingest
        </p>
        <div className="flex items-center gap-1.5">
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="метка"
            maxLength={80}
            className="h-8 w-[110px] rounded-control border border-agentos-line bg-agentos-bg px-2 text-[11px] text-agentos-ink placeholder:text-agentos-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          />
          <button
            type="button"
            onClick={() => void issue()}
            disabled={busy !== null}
            className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-50"
          >
            Выпустить
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-1.5 text-[11px] text-agentos-down">
          {error}
        </p>
      ) : null}

      {secret ? (
        <div className="mt-2 rounded-agentos border border-agentos-upLine bg-agentos-upSoft/40 p-2.5">
          <p className="text-[11px] font-medium text-agentos-upText">
            Ключ создан. Скопируйте сейчас — второй раз он не покажется.
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto rounded-control border border-agentos-line bg-agentos-bg px-2 py-1 font-mono text-[10.5px]">
              {secret}
            </code>
            <button
              type="button"
              onClick={() => void copy()}
              className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-[10.5px] font-medium text-agentos-muted hover:text-agentos-ink"
            >
              {copied ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}
              {copied ? 'Скопировано' : 'Скопировать'}
            </button>
          </div>
        </div>
      ) : null}

      {keys === null ? (
        <p className="mt-2 text-[11px] text-agentos-faint">Загружаем ключи…</p>
      ) : keys.length === 0 ? (
        <p className="mt-2 text-[11px] text-agentos-faint">Ключей пока нет — выпустите первый.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {keys.map((key) => {
            const revoked = Boolean(key.revokedAt);
            return (
              <li
                key={key.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-agentos-line bg-agentos-bg px-2.5 py-1.5"
              >
                <span className="min-w-0">
                  <span className="font-mono text-[10.5px] text-agentos-graphite">{key.prefix}••••</span>
                  <span className="ml-2 text-[10px] text-agentos-subtle">
                    {key.label || 'без метки'} · создан {dateLabel(key.createdAt)} · последний раз{' '}
                    {dateLabel(key.lastUsedAt)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className={`rounded-[4px] border px-1.5 py-[1px] text-[9px] uppercase tracking-[0.05em] ${
                      revoked
                        ? 'border-agentos-line bg-agentos-card text-agentos-subtle'
                        : 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText'
                    }`}
                  >
                    {revoked ? 'отозван' : 'активен'}
                  </span>
                  {revoked ? null : (
                    <button
                      type="button"
                      onClick={() => void revoke(key.id)}
                      disabled={busy !== null}
                      className="inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-downLine px-2 text-[10.5px] font-medium text-agentos-down transition-colors hover:bg-agentos-downSoft disabled:opacity-50"
                    >
                      Отозвать
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
