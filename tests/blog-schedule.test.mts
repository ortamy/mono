// Отложенная публикация блога: будущие посты скрыты, а «Контент-редактор»
// получает реальный график публикаций из content/blog.
//
// Supabase в тестах не настроен, поэтому проверяется файловая ветка — та же,
// что работает на билде без env и в git-истории статей. Даты передаются явно
// (`now`), иначе тест сломался бы, когда запланированные статьи дорастут до
// текущей даты.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { isScheduledPost, getAllPosts, getAllPostsSync, getPostBySlug } = await import(
  '../lib/blog.ts'
);
const { readBlogSchedule, formatBlogSchedule, fetchBlogSchedule } = await import(
  '../lib/agents/tools/blog-fetcher.ts'
);

/** Точка отсчёта: 1 ноября 2026 — после «сегодняшних» постов, до первых плановых. */
const NOW = new Date('2026-11-01T00:00:00Z');

/* ---------------------------------------------------------------------------
 * 1. Предикат: будущая дата — скрыта, прошедшая и сегодняшняя — опубликованы.
 * ------------------------------------------------------------------------- */

check('past date counts as published', !isScheduledPost({ date: '2026-10-01' }, NOW));
check('future date counts as scheduled', isScheduledPost({ date: '2026-11-03' }, NOW));
check(
  'date equal to now counts as published',
  !isScheduledPost({ date: NOW.toISOString() }, NOW),
);
check(
  'invalid date does not silently hide a post',
  !isScheduledPost({ date: 'not-a-date' }, NOW),
);

/* ---------------------------------------------------------------------------
 * 2. Списки: /blog, sitemap и generateStaticParams получают только вышедшее.
 * ------------------------------------------------------------------------- */

const earlyEn = getAllPostsSync('en', NOW);
check('future posts are hidden from the blog list', earlyEn.length === 2, String(earlyEn.length));
check(
  'the list never contains a future date',
  earlyEn.every((post) => new Date(post.date) <= NOW),
);
check(
  'the first scheduled slug is not in the list',
  !earlyEn.some((post) => post.slug === '14-day-ai-integration-roadmap'),
);

const laterEn = getAllPostsSync('en', new Date('2026-11-04T00:00:00Z'));
check(
  'a post appears once its date has passed',
  laterEn.length === 3 && laterEn.some((post) => post.slug === '14-day-ai-integration-roadmap'),
  String(laterEn.length),
);

const allEn = getAllPostsSync('en', new Date('2027-01-01T00:00:00Z'));
check('every scheduled post eventually publishes', allEn.length === 17, String(allEn.length));
check(
  'the only RU article stays published',
  getAllPostsSync('ru', NOW).length === 1 &&
    getAllPostsSync('ru', NOW)[0]?.slug === 'how-much-does-website-cost-tbilisi',
);

const asyncPosts = await getAllPosts('en', NOW);
check('async getAllPosts applies the same filter', asyncPosts.length === 2, String(asyncPosts.length));
check(
  'sitemap source never lists future posts',
  asyncPosts.every((post) => new Date(post.date) <= NOW),
);

/* ---------------------------------------------------------------------------
 * 3. Отдельная страница: до даты — 404, после — открывается.
 * ------------------------------------------------------------------------- */

const plannedSlug = '14-day-ai-integration-roadmap';
check(
  'future slug returns null before its date',
  (await getPostBySlug(plannedSlug, 'en', NOW)) === null,
);
check(
  'future slug opens on its date',
  (await getPostBySlug(plannedSlug, 'en', new Date('2026-11-04T00:00:00Z')))?.slug === plannedSlug,
);
check(
  'published slug is available',
  (await getPostBySlug('why-llms-should-never-write-sql', 'en', NOW))?.slug ===
    'why-llms-should-never-write-sql',
);

/* ---------------------------------------------------------------------------
 * 4. График для контент-редактора: upcoming / past и формат блока.
 * ------------------------------------------------------------------------- */

const schedule = readBlogSchedule(NOW);
check(
  'schedule splits upcoming and past',
  schedule.upcoming.length === 20 && schedule.past.length === 3,
  `upcoming=${schedule.upcoming.length} past=${schedule.past.length}`,
);
check(
  'upcoming starts with the nearest date',
  schedule.upcoming[0]?.date === '2026-11-03' && schedule.upcoming[0]?.slug === plannedSlug,
  JSON.stringify(schedule.upcoming[0]),
);
check(
  'upcoming dates are ascending',
  schedule.upcoming.every((post, i, rows) => i === 0 || post.date >= rows[i - 1].date),
);
check('past posts are newest first', schedule.past[0]?.date === '2026-10-31', schedule.past[0]?.date);

const block = formatBlogSchedule(schedule);
check(
  'schedule block has a header and the current date',
  block.startsWith('--- BLOG PUBLISH SCHEDULE') && block.includes('Today: 2026-11-01'),
  block.slice(0, 120),
);
check(
  'schedule block counts and lists scheduled posts',
  block.includes('Scheduled for the future (hidden from the site until their date): 20') &&
    block.includes(`- 2026-11-03 | ${plannedSlug} |`),
  block.slice(0, 400),
);
check(
  'live fetcher reads the real content/blog directory',
  fetchBlogSchedule(NOW).includes('BLOG PUBLISH SCHEDULE'),
);
check(
  'unreadable directory degrades to a plain string',
  fetchBlogSchedule(NOW, join(tmpdir(), 'mono-no-such-blog-dir')).startsWith(
    'Failed to read content/blog:',
  ),
);

/* ---------------------------------------------------------------------------
 * 5. Фикстура: лимит на прошлые статьи, черновики, архив и битые даты.
 * ------------------------------------------------------------------------- */

const fixture = mkdtempSync(join(tmpdir(), 'mono-blog-schedule-'));
function writePost(slug: string, frontmatter: string): void {
  writeFileSync(join(fixture, `${slug}.mdx`), `---\n${frontmatter}\n---\n\nText\n`, 'utf8');
}

for (let day = 1; day <= 15; day += 1) {
  const date = `2026-01-${String(day).padStart(2, '0')}`;
  writePost(`past-${day}`, `title: "Past ${day}"\ndate: "${date}"\nstatus: "active"\nlang: "en"`);
}
writePost('future-one', 'title: "Future one"\ndate: "2026-12-01"\nstatus: "active"\nlang: "en"');
writePost('draft-future', 'title: "Draft"\ndate: "2026-12-02"\nstatus: "draft"');
writePost('archived-past', 'title: "Archived"\ndate: "2026-01-20"\nstatus: "archived"');
writePost('broken-date', 'title: "Broken date"\ndate: "soon"\nstatus: "active"');

const fixtureSchedule = readBlogSchedule(NOW, fixture);
check(
  'past list is capped and reports the rest',
  fixtureSchedule.past.length === 10 && fixtureSchedule.hiddenPast === 5,
  `past=${fixtureSchedule.past.length} hidden=${fixtureSchedule.hiddenPast}`,
);
check(
  'the only future active post is upcoming',
  fixtureSchedule.upcoming.length === 1 && fixtureSchedule.upcoming[0]?.slug === 'future-one',
  JSON.stringify(fixtureSchedule.upcoming),
);
check(
  'drafts and archived posts are not in the schedule',
  ![...fixtureSchedule.upcoming, ...fixtureSchedule.past].some(
    (post) => post.slug === 'draft-future' || post.slug === 'archived-past',
  ),
);
check(
  'a broken date is not in the schedule',
  ![...fixtureSchedule.upcoming, ...fixtureSchedule.past].some(
    (post) => post.slug === 'broken-date',
  ),
);

const fixtureBlock = formatBlogSchedule(fixtureSchedule);
check(
  'capped past posts get a count line',
  fixtureBlock.includes('Already published: 15') && fixtureBlock.includes('(+5 older posts not shown)'),
  fixtureBlock,
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
