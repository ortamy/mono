/**
 * Плоский список разделов сайта.
 *
 * Раньше здесь жили два несогласованных списка (NAV на 12 плоских пунктов и
 * неиспользуемый KA_NAV), а шапка держала третий — свой, внутри компонента.
 * Теперь пункты меню описаны в lib/header-nav.ts (там же группы и подписи),
 * а этот файл остаётся удобным плоским списком для подвала и тестов.
 */
import { navGroups } from '@/lib/header-nav';

export interface NavItem {
  label: string;
  href: string;
  /** end: пункт считается активным только при точном совпадении пути. */
  end?: boolean;
}

/** Плоский список всех пунктов меню — для подвала. */
export const NAV: NavItem[] = navGroups('ru')
  .flatMap((group) => group.links)
  .map((link) => ({ label: link.label, href: link.href }));

export { navGroups };
