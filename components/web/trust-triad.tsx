import Reveal from '@/components/reveal';
import type { TrustItem } from '@/lib/web-types';

export default function TrustTriad({ items }: { items: TrustItem[] }) {
  return (
    <section className="web-trust" aria-label="Условия">
      <div className="trust-grid">
        {items.map((item) => (
          <Reveal key={item.title}>
            <article className="trust-card">
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
