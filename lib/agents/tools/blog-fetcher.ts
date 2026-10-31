/**
 * «Зрение» контент-редактора: график публикаций блога из `content/blog/`.
 *
 * Отложенная публикация живёт в git: дата статьи лежит в frontmatter MDX, а
 * публичный блог (`lib/blog.ts`) не отдаёт посты с датой в будущем. Значит,
 * агенту `content-scheduler` нужно видеть не только опубликованное, но и то,
 * что ещё не вышло — иначе он не сможет ответить «какие статьи выходят на
 * этой неделе».
 *
 * Зачем отдельный модуль, а не чтение файлов прямо в executive.ts:
 *   • парсинг frontmatter и сортировка живут в одном месте и покрыты тестом;
 *   • функция не бросает: если каталога нет, агент получает понятную строку
 *     «Failed to read…», а не падение запуска (как в seo-fetcher);
 *   • формат блока для промпта фиксирован — модель не должна додумывать даты.
 *
 * Данные недоверенные (заголовок пишет автор статьи): вызывающая сторона
 * оборачивает блок в `wrapUntrusted`, а заголовки здесь схлопываются в одну
 * строку и обрезаются.
 */
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';

const BLOG_DIR = path.join(process.cwd(), 'content', 'blog');

/** Сколько вышедших статей показываем: остальное агенту только шумит. */
const MAX_PAST_POSTS = 10;

/** Заголовок — недоверенный текст: длинный заголовок не должен раздувать промпт. */
const MAX_TITLE = 160;

/** Одна запись графика: ровно то, что нужно для ответа «что и когда выходит». */
export interface BlogScheduleEntry {
  slug: string;
  title: string;
  /** ISO-дата публикации из frontmatter (день, без времени). */
  date: string;
  lang: 'en' | 'ru';
}

export interface BlogSchedule {
  /** Дата, относительно которой считалось «будущее» (ISO, YYYY-MM-DD). */
  today: string;
  /** Запланированные статьи, ближайшая первой. */
  upcoming: BlogScheduleEntry[];
  /** Уже вышедшие статьи, свежая первой. */
  past: BlogScheduleEntry[];
  /** Сколько вышедших статей не попало в `past` из-за лимита. */
  hiddenPast: number;
}

/** Схлопнуть переносы строк и обрезать недоверенный заголовок. */
function clampTitle(value: string): string {
  const oneLine = value.replace(/\s+/g, ' ').trim();
  return oneLine.length > MAX_TITLE ? `${oneLine.slice(0, MAX_TITLE).trimEnd()}...` : oneLine;
}

/** `data` из gray-matter → запись графика; `null`, если пост не публикуемый. */
function toScheduleEntry(
  file: string,
  raw: string,
): { entry: BlogScheduleEntry; publishedAt: number } | null {
  const { data } = matter(raw);
  const frontmatter = data as Record<string, unknown>;

  const title = typeof frontmatter.title === 'string' ? clampTitle(frontmatter.title) : '';
  const date = typeof frontmatter.date === 'string' ? frontmatter.date.trim() : '';
  const publishedAt = new Date(date).getTime();

  // Битая дата — не повод гадать: пост не попадает в график. В отличие от
  // публичных выборок блога (там битая дата не скрывает статью), здесь неверная
  // строка исказила бы именно расписание, ради которого агент и запускают.
  if (!title || !date || !Number.isFinite(publishedAt)) return null;

  // Черновики и архив не публикуются по расписанию, поэтому в график не входят.
  if (frontmatter.status === 'draft' || frontmatter.status === 'archived') return null;

  return {
    entry: {
      slug: path.basename(file).replace(/\.mdx?$/, ''),
      title,
      date,
      lang: frontmatter.lang === 'en' ? 'en' : 'ru',
    },
    publishedAt,
  };
}

/**
 * Прочитать график публикаций. `dir` и `now` — для тестов: в рантайме берутся
 * `content/blog` и текущее время.
 *
 * Бросает только при недоступном каталоге; вызывать через `fetchBlogSchedule`,
 * который превращает ошибку в строку для промпта.
 */
export function readBlogSchedule(now: Date = new Date(), dir: string = BLOG_DIR): BlogSchedule {
  if (!fs.existsSync(dir)) throw new Error(`каталог не найден: ${dir}`);

  const upcoming: { entry: BlogScheduleEntry; publishedAt: number }[] = [];
  const past: { entry: BlogScheduleEntry; publishedAt: number }[] = [];

  for (const file of fs.readdirSync(dir).filter((name) => /\.mdx?$/.test(name))) {
    let raw = '';
    try {
      raw = fs.readFileSync(path.join(dir, file), 'utf8');
    } catch {
      continue;
    }
    const parsed = toScheduleEntry(file, raw);
    if (!parsed) continue;
    (parsed.publishedAt > now.getTime() ? upcoming : past).push(parsed);
  }

  upcoming.sort((a, b) => a.publishedAt - b.publishedAt);
  past.sort((a, b) => b.publishedAt - a.publishedAt);

  return {
    today: now.toISOString().slice(0, 10),
    upcoming: upcoming.map((row) => row.entry),
    past: past.slice(0, MAX_PAST_POSTS).map((row) => row.entry),
    hiddenPast: Math.max(0, past.length - MAX_PAST_POSTS),
  };
}

function formatEntry(entry: BlogScheduleEntry): string {
  return `- ${entry.date} | ${entry.slug} | ${entry.title} (${entry.lang})`;
}

/** Блок для промпта: только факты, без интерпретаций — их делает модель. */
export function formatBlogSchedule(schedule: BlogSchedule): string {
  const upcoming =
    schedule.upcoming.length > 0
      ? schedule.upcoming.map(formatEntry)
      : ['(no scheduled posts)'];

  const past = schedule.past.length > 0 ? schedule.past.map(formatEntry) : ['(no published posts)'];

  return [
    '--- BLOG PUBLISH SCHEDULE (content/blog) ---',
    `Today: ${schedule.today}`,
    `Scheduled for the future (hidden from the site until their date): ${schedule.upcoming.length}`,
    ...upcoming,
    '',
    `Already published: ${schedule.past.length + schedule.hiddenPast}`,
    ...past,
    ...(schedule.hiddenPast > 0 ? [`(+${schedule.hiddenPast} older posts not shown)`] : []),
    '-------------------------------------------',
  ].join('\n');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 160) : 'unknown error';
}

/**
 * График публикаций, готовый к вставке в промпт.
 *
 * Никогда не бросает: недоступный каталог возвращает строку «Failed to read…»,
 * и executive-агент работает по инструкции, а не падает с 502.
 */
export function fetchBlogSchedule(now: Date = new Date(), dir: string = BLOG_DIR): string {
  try {
    return formatBlogSchedule(readBlogSchedule(now, dir));
  } catch (error) {
    return `Failed to read content/blog: ${errorMessage(error)}`;
  }
}
