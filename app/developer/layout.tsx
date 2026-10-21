import '../design/design.css';
import DesignShell from '@/components/design/design-shell';
import { buildMetadata } from '@/lib/meta';
import type { Metadata } from 'next';

export const metadata: Metadata = buildMetadata({
  title: 'Сайты под ключ для гестхаусов Тбилиси',
  description: 'Сайт с прямой бронью, который окупит себя за первый месяц и избавит от комиссии Booking.com',
  path: '/developer/',
});

export default function DeveloperLayout({ children }: { children: React.ReactNode }) {
  return <DesignShell section="agents">{children}</DesignShell>;
}
