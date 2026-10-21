'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';

const CORRECT_PASSWORD = 'mono-secret';

export default function DocsPage() {
  const pathname = usePathname();
  const router = useRouter();
  const [activePage, setActivePage] = useState('mission');
  const [hasPassword, setHasPassword] = useState(false);
  const [storedPassword, setStoredPassword] = useState('');

  // Initialize from localStorage on client mount
  useEffect(() => {
    const stored = localStorage.getItem('docsPassword');
    if (stored === CORRECT_PASSWORD) {
      setHasPassword(true);
      setStoredPassword(stored);
    }
  }, []);

  // Sync storedPassword with localStorage changes
  useEffect(() => {
    if (hasPassword && storedPassword !== localStorage.getItem('docsPassword')) {
      setStoredPassword(localStorage.getItem('docsPassword') || '');
    }
  }, [hasPassword]);

  useEffect(() => {
    const sp = new URLSearchParams(pathname.split('?')[1] || '');
    const page = sp.get('page');
    if (page) setActivePage(page);
  }, [pathname]);

  if (!hasPassword) {
    return (
      <div className="min-h-screen bg-agentos-card">
        <div className="p-8 pt-20 text-center">
          <h1 className="text-3xl font-bold text-agentos-ink mb-4">mono. Documentation</h1>
          <p className="text-agentos-muted text-lg">Введите пароль для доступа</p>
          <input
            type="password"
            value={storedPassword || ''}
            onChange={(e) => {
              const pwd = e.target.value;
              localStorage.setItem('docsPassword', pwd);
              if (pwd === CORRECT_PASSWORD) {
                setHasPassword(true);
                setStoredPassword(pwd);
              }
            }}
            className="w-64 mx-auto mb-4 rounded-control border bg-agentos-card px-3 py-2.5 text-agentos-ink"
            required
          />
        </div>
      </div>
    );
  }

  const sections = [
    {
      id: 'about',
      title: 'О проекте',
      pages: [
        { id: 'mission', title: 'Миссия', content: '# Миссия\n\nСоздаем инновационные цифровые решения для бизнеса.' }
      ]
    },
    {
      id: 'marketing',
      title: 'Маркетинг и офферы',
      pages: [
        { id: 'whatsapp', title: 'Скрипты для WhatsApp', content: '# Скрипты для WhatsApp\n\n## Для стоматологов\n1. Приветственное сообщение.' }
      ]
    },
    {
      id: 'products',
      title: 'Продукты',
      pages: [
        { id: 'tariffs', title: 'Тарифы', content: '# Тарифы\n\n## Старт\nБазовый тариф.' }
      ]
    },
    {
      id: 'technical',
      title: 'Технический стек',
      pages: [
        { id: 'process', title: 'Как мы собираем сайты', content: '# Как мы собираем сайты\n\n1. **Дизайн (V0)**: Используем V0 для генерации интерфейсов.' }
      ]
    }
  ];

  return (
    <div className="min-h-screen bg-agentos-card">
      <div className="flex h-screen">
        <aside className="bg-agentos-card w-64 h-screen border-r border-agentos-line flex flex-col">
          <nav className="p-2 overflow-y-auto flex-1">
            {sections.map((section) => (
              <div key={section.id} className="mb-4">
                <h3 className="font-semibold text-agentos-ink text-sm mb-3">{section.title}</h3>
                <ul className="space-y-1">
                  {section.pages.map((page) => (
                    <li key={page.id}>
                      <a
                        href={`/#${page.id}`}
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
        <main className="flex-1 p-6 overflow-y-auto">
          <div className="prose max-w-none">
            {sections
              .flatMap((s) => s.pages)
              .filter((p) => p.id === activePage)
              .map((page) => (
                <div key={page.id} className="mb-8">
                  <h2 className="text-2xl font-bold text-agentos-ink mb-4">{page.title}</h2>
                  <div dangerouslySetInnerHTML={{ __html: page.content }} />
                </div>
              ))}
            {activePage && !sections.flatMap((s) => s.pages).some((p) => p.id === activePage) && (
              <p className="text-agentos-muted text-sm">Раздел не найден</p>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}