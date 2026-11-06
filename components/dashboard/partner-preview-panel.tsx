'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  CircleAlert,
  Coins,
  Link2,
  MousePointerClick,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import {
  commissionRateForProduct,
  partnerProductLabel,
  PARTNER_PRODUCTS,
} from '@/lib/partners/products';
import { PARTNER_PREVIEW } from '@/lib/partners/preview-mock';
import { cn } from '@/lib/utils';
import { CopyButton } from './copy-button';
import { Card, Eyebrow } from './ui';
import { useDashboardI18n } from './i18n';

/**
 * Демо-вид партнёрского кабинета для переключателя сегмента.
 *
 * Настоящий кабинет (`/partners/dashboard`) — отдельный продукт: своя
 * авторизация кукой `mono_partner`, своё API и свои данные. Клиентский кабинет
 * эту сессию не читает, поэтому здесь показывается **демо-срез**: он честно
 * помечен плашкой, не делает запросов и не подмешивает чужие суммы. Ссылки на
 * настоящий вход и на программу стоят рядом, а не спрятаны.
 *
 * Компонент не тянет `PartnerDashboard`: тот ходит в `/api/partners/me` и уводит
 * на `/partners/login`, а демо-вид обязан работать и без партнёрской сессии.
 * Вёрстка повторяет кабинет (ссылка, статистика, компании), чтобы демо
 * показывало тот же продукт, а не выдуманный экран.
 */

/** Деньги без копеек: демо-суммы целые, а «$1 240,00» только шумит. */
function money(value: number, lang: 'ru' | 'en'): string {
  return `$${new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US').format(value)}`;
}

function shortDate(iso: string, lang: 'ru' | 'en'): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '—';

  return new Date(time).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  highlight = false,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  highlight?: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <Icon size={14} strokeWidth={1.8} aria-hidden="true" className="text-agentos-subtle" />
        <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">{label}</span>
      </div>
      <p
        className={cn(
          'mt-2 text-[22px] font-semibold leading-none tracking-[-0.5px] tabular-nums',
          highlight ? 'text-agentos-upText' : 'text-agentos-ink',
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-[11.5px] leading-[1.5] text-agentos-subtle">{hint}</p>
    </Card>
  );
}

export function PartnerPreviewPanel() {
  const { t, lang } = useDashboardI18n();
  const copy = t.partner;
  const { code, link, stats, referrals } = PARTNER_PREVIEW;

  // Ставки — из того же модуля, что и начисления: демо не должно обещать
  // 20/15/10, если деньги считаются по другой таблице.
  const rates = PARTNER_PRODUCTS.map(
    (product) => `${commissionRateForProduct(product)}% ${partnerProductLabel(product)}`,
  ).join(' · ');

  return (
    <div className="space-y-4">
      {/* Плашка честности: без неё вымышленные суммы читались бы как деньги
          клиента, а это не его кабинет. */}
      <div
        role="note"
        className="flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-card/60 px-4 py-3 text-[12px] leading-[1.6] text-agentos-muted"
      >
        <CircleAlert
          size={15}
          strokeWidth={1.8}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-agentos-subtle"
        />
        <p>{copy.demoNote}</p>
      </div>

      {/* РЕФЕРАЛЬНАЯ ССЫЛКА */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link2 size={15} strokeWidth={1.8} aria-hidden="true" className="text-agentos-subtle" />
            <Eyebrow>{copy.referralLabel}</Eyebrow>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] tabular-nums text-agentos-muted">
            {copy.code(code)}
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div
            className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 font-mono text-[12.5px] text-agentos-graphite"
            title={link}
          >
            {link}
          </div>
          <CopyButton value={link} label={copy.copy} />
        </div>

        <p className="mt-3 text-[12px] leading-[1.55] text-agentos-subtle">{copy.linkNote}</p>
      </Card>

      {/* СТАТИСТИКА */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={MousePointerClick}
          label={copy.clicks}
          value={String(stats.clicks)}
          hint={copy.clicksHint}
        />
        <StatCard
          icon={Users}
          label={copy.referrals}
          value={String(stats.referrals)}
          hint={copy.referralsHint(stats.activeReferrals)}
        />
        <StatCard
          icon={Coins}
          label={copy.earned}
          value={money(stats.earned, lang)}
          hint={copy.earnedHint}
        />
        <StatCard
          icon={Wallet}
          label={copy.unpaid}
          value={money(stats.unpaid, lang)}
          hint={copy.unpaidHint(money(stats.paid, lang))}
          highlight={stats.unpaid > 0}
        />
      </div>

      {/* КОМПАНИИ */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-4 py-3 sm:px-5">
          <div>
            <h2 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {copy.companiesTitle}
            </h2>
            <p className="mt-0.5 text-[12px] leading-[1.55] text-agentos-subtle">{copy.companiesText}</p>
          </div>
          <span className="inline-flex h-7 items-center rounded-full border border-agentos-line bg-agentos-bg px-2.5 text-[11px] tabular-nums text-agentos-muted">
            {stats.referrals}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left">
            <thead>
              <tr className="border-b border-agentos-line text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">
                <th scope="col" className="px-4 py-2.5 font-medium sm:px-5">{copy.thCompany}</th>
                <th scope="col" className="px-4 py-2.5 font-medium">{copy.thStatus}</th>
                <th scope="col" className="px-4 py-2.5 font-medium">{copy.thRate}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium sm:px-5">{copy.thDate}</th>
              </tr>
            </thead>
            <tbody>
              {referrals.map((referral) => (
                <tr key={referral.id} className="border-b border-agentos-line last:border-b-0">
                  <td className="max-w-[240px] truncate px-4 py-3 text-[13px] text-agentos-ink sm:px-5">
                    {referral.clinicName}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px]',
                        referral.status === 'active'
                          ? 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText'
                          : 'border-agentos-line bg-agentos-soft text-agentos-graphite',
                      )}
                    >
                      {referral.status === 'active' ? copy.statusActive : copy.statusPending}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[12.5px] tabular-nums text-agentos-muted">
                    {referral.commissionRate}%
                  </td>
                  <td className="px-4 py-3 text-right text-[12.5px] tabular-nums text-agentos-muted sm:px-5">
                    {shortDate(referral.createdAt, lang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* СТАВКИ И ПЕРЕХОД В НАСТОЯЩИЙ КАБИНЕТ */}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
        <div className="min-w-0">
          <Eyebrow>{copy.ratesLabel}</Eyebrow>
          <p className="mt-1 text-[13px] leading-[1.6] text-agentos-graphite">{rates}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/partners/dashboard"
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-ink bg-agentos-ink px-3 text-[12.5px] font-medium text-agentos-bg transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {copy.openCabinet}
            <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
          </Link>
          <Link
            href="/partners"
            className="inline-flex h-9 items-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[12.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            {copy.openProgram}
          </Link>
        </div>
      </Card>

      <p className="text-[12px] leading-[1.6] text-agentos-subtle">{copy.realNote}</p>
    </div>
  );
}
