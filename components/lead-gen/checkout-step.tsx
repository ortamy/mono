'use client';

/**
 * Шаг 2 модалки аудита: гостевой чекаут AEO (Starter $199 / Pro $499).
 *
 * Почему двухколоночный экран, а не отдельная страница: человек только что
 * увидел оценку и проблемы, оффер уже в этой же модалке. Переход на внешний
 * checkout терял бы контекст; поэтому шаг меняется внутри Radix Dialog
 * (`view: 'audit' → 'checkout'`), а не открывает вторую модалку.
 *
 * Композиция:
 *   • слева — методы оплаты. Работает только USDT (TRC20); остальные строки
 *     видны, но `aria-disabled` + «Скоро», чтобы не обещать несуществующий
 *     способ. На мобильном колонки меняются местами: чек сверху, методы снизу.
 *   • справа — чек: план, сумма, email, согласие, «Оплатить». После создания
 *     счёта эта же колонка становится кассой: QR, адрес, таймер.
 *
 * Состояние живёт здесь, а не в модалке: `form → creating → invoice →
 * paid/underpaid/expired/error`. Поллинг 5 секунд читает наш `/status`
 * (истина — вебхук), а не BlockBee напрямую. Кнопка «Назад» в шапке модалки
 * просто размонтирует этот компонент: незаконченный счёт останется на сервере
 * до TTL, новый запуск создаст новый.
 */

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bitcoin,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Globe,
  Landmark,
  Loader2,
} from 'lucide-react';

import type { AuditLang } from '@/data/ai-audit';
import { CHECKOUT_UI, type CheckoutCopy, type CheckoutMethodCopy } from '@/data/checkout';
import {
  aeoServicePlanById,
  type AeoServicePlanId,
} from '@/lib/payments/service-plans';
import { cn } from '@/lib/utils';

const POLL_INTERVAL_MS = 5000;
const TELEGRAM_SUPPORT = 'https://t.me/mono_supporty';
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const COPY_RESET_MS = 1600;

const PRIMARY_CTA =
  'inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:pointer-events-none disabled:opacity-60';

const SECONDARY_CTA =
  'inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-4 text-small font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const TERTIARY_TEXT =
  'inline-flex h-9 w-full items-center justify-center rounded-control px-3 text-small text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const METHOD_ICONS = {
  sbp: Landmark,
  ru_card: CreditCard,
  intl_card: Globe,
  crypto: Bitcoin,
  cryptobot: Bot,
};

type Stage =
  | 'form'
  | 'creating'
  | 'invoice'
  | 'paid'
  | 'underpaid'
  | 'expired'
  | 'error'
  | 'unavailable';

interface InvoiceResponse {
  checkoutToken: string;
  address: string;
  asset: string;
  network: string;
  amountUsd: number;
  expiresAt: string;
  qr?: string;
  minimumCoin?: number;
}

interface Invoice extends InvoiceResponse {
  qr: string;
  minimumCoin: number;
}

interface CheckoutStepProps {
  lang: AuditLang;
  planId: AeoServicePlanId;
  /** Сайт, который проверяли: уходит в Telegram менеджеру. */
  auditUrl: string;
  auditScore: number | null;
  /** Закрыть модалку с экрана успеха. */
  onClose: () => void;
}

function isInvoice(value: unknown): value is InvoiceResponse {
  if (!value || typeof value !== 'object') return false;
  const payload = value as Partial<InvoiceResponse>;
  return (
    typeof payload.checkoutToken === 'string' &&
    payload.checkoutToken.length > 0 &&
    typeof payload.address === 'string' &&
    payload.address.length > 0 &&
    typeof payload.asset === 'string' &&
    typeof payload.network === 'string' &&
    typeof payload.amountUsd === 'number' &&
    typeof payload.expiresAt === 'string'
  );
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (safe % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function MethodList({ copy, locked }: { copy: CheckoutCopy; locked: boolean }) {
  return (
    <div>
      <p className="text-eyebrow uppercase text-agentos-subtle">{copy.methodTitle}</p>
      <div role="radiogroup" aria-label={copy.methodTitle} className="mt-2 space-y-2">
        {copy.methods.map((method: CheckoutMethodCopy) => {
          const Icon = METHOD_ICONS[method.id];
          const selected = method.id === 'crypto';
          const disabled = !selected || locked;

          return (
            <button
              key={method.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-disabled={disabled}
              tabIndex={disabled ? -1 : 0}
              title={!selected ? copy.soon : undefined}
              onClick={() => {
                // Выбор один: крипта уже выбрана. Остальные строки — витрина
                // будущих методов, клик по ним ничего не делает.
                if (disabled) return;
              }}
              className={cn(
                'flex w-full items-start gap-3 rounded-control border p-3 text-left transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
                selected
                  ? 'border-agentos-ink bg-agentos-bg'
                  : 'border-agentos-line bg-agentos-card opacity-50',
                selected && locked && 'opacity-60',
                !selected && 'cursor-not-allowed',
              )}
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-ink">
                <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
              </span>

              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    'block text-ui font-medium',
                    selected ? 'text-agentos-ink' : 'text-agentos-muted',
                  )}
                >
                  {method.label}
                </span>
                <span className="mt-0.5 block text-meta text-agentos-subtle">{method.hint}</span>
              </span>

              {selected ? (
                <span
                  className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-agentos-ink text-agentos-inverseInk"
                  aria-hidden="true"
                >
                  <Check size={12} strokeWidth={2.4} />
                </span>
              ) : (
                <span className="mt-0.5 shrink-0 rounded-full border border-agentos-line bg-agentos-soft px-2 py-0.5 text-meta text-agentos-subtle">
                  {copy.soon}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-meta text-agentos-subtle">
        {locked ? copy.invoiceLocked : copy.methodNote}
      </p>
    </div>
  );
}

function CheckoutForm({
  copy,
  planTitle,
  planAmount,
  planDescription,
  email,
  consent,
  fieldError,
  creating,
  headingRef,
  onEmailChange,
  onConsentChange,
  onSubmit,
}: {
  copy: CheckoutCopy;
  planTitle: string;
  planAmount: number;
  planDescription: string;
  email: string;
  consent: boolean;
  fieldError: string;
  creating: boolean;
  /** Фокус после перехода в чекаут: без него он теряется вместе с кнопкой оффера. */
  headingRef: RefObject<HTMLParagraphElement | null>;
  onEmailChange: (value: string) => void;
  onConsentChange: (value: boolean) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const emailInvalid = fieldError === copy.emailError;
  const consentInvalid = fieldError === copy.consentError;

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={creating} className="flex flex-col gap-5">
      <div>
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.planLabel}</p>
        <div className="mt-1 flex items-baseline justify-between gap-3">
          <p
            ref={headingRef}
            tabIndex={-1}
            className="text-h3 font-semibold text-agentos-ink outline-none"
          >
            {planTitle}
          </p>
          <p className="text-h3 font-semibold tabular-nums text-agentos-ink">${planAmount}</p>
        </div>
        <p className="mt-1 text-small text-agentos-muted">{planDescription}</p>
        <p className="mt-1 text-meta text-agentos-subtle">{copy.oneTime}</p>
      </div>

      <div className="border-t border-agentos-line pt-4">
        <label
          htmlFor="checkout-email"
          className="text-eyebrow uppercase text-agentos-subtle"
        >
          {copy.emailLabel}
        </label>
        <input
          id="checkout-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          disabled={creating}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onEmailChange(event.target.value)}
          placeholder={copy.emailPlaceholder}
          aria-invalid={emailInvalid ? true : undefined}
          aria-describedby={emailInvalid ? 'checkout-field-error' : undefined}
          className={cn(
            'mt-1.5 h-11 w-full rounded-control border bg-agentos-card px-3 text-ui text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60',
            emailInvalid ? 'border-agentos-down' : 'border-agentos-line',
          )}
        />
        <p className="mt-1 text-meta text-agentos-subtle">{copy.emailHint}</p>
      </div>

      <div>
        <div className="flex items-start gap-2.5">
          <input
            id="checkout-consent"
            name="consent"
            type="checkbox"
            checked={consent}
            disabled={creating}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              onConsentChange(event.target.checked)
            }
            aria-invalid={consentInvalid ? true : undefined}
            aria-describedby={consentInvalid ? 'checkout-field-error' : undefined}
            className="mt-0.5 h-4 w-4 shrink-0 accent-agentos-ink"
          />
          <p className="text-caption text-agentos-muted">
            <label htmlFor="checkout-consent">{copy.consentPrefix}</label>
            <a
              href={copy.privacyHref}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4 transition-colors hover:text-agentos-ink"
            >
              {copy.privacyLabel}
            </a>
          </p>
        </div>
        {consentInvalid ? (
          <p id="checkout-field-error" role="alert" className="mt-2 text-caption text-agentos-down">
            {copy.consentError}
          </p>
        ) : emailInvalid ? (
          <p id="checkout-field-error" role="alert" className="mt-2 text-caption text-agentos-down">
            {copy.emailError}
          </p>
        ) : null}
      </div>

      <div className="border-t border-agentos-line pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-ui font-medium text-agentos-ink">{copy.totalLabel}</p>
          <p className="text-h3 font-semibold tabular-nums text-agentos-ink">${planAmount}</p>
        </div>

        <button type="submit" disabled={creating} className={cn(PRIMARY_CTA, 'mt-3')}>
          {creating ? (
            <>
              <Loader2 size={16} strokeWidth={1.8} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {copy.creating}
            </>
          ) : (
            <>
              {copy.pay}
              <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
            </>
          )}
        </button>
        <p className="mt-2 text-center text-meta text-agentos-subtle">{copy.secureNote}</p>
      </div>
    </form>
  );
}

function InvoicePanel({
  copy,
  invoice,
  secondsLeft,
  statusNote,
  copied,
  cancelling,
  cancelError,
  headingRef,
  onCopy,
  onCancel,
}: {
  copy: CheckoutCopy;
  invoice: Invoice;
  secondsLeft: number;
  statusNote: 'open' | 'pending';
  copied: boolean;
  cancelling: boolean;
  cancelError: string;
  headingRef: RefObject<HTMLParagraphElement | null>;
  onCopy: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-eyebrow uppercase text-agentos-subtle">{copy.amountLabel}</p>
          <p
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 text-h2 font-semibold tabular-nums text-agentos-ink outline-none"
          >
            {invoice.amountUsd.toFixed(2)}{' '}
            <span className="text-h3 font-normal text-agentos-muted">{invoice.asset}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-meta text-agentos-subtle">{copy.networkLabel}</p>
          <p className="mt-0.5 text-small text-agentos-ink">{invoice.network}</p>
        </div>
      </div>

      <div className="flex justify-center rounded-agentos border border-agentos-line bg-white p-3">
        {invoice.qr ? (
          // eslint-disable-next-line @next/next/no-img-element -- QR приходит data-URI с сервера
          <img
            src={invoice.qr}
            alt={copy.qrAlt}
            width={200}
            height={200}
            className="h-auto w-[min(200px,38dvh)]"
          />
        ) : (
          <p className="px-4 py-10 text-small text-agentos-muted">{copy.qrMissing}</p>
        )}
      </div>

      <div>
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.addressLabel}</p>
        <p className="mt-1 break-all rounded-control border border-agentos-line bg-agentos-card px-3 py-2 font-mono text-caption text-agentos-ink">
          {invoice.address}
        </p>
        <button type="button" onClick={onCopy} className={cn(SECONDARY_CTA, 'mt-2')}>
          {copied ? (
            <Check size={16} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Copy size={16} strokeWidth={1.8} aria-hidden="true" />
          )}
          {copied ? copy.copied : copy.copy}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line pt-3">
        <p className="text-small text-agentos-muted">
          {copy.expiresIn}{' '}
          <span className="font-mono tabular-nums text-agentos-ink">
            {formatTimer(secondsLeft)}
          </span>
        </p>
        <p className="text-small text-agentos-muted">
          {statusNote === 'pending' ? copy.pending : copy.waiting}
        </p>
      </div>

      {invoice.minimumCoin > 0 ? (
        <p className="text-meta text-agentos-subtle">
          {copy.minimum} {invoice.minimumCoin} {invoice.asset}
        </p>
      ) : null}

      <p className="text-caption text-agentos-muted">{copy.invoiceNote}</p>
      <p className="flex items-start gap-1.5 text-meta text-agentos-subtle">
        <AlertCircle size={13} strokeWidth={1.7} className="mt-0.5 shrink-0" aria-hidden="true" />
        {copy.feeNote}
      </p>

      <div className="border-t border-agentos-line pt-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={cancelling}
          className="inline-flex h-9 items-center self-start rounded-control px-1 text-small text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:pointer-events-none disabled:opacity-60"
        >
          {cancelling ? copy.cancelling : copy.cancel}
        </button>
        {cancelError ? (
          <p role="alert" className="mt-1 text-caption text-agentos-down">
            {cancelError}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function ResultScreen({
  tone,
  icon,
  title,
  body,
  note,
  children,
}: {
  tone: 'success' | 'warning';
  icon: ReactNode;
  title: string;
  body: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-[420px] flex-col items-center py-3 text-center">
      <span
        className={cn(
          'inline-flex h-12 w-12 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg',
          tone === 'success' ? 'text-agentos-upText' : 'text-agentos-down',
        )}
        aria-hidden="true"
      >
        {icon}
      </span>
      <h3 className="mt-3 text-h3 font-semibold text-agentos-ink">{title}</h3>
      <p className="mt-1 text-small text-agentos-muted">{body}</p>
      {note ? <p className="mt-1 text-meta text-agentos-subtle">{note}</p> : null}
      <div className="mt-5 flex w-full flex-col gap-2">{children}</div>
    </div>
  );
}

export default function CheckoutStep({
  lang,
  planId,
  auditUrl,
  auditScore,
  onClose,
}: CheckoutStepProps) {
  const copy = CHECKOUT_UI[lang];
  const plan = aeoServicePlanById(planId);
  const planTitle = plan?.title ?? planId;
  const planAmount = plan?.amount ?? 0;
  const planDescription = copy.planDescriptions[planId];

  const [stage, setStage] = useState<Stage>('form');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [errorText, setErrorText] = useState('');
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [statusNote, setStatusNote] = useState<'open' | 'pending'>('open');
  const [copied, setCopied] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const abortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const headingRef = useRef<HTMLParagraphElement | null>(null);

  // Шаг меняется внутри одной модалки: фокус с кнопки оффера иначе теряется.
  // Ведём его на заголовок плана/суммы, а не на input — на мобильном это не
  // должно открывать клавиатуру.
  useEffect(() => {
    headingRef.current?.focus();
  }, [stage]);

  const secondsLeft = invoice
    ? Math.max(0, Math.floor((Date.parse(invoice.expiresAt) - now) / 1000))
    : 0;

  // Прерываем старт счёта при размонтировании (закрытие модалки/«Назад»).
  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  // Тикаем только на экране счёта: на форме и результатах таймер не нужен.
  useEffect(() => {
    if (stage !== 'invoice') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  // Поллинг статуса: 5 секунд, только пока счёт открыт. Истина — вебхук,
  // поэтому читаем наш /status, а не BlockBee.
  useEffect(() => {
    if (stage !== 'invoice' || !invoice) return;

    let cancelled = false;

    const tick = async () => {
      try {
        const response = await fetch(
          `/api/payments/checkout/status/?t=${encodeURIComponent(invoice.checkoutToken)}`,
          { cache: 'no-store' },
        );

        if (response.status === 404) {
          if (!cancelled) setStage('expired');
          return;
        }
        if (!response.ok) return;

        const payload: unknown = await response.json().catch(() => null);
        if (cancelled || !payload || typeof payload !== 'object') return;

        const status = (payload as { status?: unknown }).status;
        if (status === 'paid') setStage('paid');
        else if (status === 'underpaid') setStage('underpaid');
        else if (status === 'expired') setStage('expired');
        else if (status === 'pending') setStatusNote('pending');
        else setStatusNote('open');
      } catch {
        // Сеть моргнула — следующий тик попробует снова.
      }
    };

    void tick();
    const timer = window.setInterval(tick, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [stage, invoice]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stage !== 'form') return;

    const normalized = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalized)) {
      setFieldError(copy.emailError);
      return;
    }
    if (!consent) {
      setFieldError(copy.consentError);
      return;
    }

    setFieldError('');
    setErrorText('');
    setCancelError('');
    setStage('creating');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/payments/checkout/start/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          planId,
          email: normalized,
          auditUrl,
          auditScore,
          lang,
          consent: true,
        }),
        signal: controller.signal,
      });

      const payload: unknown = await response.json().catch(() => null);
      if (controller.signal.aborted) return;

      if (!response.ok || !isInvoice(payload)) {
        const data =
          payload && typeof payload === 'object'
            ? (payload as { error?: unknown })
            : null;
        const detail = data && typeof data.error === 'string' ? data.error.trim() : '';
        // На EN-странице не показываем русский текст сервера.
        setErrorText(lang === 'ru' && detail ? detail : copy.errorBody);
        setStage(response.status === 503 ? 'unavailable' : 'error');
        return;
      }

      setInvoice({
        checkoutToken: payload.checkoutToken,
        address: payload.address,
        asset: payload.asset,
        network: payload.network,
        amountUsd: payload.amountUsd,
        expiresAt: payload.expiresAt,
        qr: payload.qr ?? '',
        minimumCoin: typeof payload.minimumCoin === 'number' ? payload.minimumCoin : 0,
      });
      setNow(Date.now());
      setStatusNote('open');
      setStage('invoice');
    } catch {
      if (controller.signal.aborted) return;
      setErrorText(copy.errorBody);
      setStage('error');
    } finally {
      abortRef.current = null;
    }
  }

  function resetToForm() {
    setInvoice(null);
    setStage('form');
    setErrorText('');
    setFieldError('');
    setCancelError('');
    setStatusNote('open');
    setNow(Date.now());
  }

  async function handleCopy() {
    if (!invoice) return;
    try {
      await navigator.clipboard.writeText(invoice.address);
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), COPY_RESET_MS);
    } catch {
      // Буфер обмена может быть недоступен (http/permissions) — адрес виден.
    }
  }

  /**
   * Отмена открытого счёта. Адрес на блокчейне не отозвать, поэтому confirm
   * прямо предупреждает не отправлять крипту. Сервер делает CAS
   * open|pending → expired; уже оплаченный/недоплаченный счёт не отменяется.
   */
  async function handleCancel() {
    if (!invoice || cancelling) return;
    if (!window.confirm(copy.cancelConfirm)) return;

    setCancelling(true);
    setCancelError('');

    try {
      const response = await fetch('/api/payments/checkout/cancel/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ checkoutToken: invoice.checkoutToken }),
      });

      if (response.ok) {
        resetToForm();
        return;
      }

      // 400 — счёт уже оплачен или недоплачен: оставляем кассу, поллинг
      // через несколько секунд покажет актуальный экран. Остальное — сеть/503.
      setCancelError(response.status === 400 ? copy.cancelNotAllowed : copy.cancelFailed);
    } catch {
      setCancelError(copy.cancelFailed);
    } finally {
      setCancelling(false);
    }
  }

  const announcement =
    stage === 'creating'
      ? copy.creating
      : stage === 'invoice'
        ? statusNote === 'pending'
          ? copy.pending
          : copy.waiting
        : stage === 'paid'
          ? `${copy.paidTitle}. ${copy.paidBody}`
          : stage === 'underpaid'
            ? `${copy.underpaidTitle}. ${copy.underpaidBody}`
            : stage === 'expired'
              ? `${copy.expiredTitle}. ${copy.expiredBody}`
              : stage === 'error'
                ? `${copy.errorTitle}. ${errorText || copy.errorBody}`
                : stage === 'unavailable'
                  ? `${copy.unavailableTitle}. ${copy.unavailableBody}`
                  : '';

  const methods = <MethodList copy={copy} locked={stage !== 'form'} />;

  let content: ReactNode;

  if (stage === 'paid') {
    content = (
      <ResultScreen
        tone="success"
        icon={<CheckCircle2 size={24} strokeWidth={1.8} />}
        title={copy.paidTitle}
        body={copy.paidBody}
        note={copy.paidNote}
      >
        <a
          href={TELEGRAM_SUPPORT}
          target="_blank"
          rel="noreferrer"
          className={SECONDARY_CTA}
        >
          {copy.telegram}
        </a>
        <button type="button" onClick={onClose} className={TERTIARY_TEXT}>
          {copy.close}
        </button>
      </ResultScreen>
    );
  } else if (
    stage === 'underpaid' ||
    stage === 'expired' ||
    stage === 'error' ||
    stage === 'unavailable'
  ) {
    const title =
      stage === 'underpaid'
        ? copy.underpaidTitle
        : stage === 'expired'
          ? copy.expiredTitle
          : stage === 'unavailable'
            ? copy.unavailableTitle
            : copy.errorTitle;
    const body =
      stage === 'underpaid'
        ? copy.underpaidBody
        : stage === 'expired'
          ? copy.expiredBody
          : stage === 'unavailable'
            ? copy.unavailableBody
            : errorText || copy.errorBody;

    content = (
      <ResultScreen
        tone="warning"
        icon={<AlertCircle size={24} strokeWidth={1.8} />}
        title={title}
        body={body}
      >
        <button type="button" onClick={resetToForm} className={PRIMARY_CTA}>
          {stage === 'expired' || stage === 'underpaid' ? copy.newInvoice : copy.retry}
        </button>
        <a
          href={TELEGRAM_SUPPORT}
          target="_blank"
          rel="noreferrer"
          className={SECONDARY_CTA}
        >
          {copy.telegram}
        </a>
      </ResultScreen>
    );
  } else {
    content = (
      <div className="grid gap-5 md:grid-cols-[280px_minmax(0,1fr)] md:gap-6">
        <aside className="order-2 md:order-1 md:border-r md:border-agentos-line md:pr-5">
          {methods}
        </aside>

        <section className="order-1 min-w-0 md:order-2">
          <div className="rounded-agentos border border-agentos-line bg-agentos-bg p-4 sm:p-5">
            {stage === 'invoice' && invoice ? (
              <InvoicePanel
                copy={copy}
                invoice={invoice}
                secondsLeft={secondsLeft}
                statusNote={statusNote}
                copied={copied}
                cancelling={cancelling}
                cancelError={cancelError}
                headingRef={headingRef}
                onCopy={() => void handleCopy()}
                onCancel={() => void handleCancel()}
              />
            ) : (
              <CheckoutForm
                copy={copy}
                planTitle={planTitle}
                planAmount={planAmount}
                planDescription={planDescription}
                email={email}
                consent={consent}
                fieldError={fieldError}
                creating={stage === 'creating'}
                headingRef={headingRef}
                onEmailChange={(value) => {
                  setEmail(value);
                  if (fieldError) setFieldError('');
                }}
                onConsentChange={(value) => {
                  setConsent(value);
                  if (fieldError) setFieldError('');
                }}
                onSubmit={handleSubmit}
              />
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <>
      {/* Постоянная live-область: монтируется один раз и переживает смену
          «форма → счёт → оплачено», поэтому смена статуса реально читается. */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {content}
    </>
  );
}
