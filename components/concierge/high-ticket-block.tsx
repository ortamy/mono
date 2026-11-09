'use client';

import { useId, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import Link from 'next/link';
import { ArrowRight, Check, X } from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

import { GOALS, trackGoal } from '@/lib/metrika';
import { cn } from '@/lib/utils';
import { highTicketFormSchema, type HighTicketFormValues } from '@/lib/validation';
import { highTicketFormSchemaEn } from '@/lib/validation-en';
import { HIGH_TICKET_COPY, type HighTicketLang } from '@/components/concierge/high-ticket-copy';

/**
 * «Внедрение под ключ» / «Turnkey implementation» — high-ticket оффер для тех,
 * кто не хочет разбираться в SaaS.
 *
 * Блок стоит перед тарифами на обоих лендингах продукта: сначала бизнесмен
 * видит вариант «мы всё сделаем за вас», потом — самостоятельную подписку.
 * Это не замена тарифам, а другой способ купить тот же продукт: разовая услуга
 * внедрения от $800 плюс подписка.
 *
 * Один компонент на две страницы (`lang`): тексты, ссылка на политику и тег
 * заявки живут в components/concierge/high-ticket-copy.ts. Раньше блок был
 * только русским, и /en/concierge уезжал без оффера — новый язык добавляется
 * сюда сразу, а не отдельной копией файла.
 *
 * Инверсная поверхность — не «ещё один цвет», а инверсия из tokens.css: в
 * светлой теме блок тёмный, в тёмной — светлый. Инверсия — единственный акцент
 * бренда (docs/BRAND_GUIDELINES.md §2.2), поэтому HEX и градиентов здесь нет.
 *
 * Модалка на Radix Dialog: фокус-трап, Escape, клик по оверлею, возврат фокуса
 * на кнопку и aria-modal — из коробки. Заявка уходит в общий POST /api/lead и
 * ложится в landing_leads, как остальные лиды; source различает воронки:
 * 'high_ticket' для /concierge, 'high_ticket_en' для /en/concierge.
 */

const HANDLE = 'mono_supporty';

const INITIAL_VALUES: HighTicketFormValues = {
  name: '',
  phone: '',
  telegram: '',
  consent: 'false',
};

type Status = 'idle' | 'sending' | 'sent' | 'error';

interface HighTicketBlockProps {
  /** Язык блока: RU-страницы не передают проп и получают русский текст. */
  lang?: HighTicketLang;
}

export default function HighTicketBlock({ lang = 'ru' }: HighTicketBlockProps) {
  const copy = HIGH_TICKET_COPY[lang];

  const uid = useId();
  const nameId = `${uid}-name`;
  const phoneId = `${uid}-phone`;
  const telegramId = `${uid}-telegram`;
  const consentId = `${uid}-consent`;
  const errorId = `${uid}-error`;

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<HighTicketFormValues>(INITIAL_VALUES);
  const [status, setStatus] = useState<Status>('idle');
  const [errorText, setErrorText] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const fallbackUrl = `https://t.me/${HANDLE}?text=${encodeURIComponent(
    [
      copy.modal.telegramMessageTitle,
      `${copy.modal.nameLabel}: ${form.name || '—'}`,
      `${copy.modal.phoneLabel}: ${form.phone || '—'}`,
      `${copy.modal.telegramLabel}: ${form.telegram || '—'}`,
    ].join('\n'),
  )}`;

  function handleOpenChange(next: boolean) {
    // Не закрываем модалку во время отправки: ответ может прийти уже после
    // сброса формы, и следующий открытый диалог показал бы «заявка у нас».
    if (!next && status === 'sending') return;
    setOpen(next);
    if (!next) {
      // После закрытия форма снова чистая: иначе при следующем открытии
      // пользователь увидит старые данные или экран «отправлено».
      setStatus('idle');
      setErrorText('');
      setFieldErrors({});
      setForm(INITIAL_VALUES);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('sending');
    setErrorText('');
    setFieldErrors({});

    // Схемы отличаются только текстами ошибок: набор полей и типы у них общие,
    // поэтому форма одна, а валидация говорит на языке страницы.
    const schema = lang === 'en' ? highTicketFormSchemaEn : highTicketFormSchema;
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

    try {
      // Слэш в конце обязателен: next.config.mjs держит trailingSlash.
      const response = await fetch('/api/lead/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: parsed.data.name,
          phone: parsed.data.phone,
          email: '',
          telegram: parsed.data.telegram ?? '',
          // Оборот high-ticket не спрашиваем: в схеме роута для этого source
          // поле необязательное.
          turnover: '',
          marketplaces: [],
          product: copy.productLabel,
          source: copy.source,
          consent: true,
        }),
      });

      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) {
        setStatus('error');
        // Роут отвечает по-русски: английской странице русская ошибка не
        // годится, поэтому там показываем свой текст и ссылку в Telegram.
        setErrorText(lang === 'ru' ? result?.error ?? copy.modal.errorFallback : copy.modal.errorFallback);
        return;
      }

      setStatus('sent');
      trackGoal(GOALS.leadSubmit, { source: copy.source });
    } catch {
      setStatus('error');
      setErrorText(copy.modal.errorFallback);
    }
  }

  const fieldClass = (field: keyof HighTicketFormValues) =>
    cn(
      'h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink',
      fieldErrors[field] ? 'border-agentos-down' : 'border-agentos-line',
    );

  return (
    <section
      id="turnkey"
      lang={lang}
      aria-labelledby="turnkey-title"
      className="scroll-mt-20 border-b border-agentos-line bg-agentos-inverse text-agentos-inverseInk"
    >
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20 lg:py-24">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-16">
          <div>
            <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-inverseMuted">
              {copy.eyebrow}
            </p>

            <h2
              id="turnkey-title"
              className="mt-5 max-w-[620px] text-[32px] font-semibold leading-[1.05] tracking-[-1.5px] sm:text-[44px] lg:text-[48px]"
            >
              <span className="block text-balance">{copy.titleLine1}</span>
              <span className="mt-2 block text-balance text-agentos-inverseMuted">
                {copy.titleLine2}
              </span>
            </h2>

            <p className="mt-5 max-w-[560px] text-[15px] leading-[1.65] text-agentos-inverseMuted sm:text-[17px]">
              {copy.lead}
            </p>

            <ul className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2">
              {copy.benefits.map((benefit) => (
                <li key={benefit.title} className="border-t border-[var(--mono-inverse-line)] pt-4">
                  <p className="text-[14px] font-medium">{benefit.title}</p>
                  <p className="mt-2 text-[13px] leading-[1.6] text-agentos-inverseMuted">{benefit.text}</p>
                </li>
              ))}
            </ul>
          </div>

          <aside className="rounded-agentos border border-[var(--mono-inverse-line)] bg-[var(--mono-inverse-soft)] p-6 sm:p-8">
            <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-inverseMuted">{copy.priceEyebrow}</p>

            <p className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-[48px] font-semibold leading-none tracking-[-2px] tabular-nums sm:text-[54px]">
                {copy.price}
              </span>
              <span className="text-[12px] text-agentos-inverseMuted">{copy.priceSuffix}</span>
            </p>
            <p className="mt-3 text-[13px] leading-[1.6] text-agentos-inverseMuted">
              {copy.priceNote}
            </p>

            <ul className="mt-6 space-y-3 border-t border-[var(--mono-inverse-line)] pt-6">
              {copy.included.map((item) => (
                <li key={item} className="flex gap-2.5 text-[13.5px] leading-[1.5]">
                  <Check
                    size={15}
                    strokeWidth={2}
                    className="mt-0.5 shrink-0 text-agentos-inverseInk"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={open}
              className="mt-7 inline-flex h-14 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-inverseInk px-6 text-[15px] font-semibold text-agentos-inverse transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mono-inverse-line)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mono-inverse-bg)]"
            >
              {copy.ctaLabel}
              <ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>

            <p className="mt-3 text-[11.5px] leading-[1.5] text-agentos-inverseMuted">
              {copy.ctaNote}
            </p>
          </aside>
        </div>

        <div className="mt-14">
          <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-inverseMuted">
            {copy.stepsEyebrow}
          </p>

          <ol className="mt-4 grid overflow-hidden rounded-agentos border border-[var(--mono-inverse-line)] sm:grid-cols-3">
            {copy.steps.map((step, index) => (
              <li
                key={step.num}
                className={cn(
                  'bg-agentos-inverse p-6 sm:p-7',
                  index > 0 && 'border-t border-[var(--mono-inverse-line)] sm:border-l sm:border-t-0',
                )}
              >
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-agentos-inverseMuted">
                  {step.num} · {step.kicker}
                </p>
                <p className="mt-3 text-[15px] font-medium">{step.title}</p>
                <p className="mt-2 text-[13px] leading-[1.6] text-agentos-inverseMuted">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)]" />
          {/* lang на самом диалоге: портал рендерится в body, вне lang-обёртки
              страницы, и скринридер иначе прочитает английский текст как русский. */}
          <Dialog.Content
            lang={lang}
            className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-agentos border border-agentos-line bg-agentos-card p-5 shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Dialog.Title className="text-[19px] font-semibold tracking-[-0.5px] text-agentos-ink">
                  {status === 'sent' ? copy.modal.sentTitle : copy.modal.idleTitle}
                </Dialog.Title>
                <Dialog.Description className="mt-1.5 text-[13px] leading-[1.55] text-agentos-muted">
                  {status === 'sent' ? copy.modal.sentDescription : copy.modal.idleDescription}
                </Dialog.Description>
              </div>

              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={copy.modal.closeAria}
                  className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  <X size={16} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            {status === 'sent' ? (
              <div role="status" className="mt-6 border-t border-agentos-line pt-6">
                <p className="text-[14px] leading-[1.6] text-agentos-muted">
                  {copy.modal.sentNote}
                </p>
                <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                  <a
                    href={`https://t.me/${HANDLE}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line px-5 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                  >
                    {copy.modal.telegramLink}
                  </a>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite"
                    >
                      {copy.modal.close}
                    </button>
                  </Dialog.Close>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="mt-6 border-t border-agentos-line pt-6">
                <div className="space-y-4">
                  <div>
                    <label htmlFor={nameId} className="mb-1.5 block text-[13px] font-medium text-agentos-ink">
                      {copy.modal.nameLabel}
                    </label>
                    <input
                      id={nameId}
                      name="name"
                      type="text"
                      autoComplete="name"
                      value={form.name}
                      aria-invalid={fieldErrors.name ? 'true' : undefined}
                      onChange={(event) => setForm((previous) => ({ ...previous, name: event.target.value }))}
                      placeholder={copy.modal.namePlaceholder}
                      className={fieldClass('name')}
                    />
                    {fieldErrors.name && (
                      <p className="mt-1 text-[12px] text-agentos-down" role="alert">
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor={phoneId} className="mb-1.5 block text-[13px] font-medium text-agentos-ink">
                      {copy.modal.phoneLabel}
                    </label>
                    <input
                      id={phoneId}
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={form.phone}
                      aria-invalid={fieldErrors.phone ? 'true' : undefined}
                      onChange={(event) => setForm((previous) => ({ ...previous, phone: event.target.value }))}
                      placeholder={copy.modal.phonePlaceholder}
                      className={fieldClass('phone')}
                    />
                    {fieldErrors.phone && (
                      <p className="mt-1 text-[12px] text-agentos-down" role="alert">
                        {fieldErrors.phone}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor={telegramId} className="mb-1.5 block text-[13px] font-medium text-agentos-ink">
                      {copy.modal.telegramLabel}{' '}
                      <span className="font-normal text-agentos-muted">{copy.modal.telegramOptional}</span>
                    </label>
                    <input
                      id={telegramId}
                      name="telegram"
                      type="text"
                      autoComplete="off"
                      value={form.telegram}
                      aria-invalid={fieldErrors.telegram ? 'true' : undefined}
                      onChange={(event) => setForm((previous) => ({ ...previous, telegram: event.target.value }))}
                      placeholder={copy.modal.telegramPlaceholder}
                      className={fieldClass('telegram')}
                    />
                    {fieldErrors.telegram && (
                      <p className="mt-1 text-[12px] text-agentos-down" role="alert">
                        {fieldErrors.telegram}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-start gap-2.5">
                  <input
                    id={consentId}
                    type="checkbox"
                    checked={form.consent === 'true'}
                    aria-invalid={fieldErrors.consent ? 'true' : undefined}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, consent: event.target.checked ? 'true' : 'false' }))
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 rounded-control border border-agentos-line accent-agentos-ink"
                  />
                  <label htmlFor={consentId} className="text-[12px] leading-[1.5] text-agentos-muted">
                    {copy.modal.consentPrefix}{' '}
                    <Link href={copy.privacyHref} className="text-agentos-ink underline underline-offset-2">
                      {copy.modal.consentLink}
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
                  aria-live="polite"
                  className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-60"
                >
                  {status === 'sending' ? (
                    <>
                      <ThinkingOrb state="working" size={20} label="Отправка" decorative />
                      {copy.modal.sending}
                    </>
                  ) : (
                    copy.modal.submit
                  )}
                </button>

                {status === 'error' && (
                  <p id={errorId} className="mt-3 text-[12px] leading-[1.5] text-agentos-muted" role="alert">
                    {errorText}{' '}
                    <a
                      href={fallbackUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-agentos-ink underline underline-offset-2"
                    >
                      {copy.modal.errorLink}
                    </a>
                  </p>
                )}

                <p className="mt-3 text-[11.5px] leading-[1.5] text-agentos-muted">
                  {copy.modal.footer}
                </p>
              </form>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
