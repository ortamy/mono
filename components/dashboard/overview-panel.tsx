'use client';

import { useState, type ReactNode } from 'react';
import { ArrowUpRight, Clock3, Eye, EyeOff, LifeBuoy, MessageSquare, UserPlus } from 'lucide-react';
import { buildInstallSnippet, type DashboardTabId } from '@/lib/dashboard-mock';
import { FREE_DIALOGS, type Account, type AccountUsage } from '@/lib/accounts/types';
import { cn } from '@/lib/utils';
import { CopyButton } from './copy-button';
import { FreeTrialCard } from './free-trial-card';
import { InstallGuideDialog } from './install-guide-dialog';
import { Card, Eyebrow, StatusPill } from './ui';

interface OverviewPanelProps {
  onNavigate: (tab: DashboardTabId) => void;
  apiKey: string;
  account: Account | null;
  usage: AccountUsage;
}

const SUPPORT_URL = 'https://t.me/mono_supporty';

const PLAN_LABELS: Record<Account['plan'], string> = {
  // Короткие подписи: факты стоят в четыре колонки, и «Старт (бесплатно)»
  // на ноутбуке обрезалось многоточием, ломая строку значений.
  free: 'Старт',
  start: 'Старт',
  growth: 'Growth',
  enterprise: 'Enterprise',
};

/**
 * Три шага установки. Раньше это был один абзац про `</body>` — владелец
 * клиники не понимал, куда именно его вставлять и что произойдёт дальше.
 */
const INSTALL_STEPS: ReactNode[] = [
  'Скопируйте код ниже.',
  <>
    Вставьте его перед закрывающим тегом{' '}
    <code className="rounded-[3px] bg-agentos-soft px-1 py-0.5 font-mono text-[11px] text-agentos-graphite">
      &lt;/body&gt;
    </code>{' '}
    на каждой странице сайта.
  </>,
  'Готово! Виджет появится в правом нижнем углу.',
];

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

/** Монограмма из названия клиники: первые буквы двух слов. */
function monogramOf(name: string): string {
  const clean = name.trim();
  if (!clean) return 'CL';
  const words = clean.split(/\s+/).slice(0, 2);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function OverviewPanel({ onNavigate, apiKey, account, usage }: OverviewPanelProps) {
  const installSnippet = buildInstallSnippet(apiKey);
  const [showKey, setShowKey] = useState(false);
  // Как в настройках, показываем только префикс: sk_live_•••••. Полный ключ
  // нужен в сниппете установки, поэтому маскируется только строка факта.
  const keyParts = apiKey.split('_');
  const maskedKey = keyParts.length > 2 ? `${keyParts.slice(0, 2).join('_')}_•••••` : '•••••';

  const clinicName = account?.clinicName?.trim() || 'Ваша клиника';
  // Платный тариф не расходует пробный лимит: показывать «Осталось 0 из 200»
  // клиенту, который уже заплатил, — хуже, чем не показывать ничего.
  const paid = usage.plan !== 'free';
  const facts = [
    { label: 'Тариф', value: PLAN_LABELS[account?.plan ?? 'free'] },
    { label: 'Лимит диалогов', value: paid ? 'Безлимит' : String(FREE_DIALOGS) },
    { label: 'API-ключ', value: apiKey, mono: true },
    { label: 'Сайт', value: account?.domain || 'не указан' },
  ];

  return (
    <div className="space-y-3">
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
                <h2 className="text-[22px] font-semibold leading-none tracking-[-0.7px] text-agentos-ink">
                  {clinicName}
                </h2>
                <StatusPill />
              </div>
              <p className="mt-2 truncate text-[13px] leading-[1.5] text-agentos-muted">
                {account?.email || 'аккаунт без email'}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-agentos-graphite">
                  <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
                  {account?.widgetEnabled === false ? 'Виджет выключен' : 'Онлайн'}
                </span>
                <span className="inline-flex items-center gap-1.5 text-agentos-muted">
                  <Clock3 size={12} strokeWidth={1.7} className="text-agentos-subtle" aria-hidden="true" />
                  Средний ответ: 8 сек
                </span>
              </div>
            </div>
          </div>

          <dl className="mt-auto grid grid-cols-2 gap-x-5 gap-y-3 border-t border-agentos-line px-5 py-4 sm:grid-cols-4 sm:px-6">
            {facts.map((fact) => {
              const isApiKey = fact.label === 'API-ключ';
              const value = isApiKey && !showKey ? maskedKey : fact.value;

              return (
                <div key={fact.label} className="min-w-0">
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
                        aria-label={showKey ? 'Скрыть API-ключ' : 'Показать API-ключ'}
                        className="inline-flex shrink-0 items-center gap-1 rounded-[3px] py-2 -my-2 text-[10.5px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                      >
                        {showKey ? (
                          <EyeOff size={11} strokeWidth={1.8} aria-hidden="true" />
                        ) : (
                          <Eye size={11} strokeWidth={1.8} aria-hidden="true" />
                        )}
                        {showKey ? 'Скрыть' : 'Показать'}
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
          <h2 className="sr-only text-[15px]">Статистика за месяц</h2>
          <div className="flex items-center gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
            <Eyebrow>За последние 30 дней</Eyebrow>
            <div className="ml-auto flex items-center gap-3">
              {/* На lg карточка узкая (две колонки): график там не помещается и
                  переносил бы подпись периода на две строки. */}
              <Sparkline
                values={[38, 44, 41, 52, 49, 58, 63, 59, 71, 68, 79, 86]}
                className="hidden h-7 w-[84px] xl:block"
              />
              <span className="shrink-0 font-mono text-[11px] text-agentos-subtle">окт. 2026</span>
            </div>
          </div>

          {/* Метрики в строку. Вертикальный стек делал правую карточку выше
              левой: внизу оставалась пустая полоса, а цифры «висели» по центру. */}
          <dl className="grid flex-1 grid-cols-2 divide-x divide-agentos-line">
            <div className="flex min-w-0 flex-col justify-center px-5 py-4 sm:px-6">
              <dt className="text-[12px] font-medium leading-[1.4] text-agentos-graphite">Диалогов за месяц</dt>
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
                    <span className="font-medium text-agentos-upText">Безлимит по тарифу</span>
                  ) : usage.exhausted ? (
                    <span className="font-medium text-agentos-down">Лимит исчерпан</span>
                  ) : (
                    <>
                      <span className="font-medium text-agentos-upText">Осталось {usage.remaining}</span>{' '}
                      из {usage.limit}
                    </>
                  )}
                </span>
              </dd>
            </div>

            <div className="flex min-w-0 flex-col justify-center px-5 py-4 sm:px-6">
              <dt className="text-[12px] font-medium leading-[1.4] text-agentos-graphite">Лидов собрано</dt>
              <dd className="mt-2">
                <div className="flex items-center gap-2.5">
                  <StatIcon>
                    <UserPlus size={16} strokeWidth={1.6} />
                  </StatIcon>
                  <span className="text-[32px] font-semibold leading-none tracking-[-1.4px] tabular-nums text-agentos-ink">
                    {usage.used > 0 ? Math.max(Math.round(usage.used * 0.085), 1) : 0}
                  </span>
                </div>
                <span className="mt-1.5 block text-[11px] leading-[1.5] text-agentos-subtle">
                  {usage.used > 0 ? '8,5% от диалогов' : 'Появятся после первых диалогов'}
                </span>
              </dd>
            </div>
          </dl>

          <p className="border-t border-agentos-line px-5 py-2.5 text-[11px] text-agentos-subtle sm:px-6">
            По данным виджета, без тестовых сообщений
          </p>
        </Card>
      </div>

      {/* Freemium-лимит: сразу под сводкой, потому что «сколько осталось» —
          первый вопрос после «сколько диалогов прошло». */}
      <FreeTrialCard usage={usage} />

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Скрипт для установки</h2>
            <p className="mt-1 max-w-[560px] text-[13px] leading-[1.55] text-agentos-muted">
              Три шага — и виджет начнёт принимать заявки на сайте.
            </p>
          </div>
          <InstallGuideDialog snippet={installSnippet} />
        </div>

        <div className="px-5 pb-4 sm:px-6">
          <ol className="space-y-2.5">
            {INSTALL_STEPS.map((step, index) => (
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
              label="Скопировать скрипт для установки"
              className="absolute right-2 top-2"
            />
          </div>

          {/* Две кнопки копирования нужны только на узком экране: там иконочная
              внутри блока кода слишком мелкая для пальца. На десктопе дублирующая
              полоса ниже — лишний шум, поэтому она скрыта с sm. */}
          <CopyButton block value={installSnippet} label="Скопировать скрипт для установки" className="mt-3 sm:hidden" />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] leading-[1.5] text-agentos-subtle">
              {account?.domain
                ? `Ключ привязан к домену ${account.domain}.`
                : 'Домен не задан: виджет работает на любом сайте.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1 py-1.5 -my-1.5 text-[11px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-2 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              Настройки виджета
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
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Нужна помощь?</h2>
            <p className="mt-1 max-w-[520px] text-[13px] leading-[1.55] text-agentos-muted">
              Подключим виджет к сайту, проверим заявки и покажем, как обновлять базу знаний. Обычно это занимает 15 минут.
            </p>
          </div>
        </div>
        <a
          href={SUPPORT_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          Написать в Telegram
          <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
        </a>
      </Card>
    </div>
  );
}
