import Reveal from '@/components/reveal';
import type { Addon } from '@/lib/web-types';

export default function Addons({ items }: { items: Addon[] }) {
  return (
    <section className="web-addons" id="addons">
      <Reveal>
        <div className="section-heading">
          <p className="eyebrow">/ ДОП. УСЛУГИ</p>
          <h2>Можно<br /><em>добавить.</em></h2>
        </div>
      </Reveal>
      <div className="addons-grid">
        {items.map((item) => (
          <Reveal key={item.name}>
            <article className="addon-card">
              <h3 className="addon-name">{item.name}</h3>
              <p className="addon-price">{item.price}</p>
              <p className="addon-note">{item.note}</p>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
