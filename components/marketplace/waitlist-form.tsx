'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Loader2 } from 'lucide-react';
import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';

type Status = 'idle' | 'loading' | 'success' | 'error';

/** Достаточно строгая проверка формата: остальное решает сервер (zod + БД). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Форма листа ожидания маркетплейса.
 *
 * Отправляет только email (и локаль, чтобы в базе было видно воронку) на
 * `/api/marketplace/waitlist/`; ключ Supabase и service_role остаются на
 * сервере. Состояния объявляются через aria-live, ошибка — текстом и
 * `role="alert"`, поэтому скринридер не теряет ответ после нажатия кнопки.
 *
 * Копия берётся из общего словаря по `lang`, а не пропом: функция
 * `successText(email)` не сериализуется через границу server/client.
 */
export default function WaitlistForm({ lang }: { lang: MarketplaceLang }) {
  const copy = marketplaceCopy(lang).form;
  const inputId = useId();
  const hintId = useId();
  const statusId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState('');
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'loading') return;

    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setStatus('error');
      setMessage(copy.invalid);
      inputRef.current?.focus();
      return;
    }

    setStatus('loading');
    setMessage('');

    try {
      const response = await fetch('/api/marketplace/waitlist/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: value, locale: lang }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || copy.serviceDown);

      setSubmittedEmail(value);
      setStatus('success');
      setEmail('');
    } catch (error) {
      setStatus('error');
      // Русские сообщения API не показываем на английской странице: честнее
      // нейтральный английский текст, чем ошибка на чужом языке.
      setMessage(
        lang === 'en'
          ? copy.failed
          : error instanceof Error && error.message
            ? error.message
            : copy.failed,
      );
    }
  }

  if (status === 'success') {
    return (
      <div role="status" aria-live="polite">
        <p className="flex items-center gap-2 text-[14px] font-medium text-agentos-ink">
          <Check size={15} strokeWidth={2.2} className="text-agentos-up" aria-hidden="true" />
          {copy.successTitle}
        </p>
        <p className="mt-2 text-[13px] leading-[1.55] text-agentos-muted">
          {copy.successText(submittedEmail)}
        </p>
        <button
          type="button"
          onClick={() => {
            setStatus('idle');
            setSubmittedEmail('');
            setMessage('');
          }}
          className="mt-3 text-[12px] text-agentos-muted underline decoration-agentos-line underline-offset-2 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          {copy.changeEmail}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor={inputId} className="text-[12px] font-medium text-agentos-ink">
        {copy.label}
      </label>
      <input
        ref={inputRef}
        id={inputId}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder={copy.placeholder}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          if (status === 'error') {
            setStatus('idle');
            setMessage('');
          }
        }}
        aria-invalid={status === 'error' || undefined}
        aria-describedby={`${hintId}${message ? ` ${statusId}` : ''}`}
        disabled={status === 'loading'}
        className="mt-2 h-11 w-full rounded-control border border-agentos-line bg-agentos-card px-3 text-[14px] text-agentos-ink placeholder:text-agentos-subtle transition-colors focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-ink disabled:opacity-60"
      />

      <button
        type="submit"
        disabled={status === 'loading'}
        className="mt-3 inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-[14px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg active:translate-y-px disabled:cursor-wait disabled:opacity-60"
      >
        {status === 'loading' ? (
          <Loader2 size={14} strokeWidth={2} className="animate-spin" aria-hidden="true" />
        ) : (
          <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
        )}
        {status === 'loading' ? copy.sending : copy.submit}
      </button>

      {message ? (
        <p id={statusId} role="alert" className="mt-2 text-[12px] leading-[1.45] text-agentos-down">
          {message}
        </p>
      ) : null}

      <p id={hintId} className="mt-2 text-[11px] leading-[1.45] text-agentos-subtle">
        {copy.hint}
      </p>
    </form>
  );
}
