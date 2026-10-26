'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  CircleAlert,
  Handshake,
  Loader2,
  RefreshCw,
  Wallet,
} from 'lucide-react';

import { fetchAdminPartners, payoutPartner } from '@/lib/admin/client';
import type { AdminPartnerRow, AdminPartnersSnapshot } from '@/lib/partners/types';
import { cn } from '@/lib/utils';
import { Card } from './ui';

/**
 * Вкладка «Партнёры» в админке.
 *
 * Данные приходят из защищённого /api/admin/partners, а не из overview: таблица
 * нужна редко, и грузить её вместе с клиентами нет смысла. Пока вкладка не
 * открыта, запрос не отправляется.
 *
 * «Отметить как выплачено» — двухшаговая кнопка: первый клик показывает сумму и
 * просит подтверждение, второй отправляет POST. Денежное действие не должно
 * случаться от одного случайного клика.
 */

const money = (value: number) =>
  `${value.toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} GEL`;

const shortDate = (iso: string) => {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '—';
  return new Date(time).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function PartnersPanel({ active }: { active: boolean }) {
  const [snapshot, setSnapshot] = useState<AdminPartnersSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const loadedRef = useRef(false);

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');

    const result = await fetchAdminPartners();

    if (result.ok) {
      setSnapshot(result.snapshot);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!active || loadedRef.current) return;
    loadedRef.current = true;
    void load('initial');
  }, [active, load]);

  async function handlePayout(row: AdminPartnerRow) {
    if (busyId) return;
    setBusyId(row.id);
    setError('');
    setNotice('');

    const result = await payoutPartner(row.id);

    if (!result.ok) {
      setError(result.error || 'Не удалось отметить выплату');
      setBusyId(null);
      setConfirmId(null);
      return;
    }

    if (result.snapshot) setSnapshot(result.snapshot);
    setNotice(
      `${row.name}: выплачено ${money(result.paid ?? 0)}. Задолженность обнулена.`,
    );
    setBusyId(null);
    setConfirmId(null);
  }

  const partners = snapshot?.partners ?? [];

  return (
    <section aria-labelledby="admin-heading-partners">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-partners"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            Партнёры
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            Партнёрская программа: кто привёл клиник, сколько начислено и сколько осталось
            выплатить. Партнёры регистрируются на{' '}
            <Link
              href="/partners"
              className="text-agentos-ink underline underline-offset-2 transition-colors hover:text-agentos-graphite"
            >
              /partners
            </Link>
            .
          </p>
        </div>

        <div className="flex items-center gap-2">
          {snapshot && (
            <>
              <span
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px]',
                  snapshot.storageMode === 'supabase'
                    ? 'border-agentos-up/30 bg-agentos-up/5 text-agentos-upText'
                    : 'border-agentos-down/30 bg-agentos-down/5 text-agentos-down',
                )}
                title={
                  snapshot.storageMode === 'supabase'
                    ? 'Партнёры и начисления читаются из Supabase'
                    : 'Таблицы партнёрки ещё не созданы — используется файловый fallback'
                }
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    snapshot.storageMode === 'supabase' ? 'bg-agentos-up' : 'bg-agentos-down',
                  )}
                  aria-hidden="true"
                />
                {snapshot.storageMode === 'supabase' ? 'Supabase' : 'Файл'}
              </span>
              <span
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] tabular-nums',
                  snapshot.totalOwed > 0
                    ? 'border-agentos-ink/25 bg-agentos-soft text-agentos-ink'
                    : 'border-agentos-line bg-agentos-card text-agentos-muted',
                )}
                title="Сумма неоплаченных комиссий по всем партнёрам"
              >
                <Wallet size={12} strokeWidth={1.8} aria-hidden="true" />
                К выплате: {money(snapshot.totalOwed)}
              </span>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              loadedRef.current = true;
              void load('refresh');
            }}
            disabled={refreshing || loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
          >
            <RefreshCw
              size={12}
              strokeWidth={1.8}
              aria-hidden="true"
              className={refreshing ? 'animate-spin' : undefined}
            />
            Обновить
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void load('refresh')}
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            Повторить
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-up/30 bg-agentos-up/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-upText"
        >
          <BadgeCheck size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
          {notice}
        </div>
      )}

      {snapshot?.storageMode === 'file' && (
        <div
          role="status"
          className="mt-4 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          Партнёрские данные пока лежат в файле на инстансе. Выполните{' '}
          <code className="font-mono text-[11px]">supabase/migrations/006_affiliate.sql</code> в SQL
          Editor — иначе партнёры и начисления не переживут перезапуск или переезд Render.
        </div>
      )}

      <Card className="mt-4 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-4 py-14 text-[12.5px] text-agentos-muted">
            <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
            Загружаю партнёров…
          </div>
        ) : partners.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-subtle">
              <Handshake size={17} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <p className="mt-3 text-[13px] font-medium text-agentos-ink">Партнёров пока нет</p>
            <p className="mx-auto mt-1 max-w-[420px] text-[12.5px] leading-[1.6] text-agentos-muted">
              Первый партнёр появится здесь после регистрации на /partners. Его ссылка и начисления
              начнут учитываться сразу.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-agentos-line text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">
                  <th scope="col" className="px-4 py-2.5 font-medium sm:px-5">Партнёр</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Привлечено клиентов</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Задолженность</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Выплачено</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium sm:px-5">Действие</th>
                </tr>
              </thead>
              <tbody>
                {partners.map((row) => (
                  <tr key={row.id} className="border-b border-agentos-line last:border-b-0">
                    <td className="px-4 py-3 sm:px-5">
                      <p className="text-[13px] font-medium text-agentos-ink">{row.name}</p>
                      <p className="mt-0.5 text-[11.5px] text-agentos-muted">{row.email}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-agentos-faint">
                        {row.referralCode} · с {shortDate(row.createdAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[13px] tabular-nums text-agentos-ink">{row.referrals}</p>
                      <p className="mt-0.5 text-[11px] text-agentos-subtle">
                        активных: {row.activeReferrals} · кликов: {row.clicks}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-[13px] font-semibold tabular-nums text-agentos-ink">
                      {money(row.owed)}
                      <span className="mt-0.5 block text-[10.5px] font-normal text-agentos-subtle">
                        начислено {money(row.earned)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-[13px] tabular-nums text-agentos-muted">
                      {money(row.paid)}
                    </td>
                    <td className="px-4 py-3 text-right sm:px-5">
                      {confirmId === row.id ? (
                        <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handlePayout(row)}
                            disabled={busyId === row.id}
                            className="inline-flex h-8 items-center gap-1.5 rounded-control bg-agentos-ink px-2.5 text-[11.5px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
                          >
                            {busyId === row.id && (
                              <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                            )}
                            Подтвердить {money(row.owed)}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmId(null)}
                            disabled={busyId === row.id}
                            className="inline-flex h-8 items-center rounded-control border border-agentos-line bg-agentos-card px-2 text-[11.5px] text-agentos-muted transition-colors hover:text-agentos-ink disabled:opacity-60"
                          >
                            Отмена
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setNotice('');
                            setConfirmId(row.id);
                          }}
                          disabled={row.owed <= 0}
                          title={row.owed <= 0 ? 'Задолженности нет' : undefined}
                          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Wallet size={12} strokeWidth={1.8} aria-hidden="true" />
                          Отметить как выплачено
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="mt-3 text-[11.5px] leading-[1.55] text-agentos-subtle">
        «Отметить как выплачено» переводит все неоплаченные начисления партнёра в статус
        «выплачено» и обнуляет его баланс. Действие фиксируется в журнале админки.
      </p>
    </section>
  );
}
