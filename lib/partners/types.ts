/**
 * Модель данных партнёрской программы.
 *
 * Модуль изоморфный: типы импортируют и серверные роуты, и клиентские панели
 * (кабинет партнёра, вкладка «Партнёры» в админке). Ни `fs`, ни `crypto`,
 * ни `next/server` здесь быть не должно.
 */

import type { PartnerProduct } from './products';

/** Cookie сессии кабинета партнёра. HttpOnly — выставляется сервером. */
export const PARTNER_SESSION_COOKIE = 'mono_partner';

/** Срок жизни сессии партнёра — 30 дней, как и у реферальной cookie. */
export const PARTNER_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

/** Статус связки «партнёр → клиент». */
export type ReferralStatus = 'pending' | 'active';

/** Статус начисления. `paid` — выплачено вручную из админки. */
export type CommissionStatus = 'unpaid' | 'paid';

/** Партнёр в публичной форме: без хеша пароля и без серверных полей. */
export interface Partner {
  id: string;
  name: string;
  email: string;
  referralCode: string;
  /** Сумма к выплате по кэшу (источник правды — неоплаченные комиссии). */
  balance: number;
  createdAt: string;
}

/** Сводка кабинета партнёра. */
export interface PartnerStats {
  /** Переходы по ссылке. Учитываются, пока партнёрская программа включена. */
  clicks: number;
  /** Сколько компаний привязано к партнёру. */
  referrals: number;
  /** Сколько из них в статусе active. */
  activeReferrals: number;
  /** Всего начислено за всё время. */
  earned: number;
  /** Из начисленного ещё не выплачено. */
  unpaid: number;
  /** Из начисленного уже выплачено. */
  paid: number;
}

/**
 * Строка «Привлечённые компании» в кабинете партнёра.
 *
 * Email клиента намеренно не отдаём: партнёру достаточно названия компании и
 * даты, а персональные данные остаются в админке.
 */
export interface PartnerReferralView {
  id: string;
  clinicName: string;
  status: ReferralStatus;
  commissionRate: number;
  createdAt: string;
}

/** Строка «История начислений» в кабинете партнёра. */
export interface PartnerCommissionView {
  id: string;
  amount: number;
  status: CommissionStatus;
  clinicName: string;
  /** Продукт программы; null — платёж без продукта (виджет-тариф). */
  product?: PartnerProduct | null;
  /** Ставка, применённая к платежу: политика программы или историческая 20/15/10. */
  rate?: number | null;
  /** Валюта начисления. Всегда USD. */
  currency?: 'USD';
  createdAt: string;
}

/** Ответ /api/partners/me — всё, что нужно кабинету одним запросом. */
export interface PartnerDashboardData {
  partner: Partner;
  stats: PartnerStats;
  referralLink: string;
  referrals: PartnerReferralView[];
  commissions: PartnerCommissionView[];
  /** Откуда читаются данные: Supabase или файловый fallback. */
  storageMode: 'supabase' | 'file';
}

/** Строка таблицы «Партнёры» в админке. */
export interface AdminPartnerRow {
  id: string;
  name: string;
  email: string;
  referralCode: string;
  referrals: number;
  activeReferrals: number;
  /** Задолженность: сумма неоплаченных комиссий. */
  owed: number;
  /** Всего начислено за всё время. */
  earned: number;
  /** Всего выплачено. */
  paid: number;
  clicks: number;
  createdAt: string;
}

/** Срез админки по партнёрам. */
export interface AdminPartnersSnapshot {
  partners: AdminPartnerRow[];
  totalOwed: number;
  generatedAt: string;
  storageMode: 'supabase' | 'file';
}
