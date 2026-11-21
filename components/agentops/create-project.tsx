'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, KeyRound } from 'lucide-react';

/**
 * Мастер первого проекта AgentOps.
 *
 * Живёт на клиенте только из-за секрета: ключ ingest показывается **один раз**
 * и не может быть отрендерен на сервере (иначе он попадёт в HTML/RSC-payload и
 * в кеши). После создания список обновляется через `router.refresh()`, а ключ
 * остаётся в состоянии компонента, пока пользователь не уйдёт со страницы.
 */
export function CreateAgentOpsProject() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setCopied(false);

    try {
      const response = await fetch('/api/agentops/projects/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ name: name.trim(), ...(slug.trim() ? { slug: slug.trim() } : {}) }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        key?: { value?: string };
      };

      if (!response.ok || !payload.ok) {
        setError(payload.error || 'Не удалось создать проект');
        return;
      }

      setSecret(payload.key?.value ?? null);
      setName('');
      setSlug('');
      router.refresh();
    } catch {
      setError('Сеть недоступна. Повторите запрос.');
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      // Буфер может быть запрещён — ключ всё равно виден, пользователь скопирует руками.
      setCopied(false);
    }
  }

  return (
    <div className="mt-3">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[10.5px] text-agentos-subtle">
          <span>Название</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={120}
            placeholder="Acme API"
            className="h-9 rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[12px] text-agentos-ink placeholder:text-agentos-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          />
        </label>
        <label className="flex min-w-[150px] flex-1 flex-col gap-1 text-[10.5px] text-agentos-subtle">
          <span>Slug (необязательно)</span>
          <input
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            maxLength={63}
            placeholder="acme-api"
            className="h-9 rounded-control border border-agentos-line bg-agentos-bg px-2.5 font-mono text-[12px] text-agentos-ink placeholder:text-agentos-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          />
        </label>
        <button
          type="submit"
          disabled={loading || name.trim().length === 0}
          className="inline-flex h-9 items-center whitespace-nowrap rounded-control bg-agentos-ink px-4 text-[12px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          {loading ? 'Создаём…' : 'Создать'}
        </button>
      </form>

      {error ? (
        <p role="alert" className="mt-2 text-[11.5px] text-agentos-down">
          {error}
        </p>
      ) : null}

      {secret ? (
        <div className="mt-3 rounded-agentos border border-agentos-upLine bg-agentos-upSoft/40 p-3">
          <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-agentos-upText">
            <KeyRound size={13} strokeWidth={1.8} aria-hidden="true" />
            Ключ ingest создан. Скопируйте его сейчас — второй раз он не покажется.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto rounded-control border border-agentos-line bg-agentos-bg px-2 py-1.5 font-mono text-[11px] text-agentos-ink">
              {secret}
            </code>
            <button
              type="button"
              onClick={() => void copy()}
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink"
            >
              {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              {copied ? 'Скопировано' : 'Скопировать'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
