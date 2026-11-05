/** Подвал портфолио и лендинга агентов: контакты, разделы, ссылка на основной сайт. */
import Link from 'next/link';
import Logo from '@/components/logo';
import type { AgentsLang } from '@/lib/locale';
import { agentsHomePath } from '@/lib/locale';
import type { DesignChromeVariant } from './design-shell';

const DESIGN_COLUMNS = [
  {
    title: 'Разделы',
    links: [
      { label: 'Работы', href: '/design/#work' },
      { label: 'Услуги', href: '/design/#services' },
      { label: 'Обо мне', href: '/design/#about' },
      { label: 'Контакты', href: '/design/#contact' },
    ],
  },
  {
    title: 'Связь',
    links: [
      { label: 'Telegram @mono_supporty', href: 'https://t.me/mono_supporty', external: true },
      { label: 'monoai_support@proton.me', href: 'mailto:monoai_support@proton.me', external: true },
    ],
  },
];

function agentsColumns(lang: AgentsLang) {
  const home = agentsHomePath(lang);
  if (lang === 'en') {
    return [
      {
        title: 'Sections',
        links: [
          { label: 'Capabilities', href: `${home}#chatbot` },
          { label: 'Cases', href: `${home}#work` },
          { label: 'Pricing', href: `${home}#pricing` },
          { label: 'Request', href: `${home}#contact` },
          { label: 'Privacy', href: '/privacy' },
        ],
      },
      {
        title: 'Contact',
        links: [
          { label: 'Telegram @mono_supporty', href: 'https://t.me/mono_supporty', external: true },
          { label: 'monoai_support@proton.me', href: 'mailto:monoai_support@proton.me', external: true },
        ],
      },
    ];
  }
  return [
    {
      title: 'Разделы',
      links: [
        { label: 'Возможности', href: `${home}#chatbot` },
        { label: 'Кейсы', href: `${home}#work` },
        { label: 'Тарифы', href: `${home}#pricing` },
        { label: 'Пайплайн', href: '/ai-agents/pipeline' },
        { label: 'Заявка', href: `${home}#contact` },
        { label: 'Политика', href: '/privacy' },
      ],
    },
    {
      title: 'Связь',
      links: [
        { label: 'Telegram @mono_supporty', href: 'https://t.me/mono_supporty', external: true },
        { label: 'monoai_support@proton.me', href: 'mailto:monoai_support@proton.me', external: true },
      ],
    },
  ];
}

export default function DesignFooter({
  variant = 'design',
  lang = 'ru',
}: {
  variant?: DesignChromeVariant;
  lang?: AgentsLang;
}) {
  const isAgents = variant === 'agents';
  const columns = isAgents ? agentsColumns(lang) : DESIGN_COLUMNS;
  const blurb = isAgents
    ? lang === 'en'
      ? 'AI agents for e-commerce and SaaS: RAG, support, sales, and content.'
      : 'AI-агенты для e-commerce и SaaS: RAG, поддержка, продажи и контент.'
    : 'UX/UI-дизайнер: сайты, приложения и интерфейсы. Figma, AI-инструменты, дизайн-системы.';
  const rights = lang === 'en' ? 'All rights reserved.' : 'Все права защищены.';
  const brand = isAgents ? 'mono.' : 'UX/UI дизайнер';
  const privacyLabel = lang === 'en' ? 'Privacy' : 'Политика';
  const siteLabel = lang === 'en' ? 'mono site' : 'Сайт mono';
  return (
    <footer className="d-surface mx-0 w-full max-w-none border-t border-[var(--d-line)] overflow-hidden">
      <div className="mx-auto w-full max-w-[1100px] px-4 py-8 sm:px-8 sm:py-16">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[1.4fr_1fr_1fr] md:gap-10">
          <div>
            <p className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.6px] text-[var(--d-ink)]">
              <Logo section={isAgents ? 'agents' : undefined} mutedClassName="d-faint" />
            </p>
            <p className="mt-3 max-w-[300px] text-[13px] leading-[1.6] d-muted">
            {blurb}
            </p>
          </div>

          {columns.map((col) => (
            <div key={col.title}>
              <p className="text-[11px] uppercase tracking-[0.08em] d-faint">{col.title}</p>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((l) => (
                  <li key={l.label} className="break-words">
                    {'external' in l && l.external ? (
                      <a href={l.href} target="_blank" rel="noreferrer" className="text-sm sm:text-base d-muted transition-colors hover:text-[var(--d-ink)] break-words">
                        {l.label}
                      </a>
                    ) : (
                      <a href={'href' in l ? l.href : '#'} className="text-sm sm:text-base d-muted transition-colors hover:text-[var(--d-ink)] break-words">
                        {l.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-[var(--d-line)] pt-4 text-[12px] d-faint sm:flex-row sm:items-center sm:justify-between sm:pt-8">
          <span>© {new Date().getFullYear()} {brand}. {rights}</span>
          <div className="flex items-center gap-5">
            <a href="https://t.me/mono_supporty" target="_blank" rel="noreferrer" className="transition-colors hover:text-[var(--d-ink)]">Telegram</a>
            {isAgents ? <Link href="/privacy" className="transition-colors hover:text-[var(--d-ink)]">{privacyLabel}</Link> : null}
            <Link href="/" className="transition-colors hover:text-[var(--d-ink)]">{siteLabel}</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}