/**
 * Сборка статического экспорта сайта в ./out — для локальной проверки статики.
 *
 * В проде не используется: единственный хост — Render с серверной сборкой.
 *
 * Почему обёртка, а не `STATIC_EXPORT=true next build` в package.json:
 *   - переменную окружения так не поставить кросс-платформенно (в cmd.exe
 *     `VAR=value команда` не работает, а проект собирается и на Windows, и на
 *     раннере ubuntu);
 *   - после сборки нужно переложить OG-картинку (см. publishOgImage).
 *
 * Next вызывается по явному пути из node_modules, а не через `next` из PATH:
 * скрипт должен работать и при прямом `node scripts/build-static.mjs`, когда npm
 * не добавил node_modules/.bin в PATH.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const root = process.cwd();
const outDir = join(root, 'out');

/**
 * API-роуты виджета — серверные: POST /api/widget/chat и GET /api/widget/config,
 * который читает query из request.url. В статическом экспорте такие роуты не
 * собираются, и GET валит сборку ошибкой «export const dynamic = "force-static"
 * ... not configured on route ... with "output: export"».
 *
 * Ставить им force-static нельзя: на Render это превратило бы роут в статику,
 * запечённую на этапе сборки (один и тот же ответ на любой api_key). Виджет
 * живёт на Render, на GitHub Pages его API не нужен, поэтому на время
 * статической сборки уводим папку в сегмент с префиксом `_` — такие папки
 * App Router исключает из роутинга. После сборки возвращаем на место.
 */
const skippedRoot = join(root, 'app', 'api', '_skip_static_export');

/**
 * Серверные роуты, которых в статическом экспорте быть не должно.
 *  - widget — GET читает query/заголовки на каждый запрос;
 *  - account — сессии, файловый стор, GET /me читает Authorization;
 *  - admin — вход/сессия/обзор/метрики админки: проверяют env и HttpOnly-куку,
 *    а статический хостинг всё равно не может их выполнить. Страницы /admin при
 *    этом остаются в сборке и честно показывают «админка недоступна»;
 *  - analytics — приёмник событий виджета с CORS и force-dynamic: на Pages ему
 *    некуда писать, а объявление dynamic ломает output: export;
 *  - dashboard — после закрытия неавторизованной записи в базу знаний роут
 *    объявил `dynamic = 'force-dynamic'` (он проверяет сессию и тело запроса),
 *    а `output: 'export'` такое объявление не пропускает. Статический хостинг
 *    всё равно не может его выполнить, поэтому уводим на время сборки.
 *  - partners — кабинет партнёра читает HttpOnly-куку и ходит в БД; GET /me
 *    объявлен force-dynamic, экспорт его не публикует. Страницы /partners
 *    остаются в сборке и честно показывают «кабинет недоступен».
 *  - affiliate — POST /click объявлен force-dynamic (пишет клик в БД), а
 *   `output: 'export'` не пропускает эту директиву даже у POST-only роута.
 *  - cron — планировщик задач (GET /api/cron/tasks) объявлен force-dynamic:
 *    он читает заголовок авторизации и ходит в БД. На статическом хостинге его
 *    нечем выполнять, а объявление dynamic валит `output: export`.
 *  - payments — криптооплата (BlockBee): create читает Authorization и пишет
 *    счета в БД, callback принимает вебхук, роут сверки живёт под /api/cron.
 *    Ни один из них не имеет смысла без сервера и секретов.
 *  - ai-search — публичный AEO-аудит объявлен force-dynamic: он ходит в чужую
 *    сеть и читает заголовки запроса; на статическом хостинге его нечем
 *    выполнять. Страница /ai-search остаётся, виджет деградирует в CTA.
 * Остальные POST-only роуты (/api/lead) экспорт переживает: Next их просто не
 * публикует.
 */
const SERVER_ONLY_ROUTES = ['widget', 'account', 'admin', 'analytics', 'dashboard', 'partners', 'affiliate', 'payments', 'verify', 'cron', 'ai-search'];

function routePaths(name) {
  return {
    source: join(root, 'app', 'api', name),
    skipped: join(skippedRoot, name),
  };
}

function skipServerOnlyRoutes() {
  for (const name of SERVER_ONLY_ROUTES) {
    const { source, skipped } = routePaths(name);
    if (!existsSync(source)) continue;

    mkdirSync(dirname(skipped), { recursive: true });
    try {
      renameSync(source, skipped);
    } catch (error) {
      // На Windows каталог с открытыми хэндлами (запущенный next dev / второй
      // next build) переименовать нельзя: rename падает с EPERM. Без подсказки
      // сообщение «operation not permitted» ничего не говорит о причине.
      throw new Error(
        `[build:static] Не удалось временно убрать app/api/${name} из сборки (${error.code ?? error.message}). ` +
          'Остановите запущенные next dev / next build на этом проекте и повторите команду.',
        { cause: error },
      );
    }
  }
}

/**
 * Возвращает серверные роуты на место. Идемпотентна: вызывается и до сборки
 * (чтобы подобрать каталог, оставшийся от убитого прошлого запуска), и в
 * finally. Если переносить нечего — молча выходит.
 */
function restoreServerOnlyRoutes() {
  for (const name of SERVER_ONLY_ROUTES) {
    const { source, skipped } = routePaths(name);
    if (!existsSync(skipped)) continue;

    // Целевой каталог мог остаться пустым каркасом от прерванного переноса:
    // тогда без его удаления rename упадёт с EPERM/EEXIST.
    if (existsSync(source) && readdirSync(source).length === 0) {
      rmSync(source, { recursive: true, force: true });
    }
    if (existsSync(source)) {
      // Роут уже на месте (например, его вернул git) — переносить нечего, но
      // копию в _skip_static_export нельзя просто удалить: иначе файлы роутов
      // пропадут из рабочего дерева. Оставляем как есть и предупреждаем.
      console.warn(
        `[build:static] app/api/${name} уже существует, а в ${skipped} осталась копия. ` +
          'Проверьте вручную, какую версию оставить.',
      );
      continue;
    }
    renameSync(skipped, source);
  }

  // Служебную папку убираем, только если она действительно опустела: удалять
  // её вслепую нельзя — так уже терялись файлы роутов при гонке двух сборок.
  if (existsSync(skippedRoot) && readdirSync(skippedRoot, { recursive: true }).length === 0) {
    rmSync(skippedRoot, { recursive: true, force: true });
  }
}

/** Путь до CLI Next (entrypoint, а не шим из node_modules/.bin). */
function resolveNextCli() {
  const require = createRequire(import.meta.url);
  return join(dirname(require.resolve('next/package.json')), 'dist', 'bin', 'next');
}

/**
 * Экспорт GET-роута /api/og Next кладёт файлом БЕЗ расширения (out/api/og), а
 * соцсети и мессенджеры читают Content-Type из расширения — такой файл они
 * игнорируют. Поэтому перекладываем его в out/og.png: тот же путь подставляется
 * в метаданные через NEXT_PUBLIC_OG_IMAGE (lib/meta.ts).
 *
 * Нет файла или это не PNG — падаем: выложить сайт с нерабочей OG-картинкой
 * хуже, чем упасть на сборке.
 */
function publishOgImage() {
  const source = join(outDir, 'api', 'og');
  const target = join(outDir, 'og.png');

  if (!existsSync(source)) {
    throw new Error(
      "Не найден экспорт роута /api/og (out/api/og). Проверьте, что в app/api/og/route.tsx есть export const dynamic = 'force-static'.",
    );
  }

  const png = readFileSync(source);
  if (png.subarray(0, 8).toString('latin1') !== '\x89PNG\r\n\x1a\n') {
    throw new Error('Экспорт /api/og не является PNG — отдавать его как /og.png нельзя.');
  }

  copyFileSync(source, target);
  // out/api в статике не нужен: рабочие URL у серверных роутов там не появляются,
  // а лишний файл без расширения только путает.
  rmSync(join(outDir, 'api'), { recursive: true, force: true });
  console.log('OG-картинка: out/api/og -> out/og.png');
}

let result;

/**
 * Ctrl+C и SIGTERM посреди сборки не должны оставлять роуты в
 * _skip_static_export: без этого следующая сборка (или dev-сервер) поднималась
 * без /api/widget и /api/account, а файлы выглядели «потерянными».
 */
function restoreOnSignal() {
  try {
    restoreServerOnlyRoutes();
  } finally {
    process.exit(130);
  }
}

process.once('SIGINT', restoreOnSignal);
process.once('SIGTERM', restoreOnSignal);

try {
  // Подбираем каталог, если прошлый запуск убили между переносом и восстановлением:
  // иначе рискуем собрать сборку без /api/widget.
  restoreServerOnlyRoutes();

  /*
   * Next кладёт сгенерированные типы роутов в .next/types и .next/dev/types.
   * После переноса app/api/* они ссылаются на уже несуществующие файлы и с
   * включённой проверкой типов валят экспорт. Каталоги генерируемые — удаляем
   * только их, не трогая остальной .next (и запущенный dev-сервер).
   */
  for (const generated of [join(root, '.next', 'types'), join(root, '.next', 'dev', 'types')]) {
    rmSync(generated, { recursive: true, force: true });
  }

  skipServerOnlyRoutes();
  result = spawnSync(process.execPath, [resolveNextCli(), 'build', '--webpack'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      // Читает next.config.mjs: добавляет output: 'export'.
      STATIC_EXPORT: 'true',
      // Путь относительный — абсолютный URL собирает assetUrl() из siteUrl.
      NEXT_PUBLIC_OG_IMAGE: process.env.NEXT_PUBLIC_OG_IMAGE || '/og.png',
    },
  });
} finally {
  // Возвращаем роуты даже при упавшей сборке (и даже если skip не удался),
  // иначе следующий `npm run build` для Render соберётся без /api/widget.
  restoreServerOnlyRoutes();
}

if (!result || result.status !== 0) process.exit(result?.status ?? 1);

publishOgImage();
