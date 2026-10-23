'use client';

import { cn } from '@/lib/utils';
import { useState, useEffect } from 'react';
import { Sidebar } from '@/components/docs/Sidebar';

interface DocSection {
  id: string;
  title: string;
  pages: { id: string; title: string; content: string }[];
}

interface SidebarProps {
  sections: DocSection[];
  activePage: string;
  setActivePage: (href: string) => void;
}

// Инлайн-контент для каждой секции
const sectionContent: Record<string, string> = {
  about: `# О проекте

mono. — это digital-студия одного специалиста. Делаем сайты под ключ за 7 дней и внедряем AI-агентов.

Ценности: скорость, прозрачность, результат.`,

  products: `# Продукты и Цены

### Сайт (Старт): 600 GEL
Лендинг, кнопка WhatsApp, базовое SEO.

### Рост: 1000 GEL
+ Календарь брони, AI-консьерж, галерея.

### Премиум: 2000 GEL
+ AI-агент (продажи), Telegram-интеграция, обучение.`,

  stack: `# Технологический стек

Next.js 16 (App Router), React, Tailwind CSS, TypeScript, Supabase (PostgreSQL), OpenAI/LangChain (для AI-агентов), V0 (для дизайна), Cline (для генерации кода).`,

  marketing: `# Маркетинг и Продажи

## Главный оффер
«Сайты и ИИ-агенты под ключ. Запуск за 7 дней. Перестаньте терять клиентов ночью».

## Целевая аудитория
Стоматологии, гестхаусы, e-commerce.

## Каналы
Холодный WhatsApp/Telegram (через Apify), LinkedIn, Upwork.

## Скрипт продаж
Показать боль (ночные лиды) -> Показать демо (с их названием) -> Предложить пилот.`,

  process: `# Процесс работы

1. Брифинг и анализ (1 день).
2. Дизайн-концепт (1 день).
3. Разработка и интеграции (3 дня).
4. Тестирование и запуск (1 день).
5. Поддержка (по желанию).`
};

const Sidebar: React.FC<SidebarProps> = ({ sections, activePage, setActivePage }) => {
  return (
    <aside className="bg-agentos-card w-64 h-screen sticky top-20 border-r border-agentos-line flex flex-col">
      <div className="p-4 border-b border-agentos-line flex items-center justify-between">
        <h2 className="font-medium text-agentos-ink text-sm">Документация</h2>
        <button
          onClick={() => setActivePage('')}
          className="p-1 rounded-control hover:bg-agentos-soft transition-colors activePage === '' && 'bg-agentos-soft'"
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
            <h3
              className="font-semibold text-agentos-ink text-sm mb-3"
            >
              {section.title}
            </h3>
            <ul className="space-y-1">
              {section.pages.map((page) => (
                <li key={page.id}>
                  <a
                    href={`#${page.id}`}
                    onClick={() => setActivePage(page.id)}
                    className="block rounded-control px-2 py-1.5 text-agentos-muted text-sm hover:text-agentos-ink hover:bg-agentos-soft transition-colors"
                  >
                    {page.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
};

export { Sidebar };

const Content: React.FC = () => {
  const [activePage, setActivePage] = useState('about');

  useEffect(() => {
    // Update active page based on hash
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

export default function Page() {
  const [activePage, setActivePage] = useState('about');

  return (
    <div className="min-h-screen bg-agentos-bg">
      <div className="flex">
        <Sidebar
          sections={[
            { id: 'about', title: 'О проекте', pages: [{ id: 'about', title: 'О проекте' }] },
            { id: 'products', title: 'Продукты и Цены', pages: [{ id: 'products', title: 'Продукты и Цены' }] },
            { id: 'stack', title: 'Технологический стек', pages: [{ id: 'stack', title: 'Технологический стек' }] },
            { id: 'marketing', title: 'Маркетинг и Продажи', pages: [{ id: 'marketing', title: 'Маркетинг и Продажи' }] },
            { id: 'process', title: 'Процесс работы', pages: [{ id: 'process', title: 'Процесс работы' }] },
          ]}
          activePage={activePage}
          setActivePage={setActivePage}
        />

        <main className="flex-1 max-w-[800px] p-6 overflow-y-auto">
          <Content />
        </main>
      </div>
    </div>
  );
}