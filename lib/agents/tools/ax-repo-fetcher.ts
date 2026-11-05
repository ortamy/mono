/**
 * «Карта системы» AX-дизайнера: детерминированный снимок внутренней системы.
 *
 * Внешний сайт читает `./ax-site-fetcher`; внутренняя система (Agent OS, её
 * роуты и Action Layer) сетью не читается вообще — правда о ней лежит в
 * репозитории. Роль получает готовый текстовый блок и не блуждает по дереву
 * файлов, а тест может проверить карту без сети и без базы.
 *
 * Что попадает в карту и почему:
 *   • API-роуты из каталога `app/api` (файлы `route.ts`) — это действия, которые
 *     система уже обещает; без них контракт внутренней роли был бы выдуманным;
 *   • `ACTION_TYPES` — единственные виды побочных действий очереди; всё, чего
 *     нет в списке, требует нового типа и миграции, а не «ещё одного поля»;
 *   • `widgetToolNames` — публичный allowlist инструментов виджета: тот же
 *     принцип именования годится для контракта новых ролей.
 *
 * Карта намеренно не парсит тела запросов и zod-схемы: это уже проектирование,
 * а не факт. Роль обязана пометить такие поля `[ПРОВЕРИТЬ]`, а не придумать.
 */

import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { widgetToolNames } from '@/lib/widget-schema';

import { ACTION_TYPES } from '../action-types';

/** Потолок роутов: больше в промпт не влезет, а карта нужна как оглавление. */
const MAX_ROUTES = 300;
/** Потолок глубины обхода: защита от симлинк-петли и случайного `node_modules`. */
const MAX_DEPTH = 8;

export interface AxRepoFacts {
  generatedAt: string;
  /** URL-пути вида `/api/admin/agents/run`. */
  apiRoutes: string[];
  /** Виды действий очереди (Action Layer). */
  actionTypes: string[];
  /** Инструменты виджета, разрешённые политикой. */
  widgetTools: string[];
  /** Причина, по которой карту не удалось прочитать; `null` — всё прочитано. */
  error: string | null;
}

function listRouteFiles(dir: string, depth: number, acc: string[]): void {
  if (depth > MAX_DEPTH || acc.length >= MAX_ROUTES) return;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    // Каталога нет (урезанный деплой, тест вне корня) — карта будет неполной,
    // но это факт, который роль обязана назвать, а не повод уронить запуск.
    return;
  }
  for (const entry of entries) {
    if (acc.length >= MAX_ROUTES) return;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      // `node_modules` и `.next` в app/api не встречаются, но защита дешёвая:
      // обход дерева не должен зависеть от того, что кто-то положит туда мусор.
      if (entry.name === 'node_modules' || entry.name === '.next') continue;
      listRouteFiles(full, depth + 1, acc);
      continue;
    }
    if (entry.isFile() && /^route\.[tj]s$/.test(entry.name)) acc.push(full);
  }
}

/**
 * Прочитать карту системы. Никогда не бросает: ошибка — это `error` в фактах,
 * а не 500-я. `rootDir` нужен тесту, чтобы проверить карту на временном дереве.
 */
export function readAxRepoFacts(rootDir: string = process.cwd()): AxRepoFacts {
  const apiDir = join(rootDir, 'app', 'api');
  const files: string[] = [];
  listRouteFiles(apiDir, 0, files);

  const apiRoutes = files
    .map((file) => {
      const rel = relative(apiDir, file).split(sep).join('/');
      return `/api/${rel.replace(/\/route\.[tj]s$/, '')}`;
    })
    .sort();

  return {
    generatedAt: new Date().toISOString(),
    apiRoutes: apiRoutes.slice(0, MAX_ROUTES),
    actionTypes: [...ACTION_TYPES],
    widgetTools: [...widgetToolNames],
    error: apiRoutes.length === 0 ? 'каталог app/api не найден или пуст' : null,
  };
}

/**
 * Текстовый блок `AX_REPO_MAP` для промпта.
 *
 * Это факты-оглавление, а не документация: роль не должна выводить из него
 * поведение роута, которого не видно. Ограничение написано прямо в блоке.
 */
export function formatAxRepoFacts(facts: AxRepoFacts): string {
  const lines: string[] = [
    '## Внутренняя система mono.',
    `Снимок: ${facts.generatedAt}`,
    facts.error ? `Ошибка чтения карты: ${facts.error}` : 'Карта прочитана из репозитория.',
    '',
    `## API-роуты (${facts.apiRoutes.length})`,
    ...(facts.apiRoutes.length > 0
      ? facts.apiRoutes.map((route) => `- ${route}`)
      : ['— не найдены']),
    '',
    `## Типы действий очереди (${facts.actionTypes.length})`,
    ...(facts.actionTypes.length > 0
      ? facts.actionTypes.map((action) => `- ${action}`)
      : ['— не найдены']),
    '',
    `## Инструменты виджета (${facts.widgetTools.length})`,
    ...(facts.widgetTools.length > 0
      ? facts.widgetTools.map((tool) => `- ${tool}`)
      : ['— не найдены']),
    '',
    'Ограничение карты: это оглавление роутов и контрактов. Методы, тела запросов и коды ошибок из него не выводятся — их нужно читать в коде и помечать [ПРОВЕРИТЬ].',
  ];

  return lines.join('\n');
}
