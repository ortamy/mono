'use client';

/**
 * Freemium-прогресс в кабинете: «Использовано 142 из 200 бесплатных диалогов».
 *
 * Лимит берётся из тарифа «Старт» (`FREE_TRIAL_MESSAGES`), а не пишется числом:
 * иначе цифра на сайте, в тарифах и в кабинете разъедется при первом изменении.
 * Состояние использования приходит сверху (`usage`), с фолбэком на мок — карточка
 * не должна зависеть от того, появился ли уже слой аккаунтов.
 *
 * Когда использовано не меньше лимита, полоса краснеет, подпись меняется на
 * «Лимит исчерпан», а рядом появляется кнопка «Подключить тариф»: упереться в
 * 100% молча — худший вариант, клиент не понимает, почему консьерж замолчал.
 */

import Link from 'next/link';
import { ArrowUpRight, MessageSquare, TriangleAlert } from 'lucide-react';
import { FREE_TRIAL_MESSAGES } from '@/data/agent-packages';
import { FREE_TRIAL } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card, Eyebrow } from './ui';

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

export function FreeTrialCard({ usage = FALLBACK_USAGE }: FreeTrialCardProps) {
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
              {paid ? 'Диалоги' : 'Бесплатные диалоги'}
            </h2>
            <p className="mt-1 text-[12px] leading-[1.5] text-agentos-muted">
              {paid
                ? 'Тариф активен: пробный лимит больше не применяется.'
                : 'Пробный лимит тарифа «Старт»: карта не нужна, платить начинаете после него.'}
            </p>
          </div>
        </div>
        <Eyebrow className="pt-1">{paid ? 'Тариф подключён' : 'Freemium'}</Eyebrow>
      </div>

      <div className="px-5 py-4 sm:px-6">
        {paid ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-[13px] leading-[1.5] text-agentos-graphite">
                Использовано {usage.used} диалогов
              </p>
              <p className="text-[12px] font-medium tabular-nums text-agentos-upText">Безлимит</p>
            </div>
            <p className="mt-3 text-[12px] leading-[1.5] text-agentos-subtle">
              Диалоги не ограничены пробным лимитом — счёт идёт по тарифу, а не по 200
              бесплатным.
            </p>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-[13px] leading-[1.5] text-agentos-graphite">
                Использовано {used} из {limit} бесплатных диалогов
              </p>
              <p className="text-[12px] tabular-nums text-agentos-subtle">
                {exhausted ? 'Лимит исчерпан' : `Осталось ${left}`}
              </p>
            </div>

            {/* role="progressbar" + aria-valuenow: скринридер читает тот же прогресс,
                что видно полосой, и не приходится угадывать по ширине заливки. */}
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={limit}
              aria-valuenow={used}
              aria-label="Использование бесплатных диалогов"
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
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3">
                <p className="flex items-start gap-2 text-[13px] leading-[1.5] text-agentos-graphite">
                  <TriangleAlert size={15} strokeWidth={1.7} className="mt-0.5 shrink-0 text-agentos-down" aria-hidden="true" />
                  <span>
                    <span className="font-medium text-agentos-ink">Подключите тариф</span> — консьерж перестанет
                    принимать новые диалоги на сайте.
                  </span>
                </p>
                <Link
                  href="/pricing"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                >
                  Подключить тариф
                  <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <p className="mt-3 text-[12px] leading-[1.5] text-agentos-subtle">
                Сверх лимита — 0,10 GEL за диалог. Тариф можно подключить в любой момент.
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
