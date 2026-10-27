'use client';

/**
 * Хук словаря админки.
 *
 * Возвращает и сам словарь, и текущий язык: язык нужен для Intl-форматирования
 * (числа, даты, проценты и суммы в GEL), потому что «1 234,5» и «1,234.5» —
 * один и тот же смысл в разных языках.
 */

import { useLanguage } from '@/components/i18n/language-provider';
import { adminMessages, type AdminMessages } from '@/lib/admin-i18n';
import type { Language } from '@/lib/i18n';

export interface AdminI18n {
  lang: Language;
  t: AdminMessages;
}

export function useAdminI18n(): AdminI18n {
  const { lang } = useLanguage();
  return { lang, t: adminMessages(lang) };
}
