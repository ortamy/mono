/**
 * Форма заявки на бесплатный UX-аудит (/audit).
 *
 * Роут тот же, что у лендинга главной (/api/lead): отдельный API не нужен.
 * Отличие — поле source: 'audit'. По нему роут понимает, что это заявка на
 * разбор, а не на расчёт экономии магазина, и не подставляет в уведомление
 * «потенциальную экономию» маркетплейса.
 */
'use client';

import { useState } from 'react';
import { TURNOVER_BANDS } from '@/lib/turnover';
import { GOALS, trackGoal } from '@/lib/metrika';
import { auditFormSchema, type AuditFormValues } from '@/lib/validation';

/** Telegram-хэндл для запасного канала: заявка не должна потеряться, если API упал. */
const HANDLE = 'mono_supporty';

type Status = 'idle' | 'sending' | 'sent' | 'error';

export default function AuditForm() {
  const [form, setForm] = useState<AuditFormValues>({
    name: '',
    phone: '',
    telegram: '',
    product: '',
    turnover: '',
    consent: 'false',
  });
  const [status, setStatus] = useState<Status>('idle');
  const [errorText, setErrorText] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const fallbackUrl = `https://t.me/${HANDLE}?text=${encodeURIComponent(
    ['Заявка на бесплатный UX-аудит', `Имя: ${form.name || '—'}`, `Ссылка: ${form.product || '—'}`].join('\n'),
  )}`;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('sending');
    setErrorText('');
    setFieldErrors({});

    const parsed = auditFormSchema.safeParse(form);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      parsed.error.issues.forEach((err) => {
        const path = err.path;
        const field = path.length > 0 ? (path[0] as string) : 'form';
        nextErrors[field] = err.message;
      });
      setFieldErrors(nextErrors);
      setStatus('error');
      setErrorText('Пожалуйста, исправьте ошибки в форме.');
      return;
    }

    try {
      const response = await fetch('/api/lead/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name, phone: form.phone, telegram: form.telegram, turnover: form.turnover, product: form.product, source: 'audit' }),
      });

      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) {
        setStatus('error');
        setErrorText(result?.error ?? 'Ошибка. Попробуйте ещё раз или напишите в Telegram.');
        return;
      }
      setStatus('sent');
      trackGoal(GOALS.leadSubmit, { source: 'audit' });
    } catch {
      setStatus('error');
      setErrorText('Ошибка. Попробуйте ещё раз или напишите в Telegram.');
    }
  }

  if (status === 'sent') {
    return (
      <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8" role="status">
        <h2 className="text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">Заявка у меня.</h2>
        <p className="mt-2 text-[14px] leading-[1.6] text-agentos-muted">
          Разбор пришлю в течение дня: 3 точки роста, один быстрый ход и план правок по приоритету.
        </p>
      </div>
    );
  }

  return (
    // noValidate: браузерная проверка required мешает нашей. Она срабатывает
    // раньше обработчика submit и показывает свой текст вместо сообщений Zod,
    // из-за чего пользователь не видит, что именно не так и где. Вся валидация
    // идёт через auditFormSchema — с едиными текстами и подсветкой полей.
    <form onSubmit={handleSubmit} noValidate className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8">
      <h2 className="text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">Заявка на бесплатный аудит</h2>
      <p className="mt-2 max-w-[520px] text-[14px] leading-[1.6] text-agentos-muted">
        Пришлите ссылку на продукт — разберу воронку, найду, где теряются деньги, и покажу, что исправить первым.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="af-name" className="mb-1.5 block text-[13px] font-medium text-agentos-ink">Имя</label>
          <input
            id="af-name" aria-invalid={fieldErrors.name ? 'true' : undefined} name="name" type="text" required value={form.name}
            onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))}
            placeholder="Как к вам обращаться"
            className={`h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none ${fieldErrors.name ? 'border-agentos-down' : 'border-agentos-line'}`}
          />
          {fieldErrors.name && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.name}</p>}
        </div>

        <div>
          <label htmlFor="af-phone" className="mb-1.5 block text-[13px] font-medium text-agentos-ink">Телефон</label>
          <input
            id="af-phone" aria-invalid={fieldErrors.phone ? 'true' : undefined} name="phone" type="tel" required value={form.phone}
            onChange={(e) => setForm(prev => ({ ...prev, phone: e.target.value }))}
            placeholder="+7…"
            className={`h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none ${fieldErrors.phone ? 'border-agentos-down' : 'border-agentos-line'}`}
          />
          {fieldErrors.phone && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.phone}</p>}
        </div>

        <div>
          <label htmlFor="af-telegram" className="mb-1.5 block text-[13px] font-medium text-agentos-ink">Telegram</label>
          <input
            id="af-telegram" aria-invalid={fieldErrors.telegram ? 'true' : undefined} name="telegram" type="text" value={form.telegram}
            onChange={(e) => setForm(prev => ({ ...prev, telegram: e.target.value }))}
            placeholder="@username"
            className={`h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none ${fieldErrors.telegram ? 'border-agentos-down' : 'border-agentos-line'}`}
          />
          {fieldErrors.telegram && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.telegram}</p>}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="af-product" className="mb-1.5 block text-[13px] font-medium text-agentos-ink">Ссылка на продукт</label>
          <input
            id="af-product" aria-invalid={fieldErrors.product ? 'true' : undefined} name="product" type="text" value={form.product}
            onChange={(e) => setForm(prev => ({ ...prev, product: e.target.value }))}
            placeholder="Сайт, приложение, лендинг или карточка товара"
            className={`h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none ${fieldErrors.product ? 'border-agentos-down' : 'border-agentos-line'}`}
          />
          {fieldErrors.product && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.product}</p>}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="af-turnover" className="mb-1.5 block text-[13px] font-medium text-agentos-ink">Оборот в месяц</label>
          <select
            id="af-turnover" aria-invalid={fieldErrors.turnover ? 'true' : undefined} name="turnover" required value={form.turnover}
            onChange={(e) => setForm(prev => ({ ...prev, turnover: e.target.value }))}
            className={`h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none ${fieldErrors.turnover ? 'border-agentos-down' : 'border-agentos-line'}`}
          >
            <option value="">Выберите диапазон</option>
            {TURNOVER_BANDS.map((band) => <option key={band.value} value={band.value}>{band.label}</option>)}
          </select>
          {fieldErrors.turnover && <p className="mt-1 text-[12px] text-agentos-down">{fieldErrors.turnover}</p>}
          <p className="mt-1.5 text-[12px] leading-[1.5] text-agentos-faint">
            Нужен, чтобы понимать масштаб: разбор делаю одинаково, но приоритеты правок зависят от объёма.
          </p>
        </div>
      </div>

      <div className="mt-5 flex items-start gap-2.5">
        <input
          id="af-consent" type="checkbox" required checked={form.consent === 'true'}
          onChange={(e) => setForm(prev => ({ ...prev, consent: e.target.checked ? 'true' : 'false' }))}
          aria-invalid={fieldErrors.consent ? 'true' : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 rounded-control border border-agentos-line accent-agentos-ink"
        />
        <label htmlFor="af-consent" className="text-[12px] leading-[1.5] text-agentos-muted">
          Согласен на обработку персональных данных и получение разбора
        </label>
        {fieldErrors.consent && <p className="basis-full text-[12px] text-agentos-down" role="alert">{fieldErrors.consent}</p>}
      </div>

      <button
        type="submit" disabled={status === 'sending'}
        className="mt-6 inline-flex h-12 w-full items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:opacity-60"
      >
        {status === 'sending' ? 'Отправляем…' : 'Получить аудит'}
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
