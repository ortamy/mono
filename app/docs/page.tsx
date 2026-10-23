'use client';

import { cn } from '@/lib/utils';
import { useState, useEffect } from 'react';

interface DocPage {
  id: string;
  title: string;
  content: string;
}

interface DocSection {
  id: string;
  title: string;
  pages: DocPage[];
}

interface SidebarProps {
  sections: DocSection[];
  activePage: string;
  setActivePage: (href: string) => void;
}

const sectionContent: Record<string, string> = {
  about: '# О проекте\n\nmono. — это digital-студия одного специалиста. Делаем сайты под ключ за 7 дней и внедряем AI-агентов.\n\nЦенности: скорость, прозрачность, результат.',
  products: '# Продукты и Цены\n\n### Сайт (Старт): 600 GEL\nЛендинг, кнопка WhatsApp, базовое SEO.\n\n### Рост: 1000 GEL\n+ Календарь брони, AI-консьерж, галерея.\n\n### Премиум: 2000 GEL\n+ AI-агент (продажи), Telegram-интеграция, обучение.',
  stack: '# Технологический стек\n\nNext.js 16 (App Router), React, Tailwind CSS, TypeScript, Supabase (PostgreSQL), OpenAI/LangChain (для AI-агентов), V0 (для дизайна), Cline (для генерации кода).',
  marketing: '# Маркетинг и Продажи\n\n## Главный оффер\n«Сайты и ИИ-агенты под ключ. Запуск за 7 дней. Перестаньте терять клиентов ночью».\n\n## Целевая аудитория\nСтоматологии, гестхаусы, e-commerce.\n\n## Каналы\nХолодный WhatsApp/Telegram (через Apify), LinkedIn, Upwork.\n\n## Скрипт продаж\nПоказать боль (ночные лиды) -> Показать демо (с их названием) -> Предложить пилот.',
  process: '# Процесс работы\n\n1. Брифинг и анализ (1 день).\n2. Дизайн-концепт (1 день).\n3. Разработка и интеграции (3 дня).\n4. Тестирование и запуск (1 день).\n5. Поддержка (по желанию).'
};

const Content: React.FC = () => {
  const [activePage, setActivePage] = useState('about');

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.substring(1) || 'about';
      setActivePage(hash);
    };
    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const content = sectionContent[activePage] || sectionContent.about;

  return (
    <main
      className="flex-1 max-w-[800px] p-6 overflow-y-auto"
      style={{ background: 'bg-agentos-bg', color: 'text-agentos-ink' }}
    >
      <div
        className="prose max-w-none leading-relaxed mb-4"
        style={{ color: 'text-agentos-ink' }}
      >
        {content}
      </div>
    </main>
  );
};

const Sidebar: React.FC<SidebarProps> = ({ sections, activePage, setActivePage }) => {
  return (
    <aside className="bg-agentos-card w-64 h-screen sticky top-20 border-r border-agentos-line flex flex-col">
      <div className="p-4 border-b border-agentos-line flex items-center justify-between">
        <h2 className="font-medium text-agentos-ink text-sm">Документация</h2>
        <button
          onClick={() => setActivePage('')}
          className="p-1 rounded-control hover:bg-agentos-soft transition-colors"
        >
          <svg
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M3 12l2-2m6 6l2-2m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </button>
      </div>
      <nav className="p-2 overflow-y-auto flex-1">
        {sections.map((section) => (
          <div key={section.id} className="mb-4">
            <h3 className="font-semibold text-agentos-ink text-sm mb-3">
              {section.title}
            </h3>
            <ul className="space-y-1 flex flex-col">
              {section.pages.map((page) => {
                const isActive = activePage === page.id;
                const linkClass = isActive
                  ? "block rounded-control px-2 py-1.5 font-medium text-agentos-ink text-sm hover:bg-agentos-soft transition-colors"
                  : "block rounded-control px-2 py-1.5 text-agentos-muted text-sm hover:text-agentos-ink hover:bg-agentos-soft transition-colors";
                return (
                  <li key={page.id}>
                    <a
                      href={`#${page.id}`}
                      onClick={() => setActivePage(page.id)}
                      className={linkClass}
                    >
                      {page.title}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
};

export { Content, Sidebar };

export default function Page() {
  const [activePage, setActivePage] = useState('about');

  return (
    <div className="min-h-screen bg-agentos-bg">
      <div className="grid grid-cols-[64px_1fr] min-h-screen">
        <Sidebar
          sections={[
            { id: 'about', title: 'О проекте', pages: [{ id: 'about', title: 'О проекте', content: sectionContent.about }] },
            { id: 'products', title: 'Продукты и Цены', pages: [{ id: 'products', title: 'Продукты и Цены', content: sectionContent.products }] },
            { id: 'stack', title: 'Технологический стек', pages: [{ id: 'stack', title: 'Технологический стек', content: sectionContent.stack }] },
            { id: 'marketing', title: 'Маркетинг и Продажи', pages: [{ id: 'marketing', title: 'Маркетинг и Продажи', content: sectionContent.marketing }] },
            { id: 'process', title: 'Процесс работы', pages: [{ id: 'process', title: 'Процесс работы', content: sectionContent.process }] },
          ]}
          activePage={activePage}
          setActivePage={setActivePage}
        />

        <Content />
      </div>
    </div>
  );
}