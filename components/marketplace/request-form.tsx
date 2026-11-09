'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

import { marketplaceCopy, type MarketplaceLang } from '@/components/marketplace/copy';
import type { CatalogProductDto } from '@/lib/marketplace/api-types';
import { orderedTiers } from '@/lib/marketplace/catalog-ui';

type Status = 'idle' | 'sending' | 'sent' | 'error';

/** Достаточно строгая проверка формата: остальное решает сервер (zod + БД). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Telegram-username: @name или name, 3–32 символа. */
const TELEGRAM_RE = /^@?[a-zA-Z0-9_]{3,32}$/;

/**
 * Форма заявки на агента без цены.
 *
 * Это не заказ: у таких товаров нет назначенной цены, поэтому `POST
 * /api/marketplace/orders` (он требует вход и тариф) не подходит — заявка уходит
 * в общую воронку лидов с `source: 'marketplace'`. Так витрина получает
 * конверсию без рантайма для семи агентов и без второго способа считать деньги.
 *
 * Один контакт вместо телефона и почты: B2B-клиент не должен заполнять три поля,
 * чтобы попросить цену. Email и @username различаются по символу `@`.
 *
 * Состояния объявляются через `aria-live`, ошибка — текстом и `role="alert"`,
 * поэтому скринридер не теряет ответ после нажатия кнопки.
 */
export default function RequestForm({
  product,
  lang,
  tier,
}: {
  product: CatalogProductDto;
  lang: MarketplaceLang;
  /** Тариф, выбранный в модалке: подставляется в список. */
  tier?: string;
}) {
  const copy = marketplaceCopy(lang).request;
  const tiers = orderedTiers(product.tiers);
  const [selectedTier, setSelectedTier] = useState(tier ?? tiers[0]?.tier ?? 'standard');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');
  const [sentTo, setSentTo] = useState('');

  const nameId = useId();
  const contactId = useId();
  const tierId = useId();
  const commentId = useId();
  const hintId = useId();
  const statusId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const contactRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending') return;

    const cleanName = name.trim();
    const cleanContact = contact.trim();

    if (!cleanName) {
      setStatus('error');
      setMessage(copy.errorRequired);
      nameRef.current?.focus();
      return;
    }
    if (!cleanContact || !(EMAIL_RE.test(cleanContact) || TELEGRAM_RE.test(cleanContact))) {
      setStatus('error');
      setMessage(copy.errorContact);
      contactRef.current?.focus();
      return;
    }

    setStatus('sending');
    setMessage('');

    const isEmail = EMAIL_RE.test(cleanContact);
    const tierTitle = tiers.find((item) => item.tier === selectedTier)?.title ?? selectedTier;
    const productLabel = `${product.copy[lang].name} · ${tierTitle}`;
    // Задача клиента уходит в то же поле, что и у остальных воронок: отдельной
    // колонки в landing_leads нет, а терять текст заявки нельзя.
    const task = comment.trim();
    const productWithTask = task ? `${productLabel} — ${task}` : productLabel;

    try {
      const response = await fetch('/api/lead/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: isEmail ? cleanContact : '',
          telegram: isEmail ? '' : cleanContact,
          phone: '',
          turnover: '',
          product: productWithTask,
          source: 'marketplace',
          // Атрибуция (090): slug — машинный ключ интереса, pathname — страница.
          // `lead_sphere` больше не используем: это поле квалификации квиза.
          agent_interest: product.slug,
          page_path: window.location.pathname,
          consent: true,
          utm: { marketplace_slug: product.slug, marketplace_tier: selectedTier },
        }),
      });

      if (!response.ok) {
        setStatus('error');
        setMessage(response.status === 429 ? copy.serviceDown : copy.errorGeneric);
        return;
      }

      setSentTo(cleanContact);
      setStatus('sent');
    } catch {
      setStatus('error');
      setMessage(copy.serviceDown);
    }
  }

  if (status === 'sent') {
    return (
      <div role="status" aria-live="polite" className="rounded-agentos border border-agentos-line bg-agentos-bg p-5">
        <p className="flex items-center gap-2 text-ui font-medium text-agentos-ink">
          <Check size={15} strokeWidth={2.2} aria-hidden="true" />
          {copy.successTitle}
        </p>
        <p className="mt-2 text-small text-agentos-muted">{copy.successText(sentTo)}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="rounded-agentos border border-agentos-line bg-agentos-bg p-4 sm:p-5">
      <h3 className="text-h3 text-agentos-ink">{copy.formTitle}</h3>
      <p className="mt-2 max-w-[560px] text-small text-agentos-muted">{copy.formLead}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label htmlFor={nameId} className="block">
          <span className="mb-1.5 block text-meta uppercase text-agentos-subtle">{copy.nameLabel}</span>
          <input
            ref={nameRef}
            id={nameId}
            name="name"
            type="text"
            autoComplete="name"
            placeholder={copy.namePlaceholder}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (status === 'error') setStatus('idle');
            }}
            disabled={status === 'sending'}
            aria-invalid={status === 'error' || undefined}
            aria-describedby={message ? statusId : undefined}
            className="h-11 w-full rounded-control border border-agentos-line bg-agentos-card px-3 text-ui text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-ink disabled:opacity-60"
          />
        </label>

        <label htmlFor={contactId} className="block">
          <span className="mb-1.5 block text-meta uppercase text-agentos-subtle">{copy.contactLabel}</span>
          <input
            ref={contactRef}
            id={contactId}
            name="contact"
            type="text"
            autoComplete="email"
            placeholder={copy.contactPlaceholder}
            value={contact}
            onChange={(event) => {
              setContact(event.target.value);
              if (status === 'error') setStatus('idle');
            }}
            disabled={status === 'sending'}
            aria-invalid={status === 'error' || undefined}
            aria-describedby={`${hintId}${message ? ` ${statusId}` : ''}`}
            className="h-11 w-full rounded-control border border-agentos-line bg-agentos-card px-3 text-ui text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-ink disabled:opacity-60"
          />
        </label>
      </div>

      <p id={hintId} className="mt-2 text-caption text-agentos-subtle">
        {copy.contactHint}
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label htmlFor={tierId} className="block">
          <span className="mb-1.5 block text-meta uppercase text-agentos-subtle">{copy.tierLabel}</span>
          <select
            id={tierId}
            name="tier"
            value={selectedTier}
            onChange={(event) => setSelectedTier(event.target.value)}
            disabled={status === 'sending'}
            className="h-11 w-full rounded-control border border-agentos-line bg-agentos-card px-3 text-ui text-agentos-ink outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60"
          >
            {tiers.map((item) => (
              <option key={item.tier} value={item.tier}>
                {item.title}
              </option>
            ))}
          </select>
        </label>

        <label htmlFor={commentId} className="block">
          <span className="mb-1.5 block text-meta uppercase text-agentos-subtle">{copy.commentLabel}</span>
          <input
            id={commentId}
            name="comment"
            type="text"
            placeholder={copy.commentPlaceholder}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            disabled={status === 'sending'}
            className="h-11 w-full rounded-control border border-agentos-line bg-agentos-card px-3 text-ui text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus:ring-2 focus:ring-agentos-ink disabled:opacity-60"
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={status === 'sending'}
        className="mt-4 inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-wait disabled:opacity-60 sm:w-auto"
      >
        {status === 'sending' ? (
          <ThinkingOrb state="working" size={20} label={copy.sending} />
        ) : (
          <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
        )}
        {status === 'sending' ? copy.sending : copy.submit}
      </button>

      {message ? (
        <p id={statusId} role="alert" aria-live="polite" className="mt-2 text-small text-agentos-ink">
          {message}
        </p>
      ) : null}
    </form>
  );
}
