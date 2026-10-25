// Проверка хелперов локали /agents: RU без префикса, EN под /en/agents.
// Плюс переключатель локали: непереведённая страница ведёт на заглушку, а не
// на /en/agents (это был реальный баг: с /pricing клик по EN открывал раздел
// агентов).
import assert from 'node:assert/strict';
import {
  agentsHomePath,
  agentsWorkPath,
  langFromPathname,
  switchAgentsLocalePath,
  switchLocalePath,
  underConstructionPath,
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
  // Единственный (legacy) переключатель /agents крутит цикл ru → en → ka → ru,
  // а не переключает пару: так описано в switchAgentsLocalePath. Живой
  // переключатель в шапке — три пилюли RU/EN/KA и switchLocalePath ниже.
  check(
    'switch /en/agents/ → /ka/agents/',
    switchAgentsLocalePath('/en/agents/') === '/ka/agents/',
    switchAgentsLocalePath('/en/agents/'),
  );
  check(
    'switch /agents/work/foo/ → /en/agents/work/foo/',
    switchAgentsLocalePath('/agents/work/foo/') === '/en/agents/work/foo/',
  );
  check(
    'switch /en/agents/work/foo/ → /ka/agents/work/foo/',
    switchAgentsLocalePath('/en/agents/work/foo/') === '/ka/agents/work/foo/',
    switchAgentsLocalePath('/en/agents/work/foo/'),
  );
  check(
    'switch /ka/agents/ → /agents/',
    switchAgentsLocalePath('/ka/agents/') === '/agents/',
    switchAgentsLocalePath('/ka/agents/'),
  );
  check(
    'switch /agents (без слэша) → /en/agents/',
    switchAgentsLocalePath('/agents') === '/en/agents/',
  );

  /* ------------------ переключатель локали для страниц ------------------ */

  check(
    'заглушки EN и KA',
    underConstructionPath('en') === '/en/under-construction/' &&
      underConstructionPath('ka') === '/ka/under-construction/',
  );

  check(
    'с /pricing на EN — заглушка, а не /en/agents',
    switchLocalePath('/pricing/', 'en') === '/en/under-construction/',
    switchLocalePath('/pricing/', 'en'),
  );
  check(
    'с /pricing на KA — заглушка',
    switchLocalePath('/pricing/', 'ka') === '/ka/under-construction/',
    switchLocalePath('/pricing/', 'ka'),
  );
  check(
    'с главной на EN — заглушка (английской главной нет)',
    switchLocalePath('/', 'en') === '/en/under-construction/',
    switchLocalePath('/', 'en'),
  );
  check('с главной на KA — грузинская главная', switchLocalePath('/', 'ka') === '/ka/');
  check(
    'переведённый раздел остаётся собой',
    switchLocalePath('/agents/', 'en') === '/en/agents/' &&
      switchLocalePath('/agents/work/foo/', 'en') === '/en/agents/work/foo/' &&
      switchLocalePath('/agents/work/foo/', 'ka') === '/ka/agents/work/foo/',
  );
  check('грузинская копия /about есть', switchLocalePath('/about/', 'ka') === '/ka/about/');
  check(
    'с заглушки EN на KA — заглушка KA',
    switchLocalePath('/en/under-construction/', 'ka') === '/ka/under-construction/',
  );
  check(
    'с заглушки EN на RU — главная (русской заглушки нет)',
    switchLocalePath('/en/under-construction/', 'ru') === '/',
    switchLocalePath('/en/under-construction/', 'ru'),
  );
  check(
    'назад в RU — просто без префикса',
    switchLocalePath('/ka/about/', 'ru') === '/about/' &&
      switchLocalePath('/en/agents/', 'ru') === '/agents/',
  );
  check('переключение на текущий язык — no-op', switchLocalePath('/pricing/', 'ru') === '/pricing/');
  check(
    'якорь сохраняется при переключении',
    switchLocalePath('/agents/#work', 'en') === '/en/agents/#work',
    switchLocalePath('/agents/#work', 'en'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
