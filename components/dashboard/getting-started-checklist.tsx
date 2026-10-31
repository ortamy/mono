'use client';

import { ArrowUpRight, Check } from 'lucide-react';
import { buildInstallSnippet, type DashboardTabId } from '@/lib/dashboard-mock';
import {
  gettingStartedDone,
  gettingStartedSteps,
  type Account,
  type AccountUsage,
} from '@/lib/accounts/types';
import { cn } from '@/lib/utils';
import { CopyButton } from './copy-button';
import { Card, Eyebrow } from './ui';
import { useDashboardI18n } from './i18n';

const SUPPORT_URL = 'https://t.me/mono_supporty';

interface GettingStartedChecklistProps {
  /** `null` — снимок аккаунта ещё не пришёл: чек-лист ничего не рисует. */
  account: Account | null;
  usage: AccountUsage;
  /**
   * Локальная отметка «код скопирован». Нужна, чтобы шаг закрылся сразу после
   * копирования, не дожидаясь ответа `PATCH /api/account/me` и обновления снимка.
   */
  snippetCopied?: boolean;
  onNavigate: (tab: DashboardTabId) => void;
  /** Отметить шаг «скрипт» в аккаунте: вызывается только после успешного копирования. */
  onSnippetCopied: () => void;
}

/**
 * Чек-лист «Начало работы» на вкладке «Обзор».
 *
 * Пришёл на смену блокирующему оверлею: мастер настройки остаётся в меню
 * («Мастер настройки») и открывается вручную, а новый клиент сразу видит
 * кабинет и необязательный список шагов. Чек-лист исчезает, когда пройдены все
 * четыре шага, поэтому постоянные клиенты его не видят.
 *
 * Живёт только в SMB-ветке: `OverviewPanel` монтируется лишь для free/start/
 * growth, а у enterprise свой обзор (`EnterpriseOverviewPanel`), так что
 * тарифный рубильник здесь не нужен.
 *
 * Прогресс считается по факту данных (`gettingStartedSteps`), а не по номеру
 * шага: клиент может вернуться и переписать название или базу знаний, не
 * теряя остальные шаги.
 */
export function GettingStartedChecklist({
  account,
  usage,
  snippetCopied = false,
  onNavigate,
  onSnippetCopied,
}: GettingStartedChecklistProps) {
  const { t } = useDashboardI18n();

  if (!account) return null;

  // Локальная отметка важнее флага из ещё не обновлённого снимка.
  const steps = gettingStartedSteps(account, usage).map((step) =>
    step.id === 'snippet' && snippetCopied ? { ...step, done: true } : step,
  );
  if (gettingStartedDone(steps)) return null;

  const total = steps.length;
  const done = steps.filter((step) => step.done).length;
  const current = steps.find((step) => !step.done);
  const installSnippet = buildInstallSnippet(account.apiKey);

  function actionOf(id: (typeof steps)[number]['id']): (() => void) | null {
    if (id === 'clinicName') return () => onNavigate('settings');
    if (id === 'knowledge') return () => onNavigate('knowledge');
    if (id === 'firstDialog') return () => onNavigate('dialogs');
    return null;
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <Eyebrow>{t.gettingStarted.eyebrow}</Eyebrow>
          <h2 className="mt-1.5 text-[16px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {t.gettingStarted.title}
          </h2>
          <p className="mt-1 max-w-[520px] text-[13px] leading-[1.55] text-agentos-muted">
            {t.gettingStarted.text}
          </p>
        </div>
        <p className="shrink-0 text-[12px] tabular-nums text-agentos-muted">
          {t.gettingStarted.progress(done, total)}
        </p>
      </div>

      <div className="border-t border-agentos-line px-5 py-4 sm:px-6">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-label={t.gettingStarted.progressAria}
          className="h-1.5 w-full overflow-hidden rounded-full bg-agentos-soft"
        >
          <div
            className="h-full rounded-full bg-agentos-ink transition-[width] duration-500"
            style={{ width: `${Math.round((done / total) * 100)}%` }}
          />
        </div>

        <ol className="mt-3 space-y-1.5">
          {steps.map((step, index) => {
            const isCurrent = current?.id === step.id;
            const copy = t.gettingStarted.steps[step.id];
            const action = actionOf(step.id);

            return (
              <li
                key={step.id}
                aria-current={isCurrent ? 'step' : undefined}
                className={cn(
                  'flex flex-wrap items-start gap-3 rounded-[8px] border px-3 py-2.5',
                  isCurrent ? 'border-agentos-line bg-agentos-bg' : 'border-transparent',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-medium tabular-nums',
                    step.done
                      ? 'border-agentos-line bg-agentos-soft text-agentos-upText'
                      : 'border-agentos-line bg-agentos-card text-agentos-graphite',
                  )}
                  aria-hidden="true"
                >
                  {step.done ? <Check size={11} strokeWidth={3} /> : index + 1}
                </span>

                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      'text-[13px] font-medium leading-[1.4]',
                      step.done ? 'text-agentos-muted' : 'text-agentos-ink',
                    )}
                  >
                    {copy.title}
                  </p>
                  {isCurrent && (
                    <p className="mt-1 max-w-[520px] text-[12px] leading-[1.55] text-agentos-muted">
                      {copy.text}
                    </p>
                  )}
                </div>

                {isCurrent && step.id === 'snippet' && (
                  <CopyButton
                    value={installSnippet}
                    label={copy.action}
                    copiedLabel={t.gettingStarted.copiedSnippet}
                    variant="outline"
                    onCopied={onSnippetCopied}
                    className="shrink-0"
                  />
                )}

                {isCurrent && action && (
                  <button
                    type="button"
                    onClick={action}
                    className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                  >
                    {copy.action}
                    <ArrowUpRight size={12} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ol>

        {/* Telegram — не шаг: отдельной интеграции в кабинете нет, подключение
            идёт через поддержку. Поэтому здесь ссылка, а не чекбокс, иначе
            чек-лист никогда не закрылся бы. */}
        <p className="mt-3 text-[11px] leading-[1.5] text-agentos-subtle">
          {t.gettingStarted.telegramNote}{' '}
          <a
            href={SUPPORT_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 font-medium text-agentos-ink underline decoration-agentos-line underline-offset-2 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
          >
            {t.gettingStarted.telegramLink}
            <ArrowUpRight size={11} strokeWidth={1.8} aria-hidden="true" />
          </a>
        </p>
      </div>
    </Card>
  );
}
