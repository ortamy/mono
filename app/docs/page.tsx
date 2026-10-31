import type { Metadata } from 'next';

import { DocsBrowser } from '@/components/docs/DocsBrowser';
import { getDocs } from '@/lib/docs';

/**
 * Документация проекта.
 *
 * Server Component читает все .md из `docs/` на этапе сборки (`lib/docs.ts`),
 * превращает markdown в HTML и отдаёт клиентскому `DocsBrowser` готовое дерево.
 * Поэтому страница работает и на Render, и в статическом экспорте GitHub Pages —
 * без серверных роутов и без `fs` в браузерном бандле.
 *
 * Новый `.md` в `docs/` появляется в сайдбаре автоматически; порядок групп и
 * файлов задан в `lib/docs.ts`.
 */

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'Документация',
  description:
    'Документация проекта mono.: позиционирование, продукт, архитектура, разработка, маркетинг и архив принятых решений.',
  // Страница закрыта админской сессией в proxy.ts. noindex — второй барьер:
  // если правило когда-нибудь снимут, внутренние документы не попадут в выдачу.
  robots: { index: false, follow: false, nocache: true },
};

export default function DocsPage() {
  const groups = getDocs();

  return <DocsBrowser groups={groups} />;
}
