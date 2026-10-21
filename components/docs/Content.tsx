'use client';

import * as React from 'react';

interface ContentProps {
  pageId: string;
  sections: { id: string; pages: { id: string; title: string; content: string }[] }[];
}

const markdownToHtml = (markdown: string): string => {
  // Simple markdown to HTML conversion for common patterns
  let html = markdown
    // Headers
    .replace(/^### (.*$)/gm, '<h3>$1</h3>')
    .replace(/^## (.*$)/gm, '<h2>$1</h2>')
    .replace(/^# (.*$)/gm, '<h1>$1</h1>')
    // Bold and Italic
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    // Lists
    .replace(/^- (.*$)/gm, '<li>$1</li>')
    // Links
    .replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2">$1</a>');

  // Wrap list items
  html = html.replace(/<li>/g, '<ul><li>').replace(/<\/li>/g, '</li></ul>');

  return html;
};

const Content: React.FC<ContentProps> = ({ pageId, sections }) => {
  // Find the page content
  let contentHtml = '';

  for (const section of sections) {
    for (const page of section.pages) {
      if (page.id === pageId) {
        contentHtml = markdownToHtml(page.content);
        break;
      }
    }
    if (contentHtml) break;
  }

  return (
    <main className="flex-1 p-6 overflow-y-auto">
      <div className="prose max-w-none">
        {contentHtml || (
          <p className="text-agentos-muted text-sm">
            Выберите раздел из левой панели для просмотра документации
          </p>
        )}
      </div>
    </main>
  );
};

export { Content };