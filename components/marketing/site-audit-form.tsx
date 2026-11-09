'use client';

/**
 * Лид-магнит «Аудит сайта» на главной.
 *
 * Отчёт пока мок: настоящего парсера ещё нет, поэтому форма ничего не
 * отправляет — только нормализует URL и раскрывает заранее написанный разбор.
 * Когда появится бэкенд, меняется одна функция `buildReport`, а разметка
 * результата и CTA на /audit остаются прежними.
 *
 * Форма живёт в клиентском компоненте, потому что главная — серверная:
 * интерактивность (ввод, состояние «проверяем», сброс) тянет 'use client'
 * только на этот блок, а не на всю страницу.
 */

import { useId, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Globe, Search, TriangleAlert } from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

type Status = 'idle' | 'checking' | 'done';

/** Что «нашёл» мок-парсер: две проблемы и вывод. Тексты — обещание продукта. */
const FINDINGS = [
  {
    title: 'Нет онлайн-записи',
    detail: 'Клиент готов записаться, но вынужден звонить. Часть людей уходит к тем, у кого есть кнопка «Записаться».',
  },
  {
    title: 'Медленная загрузка',
    detail: 'Первые секунды — самые дорогие: посетитель не дождался и закрыл вкладку, а вы заплатили за клик.',
  },
] as const;

const SUMMARY = 'Ваш сайт теряет клиентов: нет онлайн-записи, медленная загрузка. AI-консьерж решает это.';

/**
 * Приводит ввод к домену: «company.ge», «https://company.ge/цены» и
 * « www.company.ge » должны дать одно и то же. Пустая строка и строка без
 * точки (не похожая на домен) отсекаются — иначе в отчёте будет «сайт сайт».
 */
function normalizeUrl(raw: string): string | null {
  const value = raw.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  const host = value.split(/[/?#]/)[0].toLowerCase();

  if (!host || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host)) return null;
  return host;
}

export default function SiteAuditForm() {
  const inputId = useId();
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [site, setSite] = useState('');

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const host = normalizeUrl(url);
    if (!host) {
      setError('Похоже, это не адрес сайта. Пример: company.ge');
      setStatus('idle');
      return;
    }

    setError('');
    setSite(host);
    setStatus('checking');

    // Мок-задержка: отчёт должен выглядеть как результат проверки, а не как
    // мгновенно подставленный текст. Никаких запросов — статике бэкенд не нужен.
    window.setTimeout(() => setStatus('done'), 900);
  }

  function reset() {
    setStatus('idle');
    setError('');
    setSite('');
  }

  if (status === 'done') {
    return (
      <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8" role="status">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] text-agentos-muted">
            <Globe size={12} strokeWidth={1.7} aria-hidden="true" />
            {site}
          </span>
          <span className="text-[11px] uppercase tracking-[0.08em] text-agentos-faint">Демо-отчёт</span>
        </div>

        <h3 className="mt-4 text-[19px] font-semibold leading-[1.3] tracking-[-0.5px] text-agentos-ink sm:text-[21px]">
          {SUMMARY}
        </h3>

        <ul className="mt-6 space-y-4">
          {FINDINGS.map((finding) => (
            <li key={finding.title} className="flex gap-3">
              <span
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-graphite"
                aria-hidden="true"
              >
                <TriangleAlert size={13} strokeWidth={1.7} />
              </span>
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-agentos-ink">{finding.title}</p>
                <p className="mt-1 text-[13px] leading-[1.6] text-agentos-muted">{finding.detail}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-col gap-3 border-t border-agentos-line pt-6 sm:flex-row">
          <Link
            href="/audit"
            className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-white transition-colors hover:bg-agentos-graphite"
          >
            Получить аудит
            <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line px-5 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
          >
            Другой сайт
          </button>
        </div>

        <p className="mt-3 text-[11px] leading-[1.5] text-agentos-faint">
          Отчёт демонстрационный: в полной версии — разбор воронки, цены и скорости по вашим страницам.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8"
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink"
          aria-hidden="true"
        >
          <Search size={16} strokeWidth={1.6} />
        </span>
        <div>
          <h3 className="text-[17px] font-semibold leading-[1.3] tracking-[-0.4px] text-agentos-ink">
            Бесплатный аудит сайта
          </h3>
          <p className="mt-1 max-w-[440px] text-[13px] leading-[1.6] text-agentos-muted">
            Покажу, где вы теряете заявки, — за пару минут и без звонков.
          </p>
        </div>
      </div>

      <div className="mt-5">
        <label htmlFor={inputId} className="mb-1.5 block text-[13px] font-medium text-agentos-ink">
          Введите URL сайта
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={inputId}
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
              if (error) setError('');
            }}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? `${inputId}-error` : undefined}
            placeholder="company.ge"
            /* w-full на мобильном обязателен: в колоночном flex `flex-1` задаёт
               не ширину, а высоту, и поле сжималось до 19px. */
            className={`h-11 w-full rounded-control border bg-agentos-card px-3 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none sm:min-w-0 sm:flex-1 ${
              error ? 'border-agentos-down' : 'border-agentos-line'
            }`}
          />
          <button
            type="submit"
            disabled={status === 'checking'}
            aria-live="polite"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-wait disabled:opacity-70"
          >
            {status === 'checking' ? (
              <>
                <ThinkingOrb state="searching" size={20} label="Проверяем сайт" decorative />
                Проверяем…
              </>
            ) : (
              'Проверить сайт'
            )}
          </button>
        </div>
        {error && (
          <p id={`${inputId}-error`} className="mt-1.5 text-[12px] text-agentos-down" role="alert">
            {error}
          </p>
        )}
      </div>

      <ul className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-agentos-muted">
        {['Без карты и звонков', 'Отчёт за 2 минуты', 'Один сайт — бесплатно'].map((item) => (
          <li key={item} className="inline-flex items-center gap-1.5">
            <Check size={13} strokeWidth={2} className="text-agentos-ink" aria-hidden="true" />
            {item}
          </li>
        ))}
      </ul>
    </form>
  );
}
