import { buildMetadata } from '@/lib/meta';
import { loadDataJSON } from '@/lib/content';
import type { SiteConfig } from '@/lib/data-types';

export const metadata = buildMetadata({
  title: 'Главная — ka',
  description: 'mono. — грузинская версия (WIP).',
  path: '/ka',
  languages: { ru: '/', en: '/en/agents', ka: '/ka' },
});

export default function KaHomePage() {
  const site = loadDataJSON<SiteConfig>('site-ka.json') as SiteConfig & {
    hero: SiteConfig['hero'] & { primary_cta: { label: string; href: string }; secondary_cta: { label: string; href: string } };
  };

  return (
    <main id="main-content">
      <h1>{site.hero.title_top}</h1>
      <p className="eyebrow">{site.hero.eyebrow}</p>
      <h2>{site.hero.title_bottom}</h2>
      <p>{site.hero.subtitle}</p>
      <div className="badges">
        {site.hero.badges.map((badge: string, i: number) => (
          <span key={i} className="badge">{badge}</span>
        ))}
      </div>
      <div className="cta-section">
        <a href={site.hero.primary_cta.href} className="primary-cta">{site.hero.primary_cta.label}</a>
        <a href={site.hero.secondary_cta.href} className="secondary-cta">{site.hero.secondary_cta.label}</a>
      </div>
      <section className="ai-services">
        <h2>{site.ai_services.heading_a}</h2>
        <p>{site.ai_services.note}</p>
        <ul>
          {site.ai_services.items.map((item: any) => (
            <li key={item.id}>
              <h3>{item.title}</h3>
              <p>{item.desc}</p>
              <span className="term">{item.term}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="competencies">
        <h2>{site.competencies.heading_a}</h2>
        <h3>{site.competencies.heading_b}</h3>
        <p>{site.competencies.lead}</p>
        <ul>
          {site.competencies.items.map((item: any) => (
            <li key={item.id}>
              <div>
                <strong>{item.title}</strong>
                <span className="tech">{item.tech}</span>
              </div>
              <p>{item.desc}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="about">
        <h2>{site.about.heading_a}</h2>
        <h3>{site.about.heading_b}</h3>
        <p>{site.about.text}</p>
        <div className="stats">
          {site.about.stats.map((stat: { value: string; label: string }) => (
            <div key={stat.value}>
              <span className="value">{stat.value}</span>
              <span className="label">{stat.label}</span>
            </div>
          ))}
        </div>
        <a href={site.about.more_href} className="more-link">{site.about.more_label}</a>
      </section>
      <section className="cta">
        <h2>{site.cta.heading_a}</h2>
        <h3>{site.cta.heading_b}</h3>
        <p>{site.cta.offer_text}</p>
        <a href="#" className="audit-btn">{site.cta.offer_title}</a>
        <ul className="audit-steps">
          {site.cta.audit_steps.map((step: string, i: number) => (
            <li key={i}>{step}</li>
          ))}
        </ul>
        <div>{site.cta.audit_outcome}</div>
        <a href="#" className="telegram-link">{site.cta.telegram_label}</a>
      </section>
      <footer>
        <p>{site.footer.rights}</p>
      </footer>
    </main>
  );
}