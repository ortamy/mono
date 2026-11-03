// Промптбуки: контракт MVP (вкладка, API, сид, словари).
//
// Тест статический, как agents-ui/admin-routes-guard: в Node нет ни DOM, ни
// Supabase. Проверяем то, что легко сломать незаметно и что нельзя увидеть
// глазами в диффе:
//   • вкладка реально вшита в TABS и панель, а не только в файле панели;
//   • каждый новый роут закрыт проверкой сессии;
//   • сид Business Value Translator одинаков в SQL и в файловом fallback —
//     иначе прод и локальная среда разойдутся текстом промпта;
//   • подписи кнопок в словарях не длиннее двух слов (правило UI, §5
//     docs/ENGINEERING_RULES.md), и оба языка заполнены.
import { existsSync, readFileSync } from 'node:fs';

import { adminMessages } from '../lib/admin-i18n.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  /* ------------------------------- вкладка -------------------------------- */

  const dash = read('components/admin/admin-dashboard.tsx');
  const page = read('app/admin/(panel)/promptbooks/page.tsx');

  check('admin tab union has promptbooks', dash.includes("| 'promptbooks'"));
  check('tabs array has promptbooks with an icon', /id: 'promptbooks', icon: \w+/.test(dash));
  check('promptbooks panel is wired into the shell', dash.includes('<PromptbooksPanel'));
  check('panel id and aria wiring exist', dash.includes('admin-panel-promptbooks') && dash.includes('admin-tab-promptbooks'));
  check('re-login returns to the promptbooks tab', dash.includes("'/admin/promptbooks'"));
  check('page renders the dashboard with the tab', page.includes('initialTab="promptbooks"'));
  check('page is noindex', page.includes('index: false'));

  // Порядок: AI-блок (actions) → промптбуки → стратегия. Ссылка на порядок
  // важна: вкладка должна замыкать блок инструментов, а не разрывать его.
  const actionsAt = dash.indexOf("{ id: 'actions'");
  const promptbooksAt = dash.indexOf("{ id: 'promptbooks'");
  const roadmapAt = dash.indexOf("{ id: 'roadmap'");
  check(
    'tab order is actions → promptbooks → roadmap',
    actionsAt >= 0 && promptbooksAt > actionsAt && roadmapAt > promptbooksAt,
    `${actionsAt}/${promptbooksAt}/${roadmapAt}`,
  );

  /* -------------------------------- панель -------------------------------- */

  check(
    'panel file exists',
    existsSync(new URL('../components/admin/promptbooks-panel.tsx', import.meta.url)),
  );
  const panel = read('components/admin/promptbooks-panel.tsx');
  check('panel copies the prompt to the clipboard', panel.includes('copyToClipboard'));
  check('clipboard has an insecure-context fallback', panel.includes("execCommand('copy')"));
  check('panel runs the prompt through the admin client', panel.includes('runAdminPromptbook'));
  check('panel warns when storage is the file fallback', panel.includes('t.promptbooks.storageFile'));
  check('panel loads lazily on tab activation', panel.includes('if (!active || loaded) return;'));
  check('panel buttons do not wrap', panel.includes('whitespace-nowrap'));
  check('panel uses only agentos tokens', !/#[0-9a-fA-F]{3,8}/.test(panel) && !/dark:/.test(panel));

  // Файлы контекста (060): загрузка, удаление и привязка ролей — в той же панели.
  check('panel uploads context files', panel.includes('uploadAdminPromptbookFile'));
  check('panel deletes context files', panel.includes('deleteAdminPromptbookFile'));
  check('panel binds agents to the context', panel.includes('updateAdminPromptbookAgents'));
  check('panel has a file input', panel.includes('type="file"'));
  check('panel accepts drag and drop', panel.includes('onDrop'));
  check('panel shows the context files section', panel.includes('t.promptbooks.filesTitle'));
  check('panel warns when files live in the file fallback', panel.includes('t.promptbooks.filesStorageFile'));

  /* --------------------------------- API ---------------------------------- */

  const routes = [
    'app/api/admin/promptbooks/route.ts',
    'app/api/admin/promptbooks/[id]/route.ts',
    'app/api/admin/promptbooks/[id]/run/route.ts',
  ];
  const missing = routes.filter((route) => !existsSync(new URL(`../${route}`, import.meta.url)));
  check('three promptbooks routes exist', missing.length === 0, missing.join(', '));

  for (const route of routes) {
    const source = read(route);
    // `[id]/run` берёт логин (нужен для аудита), поэтому проверяет сессию через
    // `adminRequestLogin`; остальные — через `isAdminRequest`. Оба маркера
    // считаются валидным guard'ом (см. tests/admin-routes-guard.test.mts).
    check(
      `route requires an admin session: ${route}`,
      source.includes('isAdminRequest') || source.includes('adminRequestLogin'),
    );
    check(`route sets no-store for writes: ${route}`, source.includes('no-store'));
  }

  const runRoute = read(routes[2]);
  check('run wraps the material as untrusted data', runRoute.includes("wrapUntrusted('REQUEST'"));
  check('run caps the provider timeout budget', runRoute.includes('maxDuration'));
  check('run audits the launch without the prompt text', runRoute.includes('promptbook_run'));

  /**
   * Файлы контекста (060). Три инварианта: роуты закрыты сессией, загрузка не
   * притворяется парсером PDF/DOCX, а бинарь отсекается до записи в базу.
   */
  const fileRoutes = [
    'app/api/admin/promptbooks/[id]/files/route.ts',
    'app/api/admin/promptbooks/[id]/files/[fileId]/route.ts',
  ];
  const missingFileRoutes = fileRoutes.filter((route) => !existsSync(new URL(`../${route}`, import.meta.url)));
  check('file routes exist', missingFileRoutes.length === 0, missingFileRoutes.join(', '));
  for (const route of fileRoutes) {
    const source = read(route);
    check(`file route requires an admin session: ${route}`, source.includes('adminRequestLogin'));
    check(`file route sets no-store: ${route}`, source.includes('no-store'));
  }

  const uploadRoute = read(fileRoutes[0]);
  check('upload lists the supported text formats', uploadRoute.includes('.md, .txt, .csv, .json, .yml или .yaml'));
  check('upload rejects PDF explicitly', uploadRoute.includes('PDF и DOCX пока не читаются'));
  check('upload decodes UTF-8 and rejects binaries', uploadRoute.includes('TextDecoder') && uploadRoute.includes('buffer.includes(0)'));
  check('upload never writes file content to the audit log', !uploadRoute.includes('content:') || !uploadRoute.includes('details: { content'));
  check(
    'delete passes both the promptbook and the file id',
    read(fileRoutes[1]).includes('deletePromptbookFile(id, fileId)'),
  );
  check('run injects the promptbook context block', runRoute.includes('fileContext.block'));
  check('run audits file lengths, not file text', runRoute.includes('fileChars'));

  /* ------------------------------ типы/стор -------------------------------- */

  const types = read('lib/promptbooks/types.ts');
  check('content limit mirrors the DB check', types.includes('20_000'));
  check('run input limit exists', types.includes('4_000'));
  check('file text limit mirrors the 060 check', types.includes('PROMPTBOOK_FILE_TEXT_MAX = 300_000'));
  check('file size limit mirrors the 060 check', types.includes('PROMPTBOOK_FILE_MAX_BYTES = 4 * 1024 * 1024'));
  check('file count limit exists', types.includes('PROMPTBOOK_FILES_MAX = 12'));
  check('file schema exists', types.includes('promptbookFileSchema'));
  check('agent binding schema is strict', types.includes('promptbookAgentsSchema') && types.includes('.strict()'));
  check('file names are stripped of paths', types.includes('normalizeFileName'));
  check(
    'draft schema trims and requires a title',
    types.includes('promptbookDraftSchema') &&
      types.includes('.trim()') &&
      types.includes('Название обязательно'),
  );
  check('run schema exists', types.includes('promptbookRunSchema'));

  const store = read('lib/promptbooks/store.ts');
  check('store seeds the Business Value Translator', store.includes("title: 'Business Value Translator'"));
  check('store falls back to a file when the table is missing', store.includes('isMissingTable'));
  check('store reports the file storage mode', store.includes("storage: 'file'"));
  check(
    'store seeds the social strategy from its own module',
    store.includes('SOCIAL_STRATEGY_TITLE') && store.includes('SOCIAL_STRATEGY_CONTENT'),
  );
  check(
    'store seeds the marketing matrix from its own module',
    store.includes('MARKETING_MATRIX_TITLE') && store.includes('MARKETING_MATRIX_CONTENT'),
  );

  // Файлы контекста (060): стор обязан уметь их создавать, удалять и привязывать.
  check('store creates context files', store.includes('createPromptbookFile'));
  check('store deletes context files', store.includes('deletePromptbookFile'));
  check('store binds agents to promptbooks', store.includes('setPromptbookAgents'));
  check('store finds promptbooks for an agent', store.includes('listPromptbooksForAgent'));
  check('store keeps agent_slugs when the column is missing', store.includes('isMissingColumn'));
  check('store reports the 060 migration when the column is absent', store.includes('PromptbookMigrationError'));
  check('store writes context files to a file fallback', store.includes('promptbook-files.json'));

  // Контекст: бюджет, обёртка и отбор живут в отдельном модуле.
  const context = read('lib/promptbooks/context.ts');
  check('context module exists', existsSync(new URL('../lib/promptbooks/context.ts', import.meta.url)));
  check('context caps the prompt budget at 6000 chars', context.includes('FILE_CONTEXT_MAX_CHARS = 6_000'));
  check('context wraps files as untrusted data', context.includes("wrapUntrusted('KNOWLEDGE_FILE'"));
  check('context is wired into the agent prompt builder', read('lib/agents/executive.ts').includes('withKnowledgeFileContext'));
  check(
    'context is wired into the promptbook run route',
    read('app/api/admin/promptbooks/[id]/run/route.ts').includes('buildPromptbookFileContext'),
  );

  /* ------------------------------- миграция -------------------------------- */

  check(
    'Migration 050 exists',
    existsSync(new URL('../supabase/migrations/050_promptbooks.sql', import.meta.url)),
  );
  const sql = read('supabase/migrations/050_promptbooks.sql');
  check('migration creates the promptbooks table', sql.includes('create table if not exists public.promptbooks'));
  check('migration enforces unique lower(title)', sql.includes('lower(title)'));
  check('migration enables RLS', sql.includes('alter table public.promptbooks enable row level security'));
  check('migration revokes browser access', sql.includes('revoke all on public.promptbooks from anon, authenticated'));
  check('migration grants service_role', sql.includes('grant all on public.promptbooks to service_role'));
  check('migration seeds the Business Value Translator', sql.includes("'Business Value Translator'"));

  // Дрейф сида: текст промпта должен совпадать в TS и SQL построчно.
  const tsSeed = /const BUSINESS_VALUE_TRANSLATOR = `([\s\S]*?)`;/.exec(store);
  const sqlSeed = /\$bvt\$([\s\S]*?)\$bvt\$/.exec(sql);
  check(
    'seed text is identical in store.ts and 050_promptbooks.sql',
    Boolean(tsSeed) && Boolean(sqlSeed) && tsSeed[1].trim() === sqlSeed[1].trim(),
    tsSeed && sqlSeed ? `${tsSeed[1].trim().length} vs ${sqlSeed[1].trim().length}` : 'not found',
  );
  if (tsSeed) {
    const seedText = tsSeed[1];
    check(
      'seed keeps the four output blocks',
      ['1. Суть', '2. Боль', '3. Эффект', '4. Разговор'].every((block) => seedText.includes(block)),
    );
  }

  /* ---------------------- стратегия соцсетей (052) ------------------------ */

  const strategyFile = 'lib/promptbooks/social-strategy.ts';
  const strategyMigration = 'supabase/migrations/052_social_strategy_promptbook.sql';
  check('social strategy module exists', existsSync(new URL(`../${strategyFile}`, import.meta.url)));
  check('migration 052 exists', existsSync(new URL(`../${strategyMigration}`, import.meta.url)));

  const strategySource = read(strategyFile);
  const sql052 = read(strategyMigration);
  const strategyTs = /export const SOCIAL_STRATEGY_CONTENT = `([\s\S]*?)`;/.exec(strategySource);
  const strategySql = /\$strategy\$([\s\S]*?)\$strategy\$/.exec(sql052);
  check(
    'social strategy text is identical in social-strategy.ts and 052',
    Boolean(strategyTs) && Boolean(strategySql) && strategyTs[1].trim() === strategySql[1].trim(),
    strategyTs && strategySql
      ? `${strategyTs[1].trim().length} vs ${strategySql[1].trim().length}`
      : 'not found',
  );

  if (strategyTs) {
    const strategyText = strategyTs[1];
    check(
      'strategy fits the promptbook content limit',
      strategyText.length <= 20_000,
      String(strategyText.length),
    );
    check(
      'strategy covers all three segments',
      ['SMB', 'Mid-Market', 'Enterprise'].every((segment) => strategyText.includes(segment)),
    );
    check(
      'strategy keeps the price canon',
      strategyText.includes('$1,000 setup + $300/mo') &&
        strategyText.includes('от $5,000') &&
        strategyText.includes('от $100,000'),
    );
    check(
      'strategy sends the $200 hook to DMs only',
      strategyText.includes('только в личных сообщениях') && strategyText.includes('не цена продукта'),
    );
    check('strategy supports Georgian pitches', strategyText.includes('грузинский'));
    check(
      'strategy states the weekly output contract',
      strategyText.includes('## 13. Формат ответа'),
    );
  }

  check(
    'migration 052 stores the marketing category',
    sql052.includes("'marketing'") && sql052.includes('Social Media Strategy'),
  );
  check(
    'migration 052 self-records in applied_migrations',
    sql052.includes("'052', '052_social_strategy_promptbook'"),
  );
  check(
    'guardian ledger lists 052',
    read('supabase/migrations/042_migration_guardian.sql').includes('052_social_strategy_promptbook'),
  );

  /* ------------------ матрица маркетинга и влияния (058) ------------------ */

  const matrixFile = 'lib/promptbooks/marketing-matrix.ts';
  const matrixMigration = 'supabase/migrations/058_marketing_matrix_promptbook.sql';
  check('marketing matrix module exists', existsSync(new URL(`../${matrixFile}`, import.meta.url)));
  check('migration 058 exists', existsSync(new URL(`../${matrixMigration}`, import.meta.url)));

  const matrixSource = read(matrixFile);
  const sql058 = read(matrixMigration);
  const matrixTs = /export const MARKETING_MATRIX_CONTENT = `([\s\S]*?)`;/.exec(matrixSource);
  const matrixSql = /\$matrix\$([\s\S]*?)\$matrix\$/.exec(sql058);
  check(
    'marketing matrix text is identical in marketing-matrix.ts and 058',
    Boolean(matrixTs) && Boolean(matrixSql) && matrixTs[1].trim() === matrixSql[1].trim(),
    matrixTs && matrixSql
      ? `${matrixTs[1].trim().length} vs ${matrixSql[1].trim().length}`
      : 'not found',
  );

  if (matrixTs) {
    const matrixText = matrixTs[1];
    check(
      'marketing matrix fits the promptbook content limit',
      matrixText.length <= 20_000,
      String(matrixText.length),
    );
    check(
      'marketing matrix covers all four phases',
      ['Фаза 1', 'Фаза 2', 'Фаза 3', 'Фаза 4'].every((phase) => matrixText.includes(phase)),
    );
    check(
      'marketing matrix names every channel',
      ['X', 'Telegram', 'Facebook', 'Instagram', 'Google Maps', 'LinkedIn', 'YouTube'].every(
        (channel) => matrixText.includes(channel),
      ),
    );
    check(
      'marketing matrix names every audience',
      ['Founders', 'Clinic Owners', 'CTO', 'Ops Directors'].every((audience) =>
        matrixText.includes(audience),
      ),
    );
    check(
      'marketing matrix keeps phase 4 a hypothesis',
      matrixText.includes('Agentic Affiliate Network') && matrixText.includes('гипотеза'),
    );
    check(
      'marketing matrix is built from Markdown tables',
      matrixText.includes('| Фаза | Сегмент | Каналы |') && matrixText.includes('|---|'),
    );
  }

  check(
    'marketing matrix title matches the card',
    matrixSource.includes("export const MARKETING_MATRIX_TITLE = 'Матрица маркетинга и влияния'"),
  );
  check(
    'migration 058 stores the marketing category',
    sql058.includes("'marketing'") && sql058.includes('Матрица маркетинга и влияния'),
  );
  check(
    'migration 058 self-records in applied_migrations',
    sql058.includes("'058', '058_marketing_matrix_promptbook'"),
  );
  check(
    'guardian ledger lists 058',
    read('supabase/migrations/042_migration_guardian.sql').includes('058_marketing_matrix_promptbook'),
  );

  /* --------------------------- файлы контекста (060) ----------------------- */

  const filesMigration = 'supabase/migrations/060_promptbook_files.sql';
  check('Migration 060 exists', existsSync(new URL(`../${filesMigration}`, import.meta.url)));
  const sql060 = read(filesMigration);
  check(
    'migration 060 creates the promptbook_files table',
    sql060.includes('create table if not exists public.promptbook_files'),
  );
  check(
    'migration 060 links files to the card with cascade',
    sql060.includes('references public.promptbooks(id) on delete cascade'),
  );
  check('migration 060 caps the extracted text', sql060.includes('char_length(content) between 1 and 300000'));
  check('migration 060 caps the raw file size', sql060.includes('size_bytes between 1 and 4194304'));
  check('migration 060 makes names unique per card', sql060.includes('promptbook_files_name_key'));
  check('migration 060 adds agent bindings', sql060.includes('add column if not exists agent_slugs text[]'));
  check('migration 060 enables RLS', sql060.includes('alter table public.promptbook_files enable row level security'));
  check('migration 060 revokes browser access', sql060.includes('revoke all on public.promptbook_files from anon, authenticated'));
  check('migration 060 grants service_role', sql060.includes('grant all on public.promptbook_files to service_role'));
  check(
    'migration 060 self-records in applied_migrations',
    sql060.includes("'060', '060_promptbook_files'"),
  );
  check(
    'guardian ledger lists 060',
    read('supabase/migrations/042_migration_guardian.sql').includes('060_promptbook_files'),
  );

  /* -------------------------------- словари -------------------------------- */

  const ru = adminMessages('ru');
  const en = adminMessages('en');

  check('RU tab label', ru.shell.tabs.promptbooks.label === 'Промптбуки', ru.shell.tabs.promptbooks.label);
  check('EN tab label', en.shell.tabs.promptbooks.label === 'Promptbooks', en.shell.tabs.promptbooks.label);
  check(
    'tab copy is complete in both languages',
    Boolean(ru.shell.tabs.promptbooks.description && en.shell.tabs.promptbooks.description),
  );

  const twoWords = (label: string) => label.trim().split(/\s+/).length <= 2;
  const ruButtons = [
    ru.promptbooks.newPrompt,
    ru.promptbooks.save,
    ru.promptbooks.saving,
    ru.promptbooks.copy,
    ru.promptbooks.copied,
    ru.promptbooks.run,
    ru.promptbooks.runSubmit,
    ru.promptbooks.delete,
    ru.promptbooks.upload,
    ru.promptbooks.uploading,
  ];
  const enButtons = [
    en.promptbooks.newPrompt,
    en.promptbooks.save,
    en.promptbooks.saving,
    en.promptbooks.copy,
    en.promptbooks.copied,
    en.promptbooks.run,
    en.promptbooks.runSubmit,
    en.promptbooks.delete,
    en.promptbooks.upload,
    en.promptbooks.uploading,
  ];
  check(
    'RU button labels stay within two words',
    ruButtons.every(twoWords),
    ruButtons.filter((label) => !twoWords(label)).join(', '),
  );
  check(
    'EN button labels stay within two words',
    enButtons.every(twoWords),
    enButtons.filter((label) => !twoWords(label)).join(', '),
  );
  check(
    'copy and run labels are localized in both languages',
    ru.promptbooks.copy !== en.promptbooks.copy &&
      ru.promptbooks.run !== en.promptbooks.run &&
      ru.promptbooks.copyError.length > 0 &&
      en.promptbooks.copyError.length > 0,
  );
  check(
    'files copy is complete in both languages',
    ru.promptbooks.filesTitle.length > 0 &&
      en.promptbooks.filesTitle.length > 0 &&
      ru.promptbooks.filesStorageFile.includes('060') &&
      en.promptbooks.filesStorageFile.includes('060'),
  );
  check(
    'file upload label fits the two-word rule',
    ru.promptbooks.upload.trim().split(/\s+/).length <= 2 &&
      en.promptbooks.upload.trim().split(/\s+/).length <= 2,
    `${ru.promptbooks.upload} / ${en.promptbooks.upload}`,
  );

  /* ---------------------- готовность базы знаний --------------------------- */

  const checklistFile = 'components/admin/knowledge-checklist.tsx';
  check('knowledge checklist exists', existsSync(new URL(`../${checklistFile}`, import.meta.url)));
  const checklist = read(checklistFile);

  check(
    'checklist imports the shared knowledge health model',
    checklist.includes("from '@/lib/knowledge-health'") &&
      checklist.includes('analyzeAdminKnowledgeFromPromptbooks'),
  );
  // Скоринг и сопоставление имён — одна точка правды в lib/knowledge-health.ts.
  // Копия весов или токенов здесь означала бы два разных процента на экранах.
  check(
    'checklist does not reimplement scoring or name matching',
    !checklist.includes('REQUIRED_DOC_WEIGHTS') &&
      !checklist.includes('UNBOUND_DOC_FACTOR') &&
      !checklist.includes('REQUIRED_DOC_TOKENS') &&
      !checklist.includes('matchRequiredDoc'),
  );
  check(
    'checklist does not fetch promptbooks a second time',
    !checklist.includes('fetchAdminPromptbooks') && !checklist.includes('/api/admin/promptbooks'),
  );
  check('panel wires the checklist in', panel.includes('<KnowledgeChecklist'));
  check(
    'panel passes its own files state and both callbacks',
    panel.includes('files={files}') &&
      panel.includes('filesError={filesError}') &&
      panel.includes('onPromptbookCreated=') &&
      panel.includes('onFileUploaded='),
  );
  check(
    'checklist shows a dash instead of a zero score when files are unreadable',
    checklist.includes('health.known') && checklist.includes("'—'"),
  );
  check(
    'checklist treats 409 as an already-uploaded notice',
    checklist.includes('result.status === 409') && checklist.includes('role="status"'),
  );
  check(
    'checklist disables uploads without a target card',
    checklist.includes('!targetCard') && checklist.includes('aria-busy'),
  );
  check(
    'checklist badges follow the status tokens',
    checklist.includes('border-agentos-upLine bg-agentos-upSoft text-agentos-upText') &&
      checklist.includes('border-agentos-line bg-agentos-soft text-agentos-warn') &&
      checklist.includes('border-agentos-downLine bg-agentos-downSoft text-agentos-down'),
  );
  check('checklist renders one row per required document', checklist.includes('health.docs.map'));

  // Словарь: одна секция в интерфейсе и в обоих литералах — иначе TypeScript
  // пропустит ключ, а английский экран покажет русскую строку.
  const adminI18nSource = read('lib/admin-i18n.ts');
  check(
    'knowledge base section is declared once per dictionary',
    (adminI18nSource.match(/knowledgeBase: \{/g) ?? []).length === 3,
  );
  check(
    'knowledge base labels are filled in both languages',
    ru.knowledgeBase.title.length > 0 &&
      en.knowledgeBase.title.length > 0 &&
      ru.knowledgeBase.note.length > 0 &&
      en.knowledgeBase.note.length > 0 &&
      ru.knowledgeBase.foundAs('x').length > 0 &&
      en.knowledgeBase.foundAs('x').length > 0,
  );
  check(
    'knowledge base copy differs between locales',
    ru.knowledgeBase.title !== en.knowledgeBase.title &&
      ru.knowledgeBase.note !== en.knowledgeBase.note &&
      ru.knowledgeBase.docs.pricing.purpose !== en.knowledgeBase.docs.pricing.purpose,
  );
  check(
    'knowledge base statuses are text, not colour only',
    ru.knowledgeBase.status.ready === 'Готово' &&
      ru.knowledgeBase.status.unbound === 'Загружено' &&
      ru.knowledgeBase.status.missing === 'Нет файла',
  );
  check(
    'knowledge base upload label fits the two-word rule',
    twoWords(ru.knowledgeBase.upload) && twoWords(en.knowledgeBase.upload),
    `${ru.knowledgeBase.upload} / ${en.knowledgeBase.upload}`,
  );
  check(
    'knowledge base statuses stay within two words',
    [
      ru.knowledgeBase.status.ready,
      ru.knowledgeBase.status.unbound,
      ru.knowledgeBase.status.missing,
      en.knowledgeBase.status.ready,
      en.knowledgeBase.status.unbound,
      en.knowledgeBase.status.missing,
    ].every(twoWords),
  );
  check(
    'knowledge base documents are named in both dictionaries',
    [ru, en].every(
      (messages) =>
        messages.knowledgeBase.docs.pricing.name.length > 0 &&
        messages.knowledgeBase.docs.salesPlaybook.name.length > 0 &&
        messages.knowledgeBase.docs.architecture.name.length > 0,
    ),
  );

  /* --------------------------------- гейт ---------------------------------- */

  const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
  check('promptbooks test is part of npm test', (pkg.scripts?.test ?? '').includes('tests/promptbooks.test.mts'));
  check(
    'promptbook context test is part of npm test',
    (pkg.scripts?.test ?? '').includes('tests/promptbook-context.test.mts'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
