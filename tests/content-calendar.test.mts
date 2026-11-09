// Календарь контента (/admin/content): график из content/blog, а не из Supabase.
//
// Проверяем ровно то, на что опирается UI: разделение на вышедшее и будущее,
// сортировки, отсев черновиков/архива и устойчивость к пустому или недоступному
// каталогу (пустой календарь — валидное состояние, а не 500).
//
// Даты передаются явно (`now`), иначе тест сломается, когда запланированные
// статьи дорастут до текущей даты.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const { getBlogSchedule } = await import('../lib/admin/content-calendar.ts');

/** Точка отсчёта: 1 ноября 2026 — между «сегодняшними» и плановыми статьями. */
const NOW = new Date('2026-11-01T00:00:00Z');

/* ---------------------------------------------------------------------------
 * 1. Реальный content/blog: 3 вышедших статьи и 20 запланированных
 *    (15 EN из старого плана + 5 RU из AEO-кластера).
 * ------------------------------------------------------------------------- */

const real = getBlogSchedule(NOW);
check('real posts split into published and scheduled', real.published.length === 3, String(real.published.length));
check('real schedule has all future posts', real.scheduled.length === 20, String(real.scheduled.length));
check(
  'scheduled starts with the nearest date',
  real.scheduled[0]?.date === '2026-11-03' && real.scheduled[0]?.slug === '14-day-ai-integration-roadmap',
  JSON.stringify(real.scheduled[0]),
);
check(
  'scheduled dates are ascending',
  real.scheduled.every((post, i, rows) => i === 0 || post.date >= rows[i - 1].date),
);
check('published dates are descending', real.published.every((post, i, rows) => i === 0 || post.date <= rows[i - 1].date));
check(
  'published list never contains a future date',
  real.published.every((post) => new Date(post.date) <= NOW),
);
check('every entry keeps title, slug, date and status', real.scheduled.every((post) => Boolean(post.title && post.slug && post.date && post.status)));
check(
  'lang comes from frontmatter',
  real.published.some((post) => post.lang === 'ru') &&
    real.scheduled.find((post) => post.slug === 'chto-takoe-aeo')?.lang === 'ru' &&
    real.scheduled.find((post) => post.slug === '14-day-ai-integration-roadmap')?.lang === 'en',
);

/* ---------------------------------------------------------------------------
 * 2. Фикстура: даты, сортировки, отсев черновика/архива/битого frontmatter.
 * ------------------------------------------------------------------------- */

const fixture = mkdtempSync(join(tmpdir(), 'mono-content-calendar-'));
function writePost(slug: string, frontmatter: string): void {
  writeFileSync(join(fixture, `${slug}.mdx`), `---\n${frontmatter}\n---\n\nText\n`, 'utf8');
}

writePost('past-summer', 'title: "Summer post"\ndate: "2026-09-01"\nstatus: "active"\nlang: "en"');
writePost('past-today', 'title: "Today post"\ndate: "2026-11-01"\nstatus: "active"');
writePost('future-first', 'title: "First future"\ndate: "2026-11-03"\nstatus: "active"\nlang: "en"');
writePost('future-second', 'title: "Second future"\ndate: "2026-11-05"\nstatus: "active"\nlang: "en"');
writePost('future-revision', 'title: "Revision future"\ndate: "2026-11-12"\nstatus: "needs_revision"');
writePost('future-draft', 'title: "Draft future"\ndate: "2026-11-10"\nstatus: "draft"');
writePost('past-archived', 'title: "Archived past"\ndate: "2026-09-15"\nstatus: "archived"');
writePost('broken-date', 'title: "Broken date"\ndate: "soon"\nstatus: "active"');
writePost('no-date', 'title: "No date"\nstatus: "active"');
writePost('no-title', 'date: "2026-11-20"\nstatus: "active"');

const schedule = getBlogSchedule(NOW, fixture);
check('fixture splits by date', schedule.published.length === 2 && schedule.scheduled.length === 3, `published=${schedule.published.length} scheduled=${schedule.scheduled.length}`);
check(
  'published is newest first',
  schedule.published[0]?.slug === 'past-today' && schedule.published[1]?.slug === 'past-summer',
  JSON.stringify(schedule.published.map((post) => post.slug)),
);
check(
  'scheduled is nearest first',
  schedule.scheduled.map((post) => post.slug).join(',') === 'future-first,future-second,future-revision',
  schedule.scheduled.map((post) => post.slug).join(','),
);
check(
  'drafts and archived posts are not in the schedule',
  ![...schedule.published, ...schedule.scheduled].some(
    (post) => post.slug === 'future-draft' || post.slug === 'past-archived',
  ),
);
check(
  'broken or missing dates are skipped',
  ![...schedule.published, ...schedule.scheduled].some(
    (post) => post.slug === 'broken-date' || post.slug === 'no-date',
  ),
);
check(
  'a post without a title is skipped',
  ![...schedule.published, ...schedule.scheduled].some((post) => post.slug === 'no-title'),
);
check(
  'statuses are preserved',
  schedule.scheduled.find((post) => post.slug === 'future-revision')?.status === 'needs_revision' &&
    schedule.published.every((post) => post.status === 'active'),
);
check(
  'frontmatter without lang defaults to ru',
  schedule.published.find((post) => post.slug === 'past-today')?.lang === 'ru',
);

/* ---------------------------------------------------------------------------
 * 3. Пустой и недоступный каталог: пустой календарь, а не исключение.
 * ------------------------------------------------------------------------- */

const emptyDir = mkdtempSync(join(tmpdir(), 'mono-content-calendar-empty-'));
const empty = getBlogSchedule(NOW, emptyDir);
check('an empty directory gives two empty lists', empty.published.length === 0 && empty.scheduled.length === 0);
check('today is reported as an ISO day', empty.today === '2026-11-01', empty.today);

const missing = getBlogSchedule(NOW, join(tmpdir(), 'mono-no-such-blog-dir'));
check('a missing directory degrades to an empty schedule', missing.published.length === 0 && missing.scheduled.length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
