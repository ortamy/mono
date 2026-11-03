/**
 * Справочник разделов: единственное место, где написано, как называется
 * страница в логотипе («mono. / agents») и в каком тоне у неё шапка.
 *
 * Зачем: раньше `section` и `variant` передавались вручную в 14 местах, и
 * расход разъезжался с реальностью — `/developer` называл себя «/ web» и
 * получал светлую шапку на тёмной странице, `/mono` и `/wbdesign` делили
 * один ярлык «e-commerce». Теперь шапка спрашивает справочник по pathname,
 * а не доверяет пропсам страницы.
 */

/** Тон хрома: light/dark — свой фон у страницы; auto — из .design-scope[data-theme]. */
export type ChromeTone = 'light' | 'dark' | 'auto';

export interface SectionMeta {
  /** Хвост логотипа. null — только бренд (главная и неизвестные маршруты). */
  label: string | null;
  tone: ChromeTone;
}

/**
 * Порядок не важен: выбирается самый длинный совпавший префикс по границе
 * сегмента, поэтому /agents/work/slug наследует /agents, а /ka/agents — /ka.
 */
const SECTIONS: ReadonlyArray<readonly [string, SectionMeta]> = [
  // Портфолио и лендинг агентов: тема переключается внутри .design-scope.
  ['/agents', { label: 'agents', tone: 'auto' }],
  ['/en/agents', { label: 'agents', tone: 'auto' }],
  // Английские копии страниц продукта и студии: подпись в логотипе та же, что у
  // русского двойника, иначе при переходе на EN «mono. / concierge» превращался
  // бы в «mono. / en» и раздел терялся. Тон — как у RU-страницы, потому что
  // обёртку и тему EN-копия наследует от неё.
  ['/en/concierge', { label: 'concierge', tone: 'light' }],
  ['/en/pricing', { label: 'pricing', tone: 'light' }],
  // Английская копия /voice: подпись та же, что у русского двойника.
  ['/en/voice', { label: 'voice', tone: 'light' }],
  ['/en/contact', { label: 'contact', tone: 'dark' }],
  ['/en/about', { label: 'about', tone: 'dark' }],
  ['/en/privacy', { label: 'privacy', tone: 'dark' }],
  ['/en/web', { label: 'web', tone: 'dark' }],
  // /en/mono (E-commerce) и /en/brand (Brand) удалены вместе со страницами:
  // направления сняты с навигации, а старые URL отдают 301 на /en/.
  // Заглушка непереведённой английской версии: в логотипе «mono. / en», как
  // «mono. / ka» на грузинских страницах (обе — про язык, а не про раздел).
  ['/en/under-construction', { label: 'en', tone: 'light' }],
  ['/design', { label: 'portfolio', tone: 'auto' }],
  ['/stack', { label: 'stack', tone: 'auto' }],
  // Тёмные страницы: фон задаёт globals.css (--bg: #09090b).
  ['/web', { label: 'web', tone: 'dark' }],
  ['/about', { label: 'about', tone: 'dark' }],
  ['/contact', { label: 'contact', tone: 'dark' }],
  // /brand и /mono (E-commerce) удалены из проекта 2026-10-29: их URL отдают
  // 301 на главную (lib/agents-redirects.mjs).
  ['/privacy', { label: 'privacy', tone: 'dark' }],
  // /developer — тёмная страница (#131316), поэтому и шапка тёмная.
  ['/developer', { label: 'developer', tone: 'dark' }],
  // Светлые страницы на токенах agentos.
  ['/audit', { label: 'audit', tone: 'light' }],
  ['/blog', { label: 'blog', tone: 'light' }],
  // /cases — витрина живых демо; тот же раздел в логотипе, что и «Кейсы» в меню.
  ['/cases', { label: 'cases', tone: 'light' }],
  ['/en/cases', { label: 'cases', tone: 'light' }],
  // /agent-os — флагманский Enterprise-лендинг. Страница следует теме сайта,
  // как остальные маркетинговые страницы; тёмным в обеих темах остаётся только
  // мокап консоли в hero. В логотипе не дублируем название: рядом стоит
  // отдельный продуктовый таб «Agent OS».
  ['/en/agent-os', { label: null, tone: 'light' }],
  ['/agent-os', { label: null, tone: 'light' }],
  // /enterprise — high-ticket лендинг Agentic OS. Пара RU ↔ EN: подпись
  // раздела одинаковая на /enterprise и /en/enterprise, иначе при переходе на
  // EN логотип терял бы название раздела.
  ['/en/enterprise', { label: 'enterprise', tone: 'light' }],
  ['/enterprise', { label: 'enterprise', tone: 'light' }],
  // A.R.G.U.S. — лендинг безопасности ИИ внутри /enterprise. Подпись
  // отдельная, а не унаследованная «enterprise»: страница самостоятельная, и
  // в логотипе должно быть видно, куда вы попали. Правило
  // «самый длинный совпавший префикс» выбирает эти строки вместо /enterprise.
  ['/en/enterprise/argus', { label: 'argus', tone: 'light' }],
  ['/enterprise/argus', { label: 'argus', tone: 'light' }],
  // /enterprise-os — лендинг крупного сегмента: мульти-агентные сети, HITL и
  // безопасность, выделенный SLA. Отдельная строка, а не вложенность под
  // /enterprise: это самостоятельный продукт, а не страница Custom
  // Architecture. Пара RU ↔ EN подписана одинаково, иначе на /en/enterprise-os
  // в логотипе пропадал бы раздел и страница выглядела бы «чужой».
  ['/en/enterprise-os', { label: 'enterprise-os', tone: 'light' }],
  ['/enterprise-os', { label: 'enterprise-os', tone: 'light' }],
  // Средний бизнес: подпись — «mid-market», а не название продукта. Раньше
  // здесь жили заглушки «В разработке», теперь обе страницы сегмента —
  // настоящие лендинги (Revenue Engine и Omnichannel AI), но раздел в логотипе
  // остаётся прежним: это размер бизнеса, а не имя продукта. EN-двойники
  // подписаны так же, как у остальных пар.
  ['/en/mid-market', { label: 'mid-market', tone: 'light' }],
  ['/mid-market', { label: 'mid-market', tone: 'light' }],
  // /lead-gen — «AI-поиск» (AEO): настоящий индексируемый лендинг видимости
  // клиники в ответах ChatGPT, Perplexity, Gemini и Google AI Overviews.
  // Исторический адрес бывшего Lead Gen System сохранён, поэтому подпись в
  // логотипе остаётся «lead-gen» — по ней видно, что это отдельный продукт, а
  // не страница студии. Тексты — data/lead-gen.ts, разметка —
  // components/lead-gen/landing.tsx.
  ['/en/lead-gen', { label: 'lead-gen', tone: 'light' }],
  ['/lead-gen', { label: 'lead-gen', tone: 'light' }],
  // /ai-audience — лендинг продукта AI Audience: сегменты и портреты аудитории.
  // Пара RU ↔ EN подписана одинаково, иначе на /en/ai-audience в логотипе
  // пропадал бы раздел и страница выглядела бы «чужой».
  ['/en/ai-audience', { label: 'ai-audience', tone: 'light' }],
  ['/ai-audience', { label: 'ai-audience', tone: 'light' }],
  // /marketplace — Agent Marketplace (smoke test): витрина готовых агентов с
  // листом ожидания. Пара RU ↔ EN подписана одинаково, иначе на EN-копии в
  // логотипе пропадал бы раздел. Тон светлый — как у остальных лендингов.
  ['/en/marketplace', { label: 'marketplace', tone: 'light' }],
  ['/marketplace', { label: 'marketplace', tone: 'light' }],
  // /solutions — единый хаб решений (сайт с AI-консьержем, Agent OS,
  // Enterprise). Пара RU ↔ EN: подпись в логотипе одинаковая, иначе на
  // /en/solutions раздел терялся бы и шапка показывала только бренд.
  // Прежние /system и /product из справочника убраны: это заглушки-редиректы
  // без общего хрома, подпись раздела им больше не нужна.
  ['/en/solutions', { label: 'solutions', tone: 'light' }],
  ['/solutions', { label: 'solutions', tone: 'light' }],
  // Английский блог живёт отдельно: без этой строки /en/blog/* попадал в
  // FALLBACK, и в шапке пропадала подпись раздела.
  ['/en/blog', { label: 'blog', tone: 'light' }],
  // /concierge — самостоятельный лендинг продукта AI Concierge Widget. В логотипе
  // он подписан «concierge», чтобы с продуктового сайта было видно, что вы не
  // на главной студии: бренд и продукт разделены.
  ['/concierge', { label: 'concierge', tone: 'light' }],
  ['/demo', { label: 'demo', tone: 'light' }],
  ['/pricing', { label: 'pricing', tone: 'light' }],
  ['/robots', { label: 'robots', tone: 'light' }],
  ['/docs', { label: 'docs', tone: 'light' }],
  // /education — личная учебная программа: светлая страница на токенах agentos.
  // В логотипе подписана «education», чтобы её не путали с /docs.
  ['/education', { label: 'education', tone: 'light' }],
  // /voice — лендинг голосового AI-администратора для B2B. Стоит в главном
  // меню и в подвале; в логотипе подписан «voice».
  ['/voice', { label: 'voice', tone: 'light' }],
  ['/login', { label: 'cabinet', tone: 'light' }],
  ['/register', { label: 'cabinet', tone: 'light' }],
  // Грузинские страницы живут в светлой теме, контент пока русский.
  ['/ka', { label: 'ka', tone: 'light' }],
];

/** `/agents/work/x/` → `/agents/work/x`: сравнение без хвостового слэша. */
export function normalizePath(pathname: string): string {
  const trimmed = (pathname || '/').trim();
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const withoutSlash = withLead.replace(/\/+$/, '');
  return withoutSlash || '/';
}

const FALLBACK: SectionMeta = { label: null, tone: 'light' };

export function sectionMeta(pathname: string): SectionMeta {
  const path = normalizePath(pathname);
  if (path === '/') return FALLBACK;

  let best: SectionMeta = FALLBACK;
  let bestLength = -1;
  for (const [prefix, meta] of SECTIONS) {
    const matches = path === prefix || path.startsWith(`${prefix}/`);
    if (matches && prefix.length > bestLength) {
      best = meta;
      bestLength = prefix.length;
    }
  }
  return best;
}

/** Список всех разделов — для тестов и внутренней матрицы шапок. */
export const SECTION_ROUTES: ReadonlyArray<readonly [string, SectionMeta]> = SECTIONS;
