/**
 * Английская форма заявки (/en/contact, /en/web, /en/concierge).
 *
 * Отправляет на POST /api/design-lead/ — тот же роут, что русские формы
 * главной и портфолио. Поле source различает страницы: 'en_landing' —
 * английские контакты, 'en_web' — /en/web, 'en_concierge' — консьерж.
 *
 * Визуал повторяет components/shop/contact-form.tsx (токены agentos-*):
 * форма выглядит родной на любой странице и в обеих темах. Серверные ошибки
 * намеренно не показываются как есть — роут отвечает по-русски, а страница
 * английская, поэтому пользователь видит английский текст и ссылку в Telegram.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { currentLeadSegment } from '@/lib/leads/client-segment';
import { enContactFormSchema, type EnContactFormValues } from '@/lib/validation-en';
import { cn } from '@/lib/utils';

/** Источник заявки: /api/design-lead/ принимает ровно эти значения. */
export type EnLeadSource = 'en_landing' | 'en_concierge' | 'en_web';

/** Резервный канал: если форма не прошла, заявка не должна потеряться. */
const TELEGRAM_FALLBACK = 'https://t.me/mono_supporty';

/** Бюджет в долларах: западный клиент не переводит рубли в голове. */
const BUDGETS = ['Under $1,000', '$1,000–3,000', '$3,000–8,000', '$8,000+', 'Not sure'];

type Status = 'idle' | 'sending' | 'sent' | 'error';

export default function EnContactForm({
  source,
  className,
}: {
  source: EnLeadSource;
  className?: string;
}) {
  const [form, setForm] = useState<EnContactFormValues>({
    name: '',
    contact: '',
    task: '',
    budget: '',
    consent: 'false',
  });
  const [status, setStatus] = useState<Status>('idle');
  const [errorText, setErrorText] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('sending');
    setErrorText('');
    setFieldErrors({});

    const parsed = enContactFormSchema.safeParse(form);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const field = issue.path.length > 0 ? String(issue.path[0]) : 'form';
        nextErrors[field] = issue.message;
      });
      setFieldErrors(nextErrors);
      setStatus('error');
      setErrorText('Please fix the highlighted fields.');
      return;
    }

    try {
      // Segment comes from the hub CTA: /en/contact?segment=mid|enterprise.
      // Missing/invalid value becomes `unknown`; the server falls back to Referer.
      const segment = currentLeadSegment();
      // Слэш в конце обязателен: next.config.mjs держит trailingSlash.
      const response = await fetch('/api/design-lead/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: parsed.data.name,
          contact: parsed.data.contact,
          task: parsed.data.task,
          budget: parsed.data.budget ?? '',
          source,
          segment,
        }),
      });

      if (!response.ok) {
        setStatus('error');
        setErrorText(
          response.status === 429
            ? 'Too many requests. Please try again a little later.'
            : 'Something went wrong. Please try again.',
        );
        return;
      }

      const result = (await response.json().catch(() => null)) as { ok?: boolean } | null;
      if (!result?.ok) {
        setStatus('error');
        setErrorText('Something went wrong. Please try again.');
        return;
      }

      setStatus('sent');
    } catch {
      setStatus('error');
      setErrorText('Something went wrong. Please try again.');
    }
  }

  if (status === 'sent') {
    return (
      <div
        className={cn('rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8', className)}
        role="status"
      >
        <h3 className="text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">
          {"Thanks! I'll reply within one business day."}
        </h3>
        <p className="mt-2 text-[14px] leading-[1.6] text-agentos-muted">
          I&apos;ll write to the contact you left and we&apos;ll go through the task, timeline and budget.
        </p>
      </div>
    );
  }

  const fieldClass = (field: string) =>
    `mt-1.5 w-full rounded-control border bg-agentos-bg px-3 py-2.5 text-[14px] text-agentos-ink outline-none transition-colors focus:border-agentos-ink ${fieldErrors[field] ? 'border-agentos-down' : 'border-agentos-line'}`;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={status === 'sending'}
      className={cn('rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8', className)}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="en-cf-name" className="block text-[12px] font-medium text-agentos-ink">
            Name
          </label>
          <input
            id="en-cf-name"
            name="name"
            type="text"
            required
            autoComplete="name"
            value={form.name}
            aria-invalid={fieldErrors.name ? 'true' : undefined}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="How should I address you?"
            className={fieldClass('name')}
          />
          {fieldErrors.name && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.name}</p>}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="en-cf-contact" className="block text-[12px] font-medium text-agentos-ink">
            Email, Telegram or phone
          </label>
          <input
            id="en-cf-contact"
            name="contact"
            type="text"
            required
            value={form.contact}
            aria-invalid={fieldErrors.contact ? 'true' : undefined}
            onChange={(e) => setForm((prev) => ({ ...prev, contact: e.target.value }))}
            placeholder="you@email.com / @username / +1…"
            className={fieldClass('contact')}
          />
          {fieldErrors.contact && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.contact}</p>}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="en-cf-budget" className="block text-[12px] font-medium text-agentos-ink">
            Budget <span className="font-normal text-agentos-muted">(optional)</span>
          </label>
          <select
            id="en-cf-budget"
            name="budget"
            value={form.budget}
            onChange={(e) => setForm((prev) => ({ ...prev, budget: e.target.value }))}
            className={fieldClass('budget')}
          >
            <option value="">Select a range</option>
            {BUDGETS.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="en-cf-task" className="block text-[12px] font-medium text-agentos-ink">
            Task
          </label>
          <textarea
            id="en-cf-task"
            name="task"
            required
            value={form.task}
            aria-invalid={fieldErrors.task ? 'true' : undefined}
            onChange={(e) => setForm((prev) => ({ ...prev, task: e.target.value }))}
            placeholder="Product, website, redesign, AI automation…"
            className={`${fieldClass('task')} min-h-[110px] leading-[1.5]`}
          />
          {fieldErrors.task && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.task}</p>}
        </div>
      </div>

      <div className="mt-5 flex items-start gap-2.5">
        <input
          id="en-cf-consent"
          type="checkbox"
          required
          checked={form.consent === 'true'}
          onChange={(e) => setForm((prev) => ({ ...prev, consent: e.target.checked ? 'true' : 'false' }))}
          aria-invalid={fieldErrors.consent ? 'true' : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 rounded-control border border-agentos-line accent-agentos-ink"
        />
        <label htmlFor="en-cf-consent" className="text-[12px] leading-[1.5] text-agentos-muted">
          I agree to the processing of my personal data in line with the{' '}
          <Link href="/en/privacy/" className="text-agentos-ink underline underline-offset-2">
            Privacy Policy
          </Link>
        </label>
      </div>
      {fieldErrors.consent && (
        <p className="mt-1 text-[12px] text-agentos-down" role="alert">
          {fieldErrors.consent}
        </p>
      )}

      <button
        type="submit"
        disabled={status === 'sending'}
        className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:opacity-60"
      >
        {status === 'sending' ? 'Sending…' : 'Send request'}
      </button>

      {status === 'error' && (
        <p className="mt-3 text-[12px] leading-[1.5] text-agentos-muted" role="alert">
          {errorText}{' '}
          <a
            href={TELEGRAM_FALLBACK}
            target="_blank"
            rel="noreferrer"
            className="text-agentos-ink underline underline-offset-2"
          >
            Message on Telegram
          </a>
        </p>
      )}
    </form>
  );
}
