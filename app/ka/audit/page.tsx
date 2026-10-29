import { buildMetadata } from '@/lib/meta';
export const metadata = {
  ...buildMetadata({ title: 'Аудит — ka', description: 'Лид-магнит.', path: '/ka/audit', languages: { ru: '/audit', ka: '/ka/audit' } }),
  // Заглушка без перевода: не отдаём её в индекс и не плодим тонкие дубли.
  robots: { index: false, follow: false },
};
export default function Page() { return <main id="main-content"><h1>ka — audit (заглушка)</h1></main>; }