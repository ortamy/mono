'use client';

import { useState, type ReactNode } from 'react';
import { ArrowUpRight, Clock3, Eye, EyeOff, LifeBuoy, MessageSquare, UserPlus } from 'lucide-react';
import { CLIENT, STATS, buildInstallSnippet, type DashboardTabId } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { CopyButton } from './copy-button';
import { InstallGuideDialog } from './install-guide-dialog';
import { Card, Eyebrow, StatusPill } from './ui';

interface OverviewPanelProps {
  onNavigate: (tab: DashboardTabId) => void;
  apiKey: string;
}

const SUPPORT_URL = 'https://t.me/ortamy';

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

export function OverviewPanel({ onNavigate, apiKey }: OverviewPanelProps) {
  const installSnippet = buildInstallSnippet(apiKey);
  const [showKey, setShowKey] = useState(false);
  // Как в настройках, показываем только префикс: sk_test_•••••. Полный ключ
  // нужен в сниппете установки, поэтому маскируется только строка факта.
  const keyParts = apiKey.split('_');
  const maskedKey = keyParts.length > 2 ? `${keyParts.slice(0, 2).join('_')}_•••••` : '•••••';
  const facts = [
    { label: 'Тариф', value: CLIENT.plan },
    { label: 'Оплачено до', value: CLIENT.paidUntil },
    { label: 'API-ключ', value: apiKey, mono: true },
    { label: 'Сайт', value: CLIENT.domain },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Card className="flex flex-col">
          <div className="flex items-start gap-4 p-5 sm:p-6">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border border-agentos-line bg-agentos-bg text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink"
              aria-hidden="true"
            >
              {CLIENT.monogram}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h2 className="text-[22px] font-semibold leading-none tracking-[-0.7px] text-agentos-ink">
                  {CLIENT.name}
                </h2>
                <StatusPill />
              </div>
              <p className="mt-2 text-[13px] leading-[1.5] text-agentos-muted">
                {CLIENT.niche} · {CLIENT.city}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                <span className="inline-flex items-center gap-1.5 font-medium text-agentos-graphite">
                  <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
                  Онлайн
                </span>
                <span className="inline-flex items-center gap-1.5 text-agentos-muted">
                  <Clock3 size={12} strokeWidth={1.7} className="text-agentos-faint" aria-hidden="true" />
                  Средний ответ: 8 сек
                </span>
              </div>
            </div>
          </div>

          <dl className="mt-auto grid grid-cols-2 gap-x-5 gap-y-4 border-t border-agentos-line px-5 py-5 sm:grid-cols-4 sm:px-6">
            {facts.map((fact) => {
              const isApiKey = fact.label === 'API-ключ';
              const value = isApiKey && !showKey ? maskedKey : fact.value;

              return (
                <div key={fact.label} className="min-w-0">
                  <dt className="text-[11px] text-agentos-faint">{fact.label}</dt>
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
                        className="inline-flex shrink-0 items-center gap-1 rounded-[3px] text-[10.5px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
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
          <h2 className="sr-only">Статистика за месяц</h2>
          <div className="flex items-center justify-between gap-3 border-b border-agentos-line px-5 py-4 sm:px-6">
            <Eyebrow>За последние 30 дней</Eyebrow>
            <span className="font-mono text-[11px] text-agentos-faint">окт. 2026</span>
          </div>

          <dl className="flex flex-1 flex-col divide-y divide-agentos-line">
            <div className="flex items-end justify-between gap-3 px-5 py-5 sm:px-6">
              <div className="min-w-0">
                <dt className="text-[14px] font-medium text-agentos-graphite">Диалогов за месяц</dt>
                <dd className="mt-2">
                  <div className="flex items-center gap-2.5">
                    <StatIcon>
                      <MessageSquare size={16} strokeWidth={1.6} />
                    </StatIcon>
                    <span className="text-[34px] font-semibold leading-none tracking-[-1.4px] tabular-nums text-agentos-ink">
                      {STATS.dialogs}
                    </span>
                  </div>
                  <span className="mt-2 block text-[11px] text-agentos-faint">
                    <span className="font-medium text-agentos-up">{STATS.dialogsDelta}</span>{' '}
                    {STATS.dialogsDeltaLabel}
                  </span>
                </dd>
              </div>
              <Sparkline values={STATS.sparkline} />
            </div>

            <div className="px-5 py-5 sm:px-6">
              <dt className="text-[14px] font-medium text-agentos-graphite">Лидов собрано</dt>
              <dd className="mt-2">
                <div className="flex items-center gap-2.5">
                  <StatIcon>
                    <UserPlus size={16} strokeWidth={1.6} />
                  </StatIcon>
                  <span className="text-[34px] font-semibold leading-none tracking-[-1.4px] tabular-nums text-agentos-ink">
                    {STATS.leads}
                  </span>
                </div>
                <span className="mt-2 block text-[11px] text-agentos-faint">{STATS.leadsConversion}</span>
              </dd>
            </div>
          </dl>

          <p className="mt-auto border-t border-agentos-line px-5 py-3 text-[11px] text-agentos-faint sm:px-6">
            По данным виджета, без тестовых сообщений
          </p>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Скрипт для установки</h2>
            <p className="mt-1 max-w-[560px] text-[13px] leading-[1.55] text-agentos-muted">
              Три шага — и виджет начнёт принимать заявки на сайте.
            </p>
          </div>
          <InstallGuideDialog snippet={installSnippet} />
        </div>

        <div className="px-5 pb-5 sm:px-6">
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

          <div className="relative mt-4 rounded-[8px] bg-agentos-ink py-3.5 pl-4 pr-12">
            <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[12px] leading-[1.7] text-agentos-bg/90">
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

          <CopyButton block value={installSnippet} label="Скопировать скрипт для установки" className="mt-3" />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] leading-[1.5] text-agentos-faint">
              Ключ привязан к домену {CLIENT.domain}.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-2 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              Настройки виджета
              <ArrowUpRight size={12} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </div>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-6">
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
