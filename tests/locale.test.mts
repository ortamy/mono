// Проверка хелперов локали /agents: RU без префикса, EN под /en/agents.
import assert from 'node:assert/strict';
import {
  agentsHomePath,
  agentsWorkPath,
  langFromPathname,
  switchAgentsLocalePath,
} from '../lib/locale.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

try {
  check('langFromPathname /agents → ru', langFromPathname('/agents') === 'ru');
  check('langFromPathname /agents/ → ru', langFromPathname('/agents/') === 'ru');
  check('langFromPathname /agents/work/support-furniture/ → ru', langFromPathname('/agents/work/support-furniture/') === 'ru');
  check('langFromPathname /en/agents → en', langFromPathname('/en/agents') === 'en');
  check('langFromPathname /en/agents/ → en', langFromPathname('/en/agents/') === 'en');
  check('langFromPathname /en/agents/work/support-furniture/ → en', langFromPathname('/en/agents/work/support-furniture/') === 'en');
  check('langFromPathname /en → en', langFromPathname('/en') === 'en');
  check('langFromPathname /design → ru', langFromPathname('/design') === 'ru');

  check('agentsHomePath ru', agentsHomePath('ru') === '/agents/');
  check('agentsHomePath en', agentsHomePath('en') === '/en/agents/');
  check('agentsWorkPath ru', agentsWorkPath('support-furniture', 'ru') === '/agents/work/support-furniture/');
  check('agentsWorkPath en', agentsWorkPath('support-furniture', 'en') === '/en/agents/work/support-furniture/');

  check(
    'switch /agents/ → /en/agents/',
    switchAgentsLocalePath('/agents/') === '/en/agents/',
  );
  check(
    'switch /en/agents/ → /agents/',
    switchAgentsLocalePath('/en/agents/') === '/agents/',
  );
  check(
    'switch /agents/work/foo/ → /en/agents/work/foo/',
    switchAgentsLocalePath('/agents/work/foo/') === '/en/agents/work/foo/',
  );
  check(
    'switch /en/agents/work/foo/ → /agents/work/foo/',
    switchAgentsLocalePath('/en/agents/work/foo/') === '/agents/work/foo/',
  );
  check(
    'switch /agents (без слэша) → /en/agents/',
    switchAgentsLocalePath('/agents') === '/en/agents/',
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
