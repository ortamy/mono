'use client';

/**
 * «Оплатить криптой»: счёт в USDT/USDC через Confirmo и переход на hosted
 * checkout провайдера.
 *
 * Почему отдельный компонент, а не ссылка на /pricing: оплата криптой — это не
 * навигация по сайту, а серверный вызов с сессией кабинета. Ссылка на страницу
 * тарифов уже есть рядом и остаётся основным путём; крипта — вторичный, для
 * тех, кто платит не картой.
 *
 * Кнопка никогда не уводит на непроверенный адрес: `invoiceUrl` приходит с
 * сервера, но `window.location.assign` выполнил бы и `javascript:`/`data:` URL —
 * поэтому перед переходом проверяется схема https.
 *
 * В мок-режиме (статический экспорт на GitHub Pages) серверных роутов нет:
 * `fetch` вернул бы 404, и это выглядело бы как поломка. Поэтому сессия
 * проверяется до запроса, а клиент получает честное объяснение, где оплатить.
 */

import { useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { WidgetPlan } from '@/data/agent-packages';
import { sessionMode, sessionToken } from '@/lib/accounts/browser';
import { cn } from '@/lib/utils';
import { useDashboardI18n } from './i18n';

/**
 * Канонические id тарифов: те же, что в каталоге (`WidgetPlan['id']`), потому
 * что сервер принимает их без алиасов (`starter`/`premium` — только на всякий
 * случай). Список не дублируется строкой, чтобы не разъехаться с каталогом.
 */
export type CryptoPlanId = WidgetPlan['id'];

interface CryptoPayButtonProps {
  planId?: CryptoPlanId;
  /** Подпись кнопки: по умолчанию словарная «Оплатить криптой». */
  label?: string;
  variant?: 'primary' | 'outline';
  className?: string;
}

/**
 * Адрес hosted checkout перед переходом.
 *
 * Снаружи допустим только https. Исключение одно и симметрично серверному
 * (lib/payments/confirmo.ts): http на loopback — это локальный mock Confirmo, и
 * без него редирект нельзя проверить офлайн вообще никак. Любой другой
 * `http:`/`javascript:`/`data:` отбрасываем: `window.location.assign` выполнил бы
 * и такой адрес.
 */
function isSafeCheckoutUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value === '') return false;

  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return true;
    if (url.protocol !== 'http:') return false;
    return url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';
  } catch {
    return false;
  }
}

/**
 * Ответ POST /api/payments/confirmo/create — только те поля, которые читает
 * кнопка. `ok:false` приходит с 400/401/429/502/503 и содержит `error`.
 */
interface CreateInvoiceResponse {
  ok?: boolean;
  invoiceUrl?: string;
  invoiceId?: string;
  plan?: string;
  amount?: number;
  currency?: 'USDT' | 'USDC';
  error?: string;
  code?: string;
}

type Feedback = { tone: 'note' | 'error'; text: string };

const CREATE_INVOICE_PATH = '/api/payments/confirmo/create';

/**
 * Текст ошибки из ответа сервера. Достаётся только поле `error`: тело ответа
 * может содержать служебные поля и трейсы, которым не место в интерфейсе.
 */
function serverErrorText(payload: CreateInvoiceResponse | null): string | null {
  const text = typeof payload?.error === 'string' ? payload.error.trim() : '';
  return text ? text.slice(0, 200) : null;
}

export function CryptoPayButton({
  planId = 'start',
  label,
  variant = 'primary',
  className,
}: CryptoPayButtonProps) {
  const { t } = useDashboardI18n();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  // Ref, а не только state: два клика подряд успевают пройти до ре-рендера,
  // и второй запрос создал бы второй счёт на того же клиента.
  const pendingRef = useRef(false);

  async function handlePay() {
    if (pendingRef.current) return;

    const token = sessionToken();
    if (!token || sessionMode() === 'mock') {
      // Статическая витрина: роутов нет, и запрос был бы заведомо битым.
      setFeedback({ tone: 'note', text: t.trial.cryptoMock });
      return;
    }

    pendingRef.current = true;
    setPending(true);
    setFeedback(null);

    try {
      const response = await fetch(CREATE_INVOICE_PATH, {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ planId }),
      });

      let payload: CreateInvoiceResponse | null = null;
      try {
        payload = (await response.json()) as CreateInvoiceResponse;
      } catch {
        // Статический хостинг на 404 отдаёт HTML: это не ошибка формата ответа,
        // а отсутствие роута — обрабатываем ниже как обычный сбой.
        payload = null;
      }

      if (!response.ok || payload?.ok === false) {
        // 503/NOT_CONFIGURED — не ошибка клиента, а выключенный шлюз: у этого
        // состояния своя формулировка, чтобы человек не искал проблему у себя.
        const unconfigured = response.status === 503 || payload?.code === 'NOT_CONFIGURED';
        setFeedback({
          tone: 'error',
          text: unconfigured ? t.trial.cryptoUnavailable : (serverErrorText(payload) ?? t.trial.cryptoError),
        });
        return;
      }

      const invoiceUrl = payload?.invoiceUrl;
      // Схему проверяем до перехода: значение приходит с сервера, но клиент не
      // должен доводить до навигации любой присланный адрес.
      if (!isSafeCheckoutUrl(invoiceUrl)) {
        setFeedback({ tone: 'error', text: t.trial.cryptoError });
        return;
      }

      // Hosted checkout: уводим на страницу провайдера, кабинет остаётся в
      // истории браузера — возврат клиенту объясняет сама страница оплаты.
      window.location.assign(invoiceUrl);
    } catch {
      setFeedback({ tone: 'error', text: t.trial.cryptoError });
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  return (
    <span className={cn('inline-flex flex-col items-start gap-1.5', className)}>
      <button
        type="button"
        onClick={() => void handlePay()}
        disabled={pending}
        aria-busy={pending}
        className={cn(
          'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control px-3.5 text-[13px] font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
          'disabled:cursor-not-allowed disabled:opacity-60',
          variant === 'primary'
            ? 'bg-agentos-ink text-white hover:bg-agentos-graphite'
            : 'border border-agentos-line bg-agentos-card text-agentos-ink hover:bg-agentos-soft',
        )}
      >
        {pending && <Loader2 size={13} strokeWidth={1.8} className="animate-spin" aria-hidden="true" />}
        {pending ? t.trial.cryptoPending : (label ?? t.trial.cryptoCta)}
      </button>

      {/* Сообщение рядом с кнопкой, а не alert-ом: сбой выставления счёта не
          должен вставать поперёк работы в кабинете. role="status" читается
          скринридером и не перебивает текущее действие. Ширину не фиксируем:
          обёртка сжимается по строке, и длинный текст сервера переносится, а не
          вылезает за карточку на узком экране. */}
      {feedback && (
        <span
          role="status"
          aria-live="polite"
          className={cn(
            'text-[11px] leading-[1.5]',
            feedback.tone === 'error' ? 'text-agentos-down' : 'text-agentos-subtle',
          )}
        >
          {feedback.text}
        </span>
      )}
    </span>
  );
}
