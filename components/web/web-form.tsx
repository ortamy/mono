'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import Reveal from '@/components/reveal';
import { track } from '@/lib/track';
import { GOALS, trackGoal } from '@/lib/metrika';
import { TELEGRAM } from '@/lib/header-nav';
import { buildWebFormSchema } from '@/lib/validation';
import type { FormConfig } from '@/lib/data-types';

type Status = 'idle' | 'sending' | 'sent' | 'error';

export default function WebForm({ config, analyticsEnabled = false, whatsappHref }: { config: FormConfig; analyticsEnabled?: boolean; whatsappHref?: string }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [qualified, setQualified] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const message = useMemo(() => [`🎯 ${config.form_title}`, config.direction_note, ...config.fields.map((field) => { const value = values[field.id]; const label = field.options?.find((option) => option.value === value)?.label || value; return value ? `${field.label}: ${label}` : ''; }).filter(Boolean)].join('\n'), [config, values]);
  const telegramUrl = `https://t.me/${config.telegram_handle.replace(/^@/, '')}?text=${encodeURIComponent(message)}`;
  function update(id: string, value: string) { setValues((previous) => ({ ...previous, [id]: value })); if (id === 'turnover') setQualified(value === config.qualification.threshold); }
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    // Кнопка не disabled: заблокированный submit недоступен с клавиатуры и
    // не объясняет, чего не хватает. Проверяем согласие сами и показываем текст.
    event.preventDefault();
    setStatus('sending');
    setFieldErrors({});
    const schema = buildWebFormSchema(config.fields);
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const field = issue.path.length > 0 ? (issue.path[0] as string) : 'form';
        if (!nextErrors[field]) nextErrors[field] = issue.message;
      });
      if (!consent) nextErrors.consent = 'Нужно согласие на обработку персональных данных';
      setFieldErrors(nextErrors);
      setStatus('idle');
      return;
    }
    if (!consent) {
      setFieldErrors({ consent: 'Нужно согласие на обработку персональных данных' });
      setStatus('idle');
      return;
    }
    try {
      // Отправка идёт через /api/lead, а не напрямую в Telegram: бот-токен
      // не должен попадать в клиентский бандл. Поля страницы /web отличаются
      // от лендинга, поэтому они упаковываются в общий формат заявки.
      const response = await fetch('/api/lead/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: values.name ?? '',
          // Контакт на /web — это Telegram (@username), а не телефон. Кладём его
          // в поле telegram, а phone оставляем пустым: для source='web' сервер
          // не требует телефона, а иначе пришлось бы впихнуть @username в
          // phone, и в уведомлении он читался бы как телефон.
          phone: '',
          telegram: values.telegram ?? values.phone ?? '',
          turnover: values.turnover ?? '',
          marketplaces: [],
          product: values.goal ?? values.site ?? '',
          source: 'web',
        }),
      });
      if (!response.ok) throw new Error('lead api rejected the request');
      setStatus('sent'); track(analyticsEnabled, 'form_submit', { turnover: values.turnover || 'unknown' }); trackGoal(GOALS.leadSubmit, { source: 'web' });
    } catch { setStatus('error'); }
  }
  return <section className="web-form-section" id="contact"><Reveal><div className="section-heading"><p className="eyebrow">/ ЗАЯВКА</p><h2>Расскажите<br /><em>о проекте.</em></h2></div></Reveal><Reveal>{qualified && status === 'idle' ? <div className="qualification-response"><p>{config.qualification.message}</p><button className="button button-ghost" type="button" onClick={() => setQualified(false)}>{config.qualification.back_label}</button></div> : status === 'sent' ? <div className="form-success"><h3>{config.messages.success_title}</h3><p>{config.messages.success_text}</p></div> : <form className="web-form" onSubmit={handleSubmit} noValidate>{config.fields.map((field) => <div className="field" key={field.id}><label htmlFor={`wf-${field.id}`}>{field.label}{field.required ? ' *' : ''}</label>{field.type === 'select' ? <select id={`wf-${field.id}`} value={values[field.id] || ''} required={field.required} aria-invalid={fieldErrors[field.id] ? 'true' : undefined} onChange={(event) => update(field.id, event.target.value)}><option value="">Выберите диапазон...</option>{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <input id={`wf-${field.id}`} name={field.id} type={field.type} required={field.required} placeholder={field.placeholder} autoComplete={field.autocomplete} value={values[field.id] || ''} aria-invalid={fieldErrors[field.id] ? 'true' : undefined} onChange={(event) => update(field.id, event.target.value)} />}{fieldErrors[field.id] && <p className="field-error" role="alert">{fieldErrors[field.id]}</p>}</div>)}<div className="field field-checkbox"><input id="wf-consent" type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} aria-invalid={fieldErrors.consent ? 'true' : undefined} /><label htmlFor="wf-consent">{config.privacy_label} · <Link href={config.privacy_href}>политика</Link></label>{fieldErrors.consent && <p className="field-error" role="alert">{fieldErrors.consent}</p>}</div>{status === 'error' && <div className="form-error"><h3>{config.messages.error_title}</h3><p>{config.messages.error_text}</p><a className="button button-ghost" href={telegramUrl} target="_blank" rel="noreferrer">{config.messages.fallback_cta} <span className="arrow">↗</span></a></div>}<button type="submit" className="button button-light submit-btn" disabled={status === 'sending'}>{status === 'sending' ? config.messages.sending : config.submit_label} <span className="arrow">↗</span></button><a className="button button-ghost form-telegram" href={TELEGRAM} target="_blank" rel="noreferrer">Telegram <span className="arrow">↗</span></a>{whatsappHref && <a className="button button-ghost form-whatsapp" href={whatsappHref} target="_blank" rel="noreferrer" onClick={() => track(analyticsEnabled, 'whatsapp_click', { source: 'web' })}>WhatsApp <span className="arrow">↗</span></a>}<p className="form-note">{config.direction_note}</p></form>}</Reveal></section>;
}