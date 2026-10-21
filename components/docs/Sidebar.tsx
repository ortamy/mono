'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface DocSection {
  id: string;
  title: string;
  pages: DocPage[];
}

interface DocPage {
  id: string;
  title: string;
  href?: string;
}

interface SidebarProps {
  sections: DocSection[];
  activePage: string;
  setActivePage: (href: string) => void;
}

const Sidebar: React.FC<SidebarProps> = ({ sections, activePage, setActivePage }) => {
  return (
    <aside className="bg-agentos-card w-64 h-screen border-r border-agentos-line flex flex-col">
      <div className="p-4 border-b border-agentos-line flex items-center justify-between">
        <h2 className="font-medium text-agentos-ink text-sm">Документация</h2>
        <button
          onClick={() => setActivePage('')}
          className={cn(
            'p-1 rounded-control hover:bg-agentos-soft transition-colors',
            activePage === '' && 'bg-agentos-soft'
          )}
        >
          <svg
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path
              d="M3 12l2-2m6 6l2-2m7-3a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
        </button>
      </div>
      <nav className="p-2 overflow-y-auto flex-1">
        {sections.map((section) => (
          <div key={section.id} className="mb-4">
            <h3
              className={cn(
                'font-semibold text-agentos-ink text-sm mb-3',
                activePage.startsWith(section.id) && 'text-agentos-ink'
              )}
            >
              {section.title}
            </h3>
            <ul className="space-y-1">
              {section.pages.map((page) => (
                <li key={page.id}>
                  <a
                    href="#"
                    onClick={() => setActivePage(page.href || page.id)}
                    className={cn(
                      'block rounded-control px-2 py-1.5 text-agentos-muted text-sm hover:text-agentos-ink hover:bg-agentos-soft transition-colors',
                      activePage === (page.href || page.id) && 'bg-agentos-ink text-white'
                    )}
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

export { Sidebar, type DocSection, type DocPage };