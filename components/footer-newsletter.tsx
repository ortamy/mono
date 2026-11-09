'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { ThinkingOrb } from './admin/ThinkingOrb';

type Status = 'idle' | 'loading' | 'success' | 'error';

/** Достаточно строгая проверка формата: остальное решает сервер (zod + БД). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Тексты формы подписки. Подвал английских страниц передаёт lang="en":
 * иначе под формой «Letters from mono.» стояли бы русские ошибки и подсказки.
 */
const COPY = {
  ru: {
    label: 'Email для подписки на письма mono.',
    invalid: 'Проверьте адрес — в нём опечатка.',
    serviceDown: 'Сервис подписки временно недоступен.',
    failed: 'Не удалось оформить подписку.',
    successTitle: 'Подписка оформлена',
    successText: (email: string) => `Первое письмо придёт на ${email}. Отписаться можно в любом письме.`,
    changeEmail: 'Указать email',
    submit: 'Подписаться',
    sending: 'Отправляем',
    hint: 'Письмо раз в месяц. Без рекламы и передачи адреса третьим лицам.',
  },
  en: {
    label: 'Email for the mono. newsletter',
    invalid: 'Check the address — there is a typo in it.',
    serviceDown: 'The subscription service is temporarily unavailable.',
    failed: 'Could not subscribe. Please try again.',
    successTitle: 'You are subscribed',
    successText: (email: string) => `The first email will arrive at ${email}. Unsubscribe in any email.`,
    changeEmail: 'Change email',
    submit: 'Subscribe',
    sending: 'Sending',
    hint: 'One email a month. No ads, and we never share your address.',
  },
} as const;

/**
 * Форма подписки в подвале.
 *
 * Отправляет только email и только на /api/newsletter — секреты Supabase и
 * Telegram остаются на сервере. Состояния (загрузка, ошибка, успех) объявляются
 * через aria-live, поэтому скринридер не теряет ответ после нажатия кнопки.
 */
export default function FooterNewsletter({ lang = 'ru' }: { lang?: 'ru' | 'en' }) {
  const copy = COPY[lang === 'en' ? 'en' : 'ru'];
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
      const response = await fetch('/api/newsletter/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: value }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || copy.serviceDown);

      setSubmittedEmail(value);
      setStatus('success');
      setEmail('');
    } catch (error) {
      setStatus('error');
      // Ошибка от сервера приходит по-русски: на английской странице честнее
      // показать свой нейтральный текст, чем русское сообщение API.
      setMessage(lang === 'en' ? copy.failed : error instanceof Error && error.message ? error.message : copy.failed);
    }
  }

  if (status === 'success') {
    return (
      <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-3.5 py-3" role="status" aria-live="polite">
        <p className="flex items-center gap-2 text-[12px] font-medium text-agentos-ink">
          <Check size={13} strokeWidth={2} className="text-agentos-upText" aria-hidden="true" />
          {copy.successTitle}
        </p>
        <p className="mt-1.5 text-[12px] leading-[1.5] text-agentos-subtle">
          {copy.successText(submittedEmail)}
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
          {copy.changeEmail}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor={inputId} className="sr-only">
        {copy.label}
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
        className="h-10 w-full rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle transition-colors focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-ink disabled:opacity-60"
      />

      <button
        type="submit"
        disabled={status === 'loading'}
        className="mt-2 inline-flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-[13px] font-medium text-agentos-bg transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg active:translate-y-px disabled:cursor-wait disabled:opacity-60"
      >
        {status === 'loading' ? (
          <ThinkingOrb state="working" size={20} label="Загрузка" />
        ) : (
          <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
        )}
        {status === 'loading' ? copy.sending : copy.submit}
      </button>

      {message ? (
        <p id={statusId} role="alert" className="mt-2 text-[11px] leading-[1.45] text-agentos-down">
          {message}
        </p>
      ) : null}

      <p id={hintId} className="mt-2 text-[11px] leading-[1.45] text-agentos-subtle">{copy.hint}</p>
    </form>
  );
}
