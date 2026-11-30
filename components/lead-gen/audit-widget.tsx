'use client';

/**
 * Сканер AEO-аудита: командная строка (input + «Проверить сайт») и модалка
 * результата.
 *
 * Парадигма выдачи — модалка, а не карточка под полем. На странице остаётся
 * только командная строка, потому что первое действие — ввести URL. Как только
 * человек нажал кнопку, открывается центрированная модалка
 * (`audit-result-modal.tsx`): оверлей, сканер, затем оценка, три проблемы,
 * категории и оффер с ценой.
 *
 * Здесь живёт транспорт и состояние, а не разметка результата:
 *   • submit → `POST /api/ai-search/audit/` (контракт не менялся);
 *   • минимальное время сканирования (2.4 s) — чтобы ответ из кэша не мигал;
 *   • тир доступа (`access`) из ответа API — от него зависит, платный ли
 *     «Технический отчёт»; сервер уже отдал данные по этому тиру;
 *   • закрытие модалки (Esc, оверлей, крестик) сбрасывает виджет в idle и
 *     очищает поле, чтобы можно было проверить другой сайт.
 *
 * Два режима:
 *   • `variant="landing"` — hero главной и `/ai-search`: единственное действие
 *     экрана, ink-кнопка, сброс на закрытии, покупка — ссылка на карточку товара;
 *   • `variant="embedded"` — карточка товара (`/agents/aeo-auditor`): вторичная
 *     кнопка (главный CTA экрана там «Купить»), `persistOnClose` оставляет
 *     результат «чеком» под полем, а `buy` открывает checkout этого товара.
 *
 * Данные приходят только из API; локального «демо-скора» здесь нет. Скоринг
 * считает сервер (`lib/aeo-audit`), поэтому подменить его в браузере нельзя.
 */

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ArrowRight } from 'lucide-react';

import {
  AUDIT_BAND_META,
  AUDIT_CARD_UI,
  AUDIT_UI,
  auditVisibilityBand,
  type AuditLang,
  type AuditPaywallCopy,
} from '@/data/ai-audit';
import { B2A_UI } from '@/lib/aeo-audit/b2a';
import type { AuditAccess, AuditResponse } from '@/lib/aeo-audit/types';
import { isAdminAccess } from '@/lib/aeo-audit/paywall';
import { shortDomain } from '@/lib/audit-report-format';
import { cn } from '@/lib/utils';
import { registerAuditRunner } from '@/lib/webmcp/audit-bridge';
import type { AuditBuy, AuditUiStatus } from '@/components/lead-gen/audit-result-modal';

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

/**
 * Кнопка отправки в карточке товара. Вторичная намеренно: единственный
 * ink-CTA первого экрана карточки — «Купить», и сканер не должен с ним
 * спорить за роль главного действия.
 */
const SECONDARY_CTA =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-4 text-sm font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

/** Действия чека — тихие ссылки, а не кнопки: primary на карточке занят. */
const RECEIPT_ACTION =
  'text-small text-agentos-ink underline underline-offset-4 transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';
const RECEIPT_MUTED =
  'text-small text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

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

/**
 * Отмена — не ошибка сценария: её ловит вызывающий и молча игнорирует, а
 * WebMCP-хук отличает её от отказа и не показывает агенту как ошибку.
 */
function auditAbortError(): DOMException {
  return new DOMException('The audit was cancelled.', 'AbortError');
}

/**
 * Отказ сценария с готовым текстом.
 *
 * Нужен, чтобы отличить «роут ответил ошибкой и мы уже показали её человеку»
 * от неожиданного сбоя: `runAudit` пробрасывает его без перезаписи текста.
 */
class AuditRunError extends Error {}

/**
 * «Чек» — то, что остаётся на карточке после закрытия модалки.
 *
 * Это не второй отчёт: ни категорий, ни списка проблем, ни PDF. Три факта
 * (домен, балл, вердикт) и два действия: открыть тот же результат без нового
 * запроса или начать с другим сайтом. Без чека закрытая модалка уносила бы с
 * собой всё доказательство, и мост «демо → покупка» рвался бы.
 */
function ScanReceipt({
  lang,
  result,
  onReopen,
  onReset,
}: {
  lang: AuditLang;
  result: AuditResponse;
  onReopen: () => void;
  onReset: () => void;
}) {
  const copy = AUDIT_CARD_UI[lang];
  const b2a = result.b2a ?? null;
  const score = b2a ? (b2a.score ?? 0) : (result.score ?? 0);
  const band = b2a
    ? (b2a.band ?? auditVisibilityBand(score))
    : (result.band ?? auditVisibilityBand(score));
  const domain = shortDomain(result.url.final || result.url.requested);
  const headline = b2a ? B2A_UI[lang].bandHeadlines[band] : AUDIT_BAND_META[band].headline[lang];
  const issuesCount = b2a ? b2a.topIssues.length : result.topIssues.length;

  return (
    <div className="flex flex-col gap-2 border-t border-agentos-line pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate font-mono text-caption text-agentos-muted">{domain}</p>
        <p className="shrink-0 text-eyebrow uppercase text-agentos-subtle">{copy.receiptLabel}</p>
      </div>

      <div className="flex items-baseline gap-3">
        <p className="shrink-0 text-h3 tabular-nums text-agentos-ink">
          {score}
          <span className="text-ui font-normal text-agentos-subtle">/100</span>
        </p>
        <p className="line-clamp-2 min-w-0 text-small text-agentos-muted">
          {headline}
        </p>
      </div>

      <p className="text-meta text-agentos-subtle">{copy.issues(issuesCount)}</p>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <button type="button" onClick={onReopen} className={RECEIPT_ACTION}>
          {copy.reopen}
        </button>
        <button type="button" onClick={onReset} className={RECEIPT_MUTED}>
          {copy.retry}
        </button>
      </div>
    </div>
  );
}

interface AuditWidgetProps {
  lang: AuditLang;
  /** `landing` — hero лендинга, `embedded` — карточка товара. */
  variant?: 'landing' | 'embedded';
  /**
   * id поля ввода. Параметр, а не константа: виджет может встретиться на одной
   * странице дважды (например, сканер в hero и в статье), и дубли id ломают
   * `<label for>` и переход по якорю.
   */
  inputId?: string;
  /**
   * Оставлять результат после закрытия модалки («чек»). На лендинге выключено:
   * там сброс — единственный способ проверить другой сайт.
   */
  persistOnClose?: boolean;
  /** Результат пришёл от API: чек, аналитика, внешние счётчики. */
  onResult?: (result: AuditResponse) => void;
  /**
   * Куда ведёт «Купить» в пейволле. Без него модалка ведёт на карточку товара
   * `/agents/aeo-auditor/` (поведение лендинга). В карточке товара ссылка вела
   * бы сама на себя, поэтому там передаётся действие checkout.
   */
  buy?: AuditBuy;
  /**
   * Код профиля отчёта для API. `undefined` — AEO: лендинг и карточки AEO/Web3
   * не должны внезапно переставлять топ-3. B2A-карточка передаёт
   * `b2a-readiness`.
   */
  profile?: string;
  /**
   * Product-specific пейволл. Без него — общий AEO `AUDIT_PAYWALL_UI` ($49).
   * B2A-карточка передаёт свой оффер с ценой из тарифа.
   */
  paywall?: AuditPaywallCopy;
}

export default function AuditWidget({
  lang,
  variant = 'landing',
  inputId = 'aeo-audit-url',
  persistOnClose = false,
  onResult,
  buy,
  profile,
  paywall,
}: AuditWidgetProps) {
  const copy = AUDIT_UI[lang];
  const card = AUDIT_CARD_UI[lang];
  const embedded = variant === 'embedded';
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
  /**
   * Тир доступа к платному слою («Технический отчёт»). Живёт здесь, а не в
   * модалке: модалка пересоздаётся `key` на каждое открытие, поэтому проверка
   * внутри неё повторялась бы при каждом «Открыть отчёт». Приходит в том же
   * ответе API, что и результат, — сервер решает и отдаёт данные по тиру.
   * По умолчанию гость (fail-closed): без явного `access: 'admin'` платного
   * слоя нет.
   */
  const [access, setAccess] = useState<AuditAccess>('guest');
  /** Ошибка пустого поля живёт в форме, а не в модалке: модалку для неё открывать не за чем. */
  const [hint, setHint] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  /**
   * Единственный путь скана: и кнопка «Проверить сайт», и WebMCP-инструмент
   * (через lib/webmcp/audit-bridge.ts) приходят сюда.
   *
   * Возвращает результат или бросает: `AuditRunError` — отказ с текстом для
   * человека и агента, `AbortError` — отмена (закрыли модалку, ушли со
   * страницы, агент отменил вызов). Раньше функция ничего не возвращала и
   * молча выходила; инструменту нужен результат, а молчание не отличить от
   * зависания.
   */
  async function runAudit(value: string): Promise<AuditResponse> {
    const trimmed = value.trim();
    if (!trimmed) {
      setHint(copy.errorHint);
      throw new AuditRunError(copy.errorHint);
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErrorText('');
    setResult(null);
    /** Новый скан — снова гость: тир прошлого результата не наследуется. */
    setAccess('guest');
    setStatus('scanning');
    const startedAt = Date.now();

    try {
      // Слэш в конце обязателен: next.config.mjs держит trailingSlash.
      const response = await fetch('/api/ai-search/audit/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          url: trimmed,
          // Профиль меняет только порядок топ-3; без него API ведёт себя как AEO.
          ...(profile ? { profile } : {}),
        }),
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => null)) as
        | AuditResponse
        | { ok: false; error?: string }
        | null;

      // Модалку закрыли, пока шёл запрос: состояние уже сброшено, результат
      // показывать некуда.
      if (controller.signal.aborted) throw auditAbortError();

      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_SCAN_MS) await waitFor(MIN_SCAN_MS - elapsed, controller.signal);
      if (controller.signal.aborted) throw auditAbortError();

      if (!response.ok || !data || !('ok' in data) || data.ok !== true) {
        // Роут отвечает по-русски и иногда с конкретной причиной (кривой URL,
        // 429 с Retry-After): на RU-странице показываем её, на EN — свой текст,
        // чтобы в английском интерфейсе не всплывала кириллица.
        const failure = data && 'ok' in data && data.ok === false ? data : null;
        const detail = failure && typeof failure.error === 'string' ? failure.error.trim() : '';
        const message = lang === 'ru' && detail ? detail : copy.errorHint;
        setErrorText(message);
        setStatus('error');
        throw new AuditRunError(message);
      }

      setResult(data);
      /**
       * Тир берём только из ответа API и только точным значением: любое
       * неожиданное значение (`undefined`, старый ответ, прокси) — гость.
       */
      setAccess(isAdminAccess(data.access) ? 'admin' : 'guest');
      setStatus('result');
      onResult?.(data);

      return data;
    } catch (error) {
      if (controller.signal.aborted) throw auditAbortError();

      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_SCAN_MS) await waitFor(MIN_SCAN_MS - elapsed, controller.signal);
      if (controller.signal.aborted) throw auditAbortError();

      // Текст отказа уже показан человеку (иногда — конкретная причина от API,
      // например лимит): агенту отдаём его же, не перезаписывая общим «не
      // удалось».
      if (error instanceof AuditRunError) throw error;

      setErrorText(copy.errorHint);
      setStatus('error');
      throw new AuditRunError(copy.errorHint);
    }
  }

  /**
   * Актуальная версия `runAudit` для моста.
   *
   * Функция пересоздаётся каждый рендер и замыкает `lang`, `copy` и `profile`,
   * поэтому мост не имеет права держать ссылку, полученную при монтировании:
   * после смены языка скан ушёл бы со старыми текстами ошибок.
   */
  const runAuditRef = useRef(runAudit);
  useEffect(() => {
    runAuditRef.current = runAudit;
  });

  /**
   * Мост для WebMCP-инструмента (lib/webmcp/audit-bridge.ts).
   *
   * Агент просит скан — виджет выполняет его тем же путём, что и кнопка, и
   * сразу открывает модалку: вызов инструмента обязан быть видимым, а не
   * «тихим» запросом в фоне. Свой fetch инструмент не делает — иначе появился
   * бы второй владелец контракта `/api/ai-search/audit/`.
   */
  useEffect(
    () =>
      registerAuditRunner(inputId, (targetUrl, signal) => {
        setHint('');
        setUrl(targetUrl);
        setOpen(true);
        setEverOpened(true);

        // Отмена агентом должна гасить тот же запрос, что и закрытие модалки, —
        // иначе скан продолжит жечь лимит после отмены.
        const cancel = () => abortRef.current?.abort();
        signal?.addEventListener('abort', cancel, { once: true });

        return runAuditRef.current(targetUrl).finally(() => {
          signal?.removeEventListener('abort', cancel);
        });
      }),
    [inputId],
  );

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
    setAccess('guest');
    setStatus('idle');
    setOpen(false);
    setUrl('');
    setHint('');
  }

  /**
   * В карточке товара закрытие — не сброс: результат превращается в «чек» под
   * полем, и «Открыть отчёт» возвращает тот же аудит без второго запроса.
   * На лендинге поведение прежнее: закрыл — начал заново.
   */
  function handleOpenChange(next: boolean) {
    if (next) {
      setOpen(true);
      setEverOpened(true);
      return;
    }

    if (persistOnClose) {
      abortRef.current?.abort();
      abortRef.current = null;
      setHint('');
      setOpen(false);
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
    void runAudit(url).catch(() => {
      // Отказ и отмену уже показал сам runAudit; здесь гасим только rejection.
    });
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
    void runAudit(url).catch(() => {
      // Отказ и отмену уже показал сам runAudit; здесь гасим только rejection.
    });
  }

  /**
   * Действие покупки сначала закрывает отчёт, и только потом уводит в checkout:
   * два Radix Dialog одновременно ломают фокус-трап (это уже ловили в
   * `checkout-modal.tsx`). Чек при этом остаётся на карточке — контекст не
   * теряется.
   */
  const modalBuy: AuditBuy | undefined =
    buy && buy.kind === 'action'
      ? {
          ...buy,
          onClick: () => {
            handleOpenChange(false);
            buy.onClick();
          },
        }
      : buy;

  const receipt = embedded && persistOnClose && result?.readable === true && !open ? result : null;

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="w-full">
        <h2 className="sr-only">{copy.title}</h2>
        {embedded ? (
          <p className="mb-2 text-eyebrow uppercase text-agentos-subtle">{card.eyebrow}</p>
        ) : null}
        <label htmlFor={inputId} className="sr-only">
          {copy.urlLabel}
        </label>

        <div className="flex flex-col gap-2 rounded-agentos border border-agentos-line bg-agentos-card p-2 transition-colors focus-within:border-[var(--mono-line-strong)] sm:flex-row sm:items-center">
          <input
            id={inputId}
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            value={url}
            onChange={handleUrlChange}
            placeholder={copy.placeholder}
            aria-invalid={hint ? true : undefined}
            aria-describedby={hint ? `${inputId}-error` : undefined}
            className="h-12 w-full min-w-0 rounded-control bg-transparent px-4 text-body-lg text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card sm:flex-1"
          />
          <button
            type="submit"
            className={cn(embedded ? SECONDARY_CTA : PRIMARY_CTA, 'h-12 w-full shrink-0 px-6 text-ui sm:w-auto')}
          >
            {copy.submit}
            <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </div>

        {/* Зона под полем: в покое — подсказки, после скана — чек. Высота
            зарезервирована, чтобы появление чека не дёргало вёрстку. */}
        <div className={cn('mt-3', embedded && 'min-h-24')}>
          {receipt ? (
            <ScanReceipt
              lang={lang}
              result={receipt}
              onReopen={() => handleOpenChange(true)}
              onReset={reset}
            />
          ) : (
            <>
              {hint ? (
                <p
                  id={`${inputId}-error`}
                  role="alert"
                  className={cn('text-caption text-agentos-muted', embedded ? 'text-left' : 'text-center')}
                >
                  {hint}
                </p>
              ) : null}

              {embedded ? (
                <>
                  <p className="text-caption text-agentos-muted">{card.lead}</p>
                  <p className="mt-1 text-meta text-agentos-subtle">{copy.disclaimer}</p>
                </>
              ) : (
                <>
                  <p className="text-center text-caption text-agentos-subtle">{copy.urlHint}</p>
                  <p className="mt-1 text-center text-meta text-agentos-subtle">{copy.disclaimer}</p>
                </>
              )}
            </>
          )}
        </div>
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
          access={access}
          errorText={errorText}
          buy={modalBuy}
          paywall={paywall}
          onOpenChange={handleOpenChange}
          onRetry={handleRetry}
        />
      ) : null}
    </>
  );
}
