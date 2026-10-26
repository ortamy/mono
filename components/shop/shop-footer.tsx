import Link from 'next/link';
import Logo from '@/components/logo';

const COLUMNS = [
  {
    title: 'Разделы',
    links: [
      { label: 'Компетенции', href: '/#competencies' },
      { label: 'Кейсы', href: '/#cases' },
      { label: 'Тарифы', href: '/#pricing' },
      { label: 'FAQ', href: '/#faq' },
      { label: 'Блог', href: '/blog' },
      { label: 'Бесплатный аудит', href: '/audit' },
      { label: 'Партнёрам — 20%', href: '/partners' },
    ],
  },
  {
    title: 'Связь',
    links: [
      { label: 'Telegram @mono_supporty', href: 'https://t.me/mono_supporty', external: true },
      { label: 'Бесплатный аудит', href: '/audit' },
    ],
  },
];

/** Подвал лендинга: полоса на всю ширину, контент max-w-[1100px], три колонки. */
export default function ShopFooter() {
  return (
    <footer className="w-full border-t border-agentos-line bg-agentos-card">
      <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Link href="/" className="whitespace-nowrap text-[18px] font-semibold tracking-[-0.6px] text-agentos-ink" aria-label="mono. — на главную">
              <Logo mutedClassName="text-agentos-faint" />
            </Link>
            <p className="mt-3 max-w-[320px] text-[13px] leading-[1.6] text-agentos-muted">
              Продуктовый дизайн и ИИ-автоматизация для e-commerce и SaaS. Интерфейсы, которые считаются в метриках.
            </p>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="text-[11px] uppercase tracking-[0.08em] text-agentos-faint">{col.title}</p>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((l) => (
                  <li key={l.label}>
                    {'external' in l && l.external ? (
                      <a href={l.href} target="_blank" rel="noreferrer" className="text-[14px] text-agentos-muted transition-colors hover:text-agentos-ink">
                        {l.label}
                      </a>
                    ) : (
                      <Link href={'href' in l ? l.href : '#'} className="text-[14px] text-agentos-muted transition-colors hover:text-agentos-ink">
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-agentos-line pt-6 text-[12px] text-agentos-faint sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} mono. Все права защищены.</span>
          <div className="flex items-center gap-5">
            <a href="https://t.me/mono_supporty" target="_blank" rel="noreferrer" className="transition-colors hover:text-agentos-ink">Telegram</a>
            <Link href="/privacy" className="transition-colors hover:text-agentos-ink">Политика конфиденциальности</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}