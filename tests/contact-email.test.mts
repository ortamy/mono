// Контакты студии (smoke test): адреса почты на своём домене и отсутствие
// легаси-заглушки. Тест статический — читает файлы, сеть и Supabase не нужны.
//
// Сторожит решение 2026-11-10:
//  - общий адрес — hello@getmono.site, партнёрский — partner@getmono.site;
//  - подвал, бургер-меню и JSON-LD берут общий адрес из одной константы, а не
//    из литералов в разметке;
//  - партнёрский контур отвечает партнёрским адресом, а не общим инбоксом;
//  - адрес-заглушка на чужом домене не возвращается ни в JSX, ни в JSON
//    юридических страниц, ни в llms.txt.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { EMAIL, PARTNER_EMAIL } from '../lib/header-nav.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

/**
 * Файлы рантайма, где ещё встречается легаси-домен почты.
 *
 * Адрес живёт не только в JSX: он лежит текстом в JSON юридических страниц, в
 * `llms.txt` и в константе `EMAIL`. Одна замена в подвале оставляла бы его в
 * остальных местах — ровно так заглушка и дожила до 2026-11-10. Поэтому гейт
 * обходит каталоги целиком, а не проверяет знакомые файлы.
 *
 * `tests/` и `docs/` намеренно не сканируются: в первом лежит сам этот гейт, во
 * втором — исторические заметки, где старый адрес упомянут по делу.
 */
function legacyEmailFiles(roots: string[]): string[] {
  const hits: string[] = [];
  const walk = (rel: string): void => {
    const dir = new URL(`../${rel}`, import.meta.url);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        walk(child);
      } else if (/\.(?:ts|tsx|json|txt|md|mdx)$/.test(entry.name)) {
        if (readFileSync(new URL(`../${child}`, import.meta.url), 'utf8').includes('proton.me')) {
          hits.push(child);
        }
      }
    }
  };
  for (const root of roots) if (exists(root)) walk(root);
  return hits;
}

/* --------------------------- адреса в константе --------------------------- */

check('general address lives on the studio domain', EMAIL === 'hello@getmono.site', EMAIL);
check('partner address lives on the studio domain', PARTNER_EMAIL === 'partner@getmono.site', PARTNER_EMAIL);

/* ------------------ подвал, меню и структурированные данные --------------- */

// Три получателя одной константы: если кто-то снова впишет адрес литералом,
// эти проверки покажут, что контур разъехался.
check('footer renders the shared constant', read('components/site-footer.tsx').includes('mailto:${EMAIL}'));
check('burger menu renders the shared constant', read('components/site-menu.tsx').includes('mailto:${EMAIL}'));
check(
  'JSON-LD publishes the general address',
  read('components/seo/json-ld.tsx').includes('email: EMAIL'),
);

/* ---------------------------- партнёрский контур --------------------------- */

check(
  'partner FAQ answers by partner mail',
  read('components/partners/partner-copy.ts').includes('contactEmail: PARTNER_EMAIL') &&
    read('components/partners/partner-landing.tsx').includes('mailto:${copy.faq.contactEmail}'),
);
check(
  'partner dashboard answers by partner mail',
  read('components/partners/partner-dashboard.tsx').includes('mailto:${PARTNER_EMAIL}'),
);

/* -------------------------------- точки входа ----------------------------- */

check(
  'contact pages offer a mail channel',
  read('app/contact/page.tsx').includes('mailto:${EMAIL}') &&
    read('app/en/contact/page.tsx').includes('mailto:${EMAIL}'),
);
check(
  'design footer opens mailto in the same tab',
  // `external: true` вешает target="_blank" на mailto и открывает пустую вкладку.
  read('components/design/design-footer.tsx').includes('href: `mailto:${EMAIL}`, external: false'),
);

/* --------------------------- легаси-домен вычищен ------------------------- */

const legacyHits = legacyEmailFiles(['app', 'components', 'data', 'content', 'public', 'lib']);
check(
  'no legacy mailbox is left in shipped sources',
  legacyHits.length === 0,
  legacyHits.join(', '),
);

/* --------------------------------- llms.txt ------------------------------- */

const llms = read('public/llms.txt');
check(
  'llms.txt publishes both addresses in mailto form',
  llms.includes('mailto:hello@getmono.site') && llms.includes('mailto:partner@getmono.site'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
