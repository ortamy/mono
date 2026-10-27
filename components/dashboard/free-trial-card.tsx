'use client';

/**
 * Freemium-прогресс в кабинете: «Использовано 142 из 200 бесплатных сообщений».
 *
 * Лимит берётся из тарифа «Старт» (`FREE_TRIAL_MESSAGES`), а не пишется числом:
 * иначе цифра на сайте, в тарифах и в кабинете разъедется при первом изменении.
 * Состояние использования приходит сверху (`usage`), с фолбэком на мок — карточка
 * не должна зависеть от того, появился ли уже слой аккаунтов.
 *
 * Когда использовано не меньше лимита, полоса краснеет, подпись меняется на
 * «Лимит исчерпан», а рядом появляется кнопка «Подключить за $49/мес»: упереться в
 * 100% молча — худший вариант, клиент не понимает, почему консьерж замолчал.
 *
 * Второй путь оплаты — крипта (USDT/USDC через Confirmo): кнопка стоит рядом с
 * основной и в исчерпанном состоянии, и до него, чтобы оплатить можно было
 * заранее. У оплаченного тарифа её нет: платить второй раз не за что.
 *
 * Тексты — из общего словаря кабинета (lib/dashboard-i18n.ts): карточка
 * показывает цифры и суммы, поэтому в английской версии меняются и подпись
 * «Использовано X из Y», и «Осталось X», и сумма сверх лимита.
 */

import Link from 'next/link';
import { ArrowUpRight, MessageSquare, TriangleAlert } from 'lucide-react';
import { FREE_TRIAL_MESSAGES, WIDGET_PLANS } from '@/data/agent-packages';
import { FREE_TRIAL } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card, Eyebrow } from './ui';
import { useDashboardI18n } from './i18n';
import { CryptoPayButton } from './crypto-pay-button';

/**
 * Использование пробного лимита.
 *
 * Тип структурный, а не импортированный из слоя аккаунтов: карточка рисует
 * только эти четыре факта, и ей не нужно тянуть за собой всю модель аккаунта.
 */
export interface FreeTrialUsage {
  used: number;
  limit: number;
  exhausted: boolean;
  /** Тариф оплачен: тогда пробный лимит неактуален и подпись другая. */
  paid?: boolean;
  /** Код тарифа (`free` | `start` | `growth` | `enterprise`): из него тоже видно, оплачен ли. */
  plan?: string;
}

interface FreeTrialCardProps {
  usage?: FreeTrialUsage;
}

const FALLBACK_USAGE: FreeTrialUsage = {
  used: FREE_TRIAL.used,
  limit: FREE_TRIAL.limit,
  exhausted: FREE_TRIAL.limit > 0 && FREE_TRIAL.used >= FREE_TRIAL.limit,
  paid: false,
};

/**
 * Цена апселла берётся из каталога тарифов, а не пишется строкой: «Upgrade for
 * $49/mo» на карточке и $49 на /pricing обязаны совпадать после любой правки.
 */
const STARTER_PRICE = WIDGET_PLANS.find((plan) => plan.id === 'start')?.price ?? '$49';

export function FreeTrialCard({ usage = FALLBACK_USAGE }: FreeTrialCardProps) {
  const { t } = useDashboardI18n();
  const limit = usage.limit || FREE_TRIAL_MESSAGES;
  const used = Math.min(usage.used, limit);
  const exhausted = usage.exhausted;
  const paid = usage.paid ?? (usage.plan ? usage.plan !== 'free' : false);
  const left = Math.max(limit - used, 0);
  // Полоса не должна быть пустой при 1 использованном диалоге: 2% видно, 0.5% — нет.
  const percent = limit > 0 ? Math.min(Math.max((used / limit) * 100, used > 0 ? 2 : 0), 100) : 0;

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-agentos-line bg-agentos-bg text-agentos-ink"
            aria-hidden="true"
          >
            <MessageSquare size={16} strokeWidth={1.6} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {paid ? t.trial.titlePaid : t.trial.titleFree}
            </h2>
            <p className="mt-1 text-[12px] leading-[1.5] text-agentos-muted">
              {paid ? t.trial.textPaid : t.trial.textFree}
            </p>
          </div>
        </div>
        <Eyebrow className="pt-1">{paid ? t.trial.eyebrowPaid : t.trial.eyebrowFree}</Eyebrow>
      </div>

      <div className="px-5 py-4 sm:px-6">
        {paid ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-[13px] leading-[1.5] text-agentos-graphite">{t.trial.usedPaid(usage.used)}</p>
              <p className="text-[12px] font-medium tabular-nums text-agentos-upText">{t.trial.unlimited}</p>
            </div>
            <p className="mt-3 text-[12px] leading-[1.5] text-agentos-subtle">{t.trial.paidNote}</p>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-[13px] leading-[1.5] text-agentos-graphite">
                {t.trial.usedOfFree(used, limit)}
              </p>
              <p className="text-[12px] tabular-nums text-agentos-subtle">
                {exhausted ? t.trial.limitReached : t.trial.left(left)}
              </p>
            </div>

            {/* role="progressbar" + aria-valuenow: скринридер читает тот же прогресс,
                что видно полосой, и не приходится угадывать по ширине заливки. */}
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={limit}
              aria-valuenow={used}
              aria-label={t.trial.progressAria}
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-agentos-soft"
            >
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-500',
                  exhausted ? 'bg-agentos-down' : 'bg-agentos-ink',
                )}
                style={{ width: `${percent}%` }}
              />
            </div>

            {exhausted ? (
              <div className="mt-4 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="flex items-start gap-2 text-[13px] leading-[1.5] text-agentos-graphite">
                    <TriangleAlert size={15} strokeWidth={1.7} className="mt-0.5 shrink-0 text-agentos-down" aria-hidden="true" />
                    <span>
                      <span className="font-medium text-agentos-ink">{t.trial.connectTitle}</span>
                      {t.trial.connectText}
                    </span>
                  </p>
                  {/* Крипта — второй путь оплаты, поэтому outline рядом с основным
                      «Подключить за $49/мес». Группа не `shrink-0`: на узком экране
                      она сжимается и кнопки встают друг под другом, а не вылезают
                      за карточку. */}
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Link
                      href="/pricing"
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                    >
                      {t.trial.connectButton(STARTER_PRICE)}
                      <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
                    </Link>
                    <CryptoPayButton variant="outline" className="shrink-0" />
                  </div>
                </div>
                <p className="mt-2.5 text-[11px] leading-[1.5] text-agentos-subtle">{t.trial.cryptoNote}</p>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <p className="text-[12px] leading-[1.5] text-agentos-subtle">{t.trial.overLimit}</p>
                {/* Оплатить можно и до исчерпания лимита: иначе в демо-аккаунте
                    (142 из 200) платёж недостижим, а клиент, готовый платить
                    заранее, ищет тариф в другом месте. */}
                <CryptoPayButton variant="outline" className="shrink-0" />
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
