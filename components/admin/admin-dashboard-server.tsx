import { getDocs } from '@/lib/docs';
import { getEducationGroups } from '@/lib/education';
import AdminDashboard, { type AdminTabId } from './admin-dashboard';

/**
 * Server-обёртка админки: собирает build-time контент и отдаёт его клиентской
 * панели.
 *
 * «Обучение» и «Документация» — единственные вкладки с markdown: `fs` и парсер
 * живут на сервере, браузер получает готовый HTML, поэтому API им не нужен, и
 * обе работают и на Render, и в статическом экспорте.
 *
 * Контент читается **только** для своего маршрута. Иначе в payload каждой
 * страницы админки попадали бы все материалы: ~960 КБ «Обучения» и ~3,5 МБ
 * документации. Поэтому клик по вкладке с другой страницы уводит на отдельный
 * адрес (`/admin/education`, `/admin/docs`).
 */
export default function AdminDashboardServer({ initialTab }: { initialTab?: AdminTabId }) {
  const education = initialTab === 'education' ? getEducationGroups() : undefined;
  const docs = initialTab === 'docs' ? getDocs() : undefined;

  return <AdminDashboard initialTab={initialTab} education={education} docs={docs} />;
}
