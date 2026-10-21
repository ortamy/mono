import type { Metadata } from 'next';

export const dynamic = 'force-static';

export const generateStaticParams = () => {
  return ['guesthouse', 'dentist', 'autoservice'].map((niche) => ({ niche }));
};

export default function DemoNichePage() {
  return (
    <main id="main-content">
      <h1>Demo</h1>
    </main>
  );
}
