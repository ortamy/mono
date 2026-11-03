// Проверка хелперов локали /agents: RU без префикса, EN под /en/agents.
// Плюс переключатель локали: переведённая страница ведёт на свой /en-двойник,
// непереведённая — на заглушку /en/under-construction (а не на /en/agents, как
// было раньше: с /pricing клик по EN открывал чужой раздел).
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
  check('langFromPathname /agentic → ru', langFromPathname('/agentic') === 'ru');
  check('langFromPathname /agentic/ → ru', langFromPathname('/agentic/') === 'ru');
  check('langFromPathname /en/agentic → en', langFromPathname('/en/agentic') === 'en');
  check('langFromPathname /agent-os → ru', langFromPathname('/agent-os') === 'ru');
  check('langFromPathname /en/agent-os → en', langFromPathname('/en/agent-os') === 'en');
  check('langFromPathname /enterprise → ru', langFromPathname('/enterprise') === 'ru');
  check('langFromPathname /enterprise/ → ru', langFromPathname('/enterprise/') === 'ru');
  check('langFromPathname /enterprise/security/ → ru', langFromPathname('/enterprise/security/') === 'ru');
  check('langFromPathname /en/enterprise → en', langFromPathname('/en/enterprise') === 'en');
  check('langFromPathname /enterprise-os → ru', langFromPathname('/enterprise-os') === 'ru');
  check('langFromPathname /enterprise-os/ → ru', langFromPathname('/enterprise-os/') === 'ru');
  check('langFromPathname /en/enterprise-os → en', langFromPathname('/en/enterprise-os') === 'en');
  check('switch /enterprise/ EN → /en/enterprise/', switchLocalePath('/enterprise/', 'en') === '/en/enterprise/');
  check(
    'switch /enterprise-os/ EN → /en/enterprise-os/',
    switchLocalePath('/enterprise-os/', 'en') === '/en/enterprise-os/',
  );
  check(
    'switch /en/enterprise-os/ RU → /enterprise-os/',
    switchLocalePath('/en/enterprise-os/', 'ru') === '/enterprise-os/',
  );
  check(
    'switch /en/enterprise/ RU → /enterprise/',
    switchLocalePath('/en/enterprise/', 'ru') === '/enterprise/',
  );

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

  /* ------------------- переведённые страницы → /en-двойники ------------------ */

  // Пара «RU-страница → её английская копия». Ровно эти EN-маршруты собраны в
  // app/en: главная, продукт (concierge/pricing), студия (about/contact/privacy),
  // услуги (web/voice), плюс уже жившие агенты и блог. E-commerce (/mono) и
  // Brand (/brand) удалены из проекта и в пары не входят.
  const EN_TWINS: Array<[string, string]> = [
    ['/', '/en/'],
    ['/concierge/', '/en/concierge/'],
    ['/concierge', '/en/concierge/'],
    ['/pricing/', '/en/pricing/'],
    ['/about/', '/en/about/'],
    ['/web/', '/en/web/'],
    ['/contact/', '/en/contact/'],
    ['/privacy/', '/en/privacy/'],
    ['/terms/', '/en/terms/'],
    ['/agents/', '/en/agents/'],
    ['/agents/work/foo/', '/en/agents/work/foo/'],
    ['/voice/', '/en/voice/'],
    ['/cases/', '/en/cases/'],
    ['/agentic/', '/en/agentic/'],
    ['/agent-os/', '/en/agent-os/'],
    ['/agent-os', '/en/agent-os/'],
    ['/enterprise/', '/en/enterprise/'],
    ['/enterprise', '/en/enterprise/'],
    // Enterprise OS — лендинг крупного сегмента: пара RU ↔ EN, как /agent-os.
    // Без этой строки переключатель уводил бы с /enterprise-os/ на заглушку.
    ['/enterprise-os/', '/en/enterprise-os/'],
    ['/enterprise-os', '/en/enterprise-os/'],
    // Заглушки «В разработке» (lib/dev-pages.ts): у каждой пары есть EN-двойник,
    // поэтому переключатель остаётся на той же странице, а не уводит на
    // /en/under-construction/.
    ['/mid-market/agentic-system/', '/en/mid-market/agentic-system/'],
    ['/mid-market/customer-ai-team/', '/en/mid-market/customer-ai-team/'],
    ['/mid-market/growth-ai-team/', '/en/mid-market/growth-ai-team/'],
    ['/enterprise/argus/', '/en/enterprise/argus/'],
    ['/enterprise/argus', '/en/enterprise/argus/'],
    // «Клиентский поток» / Client Flow (бывший Lead Gen System): живой оффер,
    // чья страница пока заглушка, но с EN-двойником — переключатель остаётся
    // на той же странице.
    ['/lead-gen/', '/en/lead-gen/'],
    ['/lead-gen', '/en/lead-gen/'],
    // AI Audience — продуктовая пара RU ↔ EN, как /agentic и /lead-gen.
    ['/ai-audience/', '/en/ai-audience/'],
    ['/ai-audience', '/en/ai-audience/'],
    // Agent Marketplace — smoke-test лендинг с EN-двойником: переключатель
    // остаётся на той же странице, а не уводит на заглушку.
    ['/marketplace/', '/en/marketplace/'],
    ['/marketplace', '/en/marketplace/'],
    // Хаб решений заменил пару /system ↔ /en/system: переключатель с /solutions/
    // ведёт на английский хаб, а не на заглушку.
    ['/solutions/', '/en/solutions/'],
    // /partners — партнёрская программа: с переходом на три high-ticket уровня
    // появилась английская копия app/en/partners, поэтому переключатель
    // остаётся на той же странице, а не уводит на заглушку.
    ['/partners/', '/en/partners/'],
    ['/partners', '/en/partners/'],
    ['/blog/', '/en/blog/'],
    ['/blog/hello-world/', '/en/blog/hello-world/'],
  ];
  for (const [ruPath, enPath] of EN_TWINS) {
    check(`с ${ruPath} на EN — ${enPath}`, switchLocalePath(ruPath, 'en') === enPath, switchLocalePath(ruPath, 'en'));
  }

  /* --------- непереведённые страницы честно уходят на заглушку EN ---------- */

  // /product, /stack, /audit, /design, /developer и /demo/*
  // английской копии не имеют: переключатель не должен вести на 404 или на
  // чужую страницу вроде /en/agents. (/voice, /terms и /partners переведены —
  // см. EN_TWINS.)
  const UNTRANSLATED = [
    '/product/',
    '/stack/',
    '/audit/',
    '/design/',
    '/developer/',
    '/demo/dentist/',
    '/unknown-page/',
  ];
  for (const ruPath of UNTRANSLATED) {
    check(
      `с ${ruPath} на EN — заглушка`,
      switchLocalePath(ruPath, 'en') === '/en/under-construction/',
      switchLocalePath(ruPath, 'en'),
    );
  }

  check(
    'с /pricing на KA — заглушка с обратной ссылкой на русскую версию',
    switchLocalePath('/pricing/', 'ka') === '/ka/under-construction/?from=%2Fpricing%2F',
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

  /* ---------------- назад в RU: префикс локали просто срезается ------------ */

  check(
    'назад в RU — просто без префикса',
    switchLocalePath('/ka/about/', 'ru') === '/about/' &&
      switchLocalePath('/en/agents/', 'ru') === '/agents/' &&
      switchLocalePath('/en/agentic/', 'ru') === '/agentic/' &&
      switchLocalePath('/en/agent-os/', 'ru') === '/agent-os/',
  );
  check(
    'назад с EN-копии продукта — на RU-страницу, не на заглушку',
    switchLocalePath('/en/concierge/', 'ru') === '/concierge/',
    switchLocalePath('/en/concierge/', 'ru'),
  );
  check(
    'назад с EN-копии услуги и блога — на RU-двойника',
    switchLocalePath('/en/web/', 'ru') === '/web/' &&
      switchLocalePath('/en/blog/hello-world/', 'ru') === '/blog/hello-world/',
  );
  check('назад с EN-главной — на RU-главную', switchLocalePath('/en/', 'ru') === '/', switchLocalePath('/en/', 'ru'));
  check('переключение на текущий язык — no-op', switchLocalePath('/pricing/', 'ru') === '/pricing/');
  check('EN-страница на EN — no-op', switchLocalePath('/en/pricing/', 'en') === '/en/pricing/');
  check(
    'якорь сохраняется при переключении',
    switchLocalePath('/agents/#work', 'en') === '/en/agents/#work',
    switchLocalePath('/agents/#work', 'en'),
  );
  check(
    'якорь сохраняется и на EN-двойнике',
    switchLocalePath('/pricing/#plans', 'en') === '/en/pricing/#plans' &&
      switchLocalePath('/en/pricing/#plans', 'ru') === '/pricing/#plans',
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
