'use client';

/**
 * Модалка результата AEO-аудита (Radix Dialog).
 *
 * Парадигма выдачи: на странице остаётся только командная строка, а результат
 * приходит в центрированную модалку поверх затемнённого фона. Это единственное
 * место, где человек одновременно видит оценку и оффер: пока он читает
 * найденные проблемы, кнопки «Исправить за $199» / «Pro за $499» находятся в
 * том же окне — искать тарифы на лендинге не нужно.
 *
 * Модалка — Radix Dialog, а не самописный оверлей: фокус-трап, закрытие по
 * Escape/клику по оверлею, `aria-modal`, блокировка скролла и возврат фокуса на
 * кнопку «Проверить сайт» приходят из коробки. Это же поведение уже принято в
 * диалогах `components/concierge` и `components/admin`.
 *
 * `status` живёт в `audit-widget.tsx`: запрос, минимальная длительность
 * «сканирования» и сброс при закрытии — там. Здесь только рендер трёх
 * состояний (загрузка / ошибка / результат) и оффер. Тексты — `data/ai-audit.ts`,
 * числа — ответ API: локального «демо-скора» в компоненте нет.
 *
 * Стили: только токены `agentos.*` и роль-рампа кеглей (`text-h1`, `text-ui`,
 * `text-caption`…), поэтому обе темы и `check:design` не ломаются. Цвета и
 * размеры не дублируются в модалке — она наследует тему страницы.
 */

import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Loader2, RefreshCw, X } from 'lucide-react';

import CheckoutStep from '@/components/lead-gen/checkout-step';
import {
  AUDIT_BAND_META,
  AUDIT_CATEGORY_META,
  AUDIT_CATEGORY_ORDER,
  AUDIT_CHECK_META,
  AUDIT_UI,
  type AuditLang,
  type AuditUiCopy,
} from '@/data/ai-audit';
import { CHECKOUT_UI } from '@/data/checkout';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import type { AeoServicePlanId } from '@/lib/payments/service-plans';
import { cn } from '@/lib/utils';

export type AuditUiStatus = 'idle' | 'scanning' | 'result' | 'error';

/** Как часто подсвечивается следующий шаг сканера. */
const STEP_INTERVAL_MS = 460;

/** Оффер занимает всю ширину модалки: две кнопки друг под другом, без конкуренции. */
const PRIMARY_CTA =
  'inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

const SECONDARY_CTA =
  'inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-small font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

/** «Другой сайт» в состояниях ошибки: действие, а не переход, поэтому button. */
const TERTIARY_TEXT =
  'inline-flex h-9 w-full items-center justify-center whitespace-nowrap rounded-control px-3 text-small text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

interface AuditResultModalProps {
  lang: AuditLang;
  open: boolean;
  status: AuditUiStatus;
  /** URL, который проверяли: его показываем под сканером. */
  url: string;
  result: AuditResponse | null;
  /** Текст ошибки; пустой — берём подсказку из словаря. */
  errorText: string;
  /** false — закрытие по Esc, оверлею или крестику (виджет сбрасывается). */
  onOpenChange: (open: boolean) => void;
  /** Повторный запрос тем же URL, модалка остаётся открытой. */
  onRetry: () => void;
}

/**
 * Сканер загрузки: шаги подсвечиваются по таймеру, пока идёт запрос.
 *
 * Это отдельный компонент, а не состояние модалки: при переходе в результат он
 * размонтируется, поэтому следующий запуск снова начинается с первого шага —
 * без сброса состояния через эффект (`react-hooks/set-state-in-effect`).
 * Таймер только визуальный: ответ и его содержимое приходят от API.
 */
function ScanningBody({ copy, url }: { copy: AuditUiCopy; url: string }) {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const last = copy.scanningSteps.length - 1;
    const timer = window.setInterval(() => {
      setActiveStep((current) => (current < last ? current + 1 : current));
    }, STEP_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [copy.scanningSteps.length]);

  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center py-2 text-center">
      <Loader2
        size={24}
        strokeWidth={1.8}
        className="animate-spin text-agentos-ink motion-reduce:animate-none"
        aria-hidden="true"
      />
      <p className="mt-4 text-ui font-medium text-agentos-ink">{copy.scanningTitle}</p>
      <p className="mt-1 max-w-full break-all font-mono text-caption text-agentos-subtle">
        {url.trim()}
      </p>

      <ol className="mt-5 w-full space-y-2 text-left">
        {copy.scanningSteps.map((step, index) => {
          const done = index < activeStep;
          const current = index === activeStep;
          return (
            <li key={step} className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                  done && 'border-agentos-ink bg-agentos-ink text-agentos-inverseInk',
                  !done && current && 'border-agentos-ink text-agentos-ink',
                  !done && !current && 'border-agentos-line text-agentos-faint',
                )}
              >
                {done ? (
                  <Check size={16} strokeWidth={2} />
                ) : (
                  <span className="h-1 w-1 rounded-full bg-current" />
                )}
              </span>
              <span
                className={cn('text-small', done || current ? 'text-agentos-muted' : 'text-agentos-subtle')}
              >
                {step}
              </span>
            </li>
          );
        })}
      </ol>

      <p className="mt-5 text-meta text-agentos-subtle">{copy.loadingNote}</p>
    </div>
  );
}

/**
 * Общий экран ошибки: конкретная причина (если сервер её дал), повтор и выход
 * на другой сайт. «Другой сайт» — не декоративная ссылка: при 400/429
 * «Повторить» с тем же URL зацикливает человека, а крестик закрывает модалку
 * без объяснения, что делать дальше.
 */
function FailureBody({
  copy,
  title,
  hint,
  onRetry,
  onClose,
}: {
  copy: AuditUiCopy;
  title: string;
  hint: string;
  onRetry: () => void;
  onClose: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center py-2 text-center">
      <AlertCircle size={24} strokeWidth={1.8} className="text-agentos-ink" aria-hidden="true" />
      <p className="mt-3 text-ui font-medium text-agentos-ink">{title}</p>
      <p className="mt-1 max-w-[360px] text-small text-agentos-muted">{hint}</p>
      <div className="mt-5 flex w-full flex-col gap-2">
        <button type="button" onClick={onRetry} className={PRIMARY_CTA}>
          {copy.retry}
          <RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <a href="https://t.me/mono_supporty" target="_blank" rel="noreferrer" className={SECONDARY_CTA}>
          {copy.telegram}
        </a>
        <button type="button" onClick={onClose} className={TERTIARY_TEXT}>
          {copy.reset}
        </button>
      </div>
    </div>
  );
}

export default function AuditResultModal({
  lang,
  open,
  status,
  url,
  result,
  errorText,
  onOpenChange,
  onRetry,
}: AuditResultModalProps) {
  const copy = AUDIT_UI[lang];
  const checkoutCopy = CHECKOUT_UI[lang];

  /**
   * Два шага одной модалки. `view` живёт здесь, а не в виджете: шаг — это
   * представление результата, а не его данные. Сброс на закрытии гарантирует,
   * что новый аудит не откроется сразу в чекауте; `key` в `audit-widget.tsx`
   * дополнительно пересоздаёт модалку при каждом открытии.
   */
  const [view, setView] = useState<'audit' | 'checkout'>('audit');
  const [checkoutPlan, setCheckoutPlan] = useState<AeoServicePlanId | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // Смена шага не должна оставлять прокрутку от длинного результата аудита:
  // иначе чекаут открывается «с середины» — без плана и суммы.
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [view]);

  const score = result?.score ?? 0;
  const band = result?.band ? AUDIT_BAND_META[result.band] : null;
  const readable = result?.readable === true;
  const issues = result?.topIssues.slice(0, 3) ?? [];

  /**
   * Одна постоянная live-регион: монтируется пустой вместе с модалкой, поэтому
   * смена «сканирую → 12 из 100» реально озвучивается. `aria-live` на блоке,
   * который вставляется уже с готовым результатом, скринридеры игнорируют.
   */
  const announcement =
    view === 'checkout'
      ? ''
      : status === 'error'
        ? `${copy.errorTitle}. ${errorText || copy.errorHint}`
        : result && !readable
          ? copy.unreadableTitle
          : result && readable
            ? `${score} ${copy.scoreSuffix}. ${band?.label[lang] ?? copy.resultTitle}`
            : '';

  function handleOpenChange(next: boolean) {
    if (!next) {
      setView('audit');
      setCheckoutPlan(null);
    }
    onOpenChange(next);
  }

  function handleBack() {
    setView('audit');
    setCheckoutPlan(null);
  }

  function startCheckout(planId: AeoServicePlanId) {
    setCheckoutPlan(planId);
    setView('checkout');
  }

  const isCheckout = view === 'checkout' && checkoutPlan !== null;

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        {/* Скрим — токен --mono-scrim: в светлой теме 45%, в тёмной 62%. */}
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)]" />

        {/* lang на самом диалоге: портал рендерится в body, вне lang-обёртки
            страницы, и скринридер иначе прочитает английский текст как русский. */}
        <Dialog.Content
          lang={lang}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none',
            isCheckout ? 'max-w-[920px]' : 'max-w-[560px]',
          )}
        >
          <p role="status" aria-live="polite" className="sr-only">
            {announcement}
          </p>

          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-start gap-2">
              {isCheckout ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="-ml-1 mt-0.5 inline-flex h-8 shrink-0 items-center gap-1 rounded-control px-1.5 text-small text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                >
                  <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
                  {checkoutCopy.back}
                </button>
              ) : null}

              <div className="min-w-0">
                <p className="text-eyebrow uppercase text-agentos-subtle">
                  {isCheckout ? checkoutCopy.eyebrow : copy.badge}
                </p>
                <Dialog.Title className="mt-1 text-h3 font-semibold text-agentos-ink">
                  {isCheckout ? checkoutCopy.title : copy.modalTitle}
                </Dialog.Title>
                <Dialog.Description className="mt-1 max-w-[420px] text-caption text-agentos-muted">
                  {isCheckout ? checkoutCopy.subtitle : copy.modalDescription}
                </Dialog.Description>
              </div>
            </div>

            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={copy.closeAria}
                className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>

          <div
            ref={bodyRef}
            className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6"
            aria-busy={status === 'scanning'}
          >
            {isCheckout && checkoutPlan ? (
              <CheckoutStep
                lang={lang}
                planId={checkoutPlan}
                auditUrl={url}
                auditScore={readable ? score : null}
                onClose={() => handleOpenChange(false)}
              />
            ) : status === 'scanning' ? (
              <ScanningBody copy={copy} url={url} />
            ) : status === 'error' ? (
              <FailureBody
                copy={copy}
                title={copy.errorTitle}
                hint={errorText || copy.errorHint}
                onRetry={onRetry}
                onClose={() => handleOpenChange(false)}
              />
            ) : result && !readable ? (
              <FailureBody
                copy={copy}
                title={copy.unreadableTitle}
                hint={copy.unreadableHint}
                onRetry={onRetry}
                onClose={() => handleOpenChange(false)}
              />
            ) : result ? (
              <div>
                {/* 1. Большая оценка: главный факт модалки, вокруг него строится оффер. */}
                <div className="flex flex-col items-center text-center">
                  <p className="text-h1 font-semibold tabular-nums text-agentos-ink">
                    <span className="sr-only">
                      {score} {copy.scoreSuffix}
                    </span>
                    <span aria-hidden="true">
                      {score}
                      <span className="text-h3 font-normal text-agentos-subtle">/100</span>
                    </span>
                  </p>
                  <p className="mt-2 text-ui font-medium text-agentos-ink">
                    {band?.label[lang] ?? copy.resultTitle}
                  </p>
                  <p className="mt-1 max-w-[420px] text-small text-agentos-muted">{band?.verdict[lang] ?? ''}</p>
                  <p className="mt-2 text-meta text-agentos-subtle">
                    {result.meta.cached
                      ? copy.cachedNote
                      : `${copy.resultTitle} · ${result.checkedAt.slice(0, 10)}`}
                  </p>
                </div>

                {result.meta.cap ? (
                  <p className="mt-4 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-caption text-agentos-muted">
                    {copy.capNote.replace('{cap}', String(result.meta.cap))}
                  </p>
                ) : null}

                {/* 2. Три главные проблемы: что именно стоит баллов. */}
                {issues.length > 0 ? (
                  <div className="mt-5">
                    <p className="text-eyebrow uppercase text-agentos-subtle">{copy.issuesTitle}</p>
                    <ul className="mt-2 space-y-2">
                      {issues.map((issue) => {
                        const meta = AUDIT_CHECK_META[issue.id];
                        const check = result.checks.find((item) => item.id === issue.id);
                        return (
                          <li
                            key={issue.id}
                            className="rounded-control border border-agentos-line bg-agentos-bg p-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-small font-medium text-agentos-ink">{meta.label[lang]}</p>
                              <span className="whitespace-nowrap font-mono text-meta tabular-nums text-agentos-ink">
                                +{issue.points}
                              </span>
                            </div>
                            <p className="mt-1 text-caption text-agentos-muted">{meta.fix[lang]}</p>
                            {check?.evidence ? (
                              <p className="mt-1.5 break-words font-mono text-meta text-agentos-subtle">
                                {check.evidence}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                {/* 3. Категории: компактные бары, чтобы не растягивать модалку. */}
                <div className="mt-5">
                  <p className="text-eyebrow uppercase text-agentos-subtle">{copy.categoriesTitle}</p>
                  <ul className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
                    {AUDIT_CATEGORY_ORDER.map((categoryId) => {
                      const category = result.categories.find((item) => item.id === categoryId);
                      if (!category) return null;
                      const percent =
                        category.weight > 0 ? Math.round((category.points / category.weight) * 100) : 0;
                      return (
                        <li key={categoryId}>
                          <div className="flex items-baseline justify-between gap-2 text-caption">
                            <span className="text-agentos-muted">
                              {AUDIT_CATEGORY_META[categoryId].label[lang]}
                            </span>
                            <span className="font-mono tabular-nums text-agentos-ink">
                              {category.points}/{category.weight}
                            </span>
                          </div>
                          <div className="mt-1 h-1 w-full rounded-full bg-agentos-soft" aria-hidden="true">
                            <div
                              className="h-1 rounded-full bg-agentos-ink"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <p className="mt-4 text-center text-meta text-agentos-subtle">{copy.disclaimer}</p>
              </div>
            ) : null}
          </div>

          {/* Оффер закреплён под прокручиваемым результатом: его видно сразу,
              даже если человек не доскроллил до конца проблем и категорий.
              Показываем только при читаемом результате — на ошибке продавать
              нечего. */}
          {!isCheckout && status === 'result' && readable ? (
            <footer className="border-t border-agentos-line bg-agentos-card px-5 py-4 sm:px-6">
              <p className="text-ui font-semibold text-agentos-ink">{copy.offer.title}</p>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => startCheckout(copy.offer.primaryPlanId)}
                  className={PRIMARY_CTA}
                >
                  {copy.offer.primaryLabel}
                  <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => startCheckout(copy.offer.secondaryPlanId)}
                  className={SECONDARY_CTA}
                >
                  {copy.offer.secondaryLabel}
                </button>
              </div>
              <p className="mt-2 text-center text-meta text-agentos-subtle">{copy.offer.note}</p>
            </footer>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
