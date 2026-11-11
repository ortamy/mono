import type { Metadata } from 'next';

import AuthGate from '@/components/dashboard/auth-gate';
import { LanguageProvider } from '@/components/i18n/language-provider';
import AeoReportPage from '@/components/dashboard/aeo-report-page';

/**
 * `/dashboard/aeo/[id]` — оплаченный AEO-отчёт клиента.
 *
 * Владелец проверяется серверным API (`account_id` из сессии, 404 на чужой),
 * страница только рендерит результат. Ссылка приходит письмом или из кабинета;
 * `AuthGate` возвращает после логина ровно на этот URL, а не в обзор.
 */

export const metadata: Metadata = {
  title: 'AEO-отчёт — кабинет',
  description: 'Оплаченный AEO-отчёт: балл, конкуренты, бизнес-влияние и чек-лист 24 проверок.',
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Статический экспорт (GitHub Pages) требует хотя бы один параметр у динамического
 * роута. Реальные id отчётов живут на сервере (API и Supabase в экспорт не
 * попадают), поэтому для экспорта достаточно одного placeholder: страница
 * останется noindex и честно покажет «Отчёт не найден».
 */
export function generateStaticParams(): { id: string }[] {
  return [{ id: '00000000-0000-4000-8000-000000000000' }];
}

export default async function DashboardAeoReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <LanguageProvider>
      <AuthGate>
        <AeoReportPage id={id} />
      </AuthGate>
    </LanguageProvider>
  );
}
