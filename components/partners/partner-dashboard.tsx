'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CircleAlert,
  Coins,
  Link2,
  LogOut,
  MousePointerClick,
  RefreshCw,
  Users,
  Wallet,
} from 'lucide-react';
import { ThinkingOrb } from '../admin/ThinkingOrb';

import { CopyButton } from '@/components/dashboard/copy-button';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import { PARTNER_EMAIL } from '@/lib/header-nav';
import { fetchPartnerDashboard, logoutPartnerAccount } from '@/lib/partners/client';
import {
  commissionRateForProduct,
  partnerProductLabel,
  PARTNER_PRODUCTS,
} from '@/lib/partners/products';
import type {
  CommissionStatus,
  PartnerDashboardData,
  ReferralStatus,
} from '@/lib/partners/types';
import { cn } from '@/lib/utils';

/**
 * Кабинет партнёра.
 *
 * Данные приходят только из /api/partners/me: в собранном HTML нет ни почты,
 * ни сумм. Если сессии нет — уводим на /partners/login. Если API недоступен
 * (статическая сборка) — честно говорим об этом, а не показываем «неверный
 * пароль».
 *
 * Страница помечена как client component осознанно: она не должна пререндериться
 * со старым срезом данных на этапе сборки.
 */

const money = (value: number) =>
  `$${value.toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/**
 * Ставки по продуктам — из того же модуля, что и начисление.
 *
 * Раньше кабинет обещал одну ставку «20%» текстом: после введения сетки
 * 20/15/10 это стало бы ложью при первом же контракте Agent OS. Числа берём из
 * `lib/partners/products.ts`, чтобы подпись не могла разойтись с деньгами.
 */
const RATE_LIST = PARTNER_PRODUCTS.map(
  (product) => `${commissionRateForProduct(product)}% ${partnerProductLabel(product)}`,
).join(', ');

const shortDate = (iso: string) => {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '—';
  return new Date(time).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' });
};

const REFERRAL_STATUS: Record<ReferralStatus, { label: string; className: string }> = {
  active: { label: 'Активен', className: 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText' },
  pending: { label: 'Ожидает', className: 'border-agentos-line bg-agentos-soft text-agentos-graphite' },
};

const COMMISSION_STATUS: Record<CommissionStatus, { label: string; className: string }> = {
  unpaid: { label: 'К выплате', className: 'border-agentos-line bg-agentos-soft text-agentos-graphite' },
  paid: { label: 'Выплачено', className: 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText' },
};

export default function PartnerDashboard() {
  const router = useRouter();
  const [data, setData] = useState<PartnerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (mode === 'initial') setLoading(true);
      else setRefreshing(true);
      setError('');

      const result = await fetchPartnerDashboard();

      if (result.ok) {
        setData(result.data);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (result.unauthorized) {
        // Кука истекла или её удалили на сервере — отправляем на форму входа.
        router.replace('/partners/login');
        return;
      }

      setError(result.error);
      setLoading(false);
      setRefreshing(false);
    },
    [router],
  );

  useEffect(() => {
    void load('initial');
  }, [load]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    await logoutPartnerAccount();
    router.replace('/partners/login');
  }

  if (loading) {
    return (
      <Card className="mt-8 flex items-center justify-center gap-2 px-5 py-16 text-[13px] text-agentos-muted">
        <ThinkingOrb state="working" size={20} label="Загрузка" />
        Загружаю кабинет…
      </Card>
    );
  }

  if (!data) {
    return (
      <Card className="mt-8 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <CircleAlert size={18} strokeWidth={1.8} aria-hidden="true" className="mt-0.5 shrink-0 text-agentos-down" />
          <div>
            <h1 className="text-[16px] font-semibold tracking-[-0.3px] text-agentos-ink">
              Кабинет недоступен
            </h1>
            <p className="mt-1.5 max-w-[560px] text-[13px] leading-[1.6] text-agentos-muted" role="alert">
              {error || 'Не удалось загрузить данные партнёра.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void load('initial')}
                className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
                Повторить
              </button>
              <Link
                href="/partners/login"
                className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                Войти заново
              </Link>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  const { partner, stats, referralLink } = data;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Eyebrow>Партнёрский кабинет</Eyebrow>
          <h1 className="mt-2 text-[26px] font-semibold leading-[1.1] tracking-[-1px] text-agentos-ink sm:text-[32px]">
            Привет, {partner.name}
          </h1>
          <p className="mt-2 max-w-[600px] text-[14px] leading-[1.6] text-agentos-muted">
            Ваша ссылка, привлечённые компании и начисления — в одном месте. Начисления идут
            автоматически после каждого платежа компании.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void load('refresh')}
            disabled={refreshing}
            className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            {refreshing ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" decorative />
            ) : (
              <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
            )}
            Обновить
          </button>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            {loggingOut ? (
              <ThinkingOrb state="working" size={20} label="Загрузка" />
            ) : (
              <LogOut size={13} strokeWidth={1.8} aria-hidden="true" />
            )}
            Выйти
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12.5px] leading-[1.55] text-agentos-down"
        >
          {error}
        </div>
      )}

      {/* РЕФЕРАЛЬНАЯ ССЫЛКА */}
      <Card className="mt-8 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link2 size={15} strokeWidth={1.8} aria-hidden="true" className="text-agentos-subtle" />
            <Eyebrow>Ваша реферальная ссылка</Eyebrow>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] tabular-nums text-agentos-muted">
            Код: {partner.referralCode}
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div
            className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 font-mono text-[12.5px] text-agentos-graphite"
            title={referralLink}
          >
            {referralLink}
          </div>
          <CopyButton value={referralLink} label="Копировать" copiedLabel="Скопировано" />
        </div>

        <p className="mt-3 text-[12px] leading-[1.55] text-agentos-subtle">
          Клиент, который перейдёт по ссылке, закрепляется за вами на 30 дней. Вознаграждение
          начисляется с каждого подтверждённого платежа.
        </p>
      </Card>

      {/* СТАТИСТИКА */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={MousePointerClick}
          label="Клики"
          value={String(stats.clicks)}
          hint="переходы по ссылке"
        />
        <StatCard
          icon={Users}
          label="Привлечено компаний"
          value={String(stats.referrals)}
          hint={`активных: ${stats.activeReferrals}`}
        />
        <StatCard
          icon={Coins}
          label="Заработано"
          value={money(stats.earned)}
          hint="всего начислено"
        />
        <StatCard
          icon={Wallet}
          label="Ожидает выплаты"
          value={money(stats.unpaid)}
          hint={`выплачено: ${money(stats.paid)}`}
          highlight={stats.unpaid > 0}
        />
      </div>

      {/* КОМПАНИИ */}
      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-4 py-3 sm:px-5">
          <div>
            <h2 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
              Привлечённые компании
            </h2>
            <p className="mt-0.5 text-[12px] text-agentos-subtle">
              Компания появляется здесь сразу после регистрации.
            </p>
          </div>
          <span className="inline-flex h-7 items-center rounded-full border border-agentos-line bg-agentos-bg px-2.5 text-[11px] tabular-nums text-agentos-muted">
            {stats.referrals}
          </span>
        </div>

        {data.referrals.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] leading-[1.6] text-agentos-muted sm:px-5">
            Пока ни одной компании. Отправьте ссылку первой компании — статистика появится здесь.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b border-agentos-line text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">
                  <th scope="col" className="px-4 py-2.5 font-medium sm:px-5">Компания</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Статус</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Ставка</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium sm:px-5">Дата</th>
                </tr>
              </thead>
              <tbody>
                {data.referrals.map((referral) => {
                  const status = REFERRAL_STATUS[referral.status];
                  return (
                    <tr key={referral.id} className="border-b border-agentos-line last:border-b-0">
                      <td className="max-w-[240px] truncate px-4 py-3 text-[13px] text-agentos-ink sm:px-5">
                        {referral.clinicName}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px]',
                            status.className,
                          )}
                        >
                          {status.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[12.5px] tabular-nums text-agentos-muted">
                        {referral.commissionRate}%
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-[12px] tabular-nums text-agentos-muted sm:px-5">
                        {shortDate(referral.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* НАЧИСЛЕНИЯ */}
      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-4 py-3 sm:px-5">
          <div>
            <h2 className="text-[14px] font-semibold tracking-[-0.2px] text-agentos-ink">
              История начислений
            </h2>
            <p className="mt-0.5 text-[12px] text-agentos-subtle">
              Ставка зависит от продукта: {RATE_LIST}.
            </p>
          </div>
          <span className="inline-flex h-7 items-center rounded-full border border-agentos-line bg-agentos-bg px-2.5 text-[11px] tabular-nums text-agentos-muted">
            {data.commissions.length}
          </span>
        </div>

        {data.commissions.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] leading-[1.6] text-agentos-muted sm:px-5">
            Начислений пока нет: они появляются после первого платежа привлечённой компании.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b border-agentos-line text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">
                  <th scope="col" className="px-4 py-2.5 font-medium sm:px-5">Компания</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Статус</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Сумма</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium sm:px-5">Дата</th>
                </tr>
              </thead>
              <tbody>
                {data.commissions.map((commission) => {
                  const status = COMMISSION_STATUS[commission.status];
                  return (
                    <tr key={commission.id} className="border-b border-agentos-line last:border-b-0">
                      <td className="max-w-[240px] truncate px-4 py-3 text-[13px] text-agentos-ink sm:px-5">
                        {commission.clinicName}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px]',
                            status.className,
                          )}
                        >
                          {status.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-[13px] font-medium tabular-nums text-agentos-ink">
                        {money(commission.amount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-[12px] tabular-nums text-agentos-muted sm:px-5">
                        {shortDate(commission.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="mt-5 text-[12px] leading-[1.6] text-agentos-subtle">
        Выплаты отмечаются вручную после сверки. Вопросы по начислениям —{' '}
        <a
          href="https://t.me/mono_supporty"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink"
        >
          Telegram @mono_supporty
        </a>
        {' или почта '}
        <a
          href={`mailto:${PARTNER_EMAIL}`}
          className="font-medium text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink"
        >
          {PARTNER_EMAIL}
        </a>
        .
      </p>
    </>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  highlight = false,
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  hint: string;
  highlight?: boolean;
}) {
  return (
    <Card className={highlight ? 'p-4 ring-1 ring-agentos-ink/20' : 'p-4'}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-subtle">{label}</p>
        <Icon size={14} strokeWidth={1.7} aria-hidden="true" className="shrink-0 text-agentos-faint" />
      </div>
      <p className="mt-2.5 text-[22px] font-semibold leading-none tracking-[-0.6px] tabular-nums text-agentos-ink">
        {value}
      </p>
      <p className="mt-1.5 text-[11.5px] leading-[1.4] text-agentos-subtle">{hint}</p>
    </Card>
  );
}
