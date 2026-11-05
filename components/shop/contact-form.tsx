/**
 * Форма заявки главной страницы.
 *
 * Отправляет на POST /api/design-lead — тот же роут, что и портфолио: у главной
 * и портфолио одинаковый набор полей (имя, контакт, бюджет, задача). Старая
 * форма лендинга (components/shop/lead-form.tsx) собирала оборот и
 * маркетплейсы под «свой магазин вместо WB» — противоречило позиционированию
 * «продуктовый дизайн + ИИ» и удалена.
 *
 * При ошибке лид не теряется: показываем ссылку на Telegram.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { currentLeadSegment } from '@/lib/leads/client-segment';
import { contactFormSchema, type ContactFormValues } from '@/lib/validation';
import { GOALS, trackGoal } from '@/lib/metrika';

const HANDLE = 'mono_supporty';

type Status = 'idle' | 'sending' | 'sent' | 'error';

const BUDGETS = ['до $300', '$300–$700', '$700–$1,700', '$1,700+', 'не определён'];

/**
 * `source` уходит в payload и различает страницу-источник в Telegram:
 * home — главная, contact — /contact, solutions — хаб решений /for-small-business.
 * Новое значение добавляется и в zod-схему app/api/design-lead/route.ts,
 * иначе роут молча заменит его дефолтом 'design'.
 */
export default function ContactForm({
  source = 'home',
}: {
  source?: 'home' | 'contact' | 'solutions';
}) {
  const [form, setForm] = useState<ContactFormValues>({
    name: '',
    contact: '',
    task: '',
    budget: '',
    consent: 'false',
  });
  const [status, setStatus] = useState<Status>('idle');
  const [errorText, setErrorText] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const fallbackUrl = `https://t.me/${HANDLE}?text=${encodeURIComponent(
    [
      source === 'solutions' ? 'Заявка с /for-small-business' : 'Заявка с главной',
      `Имя: ${form.name || '—'}`,
      `Контакт: ${form.contact || '—'}`,
      `Задача: ${form.task || '—'}`,
    ].join('\n'),
  )}`;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('sending');
    setErrorText('');
    setFieldErrors({});

    const parsed = contactFormSchema.safeParse(form);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const field = issue.path.length > 0 ? (issue.path[0] as string) : 'form';
        nextErrors[field] = issue.message;
      });
      setFieldErrors(nextErrors);
      setStatus('error');
      setErrorText('Пожалуйста, исправьте ошибки в форме.');
      return;
    }

    try {
      // Сегмент пришёл из CTA хаба: /contact?segment=mid|enterprise. Если его
      // нет — `unknown`, и сервер выведет сегмент из Referer (?page_path) сам.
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

      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) {
        setStatus('error');
        setErrorText(result?.error ?? 'Ошибка. Попробуйте ещё раз или напишите в Telegram.');
        return;
      }
      setStatus('sent');
      trackGoal(GOALS.leadSubmit, { source });
    } catch {
      setStatus('error');
      setErrorText('Ошибка. Попробуйте ещё раз или напишите в Telegram.');
    }
  }

  if (status === 'sent') {
    return (
      <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8" role="status">
        <h3 className="text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">Спасибо! Отвечу в течение дня.</h3>
        <p className="mt-2 text-[14px] leading-[1.6] text-agentos-muted">
          Напишу в указанный контакт и обсудим задачу, сроки и бюджет.
        </p>
      </div>
    );
  }

  const fieldClass = (field: string) =>
    `mt-1.5 w-full rounded-control border bg-agentos-bg px-3 py-2.5 text-[14px] text-agentos-ink outline-none transition-colors focus:border-agentos-ink ${fieldErrors[field] ? 'border-agentos-down' : 'border-agentos-line'}`;

  return (
    <form onSubmit={handleSubmit} noValidate className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="cf-name" className="block text-[12px] font-medium text-agentos-ink">
            Имя
          </label>
          <input
            id="cf-name" name="name" type="text" required value={form.name} aria-invalid={fieldErrors.name ? 'true' : undefined}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="Как к вам обращаться"
            className={fieldClass('name')}
          />
          {fieldErrors.name && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.name}</p>}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="cf-contact" className="block text-[12px] font-medium text-agentos-ink">
            Telegram или телефон
          </label>
          <input
            id="cf-contact" name="contact" type="text" required value={form.contact} aria-invalid={fieldErrors.contact ? 'true' : undefined}
            onChange={(e) => setForm((prev) => ({ ...prev, contact: e.target.value }))}
            placeholder="@username / +7…"
            className={fieldClass('contact')}
          />
          {fieldErrors.contact && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.contact}</p>}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="cf-budget" className="block text-[12px] font-medium text-agentos-ink">
            Бюджет
          </label>
          <select
            id="cf-budget" name="budget" value={form.budget}
            onChange={(e) => setForm((prev) => ({ ...prev, budget: e.target.value }))}
            className={fieldClass('budget')}
          >
            <option value="">Не определён</option>
            {BUDGETS.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="cf-task" className="block text-[12px] font-medium text-agentos-ink">
            Задача
          </label>
          <textarea
            id="cf-task" name="task" value={form.task} aria-invalid={fieldErrors.task ? 'true' : undefined}
            onChange={(e) => setForm((prev) => ({ ...prev, task: e.target.value }))}
            placeholder="Продукт, сайт, редизайн, ИИ-автоматизация…"
            className={`${fieldClass('task')} min-h-[110px] leading-[1.5]`}
          />
          {fieldErrors.task && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.task}</p>}
        </div>
      </div>

      <div className="mt-5 flex items-start gap-2.5">
        <input
          id="cf-consent"
          type="checkbox"
          required
          checked={form.consent === 'true'}
          onChange={(e) => setForm((prev) => ({ ...prev, consent: e.target.checked ? 'true' : 'false' }))}
          aria-invalid={fieldErrors.consent ? 'true' : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 rounded-control border border-agentos-line accent-agentos-ink"
        />
        <label htmlFor="cf-consent" className="text-[12px] leading-[1.5] text-agentos-muted">
          Согласен на обработку персональных данных согласно{' '}
          <Link href="/privacy" className="text-agentos-ink underline underline-offset-2">политике</Link>
        </label>
      </div>
      {fieldErrors.consent && <p className="mt-1 text-[12px] text-agentos-down" role="alert">{fieldErrors.consent}</p>}

      <button
        type="submit"
        disabled={status === 'sending'}
        className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:opacity-60"
      >
        {status === 'sending' ? 'Отправляем…' : 'Отправить заявку'}
      </button>

      {status === 'error' && (
        <p className="mt-3 text-[12px] leading-[1.5] text-agentos-muted" role="alert">
          {errorText}{' '}
          <a href={fallbackUrl} target="_blank" rel="noreferrer" className="text-agentos-ink underline underline-offset-2">
            Написать в Telegram
          </a>
        </p>
      )}
    </form>
  );
}
