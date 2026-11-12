// Стандарт загрузки: единственный разрешённый индикатор — ThinkingOrb.
//
// Запрещены Loader2/LoaderCircle/animate-spin во всём app/ и components/.
// Это дешёвый статический страж: он ловит возврат старых спиннеров в PR,
// не поднимая браузер.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const ROOTS = ['app', 'components'];
const files: string[] = [];
function walk(dir: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
}
for (const root of ROOTS) walk(root);

const hits = (pattern: RegExp) =>
  files.flatMap((file) => {
    const src = readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
    return pattern.test(src) ? [file] : [];
  });

const loaders = hits(/\bLoader2\b|\bLoaderCircle\b/);
const spins = hits(/animate-spin/);
const orb = readFileSync('components/admin/ThinkingOrb.tsx', 'utf8');
const wrapper = readFileSync('components/ui/loading-state.tsx', 'utf8');
const chat = readFileSync('components/admin/chat-panel.tsx', 'utf8');
const docs = readFileSync('docs/ui/COMPONENTS.md', 'utf8');

check('no Loader2 / LoaderCircle in app/components', loaders.length === 0, loaders.join(' '));
check('no animate-spin in app/components', spins.length === 0, spins.join(' '));
check('ThinkingOrb is the single loader primitive', orb.includes('thinking-orbs') && orb.includes('aria-label'));
check('LoadingState wraps ThinkingOrb with aria-live', wrapper.includes('role="status"') && wrapper.includes('aria-live="polite"'));
check(
  'admin chat waiting state is ThinkingOrb + seconds',
  chat.includes('<ThinkingOrb') &&
    chat.includes('copy.sendingSeconds(elapsedSeconds)') &&
    !chat.includes('text={copy.sendingSeconds(elapsedSeconds)}'),
);
check(
  'COMPONENTS.md fixes the loader rule',
  docs.includes('Состояния загрузки') &&
    docs.includes('Запрещено использовать стандартные спиннеры') &&
    docs.includes('ThinkingOrb'),
);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
