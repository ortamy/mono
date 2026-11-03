/**
 * «Зрение» двух финансово-сервисных ролей: коллектора счетов и онбординга.
 *
 * Обе читают один и тот же админский срез аккаунтов
 * (`listAccountsForAdmin`), но отвечают на разные вопросы:
 *   • `fetchInvoiceCollectorData` — у кого истёк или истекает оплаченный период;
 *   • `fetchOnboardingData` — кто не дошёл до первого диалога.
 *
 * Почему один модуль: это один источник и одни правила деградации. Без Supabase
 * обе функции читают файловый стор и возвращают честный текст, а не пустую
 * таблицу, которая выглядела бы как «всё хорошо».
 */

import { EXPIRING_SOON_DAYS, daysUntilExpiry, planPhaseOf } from '@/lib/accounts/lifecycle';
import { listAccountsForAdmin } from '@/lib/accounts/server';
import type { AdminAccountRow } from '@/lib/admin/types';

/** Сколько строк отдаём модели: больше в отчёт не влезает и не нужно. */
const MAX_ROWS = 15;

function cell(value: string | null | undefined): string {
  return (value ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
}

function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return Math.floor((Date.now() - ms) / (24 * 60 * 60 * 1000));
}

function money(account: AdminAccountRow): string {
  if (account.lastPaymentAmount === null) return 'нет данных';
  const currency = account.lastPaymentCurrency || 'USD';
  return `${account.lastPaymentAmount} ${currency}`;
}

function asCell(value: string | null | undefined): string {
  return cell(value) || '—';
}

export async function fetchInvoiceCollectorData(): Promise<string> {
  try {
    const accounts = await listAccountsForAdmin();
    const candidates = accounts
      .filter((account) => account.plan !== 'free' && !account.blocked)
      .map((account) => {
        const expiresAt = account.paidUntil ?? account.planExpiresAt;
        return {
          account,
          expiresAt,
          phase: planPhaseOf({ plan: account.plan, expiresAt }),
          daysLeft: daysUntilExpiry(expiresAt),
        };
      })
      .filter((row) => row.phase === 'expiring' || row.phase === 'expired')
      .sort((left, right) => (left.daysLeft ?? 0) - (right.daysLeft ?? 0))
      .slice(0, MAX_ROWS);

    const paid = accounts.filter((account) => account.plan !== 'free' && !account.blocked);
    const header = [
      `Аккаунтов всего: ${accounts.length}. Платных без блокировки: ${paid.length}.`,
      `Просрочено/истекает в ближайшие ${EXPIRING_SOON_DAYS} дней: ${candidates.length}.`,
    ].join('\n');

    if (candidates.length === 0) {
      return `${header}\n\nКлиентов с истекающим или просроченным сроком нет.`;
    }

    const rows = candidates.map(({ account, expiresAt, phase, daysLeft }) => {
      const derived = account.paidUntilDerived ? ' (выведено из платежей)' : '';
      const when = asCell(expiresAt) + derived;
      const days = phase === 'expired' ? `${Math.abs(daysLeft ?? 0)} дн. назад` : `через ${daysLeft ?? 0} дн.`;
      return `| ${cell(account.clinicName || account.email)} | ${cell(account.email)} | ${cell(account.plan)} | ${when} | ${days} | ${money(account)} | ${asCell(account.lastPaidAt)} |`;
    });

    return [
      header,
      '',
      '| Клиент | Email | Тариф | Срок | Статус срока | Последний платёж | Дата платежа |',
      '|---|---|---|---|---|---|---|',
      ...rows,
      '',
      'Ограничение: сумма к доплате в данных не хранится — показан только последний платёж. Не выдумывай сумму долга: если нужна, её проверяет человек.',
    ].join('\n');
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'неизвестная ошибка';
    console.warn('[agents/invoice-collector] accounts read failed:', message);
    return `Книга клиентов недоступна: ${message}. Не выдумывай должников — проверь хранилище и повтори запуск.`;
  }
}

export async function fetchOnboardingData(): Promise<string> {
  try {
    const accounts = await listAccountsForAdmin();
    const candidates = accounts
      .filter((account) => !account.blocked && account.status !== 'expired' && account.status !== 'disabled')
      .map((account) => {
        const missing: string[] = [];
        if (!account.onboarding.clinicName) missing.push('название');
        if (!account.knowledgeLoaded) missing.push('база знаний');
        if (!account.onboarding.snippet) missing.push('сниппет');
        return { account, missing, days: daysSince(account.createdAt) };
      })
      .filter((row) => row.missing.length > 0)
      .sort((left, right) => (right.days ?? 0) - (left.days ?? 0))
      .slice(0, MAX_ROWS);

    const active = accounts.filter((account) => !account.blocked && account.status !== 'expired' && account.status !== 'disabled');
    const header = [
      `Аккаунтов в воронке: ${active.length}.`,
      `С незавершёнными шагами онбординга: ${candidates.length}.`,
    ].join('\n');

    if (candidates.length === 0) {
      return `${header}\n\nВсе аккаунты прошли шаги онбординга.`;
    }

    const rows = candidates.map(
      ({ account, missing, days }) =>
        `| ${cell(account.clinicName || account.email)} | ${cell(account.email)} | ${cell(account.createdAt)} | ${days ?? '—'} | ${missing.join(', ')} | ${account.dialogsUsed} | ${asCell(account.plan)} |`,
    );

    return [
      header,
      '',
      '| Клиент | Email | Создан | Дней | Чего не хватает | Диалогов | Тариф |',
      '|---|---|---|---|---|---|---|',
      ...rows,
      '',
      'Ограничение: это флаги мастера настройки и счётчик диалогов, а не переписка. Причину остановки роль не знает и должна спросить, а не додумать.',
    ].join('\n');
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'неизвестная ошибка';
    console.warn('[agents/onboarding] accounts read failed:', message);
    return `Данные аккаунтов недоступны: ${message}. Не выдумывай клиентов — проверь хранилище и повтори запуск.`;
  }
}
