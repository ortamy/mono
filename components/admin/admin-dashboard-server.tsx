import { getEducationDocs } from '@/lib/education';
import AdminDashboard, { type AdminTabId } from './admin-dashboard';

/**
 * Server-обёртка админки: собирает материалы «Обучения» и отдаёт их клиентской
 * панели.
 *
 * Так же устроена `/docs`: `fs` и markdown остаются на сервере (читаются на
 * этапе сборки), браузер получает готовый HTML, а серверный API вкладке не
 * нужен. Поэтому «Обучение» работает и на Render, и в статическом экспорте.
 *
 * Обёртку используют все страницы группы `(panel)`, чтобы вкладка открывалась
 * на любом адресе админки, а не только на `/admin/education`.
 */
export default function AdminDashboardServer({ initialTab }: { initialTab?: AdminTabId }) {
  return <AdminDashboard initialTab={initialTab} education={getEducationDocs()} />;
}
