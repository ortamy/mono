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
import { turnoverBands } from '@/lib/turnover';
import { GOALS, trackGoal } from '@/lib/metrika';
import type { AgentsLang } from '@/lib/locale';

/** Telegram-хэндл для запасного канала: заявка не должна потеряться, если API упал. */
const HANDLE = 'ortamy';

type Status = 'idle' | 'sending' | 'sent' | 'error';

const FORM_COPY: Record<AgentsLang, {
  sentTitle: string;
  sentLead: string;
  name: string;
  namePh: string;
  phone: string;
  phonePh: string;
  telegram: string;
  telegramPh: string;
  turnover: string;
  turnoverHint: string;
  turnoverError: string;
  task: string;
  taskPh: string;
  consent: string;
  privacy: string;
  submit: string;
  sending: string;
  consentError: string;
  sendError: string;
  telegramCta: string;
  fallbackLead: string;
  /** Quiz copy */
  sphere: string;
  sphereOptions: string;
  dailyChats: string;
  dailyChatsOptions: string;
  knowledgeBase: string;
  knowledgeBaseOptions: string;
}> = {
  ru: {
    sentTitle: 'Заявка у меня. Отвечу в течение дня.',
    sentLead: 'Напишу в указанный контакт и предложу сценарий агента, сроки и оценку — до оплаты диагностики.',
    name: 'Имя',
    namePh: 'Как к вам обращаться',
    phone: 'Телефон',
    phonePh: '+7…',
    telegram: 'Telegram (опц.)',
    telegramPh: '@username',
    turnover: 'Оборот или команда',
    turnoverHint: 'Нужен, чтобы понять масштаб: сколько обращений, лидов или SKU агент будет обслуживать.',
    turnoverError: 'Выберите диапазон',
    task: 'Какой агент нужен',
    taskPh: 'Например: агент поддержки для магазина, отвечает в Telegram и на сайте',
    consent: 'Я согласен на обработку персональных данных согласно',
    privacy: 'политике',
    submit: 'Оставить заявку',
    sending: 'Отправляем…',
    consentError: 'Отметьте согласие на обработку персональных данных.',
    sendError: 'Не удалось отправить заявку. Напишите в Telegram — текст уже заполнен.',
    telegramCta: 'Написать в Telegram',
    fallbackLead: 'Заявка на AI-агента (/agents)',
    sphere: 'Сфера бизнеса',
    sphereOptions: 'E-commerce, Услуги, SaaS, Другое',
    dailyChats: 'Обращений в день',
    dailyChatsOptions: '1-10, 10-50, 50-200, 200+',
    knowledgeBase: 'Есть база знаний (FAQ/1C)?',
    knowledgeBaseOptions: 'Да, Нет',
  },
  en: {
    sentTitle: 'Got it. I will reply within a day.',
    sentLead: 'I will write to the contact you left with a scenario, timeline, and estimate — before any diagnostic fee.',
    name: 'Name',
    namePh: 'How should I address you',
    phone: 'Phone',
    phonePh: '+1…',
    telegram: 'Telegram (opt.)',
    telegramPh: '@username',
    turnover: 'Revenue or team size',
    turnoverHint: 'Helps size the work: how many tickets, leads, or SKUs the agent will cover.',
    turnoverError: 'Pick a range',
    task: 'Which agent do you need',
    taskPh: 'e.g. a support agent for the store, answering in Telegram and on the site',
    consent: 'I agree to personal data processing as described in the',
    privacy: 'privacy policy',
    submit: 'Send request',
    sending: 'Sending…',
    consentError: 'Please accept personal data processing.',
    sendError: 'Could not send the request. Message me on Telegram — the text is already filled in.',
    telegramCta: 'Message on Telegram',
    fallbackLead: 'AI agent request (/en/agents)',
  },
};

export default function AgentContactForm({ lang = 'ru' }: { lang?: AgentsLang }) {
  const copy = FORM_COPY[lang];
  const bands = turnoverBands(lang);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [telegram, setTelegram] = useState('');
  const [sphere, setSphere] = useState('');
  const [dailyChats, setDailyChats] = useState('');
  const [knowledgeBase, setKnowledgeBase] = useState('');
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [errorText, setErrorText] = useState('');
  const [turnoverError, setTurnoverError] = useState('');

  const fallbackUrl = `https://t.me/${HANDLE}?text=${encodeURIComponent(
    [
      copy.fallbackLead,
      `${copy.name}: ${name || '—'}`,
      `${copy.phone}: ${phone || '—'}`,
      `Telegram: ${telegram || '—'}`,
      `${copy.turnover}: ${turnover || '—'}`,
      `${copy.task}: ${task || '—'}`,
    ].join('\n'),
  )}`;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!turnover) {
      setTurnoverError(copy.turnoverError);
      return;
    }
    setTurnoverError('');
    if (!consent) {
      setStatus('idle');
      setErrorText(copy.consentError);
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
        setErrorText(result?.error ?? copy.sendError);
        return;
      }
      setStatus('sent');
      // Цель ставим только после подтверждённого 200 от /api/lead, иначе в
      // статистику попадут отказы и перезагрузки страницы.
      trackGoal(GOALS.leadSubmit, { source: 'agents' });
    } catch {
      setStatus('error');
      setErrorText(copy.sendError);
    }
  }

  if (status === 'sent') {
    return (
      <div className="d-card p-6 sm:p-8" role="status">
        <h3 className="text-[18px] font-semibold tracking-[-0.4px] text-[var(--d-ink)]">
          {copy.sentTitle}
        </h3>
        <p className="mt-2 text-[14px] leading-[1.6] d-muted">
          {copy.sentLead}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="d-card p-6 sm:p-8">
      <div className="grid gap-4 space-y-0 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="ag-name" className="d-label text-sm font-medium">{copy.name}</label>
          <input
            id="ag-name" name="name" type="text" required value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={copy.namePh}
            className="d-input h-12 py-4 text-base"
          />
        </div>

        <div>
          <label htmlFor="ag-phone" className="d-label text-sm font-medium">{copy.phone}</label>
          <input
            id="ag-phone" name="phone" type="tel" required value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={copy.phonePh}
            className="d-input h-12 py-4 text-base"
          />
        </div>

        <div>
          <label htmlFor="ag-telegram" className="d-label text-sm font-medium">{copy.telegram}</label>
          <input
            id="ag-telegram" name="telegram" type="text" value={telegram}
            onChange={(e) => setTelegram(e.target.value)}
            placeholder="@username"
            className="d-input h-12 py-4 text-base"
          />
        </div>

        <div className="sm:col-span-2">
          <fieldset>
            <legend className="d-label text-sm font-medium">{copy.turnover}</legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {bands.map((band) => {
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
              {copy.turnoverHint}
            </p>
            {turnoverError && (
              <p role="alert" className="mt-1.5 text-[13px] leading-[1.5] text-red-500">
                {turnoverError}
              </p>
            )}
          </fieldset>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="ag-task" className="d-label text-sm font-medium">{copy.task}</label>
          <textarea
            id="ag-task" name="message" value={task}
            onChange={(e) => setTask(e.target.value)}
            placeholder={copy.taskPh}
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
          {copy.consent}{' '}
          <Link href="/privacy" className="text-[var(--d-ink)] underline underline-offset-2">{copy.privacy}</Link>
        </label>
      </div>

      <button
        type="submit"
        disabled={status === 'sending'}
        className="d-btn d-btn-primary mt-5 h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold disabled:opacity-60"
      >
        {status === 'sending' ? copy.sending : copy.submit}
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
            {copy.telegramCta}
          </a>
        </div>
      )}
    </form>
  );
}
