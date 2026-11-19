import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { markdownToHtml } from './markdown';
import type { DocEntry, DocGroup } from './docs-types';

/**
 * Сборщик оглавления документации `/admin/docs`.
 *
 * Читает markdown из `docs/` **на этапе сборки** (страница — Server Component,
 * `dynamic = 'force-static'`), поэтому статический экспорт получает готовый HTML
 * без сервера и без запросов в рантайме. Старый `/docs` отдаёт 301 на
 * `/admin/docs` (см. `proxy.ts`).
 *
 * `getDocs()` вызывается только серверной обёрткой админки и только для
 * маршрута `/admin/docs`: готовый HTML весит ~3,5 МБ, в payload остальных
 * страниц он попадать не должен.
 *
 * Новый файл в `docs/` автоматически попадает в сайдбар. Порядок групп и
 * файлов задан ниже: без него `readdirSync` вернул бы файлы в порядке
 * файловой системы, и меню прыгало бы между сборками.
 */

const DOCS_ROOT = join(process.cwd(), 'docs');

/** Группы сайдбара в порядке отображения. `dir` — папка внутри `docs/`. */
const GROUPS: { id: string; title: string; dir: string }[] = [
  { id: 'start', title: 'Обзор', dir: '' },
  { id: 'product', title: 'Продукт', dir: '01-product' },
  { id: 'architecture', title: 'Архитектура', dir: '02-architecture' },
  { id: 'development', title: 'Разработка', dir: '03-development' },
  { id: 'ui', title: 'UI-система', dir: 'ui' },
  { id: 'marketing', title: 'Маркетинг', dir: '04-marketing' },
  { id: 'archive', title: 'Архив', dir: '05-archive' },
];

/**
 * Порядок файлов. Явный список, а не алфавит: в «Разработке» SETUP должен идти
 * раньше DEPLOYMENT, а в «Продукте» — OVERVIEW раньше PRICING.
 */
const ORDER: string[] = [
  'README.md',
  'AGENTIC_POSITIONING.md',
  'ENGINEERING_RULES.md',
  'onboarding-client.md',
  '01-product/STRATEGIC_REPORT.md',
  '01-product/OVERVIEW.md',
  '01-product/TARGET_AUDIENCE.md',
  '01-product/ENTERPRISE_VISION.md',
  '01-product/AUTONOMOUS_VISION.md',
  '01-product/PRICING.md',
  '01-product/WEB3_TRUST_AUDIT.md',
  '01-product/AI_AGENT_SPEC.md',
  '01-product/AGENT_GAPS.md',
  '01-product/BACKLOG.md',
  '01-product/ACTION_LAYER.md',
  '02-architecture/CURRENT_ARCHITECTURE.md',
  '02-architecture/SYSTEM_MAP.md',
  '02-architecture/DATA_MODEL.md',
  '02-architecture/API_REFERENCE.md',
  '03-development/SETUP.md',
  '03-development/DEPLOYMENT.md',
  '03-development/FLY-IO.md',
  '03-development/TROUBLESHOOTING.md',
  '03-development/PUBLIC_DOCS.md',
  '03-development/AGENTOPS.md',
  'ui/README.md',
  'ui/TOKENS.md',
  'ui/GLASS.md',
  'ui/COMPONENTS.md',
  'ui/RULES.md',
  'ui/QUALITY_FLOOR.md',
  '04-marketing/SALES_SCRIPTS.md',
  '04-marketing/COMPETITORS.md',
  '04-marketing/COMPETITOR_HOOK_STRATEGY.md',
  '04-marketing/LANDING_PAGES.md',
  '05-archive/001-why-caveman-rejected.md',
  '05-archive/002-why-deepseek-fallback.md',
];

const ORDER_INDEX = new Map(ORDER.map((slug, index) => [slug, index]));

/**
 * Короткие подписи для сайдбара. H1 в файле может быть длинным и с обратными
 * кавычками («Продукт: что такое `mono.`»), в меню это читается плохо.
 */
const TITLES: Record<string, string> = {
  'README.md': 'Обзор документации',
  'AGENTIC_POSITIONING.md': 'Позиционирование и стратегия',
  'ENGINEERING_RULES.md': 'Правила инженерного мастерства',
  'onboarding-client.md': 'Онбординг клиента',
  '01-product/STRATEGIC_REPORT.md': 'Strategic Report (Internal)',
  '01-product/OVERVIEW.md': 'Что такое mono.',
  '01-product/TARGET_AUDIENCE.md': 'Целевая аудитория (ICP)',
  '01-product/ENTERPRISE_VISION.md': 'Enterprise Vision',
  '01-product/AUTONOMOUS_VISION.md': 'Self-Evolving Enterprise (2027)',
  '01-product/PRICING.md': 'Тарифы и лимиты',
  '01-product/WEB3_TRUST_AUDIT.md': 'Web3 Trust Audit',
  '01-product/AI_AGENT_SPEC.md': 'AI-консьерж: спецификация',
  '01-product/AGENT_GAPS.md': 'Пробелы и новые агенты',
  '01-product/BACKLOG.md': 'Бэклог продукта',
  '01-product/ACTION_LAYER.md': 'Action Layer: аналитики → акторы',
  '02-architecture/CURRENT_ARCHITECTURE.md': 'Текущая архитектура (канон)',
  '02-architecture/SYSTEM_MAP.md': 'Карта системы',
  '02-architecture/DATA_MODEL.md': 'Модель данных',
  '02-architecture/API_REFERENCE.md': 'API reference',
  '03-development/SETUP.md': 'Локальный запуск',
  '03-development/DEPLOYMENT.md': 'Деплой',
  '03-development/FLY-IO.md': 'Переезд на Fly.io',
  '03-development/TROUBLESHOOTING.md': 'Troubleshooting',
  '03-development/PUBLIC_DOCS.md': 'Публичная документация /docs',
  '03-development/AGENTOPS.md': 'AgentOps: ingest и identity',
  'ui/README.md': 'UI-система: обзор',
  'ui/TOKENS.md': 'Токены',
  'ui/GLASS.md': 'Стекло и дисперсия',
  'ui/COMPONENTS.md': 'Каталог компонентов',
  'ui/RULES.md': 'Правила UI/UX',
  'ui/QUALITY_FLOOR.md': 'Пол качества',
  '04-marketing/SALES_SCRIPTS.md': 'Скрипты продаж',
  '04-marketing/COMPETITORS.md': 'Конкуренты',
  '04-marketing/COMPETITOR_HOOK_STRATEGY.md': 'Competitor Hook: письма по сравнению',
  '04-marketing/LANDING_PAGES.md': 'Страницы и офферы',
  '05-archive/001-why-caveman-rejected.md': '001. Почему Caveman отклонён',
  '05-archive/002-why-deepseek-fallback.md': '002. Почему DeepSeek-резерв',
};

function walkMarkdown(dir: string): string[] {
  const found: string[] = [];

  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (item.name.startsWith('.')) continue;

    const full = join(dir, item.name);
    if (item.isDirectory()) {
      found.push(...walkMarkdown(full));
      continue;
    }

    if (item.isFile() && item.name.toLowerCase().endsWith('.md')) {
      found.push(full);
    }
  }

  return found;
}

/** Первый H1 файла — запасной вариант подписи, если нет записи в TITLES. */
function headingOf(source: string): string {
  const line = source.split('\n').find((item) => /^#\s+\S/.test(item.trim()));
  if (!line) return '';
  return line
    .trim()
    .replace(/^#\s+/, '')
    .replace(/[`*]/g, '')
    .trim();
}

/**
 * Файлы, которые лежат в корне `docs/`, но по смыслу относятся к другой группе.
 * Иначе стратегический документ попадал бы в «Прочее» только из-за пути.
 */
const GROUP_OVERRIDES: Record<string, string> = {
  'AGENTIC_POSITIONING.md': 'product',
};

function groupFor(slug: string) {
  const overrideId = GROUP_OVERRIDES[slug];
  if (overrideId) {
    const override = GROUPS.find((group) => group.id === overrideId);
    if (override) return override;
  }

  const top = slug.includes('/') ? slug.split('/')[0] : '';
  return GROUPS.find((group) => group.dir === top) ?? { id: 'other', title: 'Прочее', dir: top };
}

export function getDocs(): DocGroup[] {
  const files = walkMarkdown(DOCS_ROOT);

  const entries: DocEntry[] = files.map((fullPath) => {
    const slug = relative(DOCS_ROOT, fullPath).split(sep).join('/');
    const source = readFileSync(fullPath, 'utf8');
    const group = groupFor(slug);
    const fallbackTitle = headingOf(source) || slug.replace(/\.md$/, '');

    return {
      slug,
      title: TITLES[slug] ?? fallbackTitle,
      groupId: group.id,
      groupTitle: group.title,
      html: markdownToHtml(source),
    };
  });

  entries.sort((a, b) => {
    const ai = ORDER_INDEX.get(a.slug) ?? Number.MAX_SAFE_INTEGER;
    const bi = ORDER_INDEX.get(b.slug) ?? Number.MAX_SAFE_INTEGER;
    if (ai !== bi) return ai - bi;
    return a.title.localeCompare(b.title, 'ru');
  });

  const groups: DocGroup[] = GROUPS.map((group) => ({
    id: group.id,
    title: group.title,
    docs: entries.filter((entry) => entry.groupId === group.id),
  }));

  const other = entries.filter((entry) => entry.groupId === 'other');
  if (other.length) {
    groups.push({ id: 'other', title: 'Прочее', docs: other });
  }

  return groups.filter((group) => group.docs.length > 0);
}
