import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { loadDataJSON, loadJSON } from '@/lib/content';
import type { DemoConfig } from '@/lib/data-types';
import UnifiedHeader from '@/components/navigation/unified-header';
import ShopFooter from '@/components/shop/shop-footer';

const demoConfigs: Record<string, DemoConfig> = {
  guesthouse: loadJSON<DemoConfig>('demos/guesthouse.json'),
  dentist: loadJSON<DemoConfig>('demos/dentist.json'),
  autoservice: loadJSON<DemoConfig>('demos/autoservice.json'),
};

export const metadata: Metadata = {
  title: 'Демо-лендинги | mono',
  description: 'Посмотрите, как выглядит сайт для вашей ниши. Выберите ниже и получите готовый проект.',
};

export default function DemoPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <UnifiedHeader section="demo" />

      <main id="main-content">
        <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
          <h2 className="mb-8 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink">
            Выберите нишу для просмотра демо
          </h2>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Object.keys(demoConfigs).map((niche) => {
              const config = demoConfigs[niche];
              return (
                <div
                  key={niche}
                  className="rounded-agentos border border-agentos-line bg-agentos-bg p-6 sm:p-8 hover:bg-agentos-card transition-colors"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <ArrowRight className="h-5 w-5 text-agentos-ink" />
                    <span className="text-[14px] font-medium text-agentos-ink">{config.name}</span>
                  </div>
                  <h3 className="text-[20px] font-semibold tracking-[-0.4px] text-agentos-ink mb-2">
                    {config.heading}
                  </h3>
                  <p className="text-[15px] leading-[1.6] text-agentos-muted mb-6">
                    {config.subtitle}
                  </p>
                  <Link
                    href={`/demo/${niche}`}
                    className="inline-flex h-12 items-center justify-center rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white"
                  >
                    Посмотреть демо {niche}
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </main>

      <ShopFooter />
    </div>
  );
}