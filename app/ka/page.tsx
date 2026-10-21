import { buildMetadata } from '@/lib/meta';

export const metadata = buildMetadata({
  title: 'Главная — ka',
  description: 'mono. — грузинская версия (WIP).',
  path: '/ka',
  languages: { ru: '/', en: '/en/agents', ka: '/ka' },
});

export default function KaHomePage() {
  return (
    <main id="main-content">
      <h1>ka — главная (заглушка)</h1>
    </main>
  );
}