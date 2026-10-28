/**
 * Форма заявки на голосового AI-администратора (/voice).
 *
 * Отправляет туда же, куда лендинг и /audit, — POST /api/lead с source: 'voice'.
 * Отдельный роут не нужен: по source сервер выбирает заголовок уведомления и не
 * считает «экономию маркетплейса», которая к компании отношения не имеет.
 *
 * В product упаковываются поля, которых нет в схеме лида: название компании и
 * выбранный тариф. Так в Telegram сразу видно, с чем человек пришёл.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { GOALS, trackGoal } from '@/lib/metrika';
import { voiceFormSchema, type VoiceFormValues } from '@/lib/validation';

const HANDLE = 'mono_supporty';

const PLANS = [
  { value: 'pilot', label: 'Голосовой пилот — 150 GEL/мес' },
  { value: 'all', label: 'Всё включено — 300 GEL/мес' },
  { value: 'discuss', label: 'Пока не решил — нужен совет' },
] as const;

type Status = 'idle' | 'sending' | 'sent' | 'error';

const initialValues: VoiceFormValues = {
  name: '',
  phone: '',
  clinic: '',
  plan: 'pilot',
  consent: 'false',
};

export default function VoiceForm() {
  const [form, setForm] = useState<VoiceFormValues>(initialValues);
  const [status, setStatus] = useState<Status>('idle');
  const [errorText, setErrorText] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const planLabel = PLANS.find((plan) => plan.value === form.plan)?.label ?? String(form.plan);

  const fallbackUrl = `https://t.me/${HANDLE}?text=${encodeURIComponent(
    [
      'Заявка: голосовой AI-администратор',
      `Имя: ${form.name || '—'}`,
      `Телефон: ${form.phone || '—'}`,
      `Компания: ${form.clinic || '—'}`,
      `Тариф: ${planLabel}`,
    ].join('\n'),
  )}`;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('sending');
    setErrorText('');
    setFieldErrors({});

    const parsed = voiceFormSchema.safeParse(form);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const field = issue.path.length > 0 ? (issue.path[0] as string) : 'form';
        if (!nextErrors[field]) nextErrors[field] = issue.message;
      });
      setFieldErrors(nextErrors);
      setStatus('idle');
      return;
    }

    const selectedPlan = PLANS.find((plan) => plan.value === parsed.data.plan)?.label ?? parsed.data.plan;
    const details = [`Тариф: ${selectedPlan}`, parsed.data.clinic ? `Компания: ${parsed.data.clinic}` : '']
      .filter(Boolean)
      .join(' · ');

    try {
      // Слэш в конце обязателен: next.config.mjs держит trailingSlash.
      const response = await fetch('/api/lead/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: parsed.data.name,
          phone: parsed.data.phone,
          email: '',
          telegram: '',
          // turnover обязателен в схеме /api/lead. Для голосовой заявки это не
          // оборот магазина, а маркер воронки: в уведомлении он не печатается.
          turnover: 'voice',
          marketplaces: [],
          product: details,
          source: 'voice',
        }),
      });

      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) {
        setStatus('error');
        setErrorText(result?.error ?? 'Ошибка. Попробуйте ещё раз или напишите в Telegram.');
        return;
      }

      setStatus('sent');
      trackGoal(GOALS.leadSubmit, { source: 'voice' });
    } catch {
      setStatus('error');
      setErrorText('Ошибка. Попробуйте ещё раз или напишите в Telegram.');
    }
  }

  if (status === 'sent') {
    return (
      <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8" role="status">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ Заявка принята</p>
        <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">Отвечу в течение дня.</h3>
        <p className="mt-2 text-[14px] leading-[1.6] text-agentos-muted">
          Пришлю пример звонка под ваш прайс, назову срок запуска и стоимость пилота. Если срочно — напишите в{' '}
          <a
            href={`https://t.me/${HANDLE}`}
            target="_blank"
            rel="noreferrer"
            className="text-agentos-ink underline underline-offset-2"
          >
            Telegram
          </a>
          .
        </p>
      </div>
    );
  }

  const fieldClass = (field: keyof VoiceFormValues) =>
    `h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink ${
      fieldErrors[field] ? 'border-agentos-down' : 'border-agentos-line'
    }`;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8"
    >
      <h3 className="text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">Заявка на внедрение</h3>
      <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">
        Пилот запускаем вручную: сначала тестовые звонки, потом подключение номера.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="vf-name" className="mb-1.5 block text-[12px] font-medium text-agentos-ink">
            Имя
          </label>
          <input
            id="vf-name"
            name="name"
            type="text"
            autoComplete="name"
            required
            value={form.name}
            aria-invalid={fieldErrors.name ? 'true' : undefined}
            onChange={(event) => setForm((previous) => ({ ...previous, name: event.target.value }))}
            placeholder="Как к вам обращаться"
            className={fieldClass('name')}
          />
          {fieldErrors.name && (
            <p className="mt-1 text-[12px] text-agentos-down" role="alert">
              {fieldErrors.name}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="vf-phone" className="mb-1.5 block text-[12px] font-medium text-agentos-ink">
            Телефон
          </label>
          <input
            id="vf-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            required
            value={form.phone}
            aria-invalid={fieldErrors.phone ? 'true' : undefined}
            onChange={(event) => setForm((previous) => ({ ...previous, phone: event.target.value }))}
            placeholder="+995 …"
            className={fieldClass('phone')}
          />
          {fieldErrors.phone && (
            <p className="mt-1 text-[12px] text-agentos-down" role="alert">
              {fieldErrors.phone}
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="vf-clinic" className="mb-1.5 block text-[12px] font-medium text-agentos-ink">
            Компания или сайт <span className="font-normal text-agentos-muted">— необязательно</span>
          </label>
          <input
            id="vf-clinic"
            name="clinic"
            type="text"
            autoComplete="organization"
            value={form.clinic}
            aria-invalid={fieldErrors.clinic ? 'true' : undefined}
            onChange={(event) => setForm((previous) => ({ ...previous, clinic: event.target.value }))}
            placeholder="Название, город или ссылка"
            className={fieldClass('clinic')}
          />
          {fieldErrors.clinic && (
            <p className="mt-1 text-[12px] text-agentos-down" role="alert">
              {fieldErrors.clinic}
            </p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="vf-plan" className="mb-1.5 block text-[12px] font-medium text-agentos-ink">
            Тариф
          </label>
          <select
            id="vf-plan"
            name="plan"
            value={form.plan}
            aria-invalid={fieldErrors.plan ? 'true' : undefined}
            onChange={(event) => setForm((previous) => ({ ...previous, plan: event.target.value as VoiceFormValues['plan'] }))}
            className={fieldClass('plan')}
          >
            {PLANS.map((plan) => (
              <option key={plan.value} value={plan.value}>
                {plan.label}
              </option>
            ))}
          </select>
          {fieldErrors.plan && (
            <p className="mt-1 text-[12px] text-agentos-down" role="alert">
              {fieldErrors.plan}
            </p>
          )}
        </div>
      </div>

      <div className="mt-5 flex items-start gap-2.5">
        <input
          id="vf-consent"
          type="checkbox"
          required
          checked={form.consent === 'true'}
          onChange={(event) => setForm((previous) => ({ ...previous, consent: event.target.checked ? 'true' : 'false' }))}
          aria-invalid={fieldErrors.consent ? 'true' : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 rounded-control border border-agentos-line accent-agentos-ink"
        />
        <label htmlFor="vf-consent" className="text-[12px] leading-[1.5] text-agentos-muted">
          Согласен на обработку персональных данных по{' '}
          <Link href="/privacy" className="text-agentos-ink underline underline-offset-2">
            политике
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
        className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:opacity-60"
      >
        {status === 'sending' ? 'Отправляем…' : 'Обсудить внедрение'}
      </button>

      {status === 'error' && (
        <p className="mt-3 text-[12px] leading-[1.5] text-agentos-muted" role="alert">
          {errorText}{' '}
          <a
            href={fallbackUrl}
            target="_blank"
            rel="noreferrer"
            className="text-agentos-ink underline underline-offset-2"
          >
            Написать в Telegram
          </a>
        </p>
      )}
    </form>
  );
}
