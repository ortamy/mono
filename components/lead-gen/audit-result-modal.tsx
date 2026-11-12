'use client';

/**
 * Модалка результата AEO-аудита (Radix Dialog).
 *
 * Парадигма выдачи: на странице остаётся только командная строка, а результат
 * приходит в центрированную модалку поверх затемнённого фона. Оценка, вердикт
 * и боли бесплатны; единственное действие покупки — кнопка «Купить» внутри
 * пейволла технической вкладки. Платного чекаута на публичной странице нет:
 * на лендинге кнопка ведёт на карточку товара.
 *
 * Модалка — Radix Dialog, а не самописный оверлей: фокус-трап, закрытие по
 * Escape/клику по оверлею, `aria-modal`, блокировка скролла и возврат фокуса на
 * кнопку «Проверить сайт» приходят из коробки. Это же поведение уже принято в
 * диалогах `components/concierge` и `components/admin`.
 *
 * `status` живёт в `audit-widget.tsx`: запрос, минимальная длительность
 * «сканирования» и сброс при закрытии — там. Здесь только рендер трёх
 * состояний (загрузка / ошибка / результат). Тексты — `data/ai-audit.ts`,
 * числа — ответ API: локального «демо-скора» в компоненте нет.
 *
 * Стили: только токены `agentos.*` и роль-рампа кеглей (`text-h1`, `text-ui`,
 * `text-caption`…), поэтому обе темы и `check:design` не ломаются. Цвета и
 * размеры не дублируются в модалке — она наследует тему страницы.
 *
 * Результат — две вкладки: «Бизнес-отчёт» (оценка, вердикт, боли — по
 * умолчанию) и «Технический отчёт» (`audit-tech-report.tsx`: все 24 проверки,
 * их ID, Pass/Fail и сырые причины). Обе живут в одной прокручиваемой области,
 * вкладки закреплены над ней. Печатный отчёт — отдельный шаг `report`: он
 * содержит оба раздела, поэтому PDF и PNG — не только бизнес-вывод.
 *
 * Технический отчёт — платный слой. Админ (сессия `/admin` или роль аккаунта,
 * тот же критерий, что у безлимита сканера) видит таблицу, CSV, PNG и PDF;
 * остальные на этой вкладке получают пейволл (`audit-paywall.tsx`) с кнопкой
 * покупки. Скрытие здесь — следствие, а не защита: `checks` гостю не отдаёт
 * API (`lib/aeo-audit/paywall.ts`), поэтому достать их через DevTools нельзя.
 *
 * Раскладка результата — сетка из двух колонок с `md`: слева огромная оценка,
 * вердикт, проверенный домен, категории и дисклеймер, справа — компактный
 * список болей. Техническая вкладка — одна колонка на всю ширину. Прокручивается
 * одна контентная область, вложенных скроллов нет.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertCircle,
  Check,
  Globe,
  RefreshCw,
  X,
} from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

import AuditExportActions from '@/components/lead-gen/audit-export-actions';
import AuditExportCard from '@/components/lead-gen/audit-export-card';
import AuditPaywall from '@/components/lead-gen/audit-paywall';
import AuditReport from '@/components/lead-gen/audit-report';
import AuditTechReport from '@/components/lead-gen/audit-tech-report';
import AuditVisibility from '@/components/lead-gen/audit-visibility';
import {
  AEO_AUDIT_PROOF,
  AUDIT_BAND_META,
  AUDIT_CATEGORY_META,
  AUDIT_CATEGORY_ORDER,
  AUDIT_CHECK_META,
  AUDIT_EXEC_SUMMARY,
  AUDIT_PAYWALL_UI,
  AUDIT_REPORT_UI,
  AUDIT_TECH_UI,
  AUDIT_UI,
  auditVisibilityBand,
  type AuditLang,
  type AuditPaywallCopy,
  type AuditUiCopy,
} from '@/data/ai-audit';
import type { AuditAccess, AuditResponse } from '@/lib/aeo-audit/types';
import { B2A_CHECK_META, B2A_UI, type B2aCheckId } from '@/lib/aeo-audit/b2a';
import { fillAuditTechCopy, auditTechTotals } from '@/lib/audit-tech';
import { shortDomain } from '@/lib/audit-report-format';
import { cn } from '@/lib/utils';

export type AuditUiStatus = 'idle' | 'scanning' | 'result' | 'error';

/** Вкладки результата: бизнес-язык и инженерный чек-лист. */
type AuditTab = 'audit' | 'tech';

const AUDIT_TAB_ORDER: readonly AuditTab[] = ['audit', 'tech'];

/** Как часто подсвечивается следующий шаг сканера. */
const STEP_INTERVAL_MS = 460;

/** Оффер занимает всю ширину модалки: одно действие, без конкуренции. */
const PRIMARY_CTA =
  'inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

const SECONDARY_CTA =
  'inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-small font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

/** «Другой сайт» в состояниях ошибки: действие, а не переход, поэтому button. */
const TERTIARY_TEXT =
  'inline-flex h-9 w-full items-center justify-center whitespace-nowrap rounded-control px-3 text-small text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

/**
 * Вкладки «Бизнес-отчёт» / «Технический отчёт»: underline-бар, как в отчётах
 * кабинета. Вкладки — не кнопки-действия, а навигация по одному результату,
 * поэтому ни заливки, ни тени: активная подчёркнута ink-линией.
 */
const TAB_BUTTON =
  '-mb-px inline-flex h-10 items-center whitespace-nowrap border-b-2 px-0.5 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

const TAB_ACTIVE = 'border-agentos-ink text-agentos-ink';
const TAB_IDLE = 'border-transparent text-agentos-muted hover:text-agentos-ink';

/**
 * Куда ведёт единственная кнопка покупки — та, что стоит в пейволле.
 *
 * Копия кнопки («Купить», цена) живёт в `AUDIT_PAYWALL_UI`: подпись одна на
 * оба режима, и второй набор строк в модалке не нужен. Здесь только назначение:
 * `link` — лендинг ведёт на карточку товара (гостевого checkout на публичной
 * странице нет); `action` — карточка товара открывает checkout этого SKU, не
 * покидая страницу.
 */
export type AuditBuyLink = {
  kind: 'link';
  href: string;
};

export type AuditBuyAction = {
  kind: 'action';
  onClick: () => void;
};

export type AuditBuy = AuditBuyLink | AuditBuyAction;

/** Лендинг: единственное действие покупки ведёт на витрину товара. */
const DEFAULT_BUY: Record<AuditLang, AuditBuyLink> = {
  ru: { kind: 'link', href: '/agents/aeo-auditor/' },
  en: { kind: 'link', href: '/en/agents/aeo-auditor/' },
};

interface AuditResultModalProps {
  lang: AuditLang;
  open: boolean;
  status: AuditUiStatus;
  /** URL, который проверяли: его показываем под сканером. */
  url: string;
  result: AuditResponse | null;
  /**
   * Тир доступа из ответа API: `admin` — сессия `/admin` или роль админа
   * (безлимит сканера), `guest` — все остальные. Сервер уже обрезал `checks`
   * для гостя, поэтому модалка и API не могут разойтись в том, что платно.
   */
  access: AuditAccess;
  /** Текст ошибки; пустой — берём подсказку из словаря. */
  errorText: string;
  /** false — закрытие по Esc, оверлею или крестику (виджет сбрасывается). */
  onOpenChange: (open: boolean) => void;
  /** Повторный запрос тем же URL, модалка остаётся открытой. */
  onRetry: () => void;
  /**
   * Product-specific пейволл. Без него — общий AEO `AUDIT_PAYWALL_UI`:
   * лендинг и карточки AEO/Web3 не должны продавать B2A.
   */
  paywall?: AuditPaywallCopy;
  /**
   * Куда ведёт «Купить» в пейволле. По умолчанию — карточка AEO-агента
   * (лендинг). Карточка товара передаёт действие: кнопка открывает checkout
   * этого SKU, не покидая страницу.
   */
  buy?: AuditBuy;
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
      <ThinkingOrb state="working" size={20} label="Загрузка" />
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
  access,
  errorText,
  onOpenChange,
  onRetry,
  paywall,
  buy,
}: AuditResultModalProps) {
  const copy = AUDIT_UI[lang];
  /** Платный слой: только админ видит чек-лист и файлы. */
  const isAdmin = access === 'admin';
  const paywallCopy = paywall ?? AUDIT_PAYWALL_UI[lang];
  /**
   * Единственное действие покупки. На AEO-лендинге CTA живёт только в пейволле
   * техвкладки; у B2A-карточки пейволл стоит прямо под топ-3, но кнопка та же —
   * checkout этого SKU.
   */
  const buyTarget = buy ?? DEFAULT_BUY[lang];

  /**
   * Шаги одной модалки. `view` живёт здесь, а не в виджете: шаг — это
   * представление результата, а не его данные. `audit` и `tech` — вкладки
   * одного результата, `report` — отдельный документ для печати. Сброс на
   * закрытии гарантирует, что новый аудит не откроется сразу в техническом
   * отчёте или в экспортируемом отчёте; `key` в `audit-widget.tsx`
   * дополнительно пересоздаёт модалку при каждом открытии.
   */
  const [view, setView] = useState<'audit' | 'tech' | 'report'>('audit');
  /**
   * Печать отчёта запускается после переключения на шаг `report`: только там
   * смонтирован `#printable-audit-report`, по которому работает print-CSS.
   * Печать в том же кадре, что и смена вида, сняла бы ещё старую разметку.
   */
  const [pendingPrint, setPendingPrint] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  /** Документ для html2canvas: скрыт от экрана, но реально лежит в DOM. */
  const exportRef = useRef<HTMLDivElement | null>(null);
  /**
   * Запрос фокуса на «Купить» после перехода в пейволл. Ref, а не state: флаг
   * нужен один раз и не должен вызывать лишний рендер (`set-state-in-effect`).
   */
  const paywallFocusRef = useRef(false);

  const reportCopy = AUDIT_REPORT_UI[lang];
  const techCopy = AUDIT_TECH_UI[lang];

  // Переход к отчёту не должен оставлять прокрутку от длинного результата
  // аудита: иначе отчёт открывается «с середины».
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [view]);

  /**
   * Замок «Поделиться» переключает на техвкладку — кнопка «Купить» появляется
   * только после этого рендера. Фокус ставим здесь, а не в обработчике:
   * в момент клика узла ещё нет в DOM.
   */
  useEffect(() => {
    if (!paywallFocusRef.current || view !== 'tech') return;
    paywallFocusRef.current = false;
    document.getElementById('audit-paywall-cta')?.focus();
  }, [view]);

  /**
   * PDF печатается не из результата, а из шага отчёта: только там смонтирован
   * `#printable-audit-report`, на который настроен print-CSS. Поэтому кнопка
   * сначала переключает вид, и печать запускается следующим кадром.
   */
  useEffect(() => {
    if (!pendingPrint || view !== 'report' || !result) return;

    const timer = window.setTimeout(() => {
      setPendingPrint(false);
      window.print();
    }, 80);

    return () => window.clearTimeout(timer);
  }, [pendingPrint, view, result]);

  const b2a = result?.b2a ?? null;
  const b2aUI = b2a ? B2A_UI[lang] : null;
  const score = b2a ? (b2a.score ?? 0) : (result?.score ?? 0);
  /**
   * Вердикт на языке денег. Полосу берём из ответа API (`result.band`), чтобы
   * модалка и PDF не разошлись; `auditVisibilityBand` — тот же расчёт для
   * состояний без результата и для тестов.
   */
  const band = b2a
    ? (b2a.band ?? auditVisibilityBand(score))
    : (result?.band ?? auditVisibilityBand(score));
  const visibility = AUDIT_BAND_META[band];
  const headline = b2aUI ? b2aUI.bandHeadlines[band] : visibility.headline[lang];
  const readable = result?.readable === true;
  const issues = b2a ? b2a.topIssues : (result?.topIssues.slice(0, 3) ?? []);
  /**
   * Резюме для руководителя: одна фраза по полосе + реальное число проблем.
   * `{count}` подставляем здесь, чтобы «3 ошибки» не оставались при пустом
   * списке — тогда показываем отдельный текст «критических ошибок не нашли».
   */
  const execCopy = AUDIT_EXEC_SUMMARY[lang];
  const execText =
    issues.length > 0
      ? execCopy.byBand[band].replace('{count}', String(issues.length))
      : execCopy.none;
  const isReport = isAdmin && view === 'report' && result !== null;
  /** Средний балл рынка из proof-блока — единственная честная база для сравнения. */
  const competitorScore = AEO_AUDIT_PROOF.calibration.averageScore;
  /**
   * Читаемый результат — единственный экран с вкладками. `audit` и `tech` —
   * две вкладки одного результата; `report` — печатный документ, у него своя
   * навигация («Назад»), поэтому вкладок в нём нет.
   */
  const isResultView = view !== 'report' && status === 'result' && readable;
  /** `result.url.final` — куда пришёл редирект, `url` — что ввёл человек. */
  const siteDomain = result ? shortDomain(result.url.final || url) : '';
  /** Сводка для live-региона и шапки технической вкладки. */
  const techTotals = result ? auditTechTotals(result.checks) : null;
  /**
   * Доля голоса в AI: пять реальных запросов и число упоминаний домена.
   * `null` — пробу не запускали; тогда блок честно говорит «не измерена», а не
   * «0%». Процент дублируем из API, но если его нет — считаем от `asked`, как
   * в контракте, чтобы live-регион и карточка не разошлись.
   */
  const voice = result?.visibility ?? null;
  const voiceAsked = voice ? Math.max(0, Math.round(voice.asked)) : 0;
  const voiceMentioned = voice
    ? Math.min(voiceAsked, Math.max(0, Math.round(voice.mentioned)))
    : 0;
  const voicePercent =
    voice && voiceAsked > 0
      ? (voice.percent ?? Math.round((voiceMentioned / voiceAsked) * 100))
      : 0;

  /**
   * Одна постоянная live-регион: монтируется пустой вместе с модалкой, поэтому
   * смена «сканирую → 12 из 100» реально озвучивается. `aria-live` на блоке,
   * который вставляется уже с готовым результатом, скринридеры игнорируют.
   *
   * Отдельной функцией, а не вложенным тернарником: у платного слоя появилась
   * своя ветка (пейволл), и «лестница» из шести `? :` стала нечитаемой.
   */
  function announcementText(): string {
    if (view === 'report') return `${reportCopy.title}. ${reportCopy.chartTitle}`;

    if (view === 'tech' && !isAdmin) return `${paywallCopy.title}. ${paywallCopy.text}`;

    if (view === 'tech' && techTotals) {
      return `${techCopy.title}. ${fillAuditTechCopy(techCopy.summary, {
        total: techTotals.total,
        pass: techTotals.pass,
        fail: techTotals.fail,
      })}`;
    }

    if (status === 'error') return `${copy.errorTitle}. ${errorText || copy.errorHint}`;
    if (result && !readable) return copy.unreadableTitle;

    if (result && readable) {
      const voicePart =
        !b2a && voice && voiceAsked > 0
          ? `. ${copy.visibility.summary(voiceMentioned, voiceAsked, voicePercent)}`
          : '';
      return `${score} ${copy.scoreSuffix}. ${headline}${voicePart}`;
    }

    return '';
  }

  const announcement = announcementText();

  function resetFlows() {
    setView('audit');
    setPendingPrint(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) resetFlows();
    onOpenChange(next);
  }

  function handleBack() {
    resetFlows();
  }

  /** Стрелки/Home/End переключают вкладки — требование ARIA для tablist. */
  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();

    const current = AUDIT_TAB_ORDER.indexOf(view === 'tech' ? 'tech' : 'audit');
    let next: AuditTab;

    if (event.key === 'Home') next = AUDIT_TAB_ORDER[0];
    else if (event.key === 'End') next = AUDIT_TAB_ORDER[AUDIT_TAB_ORDER.length - 1];
    else {
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      next = AUDIT_TAB_ORDER[(current + delta + AUDIT_TAB_ORDER.length) % AUDIT_TAB_ORDER.length];
    }

    setView(next);
    document.getElementById(`audit-tab-${next}`)?.focus();
  }

  function handlePdf() {
    if (!result || !readable || !isAdmin) return;
    setView('report');
    setPendingPrint(true);
  }

  /**
   * Замок на «Поделиться» у гостя: уводим к единственной кнопке покупки.
   * «Купить» живёт в пейволле на технической вкладке, поэтому сначала
   * переключаем вид, а фокус ставим эффектом — кнопки ещё нет в этом кадре.
   */
  function openPaywall() {
    paywallFocusRef.current = true;
    setView('tech');
  }

  const headerEyebrow = isReport
    ? copy.resultTitle
    : view === 'tech'
      ? techCopy.kicker
      : b2aUI
        ? b2aUI.kicker
        : copy.badge;
  const headerTitle = isReport
    ? reportCopy.title
    : view === 'tech'
      ? techCopy.title
      : b2aUI
        ? b2aUI.modalTitle
        : copy.modalTitle;
  const headerDescription = isReport
    ? reportCopy.subtitle
    : view === 'tech'
      ? techCopy.subtitle
      : b2aUI
        ? b2aUI.modalDescription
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
            'fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none',
            isReport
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
            <div className="min-w-0">
              <p className="text-eyebrow uppercase text-agentos-subtle">{headerEyebrow}</p>
              <Dialog.Title className="mt-1 text-h3 font-semibold text-agentos-ink">
                {headerTitle}
              </Dialog.Title>
              <Dialog.Description className="mt-1 max-w-[420px] text-caption text-agentos-muted">
                {headerDescription}
              </Dialog.Description>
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

          {/* Вкладки над контентом: по умолчанию «Бизнес-отчёт», технический
              чек-лист — второй слой того же результата. Бар закреплён вне
              прокручиваемой области, поэтому переключение не теряется при
              скролле длинного списка. На печать не идёт: PDF собирается из
              шага `report`, а не из интерфейса. */}
          {isResultView ? (
            <div className="shrink-0 border-b border-agentos-line px-5 sm:px-6 print:hidden">
              <div
                role="tablist"
                aria-label={techCopy.tablistLabel}
                className="flex gap-5"
                onKeyDown={handleTabKeyDown}
              >
                <button
                  id="audit-tab-audit"
                  type="button"
                  role="tab"
                  aria-selected={view === 'audit'}
                  aria-controls="audit-panel-audit"
                  tabIndex={view === 'audit' ? 0 : -1}
                  onClick={() => setView('audit')}
                  className={cn(TAB_BUTTON, view === 'audit' ? TAB_ACTIVE : TAB_IDLE)}
                >
                  {techCopy.tabBusiness}
                </button>
                <button
                  id="audit-tab-tech"
                  type="button"
                  role="tab"
                  aria-selected={view === 'tech'}
                  aria-controls="audit-panel-tech"
                  tabIndex={view === 'tech' ? 0 : -1}
                  onClick={() => setView('tech')}
                  className={cn(TAB_BUTTON, view === 'tech' ? TAB_ACTIVE : TAB_IDLE)}
                >
                  {techCopy.tabTech}
                </button>
              </div>
            </div>
          ) : null}

          <div
            ref={bodyRef}
            id={isResultView ? `audit-panel-${view}` : undefined}
            role={isResultView ? 'tabpanel' : undefined}
            aria-labelledby={isResultView ? `audit-tab-${view}` : undefined}
            tabIndex={isResultView ? 0 : undefined}
            className={cn(
              'min-h-0 flex-1 overflow-y-auto px-5 focus-visible:outline-none sm:px-6',
              // Бизнес-отчёт — сетка колонок внутри единственной прокручиваемой
              // области: вложенных скроллов нет.
              // Технический чек-лист — одна колонка на всю ширину.
              isResultView && view === 'audit'
                ? 'grid grid-cols-1 gap-5 py-4 md:grid-cols-[1fr_1fr] md:gap-6'
                : 'py-5',
            )}
            aria-busy={status === 'scanning'}
          >
            {view === 'report' && result && isAdmin ? (
              <AuditReport
                lang={lang}
                url={url}
                result={result}
                competitorScore={competitorScore}
                onClose={handleBack}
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
            ) : result && view === 'tech' && !isAdmin ? (
              /* Пейволл вместо таблицы: вкладка остаётся видимой и кликабельной,
                 но содержимое — платное. `checks` у гостя уже пусты (их обрезал
                 API), поэтому показать «часть» таблицы здесь нечего. */
              <AuditPaywall lang={lang} buy={buyTarget} copy={paywallCopy} />
            ) : result && view === 'tech' ? (
              <AuditTechReport lang={lang} result={result} url={url} heading={false} showActions />
            ) : result ? (
              <>
                {/* 1. Левая колонка: оценка, вердикт, домен, категории и
                    дисклеймер. Прокручивается вся контентная часть модалки,
                    вложенных скроллов в колонке нет. */}
                <div className="flex h-full flex-col md:min-w-0">
                  <div className="flex flex-col items-center text-center md:items-start md:text-left">
                    {b2aUI ? (
                      <p className="mb-1 text-eyebrow uppercase text-agentos-subtle">
                        {b2aUI.scoreLabel}
                      </p>
                    ) : null}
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
                        состояние разметки. Полосы — те же четыре, что у рубрики. */}
                    <p className="mt-2 max-w-[440px] text-balance text-ui font-medium text-agentos-ink">
                      {headline}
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
                    {b2a && result.score !== null ? (
                      <p className="mt-1 text-meta tabular-nums text-agentos-subtle">
                        {b2aUI?.foundationLabel}: {result.score}/100
                      </p>
                    ) : null}
                    <p className="mt-2 text-meta text-agentos-subtle">
                      {result.meta.cached
                        ? copy.cachedNote
                        : `${copy.resultTitle} · ${result.checkedAt.slice(0, 10)}`}
                    </p>
                  </div>

                  {!b2a ? (
                    <>
                      {/* 1a. Экспорт — сразу под оценкой: человек делится цифрой,
                          а не списком проблем. PDF/PNG — утилиты, «Поделиться» —
                          главное действие. Для B2A экспорт базового AEO-отчёта
                          скрыт: бесплатный слой — диагностика, платный отчёт — бэклог. */}
                      <div className="mt-4 w-full">
                        <AuditExportActions
                          lang={lang}
                          result={result}
                          domain={siteDomain}
                          cardRef={exportRef}
                          onPdf={handlePdf}
                          locked={!isAdmin}
                          onLockedClick={openPaywall}
                        />
                      </div>

                      {/* 2. Категории: компактная сетка — 3 колонки на десктопе,
                          2 на мобильном, чтобы 7 подписей не раздували колонку. */}
                      <div className="mt-5">
                        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.categoriesTitle}</p>
                        <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-3">
                          {AUDIT_CATEGORY_ORDER.map((categoryId) => {
                            const category = result.categories.find((item) => item.id === categoryId);
                            if (!category) return null;
                            const percent =
                              category.weight > 0 ? Math.round((category.points / category.weight) * 100) : 0;
                            return (
                              <li key={categoryId} className="flex min-w-0 flex-col items-center text-center">
                                <span className="text-meta text-agentos-muted">
                                  {AUDIT_CATEGORY_META[categoryId].label[lang]}
                                </span>
                                <span className="mt-0.5 font-mono text-meta tabular-nums text-agentos-ink">
                                  {category.points}/{category.weight}
                                </span>
                                <div
                                  className="mt-1.5 h-1 w-full rounded-full bg-agentos-soft"
                                  aria-hidden="true"
                                >
                                  <div
                                    className="h-full rounded-full bg-agentos-ink"
                                    style={{ width: `${percent}%` }}
                                  />
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </>
                  ) : null}

                  {!b2a && result.meta.cap ? (
                    <p className="mt-4 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-caption text-agentos-muted">
                      {copy.capNote.replace('{cap}', String(result.meta.cap))}
                    </p>
                  ) : null}

                  {/* 3. Дисклеймер — обычный поток: `mt-auto` прижимает его к
                      низу колонки, если справа контента больше. Никакого absolute. */}
                  <p className="mt-auto pt-4 text-[11px] text-agentos-subtle leading-tight">
                    {copy.disclaimer}
                  </p>
                </div>

                {/* 4. Правая колонка: доля голоса в AI, резюме для
                    руководителя, три главные проблемы и экспорт отчёта.
                    Доля голоса стоит первой: это измеренный факт о том, что
                    ChatGPT отвечает про этот бизнес, — до оценки рубрики.
                    Резюме — вывод владельца, боли — список находок. */}
                <div className="flex min-h-0 min-w-0 flex-col md:border-l md:border-agentos-line md:pl-6">
                  {!b2a ? (
                    <>
                      {/* Проба видимости: `visibility == null` — честное «не
                          измерена», компонент сам решает, что показать. */}
                      <div className="mb-4">
                        <AuditVisibility lang={lang} visibility={result.visibility} />
                      </div>

                      <div className="mb-4 rounded-control border border-agentos-line border-l-2 border-l-agentos-ink bg-agentos-soft px-3.5 py-3">
                        <p className="text-eyebrow uppercase text-agentos-subtle">{execCopy.title}</p>
                        <p className="mt-1.5 text-small text-agentos-ink">{execText}</p>
                      </div>
                    </>
                  ) : null}

                  {issues.length > 0 ? (
                    <>
                      <p className="text-eyebrow uppercase text-agentos-subtle">
                        {b2aUI ? b2aUI.issuesTitle : copy.issuesTitle}
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {issues.map((issue) => {
                          const meta = b2a
                            ? B2A_CHECK_META[issue.id as B2aCheckId]
                            : AUDIT_CHECK_META[issue.id as keyof typeof AUDIT_CHECK_META];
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
                              {/* Цена проблемы: одна фраза о заявках и конкурентах,
                                  без технических деталей. */}
                              <p className="mt-1 text-caption leading-snug text-agentos-muted">
                                {meta.why[lang]}
                              </p>
                              <p className="mt-1.5 text-caption leading-snug text-agentos-subtle">
                                {meta.fix[lang]}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  ) : null}

                  {/*
                   * B2A-лид-магнит: пейволл сразу под топ-3, а не только на
                   * техвкладке. Копия и цена приходят из карточки товара;
                   * у AEO/Web3 `paywall` не передан, поэтому блок не рисуется
                   * и прежнее поведение не меняется.
                   */}
                  {!isAdmin && paywall ? (
                    <div className="mt-4">
                      <AuditPaywall lang={lang} buy={buyTarget} copy={paywall} />
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        </Dialog.Content>

        {/* Документ для PNG и «Поделиться»: та же карточка, что клиент получит
            файлом, но скрытая от экрана (`visibility: hidden` в
            `.audit-export-card`). html2canvas снимает узел из клона документа,
            поэтому у него нет ни скролла модалки, ни её вьюпорта в кадре.
            Гостю этот узел не монтируется вовсе: внутри — все 24 проверки, и
            `visibility: hidden` не защита, а `no-export` не спасает от DevTools.
            У гостя нет и файловых кнопок, так что документ ему не нужен. */}
        {isAdmin && result && readable ? (
          <AuditExportCard ref={exportRef} lang={lang} url={url} result={result} />
        ) : null}
      </Dialog.Portal>
    </Dialog.Root>
  );
}
