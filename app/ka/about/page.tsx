import { buildMetadata } from '@/lib/meta';
export const metadata = {
  ...buildMetadata({ title: 'О нас — ka', description: 'Обо мне.', path: '/ka/about', languages: { ru: '/about', ka: '/ka/about' } }),
  robots: { index: false, follow: false },
};
export default function Page() { return <main id="main-content"><h1>ka — about (заглушка)</h1></main>; }