'use client';

import { useEffect, useRef } from 'react';

import { REFERRAL_PARAM, normalizeReferralCodeOrNull } from '@/lib/affiliate';
import { publicPath } from '@/lib/site';

/**
 * Учёт перехода по партнёрской ссылке.
 *
 * Саму cookie `mono_ref` ставит proxy.ts — на серверном рантайме. Этот
 * компонент нужен только для счётчика кликов: он ничего не рендерит и молча
 * отправляет POST, если в адресе есть `?ref=`.
 *
 * Почему не useSearchParams: на статической странице он требует Suspense-
 * границы и переводит всю страницу в CSR. `window.location.search` читается в
 * эффекте — тот же результат без побочных эффектов для сборки.
 *
 * Если API нет (статическая витрина), fetch вернёт 404 — ошибку глотаем:
 * аналитика не должна быть заметна посетителю.
 */

export default function RefCapture() {
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;

    const params = new URLSearchParams(window.location.search);
    const code = normalizeReferralCodeOrNull(params.get(REFERRAL_PARAM));
    if (!code) return;

    sent.current = true;

    void fetch(`${publicPath('/api/affiliate/click')}/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, path: window.location.pathname }),
      cache: 'no-store',
      keepalive: true,
    }).catch(() => undefined);
  }, []);

  return null;
}
