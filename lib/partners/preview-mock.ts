import { referralLink } from '../affiliate';
import { siteUrl } from '../site';
import type { PartnerReferralView, PartnerStats } from './types';

/**
 * Демо-срез партнёрского кабинета для переключателя вида в `/dashboard`.
 *
 * Зачем мок, а не настоящий кабинет: `/partners/dashboard` — отдельный продукт
 * с собственной сессией (HttpOnly-cookie `mono_partner`) и своим API
 * (`/api/partners/me`). Клиентский кабинет эту сессию не видит, поэтому
 * «Партнёрство» в переключателе показывает честный демо-вид с плашкой, а не
 * подделывает доступ к чужим деньгам. Ссылка на настоящий вход стоит рядом.
 *
 * Числа и компании вымышлены, но структура повторяет `PartnerDashboardData`:
 * если поля кабинета поменяются, TypeScript подсветит этот файл, а не только
 * компонент. Ставки взяты из `lib/partners/products.ts` в самих строках — это
 * демо-значение, а не источник правды для начислений.
 *
 * Модуль изоморфный: ни `fs`, ни `next/server`. Даты фиксированные, чтобы
 * разметка не зависела от времени сборки.
 */

/** Код демо-партнёра: проходит `isReferralCode` (A-Z0-9, минимум 6 символов). */
export const PARTNER_PREVIEW_CODE = 'DENTALHOUSE';

export interface PartnerPreviewData {
  code: string;
  link: string;
  stats: PartnerStats;
  referrals: PartnerReferralView[];
}

export const PARTNER_PREVIEW: PartnerPreviewData = {
  code: PARTNER_PREVIEW_CODE,
  // Та же формула, что у настоящего кабинета (`partnerReferralLink`), иначе
  // демо показывало бы ссылку другого формата, чем получит партнёр.
  link: referralLink(PARTNER_PREVIEW_CODE, siteUrl),
  stats: {
    clicks: 128,
    referrals: 6,
    activeReferrals: 4,
    earned: 4820,
    unpaid: 1240,
    paid: 3580,
  },
  referrals: [
    {
      id: 'preview-referral-nova',
      clinicName: 'Nova Dental',
      status: 'active',
      commissionRate: 20,
      createdAt: '2026-09-18T09:00:00.000Z',
    },
    {
      id: 'preview-referral-bright',
      clinicName: 'Bright Smile',
      status: 'pending',
      commissionRate: 15,
      createdAt: '2026-10-02T14:30:00.000Z',
    },
    {
      id: 'preview-referral-apex',
      clinicName: 'Apex Clinic',
      status: 'active',
      commissionRate: 20,
      createdAt: '2026-10-21T11:15:00.000Z',
    },
    {
      id: 'preview-referral-lumen',
      clinicName: 'Lumen Studio',
      status: 'pending',
      commissionRate: 10,
      createdAt: '2026-11-01T08:45:00.000Z',
    },
  ],
};
