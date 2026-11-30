'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, ChevronDown, CircleAlert } from 'lucide-react';

import { cn } from '@/lib/utils';
import { ThinkingOrb } from '../admin/ThinkingOrb';

type Status = 'idle' | 'sending' | 'sent' | 'error';
type Field = 'name' | 'niche' | 'crm' | 'telegram';
type Errors = Partial<Record<Field, string>>;

const TELEGRAM_RE = /^[a-zA-Z0-9_]{3,32}$/;

/**
 * Форма waitlist.
 *
 * Один экран, четыре поля, никаких лишних вопросов. Контакт — только Telegram:
 * это канал, в котором команда реально отвечает за 24 часа. Заявка уходит в
 * общую воронку `/api/lead` с `source: "waitlist"`, чтобы не заводить вторую
 * таблицу и второй обработчик.
 *
 * Валидация клиентская — для быстрого фидбэка; серверная остаётся источником
 * правды. Ошибки связаны с полями через `aria-describedby`, результат —
 * `aria-live`, поэтому форма остаётся рабочей для скринридера.
 */
export default function WaitlistForm({ crmOptions }: { crmOptions: readonly string[] }) {
  const [name, setName] = useState('');
  const [niche, setNiche] = useState('');
  const [crm, setCrm] = useState('');
  const [telegram, setTelegram] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');
  const [sentTo, setSentTo] = useState('');

  const nameId = useId();
  const nicheId = useId();
  const crmId = useId();
  const telegramId = useId();
  const nameErrorId = useId();
  const nicheErrorId = useId();
  const crmErrorId = useId();
  const telegramErrorId = useId();
  const statusId = useId();

  const nameRef = useRef<HTMLInputElement>(null);
  const nicheRef = useRef<HTMLInputElement>(null);
  const crmRef = useRef<HTMLSelectElement>(null);
  const telegramRef = useRef<HTMLInputElement>(null);

  function clearError(field: Field) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    if (status === 'error') {
      setStatus('idle');
      setMessage('');
    }
  }

  function validate(): Errors {
    const next: Errors = {};

    if (name.trim().length < 2) next.name = 'Напишите имя — хотя бы два символа.';
    if (niche.trim().length < 2) next.niche = 'Укажите нишу, чтобы мы проверили сценарии.';
    if (!crm) next.crm = 'Выберите CRM из списка.';
    if (!TELEGRAM_RE.test(telegram.trim())) {
      next.telegram = 'Укажите Telegram-username: 3–32 символа, латиница, цифры или _.';
    }

    return next;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending') return;

    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setStatus('error');
      setMessage('Проверьте выделенные поля.');
      if (nextErrors.name) nameRef.current?.focus();
      else if (nextErrors.niche) nicheRef.current?.focus();
      else if (nextErrors.crm) crmRef.current?.focus();
      else telegramRef.current?.focus();
      return;
    }

    setStatus('sending');
    setErrors({});
    setMessage('');

    const cleanTelegram = `@${telegram.trim().replace(/^@+/, '')}`;
    const utm: Record<string, string> = {};
    try {
      new URLSearchParams(window.location.search).forEach((value, key) => {
        if ((key.startsWith('utm_') || key === 'ref') && value) utm[key] = value.slice(0, 200);
      });
    } catch {
      // Строка запроса может быть недоступна в нестандартном окружении:
      // атрибуция не должна блокировать заявку.
    }

    try {
      const response = await fetch('/api/lead/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: '',
          email: '',
          telegram: cleanTelegram,
          turnover: '',
          niche: niche.trim(),
          crm,
          product: `${niche.trim()} · ${crm}`,
          source: 'waitlist',
          agent_interest: 'waitlist-double-control',
          page_path: window.location.pathname,
          consent: true,
          utm,
        }),
      });

      if (!response.ok) {
        let serverMessage = 'Не удалось отправить заявку. Попробуйте ещё раз.';
        try {
          const data = (await response.json()) as { error?: string };
          if (data.error) serverMessage = data.error;
        } catch {
          // Ответ без JSON не должен превращаться в пустой экран.
        }
        setStatus('error');
        setMessage(serverMessage);
        return;
      }

      setSentTo(cleanTelegram);
      setStatus('sent');
    } catch {
      setStatus('error');
      setMessage('Сеть недоступна. Проверьте соединение и попробуйте ещё раз.');
    }
  }

  if (status === 'sent') {
    return (
      <div className="wl-form-success" role="status" aria-live="polite">
        <span className="wl-success-icon" aria-hidden="true">
          <CheckCircle2 size={28} strokeWidth={1.8} />
        </span>
        <p className="wl-form-eyebrow">WAITLIST / REQUEST RECEIVED</p>
        <h3 className="wl-form-title">Заявка принята.</h3>
        <p className="wl-form-success-text">
          Мы проверим вашу нишу и свяжемся в Telegram в течение 24 часов.
        </p>
        <p className="wl-form-success-contact">{sentTo}</p>
        <div className="wl-form-success-rule" aria-hidden="true" />
        <p className="wl-form-success-note">
          Пока готовим разбор, можно посмотреть, как контур останавливает опасные действия
          в разделе <a href="#audit">Audit Trail</a>.
        </p>
      </div>
    );
  }

  return (
    <form className="wl-form" onSubmit={handleSubmit} noValidate>
      <div className="wl-form-head">
        <p className="wl-form-eyebrow">WAITLIST / 07 SLOTS LEFT</p>
        <h3 className="wl-form-title">Расскажите о бизнесе</h3>
        <p className="wl-form-subtitle">Заявка на разбор занимает минуту. Ответим в Telegram.</p>
      </div>

      <div className="wl-fields">
        <label className="wl-field" htmlFor={nameId}>
          <span className="wl-label">Ваше имя</span>
          <input
            ref={nameRef}
            id={nameId}
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Как к вам обращаться"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              clearError('name');
            }}
            disabled={status === 'sending'}
            aria-invalid={Boolean(errors.name) || undefined}
            aria-describedby={errors.name ? nameErrorId : undefined}
            className={cn('wl-input', errors.name && 'is-invalid')}
          />
          {errors.name ? (
            <span id={nameErrorId} className="wl-field-error">
              {errors.name}
            </span>
          ) : null}
        </label>

        <label className="wl-field" htmlFor={nicheId}>
          <span className="wl-label">Ниша бизнеса</span>
          <input
            ref={nicheRef}
            id={nicheId}
            name="niche"
            type="text"
            autoComplete="organization"
            placeholder="Например: стоматология, салон красоты, стройка"
            value={niche}
            onChange={(event) => {
              setNiche(event.target.value);
              clearError('niche');
            }}
            disabled={status === 'sending'}
            aria-invalid={Boolean(errors.niche) || undefined}
            aria-describedby={errors.niche ? nicheErrorId : undefined}
            className={cn('wl-input', errors.niche && 'is-invalid')}
          />
          {errors.niche ? (
            <span id={nicheErrorId} className="wl-field-error">
              {errors.niche}
            </span>
          ) : null}
        </label>

        <label className="wl-field" htmlFor={crmId}>
          <span className="wl-label">Какую CRM используете</span>
          <span className="wl-select-wrap">
            <select
              ref={crmRef}
              id={crmId}
              name="crm"
              value={crm}
              onChange={(event) => {
                setCrm(event.target.value);
                clearError('crm');
              }}
              disabled={status === 'sending'}
              aria-invalid={Boolean(errors.crm) || undefined}
              aria-describedby={errors.crm ? crmErrorId : undefined}
              className={cn('wl-input wl-select', !crm && 'is-placeholder', errors.crm && 'is-invalid')}
            >
              <option value="" disabled>
                Выберите CRM
              </option>
              {crmOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <ChevronDown className="wl-select-chevron" size={16} strokeWidth={1.8} aria-hidden="true" />
          </span>
          {errors.crm ? (
            <span id={crmErrorId} className="wl-field-error">
              {errors.crm}
            </span>
          ) : null}
        </label>

        <label className="wl-field" htmlFor={telegramId}>
          <span className="wl-label">Контакт в Telegram</span>
          <span className={cn('wl-input-prefix', errors.telegram && 'is-invalid')}>
            <span className="wl-prefix" aria-hidden="true">
              @
            </span>
            <input
              ref={telegramRef}
              id={telegramId}
              name="telegram"
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="username"
              value={telegram}
              onChange={(event) => {
                setTelegram(event.target.value.replace(/^@+/, ''));
                clearError('telegram');
              }}
              disabled={status === 'sending'}
              aria-invalid={Boolean(errors.telegram) || undefined}
              aria-describedby={errors.telegram ? telegramErrorId : undefined}
              className="wl-prefix-input"
            />
          </span>
          {errors.telegram ? (
            <span id={telegramErrorId} className="wl-field-error">
              {errors.telegram}
            </span>
          ) : null}
        </label>
      </div>

      {message ? (
        <p id={statusId} role="alert" className="wl-form-error">
          <CircleAlert size={15} strokeWidth={1.8} aria-hidden="true" />
          {message}
        </p>
      ) : null}

      <button type="submit" disabled={status === 'sending'} className="wl-btn wl-btn-primary wl-submit">
        {status === 'sending' ? (
          <>
            <ThinkingOrb state="working" size={20} label="Отправка" decorative />
            Отправляем
          </>
        ) : (
          <>
            Отправить заявку
            <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
          </>
        )}
      </button>

      <p className="wl-form-note">
        Нажимая кнопку, вы соглашаетесь с <Link href="/privacy">политикой конфиденциальности</Link>.
        Никакого спама — только ответ по заявке.
      </p>
    </form>
  );
}
