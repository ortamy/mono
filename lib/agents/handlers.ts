import { readdirSync, readFileSync, type Dirent } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { buildEducationSyncReport } from './education-sync';
import { formatBlogSchedule, readBlogSchedule } from './tools/blog-fetcher';
import { classifyLlmFailure } from '@/lib/llm/failures';
import { recordLlmFailure } from '@/lib/llm/telemetry';
import type { Task } from './types';

/**
 * Обработчики типов задач.
 *
 * Каждый обработчик получает Task и возвращает { summary, markdown }.
 * Никакой записи в БД и никакого shell: побочные эффекты — только чтение
 * исходников и (для content-draft) вызов LLM через HTTP.
 */

export interface HandlerResult {
  summary: string;
  markdown: string;
}

export type TaskHandler = (task: Task) => Promise<HandlerResult>;

const WORKSPACE = process.cwd();

/* -------------------------------------------------------------------------- */
/* Общие утилиты                                                              */
/* -------------------------------------------------------------------------- */

function walkFiles(dir: string, out: string[] = []): string[] {
  let entries: Dirent[] = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function toPosix(value: string): string {
  return value.split(sep).join('/');
}

function codeFence(value: string): string {
  return ['```sql', value, '```'].join('\n');
}

/* -------------------------------------------------------------------------- */
/* content-draft: черновик статьи                                             */
/* -------------------------------------------------------------------------- */

interface ContentConfig {
  topic: string;
  audience: string;
  count: number;
  tone?: string;
}

function fallbackDraft(config: ContentConfig): string {
  const sections = [
    'Почему это важно',
    'Что происходит сейчас',
    'Как выглядит решение',
    'Что это даёт бизнесу',
    'С чего начать',
  ];
  return [
    `# ${config.topic}`,
    '',
    `> Черновик для аудитории: ${config.audience}. Тон: ${config.tone || 'спокойный, без обещаний волшебства'}.`,
    '',
    ...sections.flatMap((section) => [
      `## ${section}`,
      '',
      'Здесь — 2–3 абзаца по делу: конкретная ситуация, цифра или пример, вывод.',
      '',
    ]),
    '## Следующий шаг',
    '',
    'Добавьте CTA на /audit или в Telegram. Не обещайте того, чего продукт не делает.',
    '',
    '---',
    '',
    '_(Сгенерировано шаблоном: LLM-ключ не настроен или вызов не удался. Отредактируйте вручную.)_',
  ].join('\n');
}

async function generateWithLlm(config: ContentConfig): Promise<string | null> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return null;

  const prompt = [
    'Ты — редактор блога студии mono. Пиши на русском, без воды и без обещаний, которых нет в продукте.',
    `Тема: ${config.topic}`,
    `Аудитория: ${config.audience}`,
    `Тон: ${config.tone || 'спокойный, конкретный'}.`,
    'Формат: Markdown. Заголовок H1, 4–6 разделов H2, короткие абзацы, один список, финальный CTA на /audit.',
    'Не выдумывай цифры и кейсы. Если нужна цифра — помечай её как пример.',
    `Нужно черновиков: ${config.count}. Разделяй их строкой "---".`,
  ].join('\n');

  const model = process.env.AGENTS_CONTENT_MODEL || 'deepseek/deepseek-chat';

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 3000,
        temperature: 0.6,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      /**
       * Раньше здесь был голый `return null`: шаблон-фолбэк выглядел как
       * успешный прогон, и Watchdog не видел отказа. Теперь причина едет в
       * `llm_error` с каналом `task`, а прогон остаётся успешным только по
       * факту созданного файла — это видно в тексте summary.
       */
      const text = await response.text().catch(() => '');
      const failure = classifyLlmFailure(
        new Error(`OpenRouter ${response.status}: ${text}`),
        'openrouter',
      );
      void recordLlmFailure({
        provider: 'openrouter',
        model,
        kind: failure.kind,
        ...(failure.status !== undefined ? { status: failure.status } : {}),
        detail: failure.detail,
        attempt: 1,
        channel: 'task',
      });
      return null;
    }
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = payload.choices?.[0]?.message?.content?.trim();
    return text || null;
  } catch (error) {
    const failure = classifyLlmFailure(error, 'openrouter');
    void recordLlmFailure({
      provider: 'openrouter',
      model,
      kind: failure.kind,
      ...(failure.status !== undefined ? { status: failure.status } : {}),
      detail: failure.detail,
      attempt: 1,
      channel: 'task',
    });
    return null;
  }
}

const contentDraftHandler: TaskHandler = async (task) => {
  const config = task.config as unknown as ContentConfig;
  const generated = await generateWithLlm(config);
  const markdown = generated || fallbackDraft(config);
  return {
    summary: `Черновик по теме «${config.topic}» (${generated ? 'LLM' : 'шаблон'})`,
    markdown,
  };
};

/* -------------------------------------------------------------------------- */
/* seo-audit: мета-теги страниц app/                                          */
/* -------------------------------------------------------------------------- */

interface PageAudit {
  route: string;
  file: string;
  hasMetadata: boolean;
}

function routeFromPageFile(file: string): string {
  const rel = toPosix(relative(join(WORKSPACE, 'app'), file));
  const parts = rel.split('/');
  const pageIndex = parts.lastIndexOf('page.tsx');
  const segments = parts
    .slice(0, pageIndex === -1 ? parts.length - 1 : pageIndex)
    .filter((segment) => !/^\(.*\)$/.test(segment));
  return `/${segments.join('/')}`.replace(/\/+/g, '/');
}

function auditAppPages(): PageAudit[] {
  const appDir = join(WORKSPACE, 'app');
  const files = walkFiles(appDir).filter((file) => toPosix(file).endsWith('/page.tsx'));
  return files
    .map((file) => {
      const source = readFileSync(file, 'utf8');
      const hasMetadata =
        source.includes('export const metadata') ||
        source.includes('export async function generateMetadata') ||
        source.includes('buildMetadata');
      return { route: routeFromPageFile(file), file: toPosix(relative(WORKSPACE, file)), hasMetadata };
    })
    .sort((a, b) => a.route.localeCompare(b.route));
}

const seoAuditHandler: TaskHandler = async (task) => {
  const requested = (task.config as { paths?: string[] }).paths;
  const all = auditAppPages();
  const pages = requested && requested.length > 0
    ? all.filter((page) => requested.some((path) => page.route === path || page.file === path))
    : all;
  const missing = pages.filter((page) => !page.hasMetadata);

  const rows = pages.map(
    (page) => `| \`${page.route}\` | \`${page.file}\` | ${page.hasMetadata ? 'есть' : '**нет**'} |`,
  );

  const markdown = [
    '# SEO-аудит страниц app/',
    '',
    `Проверено страниц: ${pages.length}. Без мета-тегов: ${missing.length}.`,
    '',
    '| Маршрут | Файл | Мета-теги |',
    '|---|---|---|',
    ...rows,
    '',
    '## Рекомендации',
    '',
    ...(missing.length === 0
      ? ['Все проверенные страницы экспортируют `metadata` или `generateMetadata`.']
      : missing.map((page) => `- \`${page.route}\` (\`${page.file}\`) — добавить \`buildMetadata({ title, description, path })\`.`)),
    '',
    '_Отчёт статический: проверяется наличие экспорта, а не качество текста._',
  ].join('\n');

  return {
    summary: `Проверено ${pages.length} страниц, без мета-тегов ${missing.length}`,
    markdown,
  };
};

/* -------------------------------------------------------------------------- */
/* link-check: битые внутренние ссылки                                        */
/* -------------------------------------------------------------------------- */

interface RoutePattern {
  source: string;
  pattern: RegExp;
}

function collectRoutePatterns(): RoutePattern[] {
  const appDir = join(WORKSPACE, 'app');
  const files = walkFiles(appDir).filter((file) => toPosix(file).endsWith('/page.tsx'));

  return files.map((file) => {
    const route = routeFromPageFile(file);
    const escaped = route
      .split('/')
      .map((segment) => {
        if (/^\[\[\.\.\..+\]\]$/.test(segment)) return '.*';
        if (/^\[\.\.\..+\]$/.test(segment)) return '.+';
        if (/^\[.+\]$/.test(segment)) return '[^/]+';
        return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    return { source: route, pattern: new RegExp(`^${escaped}/?$`) };
  });
}

const LINK_RE = /href\s*=\s*(?:"([^"]+)"|'([^']+)')/g;

interface BrokenLink {
  from: string;
  href: string;
}

function findBrokenLinks(scope: string[]): { checked: number; broken: BrokenLink[] } {
  const patterns = collectRoutePatterns();
  const files = scope.flatMap((dir) =>
    walkFiles(join(WORKSPACE, dir)).filter((file) => /\.(tsx?|jsx?)$/.test(file)),
  );

  const broken: BrokenLink[] = [];
  const seen = new Set<string>();
  let checked = 0;

  for (const file of files) {
    let source = '';
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const match of Array.from(source.matchAll(LINK_RE))) {
      const href = (match[1] || match[2] || '').trim();
      if (!href.startsWith('/')) continue;
      if (href.startsWith('//') || href.startsWith('/api/') || href.startsWith('/_next/')) continue;
      const path = href.split('#')[0].split('?')[0] || '/';
      checked += 1;
      const key = `${file}::${path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!patterns.some((route) => route.pattern.test(path))) {
        broken.push({ from: toPosix(relative(WORKSPACE, file)), href: path });
      }
    }
  }

  return { checked, broken };
}

const linkCheckHandler: TaskHandler = async (task) => {
  const scope = ((task.config as { scope?: string[] }).scope || ['app', 'components']) as string[];
  const { checked, broken } = findBrokenLinks(scope);

  const markdown = [
    '# Проверка внутренних ссылок',
    '',
    `Проверено ссылок: ${checked}. Битых: ${broken.length}.`,
    '',
    ...(broken.length === 0
      ? ['Битых внутренних ссылок не найдено.']
      : [
          '| Файл | Ссылка |',
          '|---|---|',
          ...broken.slice(0, 200).map((item) => `| \`${item.from}\` | \`${item.href}\` |`),
        ]),
    '',
    '_Проверяются только `href` с ведущим слэшем внутри app/ и components/. Внешние URL и якоря пропускаются._',
  ].join('\n');

  return { summary: `Проверено ${checked} ссылок, битых ${broken.length}`, markdown };
};

/* -------------------------------------------------------------------------- */
/* competitor-research: сводка по конкурентам                                 */
/* -------------------------------------------------------------------------- */

interface CompetitorConfig {
  urls?: string[];
  notes?: string;
}

const competitorResearchHandler: TaskHandler = async (task) => {
  const config = task.config as CompetitorConfig;
  const urls = config.urls || [];
  const notes = (config.notes || '').trim();

  const markdown = [
    '# Разведка конкурентов',
    '',
    urls.length > 0 ? '## Список для проверки' : '## Список пуст',
    '',
    ...urls.map((url) => `- ${url}`),
    '',
    '## Заметки администратора',
    '',
    notes || '_Заметок нет: добавьте наблюдения в config.notes и перезапустите задачу._',
    '',
    '## Шаблон разбора (заполнить)',
    '',
    '| Конкурент | Оффер | Цены | Фичи | Слабые места |',
    '|---|---|---|---|---|',
    ...urls.map((url) => `| ${url} |  |  |  |  |`),
    '',
    '> Автоматический fetch сайтов в MVP отключён осознанно: внешние запросы',
    '> требуют отдельного согласования. Сейчас задача структурирует то, что',
    '> администратор уже знает, и не выдаёт это за машинный анализ.',
  ].join('\n');

  return {
    summary: `Сводка по ${urls.length} конкурентам (ручные заметки)`,
    markdown,
  };
};

/* -------------------------------------------------------------------------- */
/* manual: ручная задача                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Живой график публикаций для «Контент-редактора».
 *
 * Эта задача — единственный сид с расписанием `weekly`, поэтому её запускает
 * не человек из карточки агента, а cron (`/api/cron/tasks`). Отчёт без графика
 * был бы просто напоминанием без дат, поэтому блок подставляется здесь.
 * Ошибка чтения не роняет запуск: честно пишем, что каталог недоступен.
 */
function contentSchedulerBlock(): { summary: string; block: string } {
  try {
    const schedule = readBlogSchedule();
    return {
      summary: `График публикаций: ${schedule.upcoming.length} впереди, ${schedule.past.length + schedule.hiddenPast} уже вышло`,
      block: formatBlogSchedule(schedule),
    };
  } catch (error) {
    return {
      summary: 'График публикаций: каталог content/blog недоступен',
      block: `Не удалось прочитать content/blog: ${
        error instanceof Error ? error.message.slice(0, 200) : 'unknown error'
      }`,
    };
  }
}

const manualHandler: TaskHandler = async (task) => {
  const instruction = String((task.config as { instruction?: string }).instruction || '').trim();
  const schedule = task.agentSlug === 'content-scheduler' ? contentSchedulerBlock() : null;

  const markdown = [
    schedule ? '# Контент-редактор: график публикаций' : '# Ручная задача',
    '',
    ...(schedule ? ['## График публикаций', '', '```', schedule.block, '```', ''] : []),
    '## Инструкция',
    '',
    instruction || '_Инструкция не задана._',
    '',
    '## Чек-лист выполнения',
    '',
    '- [ ] Прочитать задачу и уточнить критерий готовности',
    '- [ ] Собрать нужные файлы и данные',
    '- [ ] Выполнить работу в отдельной ветке',
    '- [ ] Проверить результат (typecheck / тесты / глазами)',
    '- [ ] Записать итог в задачу и приложить ссылки',
    '',
    '_Markdown-результат можно отредактировать вручную после выполнения._',
  ].join('\n');

  return {
    summary: schedule ? schedule.summary : 'Ручная задача: инструкция и чек-лист готовы',
    markdown,
  };
};

/* -------------------------------------------------------------------------- */
/* education-sync: актуальность раздела «Обучение»                            */
/* -------------------------------------------------------------------------- */

const educationSyncHandler: TaskHandler = async (task) => buildEducationSyncReport(task);

/* -------------------------------------------------------------------------- */
/* Реестр                                                                     */
/* -------------------------------------------------------------------------- */

export const HANDLERS: Record<Task['type'], TaskHandler> = {
  'content-draft': contentDraftHandler,
  'seo-audit': seoAuditHandler,
  'link-check': linkCheckHandler,
  'competitor-research': competitorResearchHandler,
  'education-sync': educationSyncHandler,
  manual: manualHandler,
};

/** Для тестов и отладки: markdown с SQL-примером не нужен в проде. */
export const __testing = { codeFence };
