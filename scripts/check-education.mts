/**
 * Проверка раздела «Обучение» (`content/education`).
 *
 * Что проверяет:
 *   1. Структуру — frontmatter, группы, даты проверки, непустые разделы.
 *   2. Безопасность примеров — ключи и токены не должны попадать в тексты.
 *   3. Ссылки — локальные пути из markdown и `sources` должны существовать.
 *   4. Расхождение с проектом (не блокирует): env-переменные из `.env.example`
 *      и скрипты из `package.json`, которые нигде не упомянуты в обучении.
 *
 * Запуск:
 *   npx tsx scripts/check-education.mts
 *   npx tsx scripts/check-education.mts --strict   # расхождения тоже ошибка
 *
 * Код возврата 1 — есть структурные проблемы. Предупреждения о расхождениях
 * по умолчанию не валят проверку: они показывают, что дописать в следующем
 * обновлении раздела.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

import matter from 'gray-matter';

import { splitEducationDoc } from '../lib/education.ts';

const ROOT = process.cwd();
const EDUCATION_ROOT = join(ROOT, 'content', 'education');
const STRICT = process.argv.includes('--strict');

interface GroupConfig {
  id: string;
  title: string;
}

const GROUPS = JSON.parse(readFileSync(join(ROOT, 'lib', 'education-groups.json'), 'utf8')) as GroupConfig[];
const GROUP_IDS = new Set(GROUPS.map((group) => group.id));

/** Секреты, которые не должны попадать в примеры даже «для наглядности». */
const SECRET_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: 'ключ OpenRouter', pattern: /sk-or-v1-[a-z0-9]{10,}/i },
  { name: 'ключ LLM (sk-…)', pattern: /\bsk-[a-z0-9]{24,}\b/i },
  { name: 'токен Telegram-бота', pattern: /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}\b/ },
  { name: 'service-ключ Supabase', pattern: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\./ },
  { name: 'приватный ключ', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
];

const PLACEHOLDERS = [/\bTODO\b/, /\bTBD\b/, /\bFIXME\b/];

const problems: string[] = [];
const warnings: string[] = [];

function fail(message: string) {
  problems.push(message);
}

function walk(dir: string): string[] {
  const found: string[] = [];
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (item.name.startsWith('.')) continue;
    const full = join(dir, item.name);
    if (item.isDirectory()) found.push(...walk(full));
    else if (/\.mdx?$/i.test(item.name)) found.push(full);
  }
  return found;
}

function slugOf(fullPath: string): string {
  return relative(EDUCATION_ROOT, fullPath).split(sep).join('/').replace(/\.mdx?$/i, '');
}

function truthyPath(value: string): boolean {
  return Boolean(value.trim());
}

function checkLinks(file: string, content: string) {
  const linkPattern = /\[[^\]]+\]\(([^)]+)\)/g;
  let match: RegExpExecArray | null;

  while ((match = linkPattern.exec(content)) !== null) {
    const href = match[1].trim();
    if (!href || href.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('/')) {
      continue;
    }

    const target = href.split('#')[0].split('?')[0];
    if (!target) continue;

    const fromFile = resolve(dirname(file), target);
    const fromRoot = resolve(ROOT, target);

    if (!existsSync(fromFile) && !existsSync(fromRoot)) {
      fail(`${relative(ROOT, file)}: ссылка на несуществующий путь «${target}»`);
    }
  }
}

/**
 * `nav` — короткая подпись для левого меню (колонка 240 px). Ограничение в два
 * слова не косметика: всё, что длиннее, панель обрезает многоточием, и меню
 * перестаёт различаться. Отсутствие `nav` — предупреждение, а не ошибка: панель
 * подставит полное название, материал не потеряется.
 */
function checkNav(file: string, value: unknown) {
  if (value === undefined) {
    warnings.push(`${file}: нет frontmatter.nav — в меню попадёт полное название`);
    return;
  }

  if (typeof value !== 'string' || !value.trim()) {
    fail(`${file}: frontmatter.nav должен быть непустой строкой`);
    return;
  }

  const nav = value.trim();
  const words = nav.split(/\s+/).filter(Boolean);

  if (words.length > 2) {
    fail(`${file}: nav — 1–2 слова для левого меню, сейчас ${words.length}: «${nav}»`);
  }

  if (nav.length > 28) {
    fail(`${file}: nav длиннее 28 символов («${nav}»), в меню он обрежется`);
  }
}

function checkSources(file: string, data: Record<string, unknown>) {
  const sources = data.sources;
  if (sources === undefined) return;

  if (!Array.isArray(sources) || sources.some((item) => typeof item !== 'string')) {
    fail(`${relative(ROOT, file)}: в frontmatter поле sources должно быть массивом строк`);
    return;
  }

  for (const source of sources as string[]) {
    if (!truthyPath(source)) continue;
    if (!existsSync(resolve(ROOT, source))) {
      fail(`${relative(ROOT, file)}: sources указывает на несуществующий путь «${source}»`);
    }
  }
}

function checkFile(fullPath: string) {
  const rel = relative(ROOT, fullPath);
  const raw = readFileSync(fullPath, 'utf8');
  const { data, content } = matter(raw);

  if (Object.keys(data).length === 0) {
    fail(`${rel}: нет frontmatter (title, description, group, owner, reviewed)`);
  }

  for (const key of ['title', 'description', 'group', 'owner', 'reviewed'] as const) {
    if (typeof data[key] !== 'string' || !String(data[key]).trim()) {
      fail(`${rel}: frontmatter.${key} не заполнен`);
    }
  }

  if (typeof data.group === 'string' && !GROUP_IDS.has(data.group)) {
    fail(`${rel}: группа «${data.group}» неизвестна (есть: ${[...GROUP_IDS].join(', ')})`);
  }

  checkNav(rel, data.nav);

  if (typeof data.reviewed === 'string') {
    const reviewed = data.reviewed.trim();
    // Допускаем +1 день к UTC: автор в Тбилиси (UTC+4) может поставить
    // «сегодня», когда на CI ещё вчера.
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewed)) {
      fail(`${rel}: reviewed должен быть YYYY-MM-DD (сейчас «${reviewed}»)`);
    } else if (reviewed > tomorrow) {
      fail(`${rel}: reviewed не может быть в будущем (${reviewed})`);
    }
  }

  const { sections } = splitEducationDoc(content);
  if (sections.length === 0) {
    fail(`${rel}: нет ни одного раздела «## …» — в аккордеоне нечего показать`);
  }

  const titles = new Set<string>();
  for (const section of sections) {
    if (titles.has(section.title)) {
      fail(`${rel}: повторяющийся заголовок раздела «${section.title}»`);
    }
    titles.add(section.title);
  }

  for (const { name, pattern } of SECRET_PATTERNS) {
    if (pattern.test(raw)) {
      fail(`${rel}: похоже на реальный секрет (${name}). В примерах — только плейсхолдеры`);
    }
  }

  for (const placeholder of PLACEHOLDERS) {
    if (placeholder.test(raw)) {
      fail(`${rel}: остался плейсхолдер ${placeholder.source}`);
    }
  }

  checkLinks(fullPath, content);
  checkSources(fullPath, data);
}

function readEnvNames(): string[] {
  const envPath = join(ROOT, '.env.example');
  if (!existsSync(envPath)) return [];

  return readFileSync(envPath, 'utf8')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => /^([A-Z][A-Z0-9_]+)=/.exec(line.trim())?.[1] ?? '')
    .filter(Boolean);
}

function readScriptNames(): string[] {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  return Object.keys(pkg.scripts ?? {});
}

function diffAgainstProject(rawCorpus: string) {
  const envMissing = readEnvNames().filter((name) => !rawCorpus.includes(name));
  const scriptsMissing = readScriptNames().filter((name) => !rawCorpus.includes(name));

  if (envMissing.length) {
    warnings.push(`env-переменные без упоминания в обучении (${envMissing.length}): ${envMissing.join(', ')}`);
  }
  if (scriptsMissing.length) {
    warnings.push(`npm-скрипты без упоминания в обучении (${scriptsMissing.length}): ${scriptsMissing.join(', ')}`);
  }
}

function main() {
  if (!existsSync(EDUCATION_ROOT) || !statSync(EDUCATION_ROOT).isDirectory()) {
    fail('нет каталога content/education');
    return;
  }

  const files = walk(EDUCATION_ROOT).sort();
  const seen = new Set<string>();
  let corpus = '';

  for (const file of files) {
    const slug = slugOf(file);
    if (seen.has(slug)) fail(`повторяющийся slug «${slug}» (${relative(ROOT, file)})`);
    seen.add(slug);
    corpus += readFileSync(file, 'utf8');
    checkFile(file);
  }

  diffAgainstProject(corpus);

  console.log(`Материалов: ${files.length}; групп: ${GROUPS.length}`);
  for (const warning of warnings) console.log(`WARN  ${warning}`);

  if (problems.length) {
    console.error(`\nОшибок: ${problems.length}`);
    for (const problem of problems) console.error(`FAIL  ${problem}`);
  }

  if (STRICT && warnings.length) {
    console.error(`\n--strict: расхождения с проектом тоже считаются ошибкой (${warnings.length})`);
    process.exitCode = 1;
    return;
  }

  if (problems.length) {
    process.exitCode = 1;
    return;
  }

  console.log(warnings.length ? '\nOK: структура в порядке, есть предупреждения.' : '\nOK: раздел «Обучение» в порядке.');
}

main();
