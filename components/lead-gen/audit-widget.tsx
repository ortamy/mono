'use client';

/**
 * Hero-виджет бесплатного AEO-аудита.
 *
 * Парадигма выдачи результата — модалка, а не карточка под полем. На странице
 * остаётся только командная строка (`input` + «Проверить сайт»), потому что в
 * hero единственное действие первого экрана — ввести URL. Как только человек
 * нажал кнопку, открывается центрированная модалка (`audit-result-modal.tsx`):
 * оверлей затемняет фон, скролл блокируется, внутри — сканер, затем оценка,
 * три проблемы, категории и жёсткий оффер с ценой и сроком.
 *
 * Здесь живёт транспорт и состояние, а не разметка результата:
 *   • submit → `POST /api/ai-search/audit/` (контракт не менялся);
 *   • минимальное время сканирования (2.4 s) — чтобы ответ из кэша не мигал;
 *   • закрытие модалки (Esc, оверлей, крестик) сбрасывает виджет в idle и
 *     очищает поле, чтобы можно было проверить другой сайт.
 *
 * Данные приходят только из API; локального «демо-скора» здесь нет. Скоринг
 * считает сервер (`lib/aeo-audit`), поэтому подменить его в браузере нельзя.
 */

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ArrowRight } from 'lucide-react';

import { AUDIT_UI, type AuditLang } from '@/data/ai-audit';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import { cn } from '@/lib/utils';
import type { AuditUiStatus } from '@/components/lead-gen/audit-result-modal';

/**
 * Модалка результата тянет за собой отчёт, экспорт PNG/PDF, апселл конкурента
 * и шаг чекаута — самый тяжёлый кусок виджета. Hero главной и /ai-search должен
 * отдавать только командную строку, поэтому модалка живёт в отдельном чанке:
 * сначала рисуется поле и кнопка, чанк грузится при первом открытии, а в
 * серверном HTML его нет вовсе (`ssr: false`).
 *
 * Отдельный плюс: `AuditWidget` остаётся серверно-рендерящимся, поэтому поле
 * ввода есть в HTML сразу — это первый экран, и LCP/CLS не зависят от JS модалки.
 */
const AuditResultModal = dynamic(() => import('@/components/lead-gen/audit-result-modal'), {
  ssr: false,
});

/**
 * Минимальная длительность состояния «сканирую».
 *
 * Ответ из кэша приходит за 100–300 мс; без нижней границы модалка мигала бы
 * загрузкой на один кадр. Это задержка показа, а не запроса: таймауты и сам
 * API не меняются.
 */
const MIN_SCAN_MS = 2400;

const PRIMARY_CTA =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-sm font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

/** Ждём `ms` или сигнал отмены — что наступит раньше. */
function waitFor(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    let timer = 0;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };

    timer = window.setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

export default function AuditWidget({ lang }: { lang: AuditLang }) {
  const copy = AUDIT_UI[lang];
  const [status, setStatus] = useState<AuditUiStatus>('idle');
  const [open, setOpen] = useState(false);
  /**
   * Модалка монтируется при первом открытии и остаётся в дереве до конца жизни
   * виджета: так её чанк не попадает на первый экран, а анимация закрытия Radix
   * не обрывается — размонтирование «на лету» съедало выход.
   */
  const [everOpened, setEverOpened] = useState(false);
  const [url, setUrl] = useState('');
  const [result, setResult] = useState<AuditResponse | null>(null);
  const [errorText, setErrorText] = useState('');
  /** Ошибка пустого поля живёт в форме, а не в модалке: модалку для неё открывать не за чем. */
  const [hint, setHint] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  async function runAudit(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      setHint(copy.errorHint);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErrorText('');
    setResult(null);
    setStatus('scanning');
    const startedAt = Date.now();

    try {
      // Слэш в конце обязателен: next.config.mjs держит trailingSlash.
      const response = await fetch('/api/ai-search/audit/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => null)) as
        | AuditResponse
        | { ok: false; error?: string }
        | null;

      // Модалку закрыли, пока шёл запрос: состояние уже сброшено, результат
      // показывать некуда.
      if (controller.signal.aborted) return;

      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_SCAN_MS) await waitFor(MIN_SCAN_MS - elapsed, controller.signal);
      if (controller.signal.aborted) return;

      if (!response.ok || !data || !('ok' in data) || data.ok !== true) {
        // Роут отвечает по-русски и иногда с конкретной причиной (кривой URL,
        // 429 с Retry-After): на RU-странице показываем её, на EN — свой текст,
        // чтобы в английском интерфейсе не всплывала кириллица.
        const failure = data && 'ok' in data && data.ok === false ? data : null;
        const detail = failure && typeof failure.error === 'string' ? failure.error.trim() : '';
        setErrorText(lang === 'ru' && detail ? detail : copy.errorHint);
        setStatus('error');
        return;
      }

      setResult(data);
      setStatus('result');
    } catch {
      if (controller.signal.aborted) return;

      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_SCAN_MS) await waitFor(MIN_SCAN_MS - elapsed, controller.signal);
      if (controller.signal.aborted) return;

      setErrorText(copy.errorHint);
      setStatus('error');
    }
  }

  /**
   * Закрытие модалки — единственный путь сброса. Esc, клик по оверлею и
   * крестик приходят сюда через `onOpenChange(false)`, поэтому все три способа
   * одинаково возвращают форму в исходное состояние с пустым URL.
   */
  function reset() {
    abortRef.current?.abort();
    abortRef.current = null;
    setResult(null);
    setErrorText('');
    setStatus('idle');
    setOpen(false);
    setUrl('');
    setHint('');
  }

  function handleOpenChange(next: boolean) {
    if (next) {
      setOpen(true);
      setEverOpened(true);
      return;
    }
    reset();
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!url.trim()) {
      setHint(copy.errorHint);
      return;
    }
    setHint('');
    setOpen(true);
    setEverOpened(true);
    void runAudit(url);
  }

  function handleUrlChange(event: React.ChangeEvent<HTMLInputElement>) {
    setUrl(event.target.value);
    if (hint) setHint('');
  }

  function handleRetry() {
    if (!url.trim()) {
      reset();
      return;
    }
    void runAudit(url);
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="w-full">
        <h2 className="sr-only">{copy.title}</h2>
        <label htmlFor="aeo-audit-url" className="sr-only">
          {copy.urlLabel}
        </label>

        <div className="flex flex-col gap-2 rounded-agentos border border-agentos-line bg-agentos-card p-2 transition-colors focus-within:border-[var(--mono-line-strong)] sm:flex-row sm:items-center">
          <input
            id="aeo-audit-url"
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            value={url}
            onChange={handleUrlChange}
            placeholder={copy.placeholder}
            aria-invalid={hint ? true : undefined}
            aria-describedby={hint ? 'aeo-audit-error' : undefined}
            className="h-12 w-full min-w-0 rounded-control bg-transparent px-4 text-body-lg text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card sm:flex-1"
          />
          <button type="submit" className={cn(PRIMARY_CTA, 'h-12 w-full shrink-0 px-6 text-ui sm:w-auto')}>
            {copy.submit}
            <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </div>

        {hint ? (
          <p
            id="aeo-audit-error"
            role="alert"
            className="mt-3 text-center text-caption text-agentos-muted"
          >
            {hint}
          </p>
        ) : null}

        <p className="mt-3 text-center text-caption text-agentos-subtle">{copy.urlHint}</p>
        <p className="mt-1 text-center text-meta text-agentos-subtle">{copy.disclaimer}</p>
      </form>

      {everOpened ? (
        <AuditResultModal
          // Шаг чекаута живёт внутри модалки; пересоздаём её на каждое открытие,
          // чтобы новый аудит не унаследовал `view: 'checkout'` от прошлого.
          key={open ? 'open' : 'closed'}
          lang={lang}
          open={open}
          status={status}
          url={url}
          result={result}
          errorText={errorText}
          onOpenChange={handleOpenChange}
          onRetry={handleRetry}
        />
      ) : null}
    </>
  );
}
