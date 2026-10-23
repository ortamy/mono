'use client';

import { useState } from 'react';
import Link from 'next/link';

const SECTIONS = [
  {
    id: 'about',
    title: 'О проекте',
    content: (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">О проекте</h2>
        <p className="text-agentos-muted leading-relaxed">
          <strong>mono.</strong> — это digital-студия одного специалиста. Делаем сайты под ключ за 7 дней и внедряем AI-агентов. Ценности: скорость, прозрачность, результат.
        </p>
      </div>
    ),
  },
  {
    id: 'products',
    title: 'Продукты и Цены',
    content: (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Продукты и Цены</h2>
        <ul className="list-disc pl-5 space-y-2 text-agentos-muted">
          <li><strong>Сайт (Старт):</strong> 600 GEL. Лендинг, кнопка WhatsApp, базовое SEO.</li>
          <li><strong>Рост:</strong> 1000 GEL. + Календарь брони, AI-консьерж, галерея.</li>
          <li><strong>Премиум:</strong> 2000 GEL. + AI-агент (продажи), Telegram-интеграция, обучение.</li>
        </ul>
      </div>
    ),
  },
  {
    id: 'stack',
    title: 'Технологический стек',
    content: (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Технологический стек</h2>
        <p className="text-agentos-muted leading-relaxed">
          Next.js 16 (App Router), React, Tailwind CSS, TypeScript, Supabase (PostgreSQL), OpenAI/LangChain (для AI-агентов), V0 (для дизайна), Cline (для генерации кода).
        </p>
        <p className="text-agentos-muted leading-relaxed">
          Для стандартных задач используем OpenRouter/LangChain. Для проектов с жесткими бизнес-правилами (медицина, финансы) внедряем Parlant — фреймворк, который физически запрещает агенту нарушать инструкции.
        </p>
      </div>
    ),
  },
  {
    id: 'marketing',
    title: 'Маркетинг и Продажи',
    content: (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Маркетинг и Продажи</h2>
        <p className="text-agentos-muted leading-relaxed"><strong>Главный оффер:</strong> «Сайты и ИИ-агенты под ключ. Запуск за 7 дней. Перестаньте терять клиентов ночью».</p>
        <p className="text-agentos-muted leading-relaxed"><strong>Целевая аудитория:</strong> Стоматологии, гестхаусы, e-commerce.</p>
        <p className="text-agentos-muted leading-relaxed"><strong>Каналы:</strong> Холодный WhatsApp/Telegram (через Apify), LinkedIn, Upwork.</p>
        <p className="text-agentos-muted leading-relaxed"><strong>Скрипт продаж:</strong> Показать боль (ночные лиды) → Показать демо (с их названием) → Предложить пилот.</p>
      </div>
    ),
  },
  {
    id: 'process',
    title: 'Процесс работы',
    content: (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Процесс работы</h2>
        <ol className="list-decimal pl-5 space-y-2 text-agentos-muted">
          <li>Брифинг и анализ (1 день).</li>
          <li>Дизайн-концепт (1 день).</li>
          <li>Разработка и интеграции (3 дня).</li>
          <li>Тестирование и запуск (1 день).</li>
          <li>Поддержка (по желанию).</li>
        </ol>
      </div>
    ),
  },
];

export default function DocsPage() {
  const [activeSection, setActiveSection] = useState('about');
  const current = SECTIONS.find((s) => s.id === activeSection);

  return (
    <div className="min-h-screen bg-agentos-bg text-agentos-ink font-agentos flex">
      {/* Sidebar */}
      <aside className="w-64 border-r border-agentos-line p-6 sticky top-0 h-screen overflow-y-auto shrink-0">
        <Link href="/" className="text-lg font-semibold tracking-tight mb-6 block">
          mono. <span className="text-agentos-muted">/ docs</span>
        </Link>
        <nav className="space-y-1">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              onClick={() => setActiveSection(s.id)}
              className={`block w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${
                activeSection === s.id
                  ? 'bg-agentos-soft font-medium text-agentos-ink'
                  : 'text-agentos-muted hover:text-agentos-ink hover:bg-agentos-soft/50'
              }`}
            >
              {s.title}
            </button>
          ))}
        </nav>
      </aside>

      {/* Content */}
      <main className="flex-1 p-8 sm:p-12 max-w-[800px]">
        {current && current.content}
      </main>
    </div>
  );
}
