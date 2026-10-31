/**
 * Календарь публикаций блога для админки: /admin/content.
 *
 * Источник данных — `content/blog/*.mdx`, а не Supabase: отложенная публикация
 * живёт в git, дата статьи лежит во frontmatter. Публичный блог (lib/blog.ts)
 * скрывает посты с датой в будущем, поэтому календарь читает файлы напрямую —
 * иначе планировать было бы нечего.
 *
 * Задача модуля — только данные: разложить статьи на «уже вышло» и «выйдет»,
 * отсортировать и отдать API. Сетка недель и форматирование дат живут в
 * компоненте components/admin/content-calendar-panel.tsx.
 *
 * Параметры `now` и `dir` существуют для тестов: в рантайме берутся текущее
 * время и content/blog.
 */
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';

const BLOG_DIR = path.join(process.cwd(), 'content', 'blog');

/** Статус из frontmatter; неизвестное значение считаем активным. */
export type ContentCalendarStatus = 'active' | 'draft' | 'needs_revision' | 'archived';

/** Одна статья в календаре: ровно то, что нужно для карточки недели. */
export interface ContentCalendarEntry {
  slug: string;
  title: string;
  /** Дата публикации из frontmatter как есть (обычно YYYY-MM-DD). */
  date: string;
  status: ContentCalendarStatus;
  /** От языка зависит адрес на сайте: /blog или /en/blog. */
  lang: 'ru' | 'en';
}

export interface BlogSchedule {
  /** Дата, относительно которой считалось «уже вышло» (YYYY-MM-DD). */
  today: string;
  /** Вышедшие статьи, свежая первой. */
  published: ContentCalendarEntry[];
  /** Запланированные статьи, ближайшая первой. */
  scheduled: ContentCalendarEntry[];
}

function normalizeStatus(value: unknown): ContentCalendarStatus {
  if (value === 'draft' || value === 'needs_revision' || value === 'archived') return value;
  return 'active';
}

/**
 * Прочитать график публикаций.
 *
 * Никогда не бросает: недоступный каталог даёт пустые списки, а не 500. Пустой
 * график — валидное состояние (админка показывает «Нет запланированных
 * статей»), сломанный каталог — нет.
 */
export function getBlogSchedule(now: Date = new Date(), dir: string = BLOG_DIR): BlogSchedule {
  const today = now.toISOString().slice(0, 10);
  const empty: BlogSchedule = { today, published: [], scheduled: [] };

  if (!fs.existsSync(dir)) return empty;

  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((name) => /\.mdx?$/.test(name));
  } catch {
    return empty;
  }

  const rows: { entry: ContentCalendarEntry; publishedAt: number }[] = [];

  for (const file of files) {
    let raw = '';
    try {
      raw = fs.readFileSync(path.join(dir, file), 'utf8');
    } catch {
      continue;
    }

    let data: Record<string, unknown>;
    try {
      data = (matter(raw).data ?? {}) as Record<string, unknown>;
    } catch {
      // Битый frontmatter — не повод ронять весь календарь из-за одного файла.
      continue;
    }

    const title = typeof data.title === 'string' ? data.title.replace(/\s+/g, ' ').trim() : '';
    const date = typeof data.date === 'string' ? data.date.trim() : '';
    const publishedAt = new Date(date).getTime();

    // Битая дата исказила бы именно расписание, поэтому такой файл пропускаем.
    // В публичном блоге наоборот: битая дата не скрывает статью от читателя.
    if (!title || !date || !Number.isFinite(publishedAt)) continue;

    // Черновик и архив не входят в план публикаций: черновик ещё не статья,
    // архив уже снят с сайта. «На доработке» показываем — её планируют выпустить.
    const status = normalizeStatus(data.status);
    if (status === 'draft' || status === 'archived') continue;

    rows.push({
      entry: {
        slug: path.basename(file).replace(/\.mdx?$/, ''),
        title,
        date,
        status,
        lang: data.lang === 'en' ? 'en' : 'ru',
      },
      publishedAt,
    });
  }

  const nowMs = now.getTime();
  const scheduled = rows
    .filter((row) => row.publishedAt > nowMs)
    .sort((a, b) => a.publishedAt - b.publishedAt);
  const published = rows
    .filter((row) => row.publishedAt <= nowMs)
    .sort((a, b) => b.publishedAt - a.publishedAt);

  return {
    today,
    published: published.map((row) => row.entry),
    scheduled: scheduled.map((row) => row.entry),
  };
}
