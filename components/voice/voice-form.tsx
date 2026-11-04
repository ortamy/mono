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
import { voiceFormSchemaEn } from '@/lib/validation-en';

const HANDLE = 'mono_supporty';

type Lang = 'ru' | 'en';

type Status = 'idle' | 'sending' | 'sent' | 'error';

interface FormCopy {
  plans: ReadonlyArray<{ value: VoiceFormValues['plan']; label: string }>;
  heading: string;
  subheading: string;
  nameLabel: string;
  namePlaceholder: string;
  phoneLabel: string;
  phonePlaceholder: string;
  companyLabel: string;
  companyOptional: string;
  companyPlaceholder: string;
  planFieldLabel: string;
  consentPrefix: string;
  consentLink: string;
  submit: string;
  sending: string;
  defaultError: string;
  telegramLink: string;
  sentEyebrow: string;
  sentTitle: string;
  sentTextPrefix: string;
  messageTitle: string;
  messageName: string;
  messagePhone: string;
  messageCompany: string;
  messagePlan: string;
}

/**
 * Тексты формы на двух языках. Тарифы — те же B2B-варианты, что и на странице:
 * пилот 14 дней, внедрение под ключ, подписка на поддержку и минуты.
 */
const COPY: Record<Lang, FormCopy> = {
  ru: {
    plans: [
      { value: 'pilot', label: 'Пилот 14 дней — 150 GEL / $50' },
      { value: 'turnkey', label: 'Внедрение под ключ — от $1500' },
      { value: 'subscription', label: 'Подписка — от $200/мес' },
      { value: 'discuss', label: 'Пока не решил — нужен совет' },
    ],
    heading: 'Заявка на пилот или внедрение',
    subheading: 'Пилот запускаем вручную: сначала тестовые звонки, потом подключение номера.',
    nameLabel: 'Имя',
    namePlaceholder: 'Как к вам обращаться',
    phoneLabel: 'Телефон',
    phonePlaceholder: '+995 …',
    companyLabel: 'Компания или сайт',
    companyOptional: '— необязательно',
    companyPlaceholder: 'Название, город или ссылка',
    planFieldLabel: 'Тариф',
    consentPrefix: 'Согласен на обработку персональных данных по',
    consentLink: 'политике',
    submit: 'Обсудить внедрение',
    sending: 'Отправляем…',
    defaultError: 'Ошибка. Попробуйте ещё раз или напишите в Telegram.',
    telegramLink: 'Написать в Telegram',
    sentEyebrow: '/ Заявка принята',
    sentTitle: 'Отвечу в течение дня.',
    sentTextPrefix: 'Пришлю пример звонка под ваш прайс и смету: пилот на 14 дней или внедрение под ключ. Если срочно — напишите в',
    messageTitle: 'Заявка: голосовой AI-администратор',
    messageName: 'Имя',
    messagePhone: 'Телефон',
    messageCompany: 'Компания',
    messagePlan: 'Тариф',
  },
  en: {
    plans: [
      { value: 'pilot', label: '14-day pilot — 150 GEL / $50' },
      { value: 'turnkey', label: 'Turnkey setup — from $1,500' },
      { value: 'subscription', label: 'Support plan — from $200/mo' },
      { value: 'discuss', label: 'Not sure yet — need advice' },
    ],
    heading: 'Pilot or turnkey setup',
    subheading: 'We launch the pilot by hand: test calls first, then the live phone line.',
    nameLabel: 'Name',
    namePlaceholder: 'How should I address you?',
    phoneLabel: 'Phone',
    phonePlaceholder: '+995 …',
    companyLabel: 'Company or website',
    companyOptional: '— optional',
    companyPlaceholder: 'Name, city or link',
    planFieldLabel: 'Plan',
    consentPrefix: 'I agree to the processing of personal data under the',
    consentLink: 'privacy policy',
    submit: 'Discuss setup',
    sending: 'Sending…',
    defaultError: 'Something went wrong. Try again or message me on Telegram.',
    telegramLink: 'Telegram',
    sentEyebrow: '/ Request received',
    sentTitle: 'I will reply within a day.',
    sentTextPrefix: 'I will send a sample call for your price list and a quote: a 14-day pilot or the turnkey setup. If it is urgent, message me on',
    messageTitle: 'Request: voice AI administrator',
    messageName: 'Name',
    messagePhone: 'Phone',
    messageCompany: 'Company',
    messagePlan: 'Plan',
  },
};

export default function VoiceForm({ lang = 'ru' }: { lang?: Lang }) {
  const copy = COPY[lang];
  const [form, setForm] = useState<VoiceFormValues>({
    name: '',
    phone: '',
    clinic: '',
    plan: 'pilot',
    consent: 'false',
  });
  const [status, setStatus] = useState<Status>('idle');
  const [errorText, setErrorText] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const planLabel = copy.plans.find((plan) => plan.value === form.plan)?.label ?? String(form.plan);

  const fallbackUrl = `https://t.me/${HANDLE}?text=${encodeURIComponent(
    [
      copy.messageTitle,
      `${copy.messageName}: ${form.name || '—'}`,
      `${copy.messagePhone}: ${form.phone || '—'}`,
      `${copy.messageCompany}: ${form.clinic || '—'}`,
      `${copy.messagePlan}: ${planLabel}`,
    ].join('\n'),
  )}`;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('sending');
    setErrorText('');
    setFieldErrors({});

    const schema = lang === 'en' ? voiceFormSchemaEn : voiceFormSchema;
    const parsed = schema.safeParse(form);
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

    const selectedPlan = copy.plans.find((plan) => plan.value === parsed.data.plan)?.label ?? parsed.data.plan;
    const details = [
      `${copy.messagePlan}: ${selectedPlan}`,
      parsed.data.clinic ? `${copy.messageCompany}: ${parsed.data.clinic}` : '',
    ]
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
        // Роут отвечает по-русски: английской странице русская ошибка не годится,
        // поэтому там показываем свой текст и ссылку в Telegram.
        setErrorText(lang === 'ru' ? result?.error ?? copy.defaultError : copy.defaultError);
        return;
      }

      setStatus('sent');
      trackGoal(GOALS.leadSubmit, { source: 'voice' });
    } catch {
      setStatus('error');
      setErrorText(copy.defaultError);
    }
  }

  if (status === 'sent') {
    return (
      <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8" role="status">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{copy.sentEyebrow}</p>
        <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">{copy.sentTitle}</h3>
        <p className="mt-2 text-[14px] leading-[1.6] text-agentos-muted">
          {copy.sentTextPrefix}{' '}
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
    `h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink ${
      fieldErrors[field] ? 'border-agentos-down' : 'border-agentos-line'
    }`;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8"
    >
      <h3 className="text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">{copy.heading}</h3>
      <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{copy.subheading}</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="vf-name" className="mb-1.5 block text-[12px] font-medium text-agentos-ink">
            {copy.nameLabel}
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
            placeholder={copy.namePlaceholder}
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
            {copy.phoneLabel}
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
            placeholder={copy.phonePlaceholder}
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
            {copy.companyLabel}{' '}
            <span className="font-normal text-agentos-muted">{copy.companyOptional}</span>
          </label>
          <input
            id="vf-clinic"
            name="clinic"
            type="text"
            autoComplete="organization"
            value={form.clinic}
            aria-invalid={fieldErrors.clinic ? 'true' : undefined}
            onChange={(event) => setForm((previous) => ({ ...previous, clinic: event.target.value }))}
            placeholder={copy.companyPlaceholder}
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
            {copy.planFieldLabel}
          </label>
          <select
            id="vf-plan"
            name="plan"
            value={form.plan}
            aria-invalid={fieldErrors.plan ? 'true' : undefined}
            onChange={(event) => setForm((previous) => ({ ...previous, plan: event.target.value as VoiceFormValues['plan'] }))}
            className={fieldClass('plan')}
          >
            {copy.plans.map((plan) => (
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
          {copy.consentPrefix}{' '}
          <Link
            href={lang === 'en' ? '/en/privacy' : '/privacy'}
            className="text-agentos-ink underline underline-offset-2"
          >
            {copy.consentLink}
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
        {status === 'sending' ? copy.sending : copy.submit}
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
            {copy.telegramLink}
          </a>
        </p>
      )}
    </form>
  );
}
