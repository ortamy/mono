import { buildMetadata } from '@/lib/meta';
export const metadata = {
  ...buildMetadata({ title: 'Privacy — ka', description: 'Политика.', path: '/ka/privacy', languages: { ru: '/privacy', ka: '/ka/privacy' } }),
  robots: { index: false, follow: false },
};
export default function Page() { return <main id="main-content"><h1>ka — privacy (заглушка)</h1></main>; }