'use client';

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Eye, EyeOff, LifeBuoy, MessageSquare, UserPlus } from 'lucide-react';
import { buildInstallSnippet, type DashboardTabId } from '@/lib/dashboard-mock';
import { FREE_DIALOGS, type Account, type AccountUsage } from '@/lib/accounts/types';
import { saveAccount } from '@/lib/accounts/browser';
import { cn } from '@/lib/utils';
import { CopyButton } from './copy-button';
import { FreeTrialCard } from './free-trial-card';
import { GettingStartedChecklist } from './getting-started-checklist';
import { InstallGuideDialog } from './install-guide-dialog';
import { Card, Eyebrow, StatusPill } from './ui';
import { useDashboardI18n } from './i18n';

interface OverviewPanelProps {
  onNavigate: (tab: DashboardTabId) => void;
  apiKey: string;
  account: Account | null;
  usage: AccountUsage;
  /** Демо-аккаунт: только ему можно показывать вымышленные цифры. */
  demo?: boolean;
  /** Обновить снимок аккаунта: чек-лист отмечает скопированный скрипт. */
  onSaved?: () => void | Promise<unknown>;
}

const SUPPORT_URL = 'https://t.me/mono_supporty';

/** Тонкий график без осей: показывает форму роста, точные цифры стоят рядом. */
function Sparkline({ values, className }: { values: readonly number[]; className?: string }) {
  const width = 104;
  const height = 36;
  const padding = 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const points = values.map((value, index) => {
    const x = padding + (index * (width - padding * 2)) / Math.max(values.length - 1, 1);
    const y = height - padding - ((value - min) / span) * (height - padding * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = `M${points.join(' L')}`;
  const area = `${line} L${(width - padding).toFixed(1)},${height} L${padding},${height} Z`;
  const gradientId = 'dashboard-spark-fill';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn('h-9 w-[104px] shrink-0 text-agentos-ink', className)}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.1" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Компактная иконка-плашка рядом с цифрой: визуальная опора метрики. */
function StatIcon({ children }: { children: ReactNode }) {
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-agentos-line bg-agentos-bg text-agentos-ink"
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

/** Монограмма из названия компании: первые буквы двух слов. */
function monogramOf(name: string): string {
  const clean = name.trim();
  if (!clean) return 'CL';
  const words = clean.split(/\s+/).slice(0, 2);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function OverviewPanel({ onNavigate, apiKey, account, usage, demo = false, onSaved }: OverviewPanelProps) {
  const { t } = useDashboardI18n();
  const installSnippet = buildInstallSnippet(apiKey);
  const [showKey, setShowKey] = useState(false);
  // Шаг «скрипт» закрывается сразу после копирования: не ждём ответа PATCH.
  const [snippetCopied, setSnippetCopied] = useState(false);
  const snippetSaved = useRef(false);
  // Как в настройках, показываем только префикс: sk_live_•••••. Полный ключ
  // нужен в сниппете установки, поэтому маскируется только строка факта.
  const keyParts = apiKey.split('_');
  const maskedKey = keyParts.length > 2 ? `${keyParts.slice(0, 2).join('_')}_•••••` : '•••••';

  /**
   * Копирование скрипта — единственный сигнал «скрипт у клиента», поэтому оно
   * закрывает шаг чек-листа (`onboarding.snippet`). Снимок обновляем после
   * ответа, но шаг закрываем сразу: копирование не должно зависеть от сети.
   */
  const markSnippetCopied = useCallback(() => {
    setSnippetCopied(true);
    if (!account || account.onboarding.snippet || snippetSaved.current) return;
    snippetSaved.current = true;
    void saveAccount({ onboarding: { snippet: true } })
      .then(() => onSaved?.())
      .catch(() => {
        // PATCH не удался — вернём флаг, чтобы следующее копирование повторило.
        snippetSaved.current = false;
      });
  }, [account, onSaved]);

  const clinicName = account?.clinicName?.trim() || t.nav.accountFallback;
  // Платный тариф не расходует пробный лимит: показывать «Осталось 0 из 200»
  // клиенту, который уже заплатил, — хуже, чем не показывать ничего.
  const paid = usage.plan !== 'free';
  // `id` — стабильный ключ рендера и признак поля: сравнивать локализованную
  // подпись с 'API-ключ' нельзя, иначе в английской версии пропадёт маскирование.
  const facts = [
    { id: 'plan', label: t.overview.planLabel, value: t.overview.planNames[account?.plan ?? 'free'], mono: false },
    {
      id: 'limit',
      label: t.overview.dialogsLimitLabel,
      value: paid ? t.trial.unlimited : String(FREE_DIALOGS),
      mono: false,
    },
    { id: 'key', label: t.overview.apiKeyLabel, value: apiKey, mono: true },
    { id: 'site', label: t.overview.siteLabel, value: account?.domain || t.overview.siteNotSet, mono: false },
  ] as const;

  /**
   * Три шага установки. Раньше это был один абзац про `</body>` — владелец
   * компании не понимал, куда именно его вставлять и что произойдёт дальше.
   * Текст живёт в словаре, разметка вокруг тега — здесь.
   */
  const installSteps: ReactNode[] = [
    t.overview.installStepCopy,
    <>
      {t.overview.installStepPasteBefore}{' '}
      <code className="rounded-[3px] bg-agentos-soft px-1 py-0.5 font-mono text-[11px] text-agentos-graphite">
        &lt;/body&gt;
      </code>{' '}
      {t.overview.installStepPasteAfter}
    </>,
    t.overview.installStepDone,
  ];

  return (
    <div className="space-y-3">
      {/* Чек-лист стоит первым: это ответ на вопрос «что делать дальше» после
          оплаты. Когда все шаги пройдены, он не рендерится вовсе — у постоянных
          клиентов «Обзор» выглядит как раньше. */}
      <GettingStartedChecklist
        account={account}
        usage={usage}
        snippetCopied={snippetCopied}
        onNavigate={onNavigate}
        onSnippetCopied={markSnippetCopied}
      />

      {/* Две колонки только с xl: на 1024–1279 сайдбар оставляет ~690 px,
          и четыре факта в левой карточке начинали переноситься. */}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] xl:items-stretch">
        <Card className="flex flex-col">
          <div className="flex items-start gap-4 p-5 sm:p-6">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border border-agentos-line bg-agentos-bg text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink"
              aria-hidden="true"
            >
              {monogramOf(clinicName)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.7px] text-agentos-ink">
                  {clinicName}
                </h2>
                <StatusPill label={t.ui.statusActive} />
              </div>
              <p className="mt-2 truncate text-[13px] leading-[1.5] text-agentos-muted">
                {account?.email || t.overview.noEmail}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-agentos-graphite">
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      account?.widgetEnabled === false ? 'bg-agentos-faint' : 'bg-agentos-up',
                    )}
                    aria-hidden="true"
                  />
                  {/* «Онлайн» — только если виджет включён и у аккаунта есть домен:
                      иначе это неправда, и цифра «средний ответ» тоже не измерена. */}
                  {account?.widgetEnabled === false
                    ? t.overview.widgetOff
                    : account?.domain
                      ? t.overview.online
                      : t.overview.siteNotSet}
                </span>
              </div>
            </div>
          </div>

          <dl className="mt-auto grid grid-cols-2 gap-x-5 gap-y-3 border-t border-agentos-line px-5 py-4 sm:grid-cols-4 sm:px-6">
            {facts.map((fact) => {
              const isApiKey = fact.id === 'key';
              const value = isApiKey && !showKey ? maskedKey : fact.value;

              return (
                <div key={fact.id} className="min-w-0">
                  <dt className="text-[11px] text-agentos-subtle">{fact.label}</dt>
                  <dd className="mt-1 flex min-w-0 items-center gap-1.5" title={value}>
                    <span
                      className={cn(
                        'truncate font-medium text-agentos-ink',
                        fact.mono ? 'font-mono text-[11.5px] tracking-[-0.2px]' : 'text-[13px]',
                      )}
                    >
                      {value}
                    </span>
                    {isApiKey && (
                      <button
                        type="button"
                        onClick={() => setShowKey((current) => !current)}
                        aria-pressed={showKey}
                        aria-label={showKey ? t.overview.hideKeyAria : t.overview.showKeyAria}
                        className="inline-flex shrink-0 items-center gap-1 rounded-[3px] py-2 -my-2 text-[10.5px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                      >
                        {showKey ? (
                          <EyeOff size={11} strokeWidth={1.8} aria-hidden="true" />
                        ) : (
                          <Eye size={11} strokeWidth={1.8} aria-hidden="true" />
                        )}
                        {showKey ? t.overview.hideKey : t.overview.showKey}
                      </button>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </Card>

        <Card className="flex flex-col">
          {/* Заголовок только для скринридера: в globals.css есть лендинговое
              правило h1,h2 { font-size: clamp(38px,5.2vw,70px) }, из-за которого
              скрытый заголовок раздувался до 70px. Явный размер его перекрывает. */}
          <h2 className="sr-only text-[15px]">{t.overview.statsSrTitle}</h2>
          <div className="flex items-center gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
            <Eyebrow>{t.overview.last30days}</Eyebrow>
            <div className="ml-auto flex items-center gap-3">
              {/* На lg карточка узкая (две колонки): график там не помещается и
                  переносил бы подпись периода на две строки. */}
              {/* Фейковый график роста — только у демо-аккаунта: у реального
                  клиента тренда нет, а рисовать вымышленный нельзя. */}
              {demo ? (
                <Sparkline
                  values={[38, 44, 41, 52, 49, 58, 63, 59, 71, 68, 79, 86]}
                  className="hidden h-7 w-[84px] xl:block"
                />
              ) : null}
              <span className="shrink-0 font-mono text-[11px] text-agentos-subtle">{t.overview.monthLabel}</span>
            </div>
          </div>

          {/* Метрики в строку. Вертикальный стек делал правую карточку выше
              левой: внизу оставалась пустая полоса, а цифры «висели» по центру. */}
          <dl className="grid flex-1 grid-cols-2 divide-x divide-agentos-line">
            <div className="flex min-w-0 flex-col justify-center px-5 py-4 sm:px-6">
              <dt className="text-[12px] font-medium leading-[1.4] text-agentos-graphite">
                {t.overview.dialogsThisMonth}
              </dt>
              <dd className="mt-2">
                <div className="flex items-center gap-2.5">
                  <StatIcon>
                    <MessageSquare size={16} strokeWidth={1.6} />
                  </StatIcon>
                  <span className="text-[32px] font-semibold leading-none tracking-[-1.4px] tabular-nums text-agentos-ink">
                    {usage.used}
                  </span>
                </div>
                <span className="mt-1.5 block text-[11px] leading-[1.5] text-agentos-subtle">
                  {paid ? (
                    <span className="font-medium text-agentos-upText">{t.overview.unlimitedByPlan}</span>
                  ) : usage.exhausted ? (
                    <span className="font-medium text-agentos-down">{t.overview.limitExhausted}</span>
                  ) : (
                    <span className="font-medium text-agentos-upText">
                      {t.overview.remainingOf(usage.remaining, usage.limit)}
                    </span>
                  )}
                </span>
              </dd>
            </div>

            <div className="flex min-w-0 flex-col justify-center px-5 py-4 sm:px-6">
              <dt className="text-[12px] font-medium leading-[1.4] text-agentos-graphite">{t.overview.leadsCollected}</dt>
              <dd className="mt-2">
                <div className="flex items-center gap-2.5">
                  <StatIcon>
                    <UserPlus size={16} strokeWidth={1.6} />
                  </StatIcon>
                  <span className="text-[32px] font-semibold leading-none tracking-[-1.4px] tabular-nums text-agentos-ink">
                    {demo ? Math.max(Math.round(usage.used * 0.085), 1) : '—'}
                  </span>
                </div>
                <span className="mt-1.5 block text-[11px] leading-[1.5] text-agentos-subtle">
                  {demo
                    ? usage.used > 0
                      ? t.overview.leadsShare
                      : t.overview.leadsAfterFirst
                    : t.overview.leadsPending}
                </span>
              </dd>
            </div>
          </dl>

          <p className="border-t border-agentos-line px-5 py-2.5 text-[11px] text-agentos-subtle sm:px-6">
            {t.overview.statsFootnote}
          </p>
        </Card>
      </div>

      {/* Freemium-лимит: сразу под сводкой, потому что «сколько осталось» —
          первый вопрос после «сколько диалогов прошло». */}
      <FreeTrialCard usage={usage} />

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {t.overview.installTitle}
            </h2>
            <p className="mt-1 max-w-[560px] text-[13px] leading-[1.55] text-agentos-muted">
              {t.overview.installSubtitle}
            </p>
          </div>
          <InstallGuideDialog snippet={installSnippet} />
        </div>

        <div className="px-5 pb-4 sm:px-6">
          <ol className="space-y-2.5">
            {installSteps.map((step, index) => (
              <li key={index} className="flex items-start gap-2.5">
                <span
                  className="mt-[1px] flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg text-[11px] font-medium tabular-nums text-agentos-graphite"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <span className="text-[13px] leading-[1.6] text-agentos-graphite">{step}</span>
              </li>
            ))}
          </ol>

          {/* Инверсная пара, а не bg-agentos-ink + text-agentos-bg/90: модификатор
              прозрачности у цвета из CSS-переменной Tailwind не компилирует, правило
              text-agentos-bg/90 в CSS не попадало вовсе, и код наследовал цвет
              кабинета — чёрный текст на чёрной плашке. */}
          <div className="relative mt-3.5 rounded-[8px] bg-agentos-inverse py-3 pl-4 pr-12">
            <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[12px] leading-[1.7] text-agentos-inverseInk">
              <code>{installSnippet}</code>
            </pre>
            <CopyButton
              iconOnly
              variant="outline"
              value={installSnippet}
              label={t.overview.copySnippet}
              onCopied={markSnippetCopied}
              className="absolute right-2 top-2"
            />
          </div>

          {/* Две кнопки копирования нужны только на узком экране: там иконочная
              внутри блока кода слишком мелкая для пальца. На десктопе дублирующая
              полоса ниже — лишний шум, поэтому она скрыта с sm. */}
          <CopyButton
            block
            value={installSnippet}
            label={t.overview.copySnippet}
            onCopied={markSnippetCopied}
            className="mt-3 sm:hidden"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] leading-[1.5] text-agentos-subtle">
              {account?.domain ? t.overview.domainBound(account.domain) : t.overview.domainAny}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1 py-1.5 -my-1.5 text-[11px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-2 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {t.overview.widgetSettings}
              <ArrowUpRight size={12} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </div>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
        <div className="flex items-start gap-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-agentos-line bg-agentos-bg text-agentos-ink"
            aria-hidden="true"
          >
            <LifeBuoy size={16} strokeWidth={1.6} />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">{t.overview.helpTitle}</h2>
            <p className="mt-1 max-w-[520px] text-[13px] leading-[1.55] text-agentos-muted">{t.overview.helpText}</p>
          </div>
        </div>
        <a
          href={SUPPORT_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          {t.overview.telegram}
          <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
        </a>
      </Card>
    </div>
  );
}
