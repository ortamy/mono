'use client';

import { useState } from 'react';

/**
 * Форма брони на демо-сайтах (/demo/guesthouse, /demo/dentist,
 * /demo/autoservice).
 *
 * Раньше это был нативный `<form action="/api/lead/" method="POST">`: браузер
 * отправлял `application/x-www-form-urlencoded`, а роут читает `req.json()` —
 * каждая заявка гарантированно получала 400 и сырой JSON вместо «спасибо»
 * (P0-06 из аудита). Теперь отправляем JSON через fetch и показываем
 * success/error, как остальные формы сайта.
 *
 * Поля маппятся в схему роута: `name` и `phone` — обязательные, даты уходят в
 * `product`, потому что отдельной колонки под бронь в лидах нет. Источник —
 * `demo`: он не участвует в расчёте экономии маркетплейса и не требует оборота.
 */

interface DemoBookingFormProps {
  /** Подпись кнопки из конфига ниши. */
  cta: string;
  /** Плейсхолдер поля с датами: у отеля «12–14 ноября», у клиники — время. */
  datePlaceholder?: string;
}

export default function DemoBookingForm({ cta, datePlaceholder }: DemoBookingFormProps) {
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const phone = String(form.get('phone') ?? '').trim();
    const dates = String(form.get('dates') ?? '').trim();

    setStatus('sending');
    setError('');

    try {
      const response = await fetch('/api/lead/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          phone,
          // Оборот для демо-брони не нужен: схема роута разрешает пустое
          // значение только для source='demo'.
          turnover: '',
          product: dates ? `Даты и пожелания: ${dates}` : 'Демо-бронирование',
          source: 'demo',
        }),
      });

      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || data?.ok !== true) {
        throw new Error(data?.error || 'Не удалось отправить заявку. Попробуйте ещё раз.');
      }

      setStatus('sent');
    } catch (submitError) {
      setStatus('idle');
      setError(submitError instanceof Error ? submitError.message : 'Не удалось отправить заявку.');
    }
  }

  if (status === 'sent') {
    return (
      <p role="status" className="max-w-md rounded-xl border border-agentos-line bg-agentos-card px-4 py-5 text-agentos-ink">
        Спасибо! Заявка отправлена — администратор свяжется с вами.
      </p>
    );
  }

  return (
    <form className="space-y-4 max-w-md" onSubmit={handleSubmit} noValidate>
      <input
        type="text"
        name="name"
        required
        autoComplete="name"
        className="w-full rounded-xl border border-agentos-line bg-agentos-card px-4 py-3 text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus:border-agentos-ink transition-colors"
        placeholder="Ваше имя"
      />
      <input
        type="tel"
        name="phone"
        required
        autoComplete="tel"
        inputMode="tel"
        className="w-full rounded-xl border border-agentos-line bg-agentos-card px-4 py-3 text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus:border-agentos-ink transition-colors"
        placeholder="Телефон или WhatsApp"
      />
      <input
        type="text"
        name="dates"
        className="w-full rounded-xl border border-agentos-line bg-agentos-card px-4 py-3 text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus:border-agentos-ink transition-colors"
        placeholder={datePlaceholder ?? 'Удобные даты'}
      />
      <button
        type="submit"
        disabled={status === 'sending'}
        className="w-full rounded-full bg-agentos-ink px-6 py-3 text-sm font-medium text-agentos-bg hover:bg-agentos-graphite transition-colors disabled:cursor-not-allowed disabled:opacity-60"
      >
        {status === 'sending' ? 'Отправляем…' : cta}
      </button>
      {error ? (
        <p role="alert" className="text-sm leading-snug text-agentos-down">
          {error}
        </p>
      ) : null}
    </form>
  );
}
