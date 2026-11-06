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
 *
 * Раскладка результата — две колонки уже с `md`: слева огромная оценка,
 * вердикт и проверенный домен, справа — компактный список болей со своим
 * скроллом. Оффер живёт в футере вне прокручиваемой области, поэтому кнопки
 * видны всегда, а на ноутбуке модалка не просит скроллить страницу целиком.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  Download,
  Globe,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';

import AuditReport from '@/components/lead-gen/audit-report';
import CheckoutStep from '@/components/lead-gen/checkout-step';
import CompetitorForm from '@/components/lead-gen/competitor-form';
import CompetitorResult from '@/components/lead-gen/competitor-result';
import {
  AEO_AUDIT_PROOF,
  AUDIT_CATEGORY_META,
  AUDIT_CATEGORY_ORDER,
  AUDIT_CHECK_META,
  AUDIT_REPORT_UI,
  AUDIT_UI,
  AUDIT_VISIBILITY_META,
  auditVisibilityBand,
  type AuditLang,
  type AuditUiCopy,
} from '@/data/ai-audit';
import { CHECKOUT_UI } from '@/data/checkout';
import { COMPETITOR_UPSELL_UI } from '@/data/competitor-upsell';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import { shortDomain } from '@/lib/audit-report-format';
import {
  aeoServicePlanById,
  type AeoServicePlanId,
} from '@/lib/payments/service-plans';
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
  const competitorCopy = COMPETITOR_UPSELL_UI[lang];

  /**
   * Шаги одной модалки. `view` живёт здесь, а не в виджете: шаг — это
   * представление результата, а не его данные. Сброс на закрытии гарантирует,
   * что новый аудит не откроется сразу в чекауте; `key` в `audit-widget.tsx`
   * дополнительно пересоздаёт модалку при каждом открытии.
   *
   * `competitor` — форма URL конкурента, `competitor-result` — оплаченное
   * сравнение (поллинг `/api/competitor-report` живёт в компоненте).
   */
  const [view, setView] = useState<
    'audit' | 'report' | 'checkout' | 'competitor' | 'competitor-result'
  >('audit');
  const [checkoutPlan, setCheckoutPlan] = useState<AeoServicePlanId | null>(null);
  const [competitorUrl, setCompetitorUrl] = useState<string | null>(null);
  const [competitorToken, setCompetitorToken] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const reportCopy = AUDIT_REPORT_UI[lang];
  /** Цены — из серверного каталога: подписи в UI не печатают сумму сами. */
  const competitorPriceLabel = `$${aeoServicePlanById('aeo_competitor')?.amount ?? 49}`;
  const starterPriceLabel = `$${aeoServicePlanById('aeo_starter')?.amount ?? 199}`;

  // Смена шага не должна оставлять прокрутку от длинного результата аудита:
  // иначе чекаут открывается «с середины» — без плана и суммы.
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [view]);

  const score = result?.score ?? 0;
  /** Вердикт на языке денег: границы < 50, 50–80, > 80 зафиксированы брифом. */
  const visibility = AUDIT_VISIBILITY_META[auditVisibilityBand(score)];
  const readable = result?.readable === true;
  const issues = result?.topIssues.slice(0, 3) ?? [];
  const isReport = view === 'report' && result !== null;
  /** Средний балл рынка из proof-блока — единственная честная база для сравнения. */
  const competitorScore = AEO_AUDIT_PROOF.calibration.averageScore;
  /** Читаемый результат — единственный экран, который растягиваем и делим на колонки. */
  const isResultView = view === 'audit' && status === 'result' && readable;
  /** `result.url.final` — куда пришёл редирект, `url` — что ввёл человек. */
  const siteDomain = result ? shortDomain(result.url.final || url) : '';

  /**
   * Одна постоянная live-регион: монтируется пустой вместе с модалкой, поэтому
   * смена «сканирую → 12 из 100» реально озвучивается. `aria-live` на блоке,
   * который вставляется уже с готовым результатом, скринридеры игнорируют.
   */
  const announcement =
    view === 'checkout'
      ? ''
      : view === 'competitor'
        ? competitorCopy.formTitle
        : view === 'competitor-result'
          ? competitorCopy.resultTitle
          : view === 'report'
            ? `${reportCopy.title}. ${reportCopy.chartTitle}`
            : status === 'error'
              ? `${copy.errorTitle}. ${errorText || copy.errorHint}`
              : result && !readable
                ? copy.unreadableTitle
                : result && readable
                  ? `${score} ${copy.scoreSuffix}. ${visibility.headline[lang]}`
                  : '';

  function resetFlows() {
    setView('audit');
    setCheckoutPlan(null);
    setCompetitorUrl(null);
    setCompetitorToken(null);
  }

  function handleOpenChange(next: boolean) {
    if (!next) resetFlows();
    onOpenChange(next);
  }

  function handleBack() {
    resetFlows();
  }

  function startCheckout(planId: AeoServicePlanId) {
    setCheckoutPlan(planId);
    setView('checkout');
  }

  /**
   * Оплачен конкурентный SKU: забираем токен и уходим на экран сравнения.
   * `useCallback` — чтобы поллинг чекаута не перезапускался на каждом рендере.
   */
  const handleCompetitorPaid = useCallback((token: string) => {
    setCompetitorToken(token);
    setView('competitor-result');
  }, []);

  const isCheckout = view === 'checkout' && checkoutPlan !== null;
  const isCompetitorForm = view === 'competitor';
  const isCompetitorResult = view === 'competitor-result' && competitorToken !== null;
  const isCompetitor = isCompetitorForm || isCompetitorResult;

  const headerEyebrow = isCheckout
    ? checkoutCopy.eyebrow
    : isCompetitor
      ? copy.badge
      : isReport
        ? copy.resultTitle
        : copy.badge;
  const headerTitle = isCheckout
    ? checkoutCopy.title
    : isCompetitor
      ? competitorCopy.modalTitle
      : isReport
        ? reportCopy.title
        : copy.modalTitle;
  const headerDescription = isCheckout
    ? checkoutCopy.subtitle
    : isCompetitor
      ? competitorCopy.modalDescription
      : isReport
        ? reportCopy.subtitle
        : copy.modalDescription;

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        {/* Скрим — токен --mono-scrim: в светлой теме 45%, в тёмной 62%. */}
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] print:hidden" />

        {/* lang на самом диалоге: портал рендерится в body, вне lang-обёртки
            страницы, и скринридер иначе прочитает английский текст как русский. */}
        <Dialog.Content
          lang={lang}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none',
            isCheckout || isCompetitorResult
              ? 'max-w-[920px]'
              : isReport
                ? 'max-w-[720px]'
                : isResultView
                  ? 'max-w-[900px]'
                  : 'max-w-[560px]',
          )}
        >
          <p role="status" aria-live="polite" className="sr-only">
            {announcement}
          </p>

          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-agentos-line px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-start gap-2">
              {/* У оплаченного сравнения «Назад» нет: отчёт открыт по одноразовому
                  токену чекаута, и возврат к аудиту потерял бы доступ к нему.
                  Выйти можно крестиком. */}
              {isCheckout || isReport || isCompetitorForm ? (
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
                <p className="text-eyebrow uppercase text-agentos-subtle">{headerEyebrow}</p>
                <Dialog.Title className="mt-1 text-h3 font-semibold text-agentos-ink">
                  {headerTitle}
                </Dialog.Title>
                <Dialog.Description className="mt-1 max-w-[420px] text-caption text-agentos-muted">
                  {headerDescription}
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
            className={cn(
              'min-h-0 flex-1 overflow-y-auto px-5 sm:px-6',
              // Результат на десктопе не скроллится целиком: свою прокрутку
              // получает только список проблем, оценка и футер остаются на месте.
              isResultView ? 'py-4 md:flex md:flex-col md:overflow-hidden' : 'py-5',
            )}
            aria-busy={status === 'scanning'}
          >
            {view === 'report' && result ? (
              <AuditReport
                lang={lang}
                url={url}
                result={result}
                competitorScore={competitorScore}
                onClose={handleBack}
              />
            ) : isCheckout && checkoutPlan ? (
              <CheckoutStep
                lang={lang}
                planId={checkoutPlan}
                auditUrl={url}
                auditScore={readable ? score : null}
                competitorUrl={checkoutPlan === 'aeo_competitor' ? competitorUrl : null}
                onPaid={checkoutPlan === 'aeo_competitor' ? handleCompetitorPaid : undefined}
                onClose={() => handleOpenChange(false)}
              />
            ) : isCompetitorForm ? (
              <CompetitorForm
                copy={competitorCopy}
                priceLabel={competitorPriceLabel}
                ownUrl={result?.url.final || url}
                onSubmit={(value) => {
                  setCompetitorUrl(value);
                  startCheckout('aeo_competitor');
                }}
              />
            ) : isCompetitorResult && competitorToken ? (
              <CompetitorResult
                lang={lang}
                copy={competitorCopy}
                token={competitorToken}
                competitorUrl={competitorUrl ?? ''}
                fixPriceLabel={starterPriceLabel}
                onFix={() => startCheckout('aeo_starter')}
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
              <div className="flex flex-col md:min-h-0 md:flex-1 md:gap-3">
                {/* 1. Две колонки: оценка и домен слева, боли справа. Внутренний
                    скролл получает только список проблем, чтобы на ноутбуке
                    кнопки оффера и главный факт не уезжали из виду. */}
                <div className="grid gap-5 md:min-h-0 md:flex-1 md:grid-cols-2 md:gap-6">
                  <div className="flex flex-col items-center text-center md:col-start-1 md:row-start-1 md:items-start md:text-left">
                    <p className="text-h1 font-semibold tabular-nums text-agentos-ink md:text-display">
                      <span className="sr-only">
                        {score} {copy.scoreSuffix}
                      </span>
                      <span aria-hidden="true">
                        {score}
                        <span className="text-h3 font-normal text-agentos-subtle md:text-h3-lg">/100</span>
                      </span>
                    </p>
                    {/* Человеческий вердикт вместо «Readable»/«Blind spot»:
                        клиенту важно, кого рекомендует ChatGPT, а не техническое
                        состояние разметки. Границы — < 50 / 50–80 / > 80. */}
                    <p className="mt-2 max-w-[440px] text-balance text-ui font-medium text-agentos-ink">
                      {visibility.headline[lang]}
                    </p>
                    {/* Домен — обязательная часть результата: без него человек не
                        понимает, какой сайт он смотрит. `url` — введённый адрес,
                        `result.url.final` — куда привёл редирект. */}
                    {siteDomain ? (
                      <p className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-bg px-2.5 py-1 text-agentos-muted">
                        <Globe size={14} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
                        <span className="sr-only">{copy.urlLabel}: </span>
                        <span className="break-all font-mono text-caption">{siteDomain}</span>
                      </p>
                    ) : null}
                    <p className="mt-2 text-meta text-agentos-subtle">
                      {result.meta.cached
                        ? copy.cachedNote
                        : `${copy.resultTitle} · ${result.checkedAt.slice(0, 10)}`}
                    </p>
                  </div>

                  {/* 2. Три главные проблемы: что именно стоит баллов. */}
                  <div className="flex min-h-0 flex-col md:col-start-2 md:row-span-2 md:row-start-1 md:border-l md:border-agentos-line md:pl-6">
                    {issues.length > 0 ? (
                      <>
                        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.issuesTitle}</p>
                        <ul className="mt-2 space-y-1.5 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1">
                          {issues.map((issue) => {
                            const meta = AUDIT_CHECK_META[issue.id];
                            return (
                              <li
                                key={issue.id}
                                className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  {/* Боль, а не имя проверки: «ChatGPT не знает карту
                                      вашего сайта» вместо «llms.txt: HTTP 404». */}
                                  <p className="text-small font-medium text-agentos-ink">{meta.pain[lang]}</p>
                                  <span className="whitespace-nowrap font-mono text-meta tabular-nums text-agentos-subtle">
                                    +{issue.points}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-caption text-agentos-muted">{meta.fix[lang]}</p>
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    ) : null}

                    {/* Экспорт: отчёт для клиента — график «Вы vs Конкуренты»,
                        бизнес-проблемы и оффер внизу. Технические детали в него
                        не попадают (components/lead-gen/audit-report.tsx). */}
                    {readable ? (
                      <button
                        type="button"
                        onClick={() => setView('report')}
                        className={cn(SECONDARY_CTA, 'mt-3 shrink-0')}
                      >
                        {copy.reportButton}
                        <Download size={16} strokeWidth={1.7} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  {/* 3. Категории: в левой колонке на десктопе (под оценкой),
                      на мобильном — после проблем. 7 баров в 2 колонки, чтобы
                      не отбирать высоту у списка проблем. */}
                  <div className="md:col-start-1 md:row-start-2">
                    <p className="text-eyebrow uppercase text-agentos-subtle">{copy.categoriesTitle}</p>
                    <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 md:grid-cols-2">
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
                </div>

                {result.meta.cap ? (
                  <p className="mt-4 shrink-0 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-caption text-agentos-muted md:mt-0">
                    {copy.capNote.replace('{cap}', String(result.meta.cap))}
                  </p>
                ) : null}

                <p className="mt-3 shrink-0 text-center text-meta text-agentos-subtle md:mt-0">
                  {copy.disclaimer}
                </p>
              </div>
            ) : null}
          </div>

          {/* Оффер закреплён под прокручиваемым результатом: его видно сразу,
              даже если человек не доскроллил до конца проблем и категорий.
              Показываем только при читаемом результате — на ошибке продавать
              нечего. */}
          {view === 'audit' && !isCheckout && status === 'result' && readable ? (
            <footer className="shrink-0 border-t border-agentos-line bg-agentos-card px-5 py-4 sm:px-6">
              <p className="text-ui font-semibold text-agentos-ink">{copy.offer.title}</p>
              {/* На десктопе две кнопки в ряд: футер ниже, и результат
                  помещается в экран ноутбука без прокрутки. */}
              <div className="mt-3 grid gap-2 md:grid-cols-2">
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
                  className={cn(SECONDARY_CTA, 'md:h-12')}
                >
                  {copy.offer.secondaryLabel}
                </button>
              </div>
              {/* Третий апселл: аудит конкурента. Отдельная строка под двумя
                  планами — это другой продукт, а не третий вариант исправления. */}
              <button
                type="button"
                onClick={() => setView('competitor')}
                className={cn(SECONDARY_CTA, 'mt-2')}
              >
                {competitorCopy.cta.replace('{price}', competitorPriceLabel)}
                <BarChart3 size={16} strokeWidth={1.7} aria-hidden="true" />
              </button>
              <p className="mt-2 text-center text-meta text-agentos-subtle">{copy.offer.note}</p>
            </footer>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
