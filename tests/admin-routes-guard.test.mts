// Инвариант безопасности админки: каждый роут /api/admin/** обязан проверять
// сессию ДО работы с данными. Проверка в приложении — не гарантия: роутов два
// десятка, и один забытый guard отдаёт клиентов и позволяет менять тариф
// любому, кто знает URL. Поэтому проверяем по исходникам, а не по памяти.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ADMIN_API = join(ROOT, 'app', 'api', 'admin');

/**
 * Роуты, которые обязаны быть доступны без куки.
 *
 * `login` — иначе войти невозможно; `logout` и `session` — их смысл в том,
 * чтобы работать при любой куке (в том числе протухшей): logout чистит, session
 * отвечает `authenticated: false`. Это единственное исключение, и оно
 * перечислено явно, а не выведено из имени.
 */
const PUBLIC_ADMIN_ROUTES = new Set([
  'app/api/admin/login/route.ts',
  'app/api/admin/logout/route.ts',
  'app/api/admin/session/route.ts',
]);

/** Признаки того, что роут закрыт: обёртка или прямая проверка. */
const GUARD_MARKERS = ['withAdmin', 'withAdminPost', 'isAdminRequest', 'adminRequestLogin'];

function listRouteFiles(dir: string): string[] {
  const out: string[] = [];

  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...listRouteFiles(full));
      continue;
    }
    if (entry === 'route.ts' || entry === 'route.tsx') out.push(full);
  }

  return out;
}

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const files = listRouteFiles(ADMIN_API).map((full) => relative(ROOT, full).replace(/\\/g, '/'));

check('роуты админки найдены', files.length >= 10, `найдено: ${files.length}`);

const unguarded: string[] = [];
const publicRoutes = files.filter((file) => PUBLIC_ADMIN_ROUTES.has(file));

for (const file of files) {
  if (PUBLIC_ADMIN_ROUTES.has(file)) continue;
  const source = readFileSync(join(ROOT, file), 'utf8');
  if (!GUARD_MARKERS.some((marker) => source.includes(marker))) unguarded.push(file);
}

check('нет роутов без проверки сессии', unguarded.length === 0, unguarded.join(', '));
check(
  'публичных админских роутов ровно три (login/logout/session)',
  publicRoutes.length === PUBLIC_ADMIN_ROUTES.size,
  publicRoutes.join(', '),
);

// Маркетплейс: выдача доступа — денежный роут. Общий цикл выше уже требует
// guard, но проверяем и наличие самого роута, иначе «маркетплейс без выдачи»
// пройдёт зелёным и останется без ручного подтверждения заявок.
const marketplaceGrant = 'app/api/admin/marketplace/orders/[id]/grant/route.ts';
const marketplaceInstall = 'app/api/admin/marketplace/installations/route.ts';
check('marketplace grant route exists', files.includes(marketplaceGrant));
check('marketplace direct-install route exists', files.includes(marketplaceInstall));
for (const file of [marketplaceGrant, marketplaceInstall]) {
  if (!files.includes(file)) continue;
  const source = readFileSync(join(ROOT, file), 'utf8');
  check(
    `marketplace money route checks admin: ${file}`,
    source.includes('adminRequestLogin') && source.includes('isAdminRequest'),
  );
}

// Публичные роуты, наоборот, не должны случайно требовать сессию: иначе вход
// и выход ломаются, и админка показывает «Требуется вход» на самой форме.
for (const file of publicRoutes) {
  const source = readFileSync(join(ROOT, file), 'utf8');
  const callsGuard = source.includes('withAdmin') || source.includes('isAdminRequest');
  check(`публичный роут не требует сессию: ${file}`, !callsGuard);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
