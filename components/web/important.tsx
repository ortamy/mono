import Reveal from '@/components/reveal';
import type { TrustItem } from '@/lib/web-types';

export default function ImportantToKnow({ items }: { items: TrustItem[] }) {
  return (
    <section className="web-important" id="important">
      <Reveal>
        <div className="section-heading">
          <p className="eyebrow">/ ВАЖНО ЗНАТЬ</p>
          <h2>Честно<br /><em>до старта.</em></h2>
        </div>
      </Reveal>
      <div className="important-list">
        {items.map((item) => (
          <Reveal key={item.title}>
            <article className="important-item">
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
