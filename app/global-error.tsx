'use client';

import { useEffect } from 'react';

/**
 * Глобальный error boundary: срабатывает, когда падает сам корневой layout
 * (там лежат провайдеры и шрифты). В отличие от app/error.tsx, обязан отдавать
 * собственные <html> и <body>, иначе Next покажет голый текст.
 *
 * Стили inline: Tailwind-классы на этом уровне недоступны, потому что
 * глобальный CSS мог не подключиться.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[app] global error', error);
  }, [error]);

  return (
    <html lang="ru">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#fafafa',
          color: '#0a0a0a',
          fontFamily: 'Inter, Arial, sans-serif',
        }}
      >
        <main style={{ maxWidth: 520, padding: '48px 20px' }}>
          <p style={{ margin: 0, fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#8a8a8f' }}>
            / Ошибка
          </p>
          <h1 style={{ margin: '16px 0 0', fontSize: 30, lineHeight: 1.15, letterSpacing: '-1px' }}>
            Сайт временно недоступен
          </h1>
          <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.6, color: '#5c5c61' }}>
            Это сбой на нашей стороне. Обновите страницу — если не поможет, напишите в Telegram.
          </p>
          <div style={{ marginTop: 24, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button
              type="button"
              onClick={reset}
              style={{
                height: 40,
                padding: '0 16px',
                border: 0,
                borderRadius: 8,
                background: '#0a0a0a',
                color: '#fff',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Попробовать снова
            </button>
            <a
              href="https://t.me/mono_supporty"
              target="_blank"
              rel="noreferrer"
              style={{ alignSelf: 'center', fontSize: 13, color: '#0a0a0a' }}
            >
              Написать в Telegram
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
