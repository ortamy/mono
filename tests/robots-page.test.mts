// /robots: страница переехала в /admin/agents. Проверяем, что старый адрес
// не индексируется и ведёт в новый раздел, а не отдаёт мок-дашборд.
import { existsSync, readFileSync } from 'node:fs';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  check('app/robots/page.tsx exists', existsSync(new URL('../app/robots/page.tsx', import.meta.url)));

  const page = read('app/robots/page.tsx');
  check('page points to /admin/agents', page.includes('/admin/agents'));
  check('page has meta refresh', /httpEquiv="refresh"/.test(page) && page.includes('url=/admin/agents/'));
  check('page is noindex', /index:\s*false/.test(page));
  check('page does not render the old mock dashboard', !page.includes('RobotsDashboard'));
  check('page has no client boundary', !page.includes("'use client'"));
  check('page uses the agentos palette', page.includes('bg-agentos-bg') && page.includes('font-agentos'));
  check('page has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(page));

  // Новые разделы админки существуют и закрыты от индексации.
  const tasksPage = read('app/admin/(panel)/tasks/page.tsx');
  const agentsPage = read('app/admin/(panel)/agents/page.tsx');
  check('admin/tasks page exists', tasksPage.includes('initialTab="tasks"'));
  check('admin/agents page exists', agentsPage.includes('initialTab="agents"'));
  check('both admin pages are noindex', /index:\s*false/.test(tasksPage) && /index:\s*false/.test(agentsPage));

  const sitemap = read('app/sitemap.ts');
  check('sitemap does not list /robots', !sitemap.includes("canonicalPageUrl('/robots')"));
  check('sitemap does not list /admin', !sitemap.includes("canonicalPageUrl('/admin"));

  const robots = read('app/robots.ts');
  // Правило Disallow: /robots зацепило бы сам /robots.txt по префиксу.
  check('robots.txt does not disallow /robots', !/['"]\/robots['"]/.test(robots));
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
