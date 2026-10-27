import { getEducationGroups } from '@/lib/education';
import AdminDashboard, { type AdminTabId } from './admin-dashboard';

/**
 * Server-обёртка админки: собирает материалы «Обучения» и отдаёт их клиентской
 * панели.
 *
 * Так же устроена `/docs`: `fs` и markdown остаются на сервере (читаются на
 * этапе сборки), браузер получает готовый HTML, а серверный API вкладке не
 * нужен. Поэтому «Обучение» работает и на Render, и в статическом экспорте.
 *
 * Контент читается только для `/admin/education`: на остальных страницах
 * вкладка уводит на этот адрес. Иначе markdown всех материалов попадал бы в
 * payload каждой страницы админки (~400 КБ).
 */
export default function AdminDashboardServer({ initialTab }: { initialTab?: AdminTabId }) {
  const education = initialTab === 'education' ? getEducationGroups() : undefined;

  return <AdminDashboard initialTab={initialTab} education={education} />;
}
