'use client';

/**
 * Хук словаря кабинета клиента.
 *
 * Возвращает и сам словарь, и текущий язык: язык нужен для Intl-форматирования
 * (время сохранения, размер файла), потому что «12:05» и «1,5 КБ» в английской
 * версии выглядят иначе.
 */

import { useLanguage } from '@/components/i18n/language-provider';
import { dashboardMessages, type DashboardMessages } from '@/lib/dashboard-i18n';
import type { Language } from '@/lib/i18n';

export interface DashboardI18n {
  lang: Language;
  t: DashboardMessages;
}

export function useDashboardI18n(): DashboardI18n {
  const { lang } = useLanguage();
  return { lang, t: dashboardMessages(lang) };
}
