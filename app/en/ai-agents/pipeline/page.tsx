/**
 * Английская версия агентского пайплайна: редирект на раздел агентов.
 *
 * Почему Client Component, а не `redirect()` из next/navigation:
 * при статическом экспорте (output: 'export') серверный redirect()
 * превращается в страницу ошибки — вместо редиректа посетитель получил бы
 * экран 404. Клиентский router.replace() работает и в статике.
 *
 * Почему здесь нет export const metadata: Next.js запрещает экспортировать
 * metadata из компонента с 'use client'. Метаданные наследуются от
 * app/en/ai-agents/layout.tsx — там canonical и hreflang уже указывают на
 * /en/ai-agents, то есть ровно туда, куда ведёт этот редирект.
 */
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export const dynamic = 'force-static';

export default function EnPipelinePage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/en/ai-agents/');
  }, [router]);

  return null;
}
