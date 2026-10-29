import { buildMetadata } from '@/lib/meta';
export const metadata = {
  ...buildMetadata({ title: 'Web — ka', description: 'Веб-разработка.', path: '/ka/web', languages: { ru: '/web', ka: '/ka/web' } }),
  robots: { index: false, follow: false },
};
export default function Page() { return <main id="main-content"><h1>ka — web (заглушка)</h1></main>; }