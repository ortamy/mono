/**
 * Проверка контент-плана блога: slug'и, запросы, метатеги, ссылки, факты.
 *
 * Запуск:  npx tsx scripts/check-blog-plan.mts
 * Падает с кодом 1, если план внутренне противоречив. Это дешевле, чем
 * поймать дубль запроса или битую внутреннюю ссылку уже после публикации.
 */
import { BLOG_PLAN, BLOG_PLAN_NEW, BLOG_PLAN_UPGRADES, BLOG_PUBLISHED_SLUGS } from '../lib/blog-plan';
import type { BlogPlanEntry } from '../lib/blog-plan';
import { containsKeyword } from '../lib/blog-quality';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const errors: string[] = [];
const warnings: string[] = [];

function fail(message: string): void {
  errors.push(message);
}

const planSlugs = new Set(BLOG_PLAN.map((entry) => entry.slug));
const knownSlugs = new Set([...planSlugs, ...BLOG_PUBLISHED_SLUGS]);

const slugs = new Set<string>();
const keywords = new Map<string, BlogPlanEntry>();

for (const entry of BLOG_PLAN) {
  const where = `[${entry.lang}] ${entry.slug}`;

  if (!SLUG_RE.test(entry.slug)) fail(`${where}: slug не подходит под ^[a-z0-9-]+$`);
  if (slugs.has(entry.slug)) fail(`${where}: повторяющийся slug`);
  slugs.add(entry.slug);

  const keywordKey = `${entry.lang}:${entry.keyword.toLowerCase()}`;
  const owner = keywords.get(keywordKey);
  if (owner) fail(`${where}: главный запрос «${entry.keyword}» уже занят ${owner.slug}`);
  keywords.set(keywordKey, entry);

  const secondaryKeys = new Set(entry.secondaryKeywords.map((value) => value.toLowerCase()));
  const conflicting = [...secondaryKeys].filter((value) => keywords.has(`${entry.lang}:${value}`) && keywords.get(`${entry.lang}:${value}`)?.slug !== entry.slug);
  if (conflicting.length > 0 && entry.kind === 'new') {
    // Вторичные запросы могут пересекаться с уже опубликованными темами — это
    // предупреждение, а не ошибка: генератор всё равно держит главный запрос.
    warnings.push(`${where}: вторичные запросы пересекаются: ${conflicting.join(', ')}`);
  }

  if (entry.metaTitle.length > 60) fail(`${where}: metaTitle ${entry.metaTitle.length} > 60`);
  if (!containsKeyword(entry.title, entry.keyword)) {
    fail(`${where}: рабочий заголовок не содержит слов главного запроса «${entry.keyword}»`);
  }
  if (!entry.outline.some((heading) => containsKeyword(heading, entry.keyword))) {
    fail(`${where}: ни один H2 в плане не содержит главный запрос «${entry.keyword}»`);
  }
  if (entry.metaDescription.length < 140 || entry.metaDescription.length > 160) {
    warnings.push(`${where}: metaDescription ${entry.metaDescription.length} символов (цель 140–160)`);
  }
  if (entry.wordTarget[0] > entry.wordTarget[1]) fail(`${where}: wordTarget перевёрнут`);
  if (entry.facts.length < 2) fail(`${where}: меньше двух фактов`);
  if (entry.outline.length < 5 || entry.outline.length > 8) {
    warnings.push(`${where}: ${entry.outline.length} H2 (цель 5–8)`);
  }
  if (entry.internalLinks.length < 2) fail(`${where}: меньше двух внутренних ссылок`);

  for (const fact of entry.facts) {
    if (!fact.url.startsWith('/') && !fact.url.startsWith('https://')) {
      fail(`${where}: у факта некорректный URL ${fact.url}`);
    }
    if (!fact.claim || !fact.source) fail(`${where}: у факта нет claim/source`);
  }

  for (const link of entry.internalLinks) {
    if (link.slug === entry.slug) fail(`${where}: ссылка на себя`);
    if (!knownSlugs.has(link.slug)) {
      fail(`${where}: внутренняя ссылка на slug вне плана и вне опубликованных — ${link.slug}`);
    }
    if (!link.anchor) fail(`${where}: пустой анкор для ${link.slug}`);
  }

  if (entry.demoUrl) {
    // Роутинг-рефакторинг перевёл кейсы на /ai-agents/work/; старый /agents/work/
    // остаётся 301-редиректом, поэтому в плане допустим только новый адрес.
    // AEO-кластеру «демо» заменяет живой скан и карточка агента — это те же
    // точки входа, куда ведёт CTA статьи.
    const allowed =
      entry.demoUrl.startsWith('/demo/') ||
      entry.demoUrl.startsWith('/ai-agents/work/') ||
      entry.demoUrl.startsWith('/ai-search/') ||
      entry.demoUrl.startsWith('/agents/aeo-auditor/');
    if (!allowed) {
      fail(
        `${where}: demoUrl должен вести на /demo/, /ai-agents/work/, /ai-search/ или /agents/aeo-auditor/, а не ${entry.demoUrl}`,
      );
    }
  }

  if (entry.kind === 'new' && !entry.demoUrl) fail(`${where}: у новой статьи нет демо/кейса`);
}

const newRu = BLOG_PLAN_NEW.filter((entry) => entry.lang === 'ru').length;
const newEn = BLOG_PLAN_NEW.filter((entry) => entry.lang === 'en').length;

if (newRu < 6) fail(`Новых RU-статей ${newRu}, нужно минимум 6`);
if (newEn < 3) fail(`Новых EN-статей ${newEn}: три EN-темы уже опубликованы, нужно минимум 3`);
if (BLOG_PLAN_UPGRADES.length < 4) fail(`Апгрейдов ${BLOG_PLAN_UPGRADES.length}, нужно минимум 4`);

const byNiche = new Map<string, number>();
for (const entry of BLOG_PLAN_NEW) {
  byNiche.set(entry.niche, (byNiche.get(entry.niche) ?? 0) + 1);
}

console.log('Контент-план блога');
console.log(`  всего позиций: ${BLOG_PLAN.length}`);
console.log(`  новых: ${BLOG_PLAN_NEW.length} (RU ${newRu}, EN ${newEn})`);
console.log(`  апгрейдов: ${BLOG_PLAN_UPGRADES.length}`);
console.log(
  `  по нишам: ${[...byNiche.entries()].map(([niche, count]) => `${niche}=${count}`).join(', ')}`,
);

for (const warning of warnings) console.log(`WARN  ${warning}`);
for (const error of errors) console.log(`FAIL  ${error}`);

if (errors.length > 0) {
  console.log(`\nПлан не прошёл проверку: ${errors.length} ошибок`);
  process.exit(1);
}

console.log('\nПлан консистентен.');
