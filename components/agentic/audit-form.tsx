'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, Check } from 'lucide-react';

import { GOALS, trackGoal } from '@/lib/metrika';
import { TELEGRAM } from '@/lib/header-nav';
import { cn } from '@/lib/utils';
import type { AgenticCopy, AgenticLang } from './copy';

type Status = 'idle' | 'sending' | 'sent' | 'error';

type FieldErrors = Partial<Record<'name' | 'contact' | 'consent', string>>;

/**
 * Audit request form for /ai-agents/clinics-hotels.
 *
 * The visitor gives one contact (email or Telegram) and an optional description
 * of the leak. The route stores the request under source="agentic", so the
 * dashboard can separate it from the UX-audit and agents funnels.
 */
export default function AuditForm({
  copy,
  lang,
}: {
  copy: AgenticCopy['audit']['form'];
  lang: AgenticLang;
}) {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [leak, setLeak] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<Status>('idle');
  const [errorText, setErrorText] = useState('');

  const fallbackText =
    lang === 'en'
      ? ['Agentic AI audit request', `Name: ${name || '—'}`, `Contact: ${contact || '—'}`, `Leak: ${leak || '—'}`]
      : ['Заявка на AI-аудит', `Имя: ${name || '—'}`, `Контакт: ${contact || '—'}`, `Утечка: ${leak || '—'}`];
  const fallbackUrl = `${TELEGRAM}?text=${encodeURIComponent(fallbackText.join('\n'))}`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: FieldErrors = {};
    if (name.trim().length < 2) nextErrors.name = copy.nameError;
    if (contact.trim().length < 3 || !contact.includes('@')) nextErrors.contact = copy.contactError;
    if (!consent) nextErrors.consent = copy.consentError;

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setStatus('idle');
      setErrorText('');
      return;
    }

    setStatus('sending');
    setErrorText('');

    const trimmedContact = contact.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedContact);

    try {
      const response = await fetch('/api/lead/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: '',
          email: isEmail ? trimmedContact : '',
          telegram: isEmail ? '' : trimmedContact,
          turnover: '',
          product: leak.trim(),
          source: 'agentic',
          consent: consent ? 'true' : 'false',
        }),
      });

      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) {
        setStatus('error');
        setErrorText(result?.error ?? copy.error);
        return;
      }

      setStatus('sent');
      trackGoal(GOALS.leadSubmit, { source: 'agentic' });
    } catch {
      setStatus('error');
      setErrorText(copy.error);
    }
  }

  if (status === 'sent') {
    return (
      <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8" role="status">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-agentos-upLine bg-agentos-upSoft text-agentos-upText">
          <Check size={17} strokeWidth={2} aria-hidden="true" />
        </span>
        <h3 className="mt-4 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">
          {copy.successTitle}
        </h3>
        <p className="mt-2 max-w-[460px] text-[14px] leading-[1.6] text-agentos-muted">{copy.successBody}</p>
        <a
          href={TELEGRAM}
          target="_blank"
          rel="noreferrer"
          data-cta="form-success-telegram"
          className="mt-5 inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line px-4 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          {copy.fallback}
          <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8"
    >
      <h3 className="text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">{copy.title}</h3>
      <p className="mt-2 max-w-[460px] text-[13.5px] leading-[1.6] text-agentos-muted">{copy.lead}</p>

      <div className="mt-6 space-y-4">
        <div>
          <label htmlFor="agentic-audit-name" className="mb-1.5 block text-[13px] font-medium text-agentos-ink">
            {copy.nameLabel}
          </label>
          <input
            id="agentic-audit-name"
            name="name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={copy.namePlaceholder}
            aria-invalid={errors.name ? 'true' : undefined}
            aria-describedby={errors.name ? 'agentic-audit-name-error' : undefined}
            className={cn(
              'h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none',
              errors.name ? 'border-agentos-down' : 'border-agentos-line',
            )}
          />
          {errors.name ? (
            <p id="agentic-audit-name-error" className="mt-1 text-[12px] text-agentos-down" role="alert">
              {errors.name}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="agentic-audit-contact" className="mb-1.5 block text-[13px] font-medium text-agentos-ink">
            {copy.contactLabel}
          </label>
          <input
            id="agentic-audit-contact"
            name="contact"
            type="text"
            autoComplete="email"
            value={contact}
            onChange={(event) => setContact(event.target.value)}
            placeholder={copy.contactPlaceholder}
            aria-invalid={errors.contact ? 'true' : undefined}
            aria-describedby={errors.contact ? 'agentic-audit-contact-error' : undefined}
            className={cn(
              'h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none',
              errors.contact ? 'border-agentos-down' : 'border-agentos-line',
            )}
          />
          {errors.contact ? (
            <p id="agentic-audit-contact-error" className="mt-1 text-[12px] text-agentos-down" role="alert">
              {errors.contact}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="agentic-audit-leak" className="mb-1.5 block text-[13px] font-medium text-agentos-ink">
            {copy.leakLabel}
          </label>
          <textarea
            id="agentic-audit-leak"
            name="leak"
            rows={3}
            value={leak}
            onChange={(event) => setLeak(event.target.value)}
            placeholder={copy.leakPlaceholder}
            className="w-full resize-y rounded-control border border-agentos-line bg-agentos-card px-3 py-2.5 text-[14px] leading-[1.55] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5 flex items-start gap-2.5">
        <input
          id="agentic-audit-consent"
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          aria-invalid={errors.consent ? 'true' : undefined}
          aria-describedby={errors.consent ? 'agentic-audit-consent-error' : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 rounded-control border border-agentos-line accent-agentos-ink"
        />
        <div>
          <label htmlFor="agentic-audit-consent" className="text-[12px] leading-[1.5] text-agentos-muted">
            {copy.consentLabel}
          </label>{' '}
          <a
            href={copy.privacyHref}
            className="text-[12px] text-agentos-ink underline decoration-agentos-line underline-offset-2 hover:decoration-agentos-ink"
          >
            {copy.privacyLabel}
          </a>
          {errors.consent ? (
            <p id="agentic-audit-consent-error" className="mt-1 text-[12px] text-agentos-down" role="alert">
              {errors.consent}
            </p>
          ) : null}
        </div>
      </div>

      <button
        type="submit"
        disabled={status === 'sending'}
        className="mt-6 inline-flex h-12 w-full items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-60"
      >
        {status === 'sending' ? copy.sending : copy.submit}
      </button>

      {status === 'error' ? (
        <p className="mt-3 text-[12px] leading-[1.55] text-agentos-muted" role="alert">
          {errorText}{' '}
          <a
            href={fallbackUrl}
            target="_blank"
            rel="noreferrer"
            className="text-agentos-ink underline decoration-agentos-line underline-offset-2 hover:decoration-agentos-ink"
          >
            {copy.fallback}
          </a>
        </p>
      ) : null}
    </form>
  );
}
