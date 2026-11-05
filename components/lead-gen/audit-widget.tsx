'use client';

/**
 * Hero-виджет бесплатного AEO-аудита: idle → scanning → result.
 *
 * Данные приходят только из `POST /api/ai-search/audit`; локального «демо-скора»
 * здесь нет. Пока результата нет, страница показывает форму; после — оценку,
 * 7 категорий и три проблемы с ценой фикса в баллах.
 *
 * Компонент клиентский, но всё, что он рисует, — текст из `data/ai-audit.ts` и
 * числа от API. Скоринг живёт на сервере, поэтому подменить его в браузере
 * нельзя.
 */

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Loader2, RefreshCw } from 'lucide-react';

import {
  AUDIT_BAND_META,
  AUDIT_CATEGORY_META,
  AUDIT_CATEGORY_ORDER,
  AUDIT_CHECK_META,
  AUDIT_UI,
  type AuditLang,
} from '@/data/ai-audit';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import { cn } from '@/lib/utils';

type Status = 'idle' | 'scanning' | 'result' | 'error';

const PRIMARY_CTA =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-sm font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

const SECONDARY_CTA =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-4 text-sm font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

const CARD = 'rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6';

function ScoreRing({ score, suffix }: { score: number; suffix: string }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(100, score)) / 100);

  return (
    <svg
      viewBox="0 0 120 120"
      className="h-28 w-28 shrink-0"
      role="img"
      aria-label={`${score} ${suffix}`}
    >
      <circle
        cx="60"
        cy="60"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth="8"
        className="text-agentos-soft"
      />
      <circle
        cx="60"
        cy="60"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform="rotate(-90 60 60)"
        className="text-agentos-ink"
      />
      <text
        x="60"
        y="58"
        textAnchor="middle"
        dominantBaseline="central"
        fill="currentColor"
        className="text-3xl font-semibold tabular-nums text-agentos-ink"
      >
        {score}
      </text>
      <text
        x="60"
        y="80"
        textAnchor="middle"
        fill="currentColor"
        className="text-[11px] text-agentos-subtle"
      >
        /100
      </text>
    </svg>
  );
}

function TelegramFallback({ lang }: { lang: AuditLang }) {
  const copy = AUDIT_UI[lang];
  return (
    <a
      href="https://t.me/mono_supporty"
      target="_blank"
      rel="noreferrer"
      className={SECONDARY_CTA}
    >
      {copy.telegram}
    </a>
  );
}

export default function AuditWidget({ lang }: { lang: AuditLang }) {
  const copy = AUDIT_UI[lang];
  const [status, setStatus] = useState<Status>('idle');
  const [url, setUrl] = useState('');
  const [result, setResult] = useState<AuditResponse | null>(null);
  const [errorText, setErrorText] = useState('');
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
      setErrorText(copy.errorHint);
      setStatus('error');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setErrorText('');
    setStatus('scanning');

    try {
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

      if (!response.ok || !data || !('ok' in data) || data.ok !== true) {
        setErrorText(copy.errorHint);
        setStatus('error');
        return;
      }

      setResult(data);
      setStatus('result');
    } catch {
      if (controller.signal.aborted) return;
      setErrorText(copy.errorHint);
      setStatus('error');
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runAudit(url);
  }

  function reset() {
    abortRef.current?.abort();
    setResult(null);
    setErrorText('');
    setStatus('idle');
  }

  if (status === 'scanning') {
    return (
      <div className={CARD} role="status" aria-live="polite">
        <div className="flex items-center gap-2.5 text-sm font-medium text-agentos-ink">
          <Loader2 size={16} strokeWidth={1.8} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {copy.scanningTitle}
        </div>
        <p className="mt-2 break-all font-mono text-xs text-agentos-subtle">{url.trim()}</p>
        <ul className="mt-4 space-y-2">
          {copy.scanningSteps.map((step, index) => (
            <li key={step} className="flex items-center gap-2.5 text-xs text-agentos-muted">
              <span className="font-mono tabular-nums text-agentos-faint">
                {String(index + 1).padStart(2, '0')}
              </span>
              {step}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-agentos-faint">{copy.disclaimer}</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className={CARD} aria-live="polite">
        <div className="flex items-center gap-2.5 text-sm font-medium text-agentos-ink">
          <AlertCircle size={16} strokeWidth={1.8} aria-hidden="true" />
          {copy.errorTitle}
        </div>
        <p className="mt-2 text-sm leading-relaxed text-agentos-muted">{errorText || copy.errorHint}</p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={reset} className={PRIMARY_CTA}>
            {copy.retry}
            <RefreshCw size={14} strokeWidth={1.7} aria-hidden="true" />
          </button>
          <TelegramFallback lang={lang} />
        </div>
      </div>
    );
  }

  if (status === 'result' && result) {
    if (!result.readable) {
      return (
        <div className={CARD} aria-live="polite">
          <div className="flex items-center gap-2.5 text-sm font-medium text-agentos-ink">
            <AlertCircle size={16} strokeWidth={1.8} aria-hidden="true" />
            {copy.unreadableTitle}
          </div>
          <p className="mt-2 text-sm leading-relaxed text-agentos-muted">{copy.unreadableHint}</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={reset} className={PRIMARY_CTA}>
              {copy.retry}
              <RefreshCw size={14} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <TelegramFallback lang={lang} />
          </div>
        </div>
      );
    }

    const score = result.score ?? 0;
    const band = result.band ? AUDIT_BAND_META[result.band] : null;
    const cta = band?.cta[lang] ?? copy.retry;

    return (
      <div className={cn(CARD, 'flex flex-col')} aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] uppercase tracking-wide text-agentos-faint">{copy.badge}</p>
          <span className="text-[11px] text-agentos-subtle">
            {result.meta.cached ? copy.cachedNote : `${copy.resultTitle} · ${result.checkedAt.slice(0, 10)}`}
          </span>
        </div>

        <div className="mt-4 flex items-center gap-4">
          <ScoreRing score={score} suffix={copy.scoreSuffix} />
          <div className="min-w-0">
            <p className="text-lg font-semibold text-agentos-ink">{band?.label[lang] ?? copy.resultTitle}</p>
            <p className="mt-1 text-sm leading-relaxed text-agentos-muted">{band?.verdict[lang] ?? ''}</p>
            <p className="mt-2 text-xs text-agentos-faint">
              {copy.scoreSuffix} · {result.version}
            </p>
          </div>
        </div>

        {result.meta.cap ? (
          <p className="mt-3 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-xs text-agentos-muted">
            {copy.capNote.replace('{cap}', String(result.meta.cap))}
          </p>
        ) : null}

        <div className="mt-5">
          <p className="text-[11px] uppercase tracking-wide text-agentos-faint">{copy.categoriesTitle}</p>
          <ul className="mt-2 space-y-2">
            {AUDIT_CATEGORY_ORDER.map((categoryId) => {
              const category = result.categories.find((item) => item.id === categoryId);
              if (!category) return null;
              const percent = category.weight > 0 ? Math.round((category.points / category.weight) * 100) : 0;
              return (
                <li key={categoryId}>
                  <div className="flex items-baseline justify-between gap-3 text-xs">
                    <span className="text-agentos-muted">{AUDIT_CATEGORY_META[categoryId].label[lang]}</span>
                    <span className="font-mono tabular-nums text-agentos-ink">
                      {category.points}/{category.weight}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full rounded-full bg-agentos-soft" aria-hidden="true">
                    <div className="h-1.5 rounded-full bg-agentos-ink" style={{ width: `${percent}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {result.topIssues.length > 0 ? (
          <div className="mt-5">
            <p className="text-[11px] uppercase tracking-wide text-agentos-faint">{copy.issuesTitle}</p>
            <ul className="mt-2 space-y-2">
              {result.topIssues.map((issue) => {
                const meta = AUDIT_CHECK_META[issue.id];
                const check = result.checks.find((item) => item.id === issue.id);
                return (
                  <li key={issue.id} className="rounded-control border border-agentos-line bg-agentos-bg p-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-agentos-ink">{meta.label[lang]}</p>
                      <span className="whitespace-nowrap font-mono text-xs tabular-nums text-agentos-ink">
                        +{issue.points}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-agentos-muted">{meta.fix[lang]}</p>
                    {check?.evidence ? (
                      <p className="mt-1.5 break-words font-mono text-[11px] text-agentos-faint">{check.evidence}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <a
            href={`${copy.contactHref}?source=ai-search-audit&score=${score}`}
            className={PRIMARY_CTA}
          >
            {cta}
            <ArrowRight size={14} strokeWidth={1.7} aria-hidden="true" />
          </a>
          <button type="button" onClick={reset} className={SECONDARY_CTA}>
            {copy.reset}
          </button>
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-agentos-faint">{copy.disclaimer}</p>
      </div>
    );
  }

  /**
   * Idle-состояние — командная строка, а не карточка: в hero единственное
   * действие первого экрана. Ширину задаёт родитель (`max-w-2xl`), внутри —
   * поле и кнопка в одну строку на десктопе и в столбик на мобильном.
   * Логика запроса не меняется: submit → runAudit → POST /api/ai-search/audit.
   */
  return (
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
          onChange={(event) => setUrl(event.target.value)}
          placeholder={copy.placeholder}
          className="h-12 w-full min-w-0 rounded-control bg-transparent px-4 text-body-lg text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card sm:flex-1"
        />
        <button type="submit" className={cn(PRIMARY_CTA, 'h-12 w-full shrink-0 px-6 text-ui sm:w-auto')}>
          {copy.submit}
          <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
        </button>
      </div>

      <p className="mt-3 text-center text-caption text-agentos-subtle">{copy.urlHint}</p>
      <p className="mt-1 text-center text-meta text-agentos-subtle">{copy.disclaimer}</p>
    </form>
  );
}
