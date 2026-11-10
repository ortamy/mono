// Разбор MDX для импорта Контент-центра.
//
// Проверяем не «файл прочитался», а правила: дата без времени становится
// слотом 10:00 Тбилиси, будущее — scheduled, прошлое — published, off-cadence
// не теряется, черновики и битые даты не попадают в календарь.

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const { parseBlogArticle, buildContentImportPlan } = await import(
  '../lib/content/import.ts'
);

const NOW = new Date('2026-11-10T00:00:00.000Z'); // вторник, 04:00 Тбилиси

function mdx(frontmatter: string, body = 'Text'): string {
  return `---\n${frontmatter}\n---\n\n${body}\n`;
}

/* -------------------------------------------------------------------------- */
/* 1. Один файл                                                               */
/* -------------------------------------------------------------------------- */

const future = parseBlogArticle(
  'future-post.mdx',
  mdx(
    [
      'title: "Future post"',
      'date: "2026-11-12"',
      'status: "active"',
      'lang: "en"',
      'description: "Short description"',
      'keywords: ["ai", "hotel"]',
    ].join('\n'),
  ),
  { now: NOW },
);

check('title is parsed', future?.title === 'Future post');
check('slug comes from the file name', future?.slug === 'future-post');
check('date-only becomes 10:00 Tbilisi', future?.publishedAt === '2026-11-12T06:00:00.000Z');
check('language is parsed', future?.lang === 'en');
check('keywords are normalized', future?.keywords.join(',') === 'ai,hotel');
check('description falls back to seo description', future?.seoDescription === 'Short description');
check('Thursday is on the schedule', future?.offSchedule === false);

const offCadence = parseBlogArticle(
  'monday-post.mdx',
  mdx(['title: "Monday post"', 'date: "2026-11-09"', 'status: "active"'].join('\n')),
  { now: NOW },
);
check('Monday is marked off-schedule', offCadence?.offSchedule === true);

const explicitTime = parseBlogArticle(
  'late-post.mdx',
  mdx(
    [
      'title: "Late post"',
      'date: "2026-11-12T15:30:00+04:00"',
      'status: "active"',
    ].join('\n'),
  ),
  { now: NOW },
);
check(
  'explicit time is preserved as an instant',
  explicitTime?.publishedAt === '2026-11-12T11:30:00.000Z',
  explicitTime?.publishedAt,
);
check('explicit time off the slot is off-schedule', explicitTime?.offSchedule === true);

/* -------------------------------------------------------------------------- */
/* 2. План: статусы, пропуски, дубли                                          */
/* -------------------------------------------------------------------------- */

const files = [
  {
    file: 'past.mdx',
    raw: mdx(['title: "Past"', 'date: "2026-10-01"', 'status: "active"'].join('\n')),
  },
  {
    file: 'future.mdx',
    raw: mdx(['title: "Future"', 'date: "2026-11-17"', 'status: "active"'].join('\n')),
  },
  {
    file: 'draft.mdx',
    raw: mdx(['title: "Draft"', 'date: "2026-11-19"', 'status: "draft"'].join('\n')),
  },
  {
    file: 'archived.mdx',
    raw: mdx(['title: "Archived"', 'date: "2026-10-02"', 'status: "archived"'].join('\n')),
  },
  {
    file: 'broken.mdx',
    raw: mdx(['title: "Broken"', 'date: "soon"', 'status: "active"'].join('\n')),
  },
  {
    file: 'no-title.mdx',
    raw: mdx(['date: "2026-11-24"', 'status: "active"'].join('\n')),
  },
  {
    file: 'past.mdx',
    raw: mdx(['title: "Duplicate"', 'date: "2026-11-26"', 'status: "active"'].join('\n')),
  },
];

const plan = buildContentImportPlan(files, { now: NOW });

check('only active and valid articles are imported', plan.rows.length === 2, String(plan.rows.length));
check(
  'past article is published',
  plan.rows[0]?.slug === 'past' && plan.rows[0]?.state === 'published',
);
check(
  'future article is scheduled',
  plan.rows[1]?.slug === 'future' && plan.rows[1]?.state === 'scheduled',
);
check(
  'draft and archived are skipped',
  plan.skipped.some((row) => row.file === 'draft.mdx') &&
    plan.skipped.some((row) => row.file === 'archived.mdx'),
);
check(
  'broken date and missing title are skipped',
  plan.skipped.some((row) => row.file === 'broken.mdx') &&
    plan.skipped.some((row) => row.file === 'no-title.mdx'),
);
check('duplicate slug is reported', plan.duplicates.join(',') === 'past');
check('rows are sorted by date', plan.rows.every((row, index) => index === 0 || row.publishedAt >= plan.rows[index - 1]!.publishedAt));
check(
  'import keeps the original slot in scheduledFor',
  plan.rows[1]?.scheduledFor === '2026-11-17T06:00:00.000Z',
  plan.rows[1]?.scheduledFor,
);

/* -------------------------------------------------------------------------- */
/* 3. Мусор не роняет разбор                                                  */
/* -------------------------------------------------------------------------- */

check('broken frontmatter returns null', parseBlogArticle('x.mdx', 'not: [valid', { now: NOW }) === null);
check(
  'empty body is allowed',
  parseBlogArticle(
    'empty.mdx',
    mdx(['title: "Empty"', 'date: "2026-11-12"', 'status: "active"'].join('\n'), ''),
    { now: NOW },
  )?.content === '',
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
