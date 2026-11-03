import type { DashboardTier } from '@/lib/accounts/types';
import type { DashboardTabId, DashboardViewId } from '@/lib/dashboard-mock';

/**
 * Вкладки кабинета по сегментам. Чистый модуль без React и иконок: набор
 * вкладок — это правило доступа к продукту, и его нужно тестировать отдельно
 * от разметки. Иконки остаются в `dashboard-shell.tsx`.
 *
 * SMB — операционные инструменты консьержа.
 * Mid — Agent OS: обзор, одобрения, агенты, результаты и база знаний.
 * Enterprise — Control Plane и проекты вдобавок к агентам.
 *
 * «Настройки» есть у всех: это единственный экран, который не зависит от
 * сегмента. Панели чужого сегмента не рендерятся вовсе, поэтому набор вкладок
 * здесь — не косметика, а граница продукта.
 */

export const SMB_TAB_IDS = [
  'overview',
  'knowledge',
  'dialogs',
  'leads',
  'integrations',
  'settings',
] as const satisfies readonly DashboardTabId[];

export const MIDMARKET_TAB_IDS = [
  'overview',
  'approvals',
  'agents',
  'outcomes',
  'knowledge',
  'settings',
] as const;

export const ENTERPRISE_TAB_IDS = [
  'overview',
  'control-plane',
  'agents',
  'projects',
  'settings',
] as const;

/**
 * Вкладки партнёрского демо-вида (переключатель вида в шапке кабинета).
 *
 * Партнёрский кабинет — отдельный продукт со своей сессией, поэтому его набор
 * короче клиентского: «Обзор», «Мои клиенты», «Выплаты» и «Настройки». Клиенты
 * и выплаты пока пустые состояния — настоящие данные читает `/partners/dashboard`.
 */
export const PARTNER_TAB_IDS = [
  'overview',
  'my-clients',
  'payouts',
  'settings',
] as const satisfies readonly DashboardViewId[];

export function tabIdsForTier(tier: DashboardTier): readonly DashboardViewId[] {
  if (tier === 'enterprise') return ENTERPRISE_TAB_IDS;
  if (tier === 'mid') return MIDMARKET_TAB_IDS;
  return SMB_TAB_IDS;
}

/**
 * Стартовая вкладка. Enterprise открывает Control Plane, остальные — «Обзор».
 * Глубокая ссылка (`/dashboard/integrations`, `/dashboard/settings`) сохраняется:
 * если такой вкладки нет в сегменте, `activeTab` упадёт в fallback, а не в
 * пустой экран.
 */
export function startTabForTier(tier: DashboardTier, initialTab: DashboardTabId): DashboardViewId {
  if (tier === 'enterprise' && initialTab === 'overview') return 'control-plane';
  return initialTab;
}

export function fallbackTabForTier(tier: DashboardTier): DashboardViewId {
  return tier === 'enterprise' ? 'control-plane' : 'overview';
}
