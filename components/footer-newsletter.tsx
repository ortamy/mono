'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Loader2 } from 'lucide-react';

type Status = 'idle' | 'loading' | 'success' | 'error';

/** Достаточно строгая проверка формата: остальное решает сервер (zod + БД). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Форма подписки в подвале.
 *
 * Отправляет только email и только на /api/newsletter — секреты Supabase и
 * Telegram остаются на сервере. Состояния (загрузка, ошибка, успех) объявляются
 * через aria-live, поэтому скринридер не теряет ответ после нажатия кнопки.
 */
export default function FooterNewsletter() {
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
      setMessage('Проверьте адрес — в нём опечатка.');
      inputRef.current?.focus();
      return;
    }

    setStatus('loading');
    setMessage('');

    try {
      const response = await fetch('/api/newsletter/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: value }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Сервис подписки временно недоступен.');

      setSubmittedEmail(value);
      setStatus('success');
      setEmail('');
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error && error.message ? error.message : 'Не удалось оформить подписку.');
    }
  }

  if (status === 'success') {
    return (
      <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-3.5 py-3" role="status" aria-live="polite">
        <p className="flex items-center gap-2 text-[12px] font-medium text-agentos-ink">
          <Check size={13} strokeWidth={2} className="text-agentos-upText" aria-hidden="true" />
          Подписка оформлена
        </p>
        <p className="mt-1.5 text-[12px] leading-[1.5] text-agentos-subtle">
          Первое письмо придёт на {submittedEmail}. Отписаться можно в любом письме.
        </p>
        <button
          type="button"
          onClick={() => {
            setStatus('idle');
            setSubmittedEmail('');
            setMessage('');
          }}
          className="mt-2 text-[11px] text-agentos-muted underline decoration-agentos-line underline-offset-2 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          Указать email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor={inputId} className="sr-only">
        Email для подписки на письма mono.
      </label>
      <input
        ref={inputRef}
        id={inputId}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="you@company.com"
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
        className="h-10 w-full rounded-[6px] border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink placeholder:text-agentos-faint transition-colors focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-ink disabled:opacity-60"
      />

      <button
        type="submit"
        disabled={status === 'loading'}
        className="mt-2 inline-flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] bg-agentos-ink px-3 text-[13px] font-medium text-agentos-bg transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg active:translate-y-px disabled:cursor-wait disabled:opacity-60"
      >
        {status === 'loading' ? (
          <Loader2 size={13} strokeWidth={2} className="animate-spin" aria-hidden="true" />
        ) : (
          <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
        )}
        {status === 'loading' ? 'Отправляем' : 'Подписаться'}
      </button>

      {message ? (
        <p id={statusId} role="alert" className="mt-2 text-[11px] leading-[1.45] text-agentos-down">
          {message}
        </p>
      ) : null}

      <p id={hintId} className="mt-2 text-[11px] leading-[1.45] text-agentos-subtle">
        Письмо раз в месяц. Без рекламы и передачи адреса третьим лицам.
      </p>
    </form>
  );
}
