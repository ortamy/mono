/**
 * Форма заявки на сборку AI-агента (/agents).
 *
 * Роут тот же, что у главной и /audit (POST /api/lead): отдельный API не
 * нужен. Отличие — поле source: 'agents'. По нему роут помечает воронку и не
 * подставляет в уведомление «потенциальную экономию маркетплейса», которая к
 * агентам не относится.
 *
 * На статическом хостинге (GitHub Pages, output: 'export') /api/lead нет:
 * fetch падает, и форма показывает кнопку «Написать в Telegram» с уже
 * собранным текстом заявки — лид не теряется.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { TURNOVER_BANDS } from '@/lib/turnover';
import { GOALS, trackGoal } from '@/lib/metrika';

/** Telegram-хэндл для запасного канала: заявка не должна потеряться, если API упал. */
const HANDLE = 'ortamy';

type Status = 'idle' | 'sending' | 'sent' | 'error';

export default function AgentContactForm() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [telegram, setTelegram] = useState('');
  const [turnover, setTurnover] = useState('');
  const [task, setTask] = useState('');
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [errorText, setErrorText] = useState('');
  const [turnoverError, setTurnoverError] = useState('');

  const fallbackUrl = `https://t.me/${HANDLE}?text=${encodeURIComponent(
    [
      'Заявка на AI-агента (/agents)',
      `Имя: ${name || '—'}`,
      `Телефон: ${phone || '—'}`,
      `Telegram: ${telegram || '—'}`,
      `Оборот: ${turnover || '—'}`,
      `Задача: ${task || '—'}`,
    ].join('\n'),
  )}`;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!turnover) {
      setTurnoverError('Выберите диапазон');
      return;
    }
    setTurnoverError('');
    if (!consent) {
      setStatus('idle');
      setErrorText('Отметьте согласие на обработку персональных данных.');
      return;
    }
    setStatus('sending');
    setErrorText('');

    try {
      // Слэш в конце обязателен: next.config.mjs держит trailingSlash. Без него
      // Next отвечает 308, а редирект теряет тело POST — заявка превращается
      // в 405, поэтому адрес указываем ровно таким.
      const response = await fetch('/api/lead/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, telegram, turnover, product: task, source: 'agents' }),
      });

      const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !result?.ok) {
        setStatus('error');
        setErrorText(result?.error ?? 'Не удалось отправить заявку. Напишите в Telegram — текст уже заполнен.');
        return;
      }
      setStatus('sent');
      // Цель ставим только после подтверждённого 200 от /api/lead, иначе в
      // статистику попадут отказы и перезагрузки страницы.
      trackGoal(GOALS.leadSubmit, { source: 'agents' });
    } catch {
      setStatus('error');
      setErrorText('Не удалось отправить заявку. Напишите в Telegram — текст уже заполнен.');
    }
  }

  if (status === 'sent') {
    return (
      <div className="d-card p-6 sm:p-8" role="status">
        <h3 className="text-[18px] font-semibold tracking-[-0.4px] text-[var(--d-ink)]">
          Заявка у меня. Отвечу в течение дня.
        </h3>
        <p className="mt-2 text-[14px] leading-[1.6] d-muted">
          Напишу в указанный контакт и предложу сценарий агента, сроки и оценку — до оплаты диагностики.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="d-card p-6 sm:p-8">
      <div className="grid gap-4 space-y-0 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="ag-name" className="d-label text-sm font-medium">Имя</label>
          <input
            id="ag-name" name="name" type="text" required value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Как к вам обращаться"
            className="d-input h-12 py-4 text-base"
          />
        </div>

        <div>
          <label htmlFor="ag-phone" className="d-label text-sm font-medium">Телефон</label>
          <input
            id="ag-phone" name="phone" type="tel" required value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+7…"
            className="d-input h-12 py-4 text-base"
          />
        </div>

        <div>
          <label htmlFor="ag-telegram" className="d-label text-sm font-medium">Telegram (опц.)</label>
          <input
            id="ag-telegram" name="telegram" type="text" value={telegram}
            onChange={(e) => setTelegram(e.target.value)}
            placeholder="@username"
            className="d-input h-12 py-4 text-base"
          />
        </div>

        <div className="sm:col-span-2">
          <fieldset>
            <legend className="d-label text-sm font-medium">Оборот или команда</legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {TURNOVER_BANDS.map((band) => {
                const id = `ag-turnover-${band.value}`;
                const checked = turnover === band.value;
                return (
                  <div key={band.value}>
                    <input
                      id={id}
                      name="turnover"
                      type="radio"
                      value={band.value}
                      checked={checked}
                      onChange={() => {
                        setTurnover(band.value);
                        setTurnoverError('');
                      }}
                      aria-describedby="ag-turnover-hint"
                      className="sr-only peer"
                    />
                    <label
                      htmlFor={id}
                      className={`block cursor-pointer rounded-lg border px-4 py-3 text-center text-sm transition-colors hover:border-[var(--d-ink)] hover:bg-[var(--d-soft)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--d-ink)] ${checked ? 'border-[var(--d-ink)] bg-[var(--d-soft)] font-medium text-[var(--d-ink)]' : 'border-[var(--d-line)] bg-transparent text-[var(--d-ink)]'}`}
                    >
                      {band.label}
                    </label>
                  </div>
                );
              })}
            </div>
            <p id="ag-turnover-hint" className="mt-1.5 text-[12px] leading-[1.5] d-faint">
              Нужен, чтобы понять масштаб: сколько обращений, лидов или SKU агент будет обслуживать.
            </p>
            {turnoverError && (
              <p role="alert" className="mt-1.5 text-[13px] leading-[1.5] text-red-500">
                {turnoverError}
              </p>
            )}
          </fieldset>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="ag-task" className="d-label text-sm font-medium">Какой агент нужен</label>
          <textarea
            id="ag-task" name="message" value={task}
            onChange={(e) => setTask(e.target.value)}
            placeholder="Например: агент поддержки для магазина, отвечает в Telegram и на сайте"
            className="d-input py-4 text-base"
          />
        </div>
      </div>

      <div className="mt-4 flex items-start gap-2.5">
        <input
          id="ag-consent"
          name="consent"
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          required
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--d-ink)]"
        />
        <label htmlFor="ag-consent" className="text-[13px] leading-[1.55] d-muted">
          Я согласен на обработку персональных данных согласно{' '}
          <Link href="/privacy" className="text-[var(--d-ink)] underline underline-offset-2">политике</Link>
        </label>
      </div>

      <button
        type="submit"
        disabled={status === 'sending'}
        className="d-btn d-btn-primary mt-5 h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold disabled:opacity-60"
      >
        {status === 'sending' ? 'Отправляем…' : 'Оставить заявку'}
      </button>

      {errorText && status !== 'error' && (
        <p className="mt-3 text-[13px] leading-[1.5] d-muted" role="alert">{errorText}</p>
      )}

      {status === 'error' && (
        <div className="mt-4" role="alert">
          <p className="text-[13px] leading-[1.5] d-muted">{errorText}</p>
          <a
            href={fallbackUrl}
            target="_blank"
            rel="noreferrer"
            className="d-btn d-btn-ghost mt-3 h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold"
          >
            Написать в Telegram
          </a>
        </div>
      )}
    </form>
  );
}
