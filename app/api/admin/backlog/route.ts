import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { NextResponse, type NextRequest } from 'next/server';

import { isAdminRequest } from '@/lib/admin/auth';

/**
 * /api/admin/backlog — read-only roadmap для вкладки «Бэклог» в админке.
 *
 * Источник один и тот же, что у `/docs#01-product/ROADMAP` и карточки
 * «Agent Marketplace» на «Стратегии»: `docs/01-product/ROADMAP.md` в
 * репозитории. Второй копии текста нет — правка документа сразу видна в
 * админке, а не расходится с опубликованной документацией.
 *
 * Файл читается на каждый запрос (`force-dynamic`), а не на этапе сборки:
 * roadmap правится чаще, чем пересобирается сайт, и вкладка должна показывать
 * именно текущий файл. Кэш ответа тоже выключен — иначе после `git pull` и
 * деплоя админка показывала бы старый план.
 *
 * Возвращается сырой markdown, а не HTML: рендерер `markdownToHtml` — чистый
 * модуль, его использует и панель (`backlog-panel.tsx`), и `/docs`. Так ответ
 * остаётся маленьким, а панель может подсветить текст тем же кодом, что блог.
 *
 * Авторизация — HttpOnly-кука `admin_token`, как у остальных /api/admin/*.
 * Роут только читает локальный файл: ни query, ни тела запроса в пути к файлу
 * не участвуют, поэтому path traversal и SSRF здесь неоткуда взяться.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Путь от корня проекта: `next start` (Render) запускается из него же. */
const ROADMAP_PATH = join(process.cwd(), 'docs', '01-product', 'ROADMAP.md');

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  try {
    const markdown = readFileSync(ROADMAP_PATH, 'utf8');

    const response = NextResponse.json({ ok: true, markdown });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/admin/backlog] read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать документ бэклога' },
      { status: 500 },
    );
  }
}
