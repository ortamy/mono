// Визуальный аудит аутрича: сигналы страницы, промпт, валидаторы, payload и UI-строки.
//
// Тест оффлайновый: chromium, LLM и Supabase не нужны. Playwright подключается
// динамически внутри `capture.ts`, поэтому import этого модуля сеть не трогает —
// проверяются чистые функции и контракты вокруг них.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-outreach-visual-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_OUTREACH_STORE_DIR = dir;
process.env.MONO_ADMIN_ACTIONS_STORE = join(dir, 'admin-actions.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENROUTER_API_KEY;
delete process.env.DEEPSEEK_API_KEY;
delete process.env.VIBECODE_API_KEY;

const actionTypes = await import('../lib/agents/action-types.ts');
const battle = await import('../lib/outreach/battle-card.ts');
const hunterPrompt = await import('../lib/outreach/prompt.ts');
const signalsModule = await import('../lib/outreach/visual/signals.ts');
const visualPrompt = await import('../lib/outreach/visual/prompt.ts');
const storage = await import('../lib/outreach/visual/storage.ts');
const adminRun = await import('../lib/outreach/admin-run.ts');

const RU_FINDING_1 = 'На телефоне кнопка записи уезжает под сгиб: её не видно на первом экране';
const RU_FINDING_2 = 'В шапке нет телефона, позвонить можно только через форму внизу';
const RU_FINDING_3 = 'Первый экран занят баннером с акцией, а запись спрятана в меню';
const RU_FINDING_4 = 'Живого чата на сайте нет, вопрос можно задать только письмом';

try {
  // --- Сигналы страницы -----------------------------------------------------
  const merged = signalsModule.mergeSignals(
    {
      hasChatWidget: false,
      bookingCtaPresent: true,
      bookingCtaAboveFold: false,
      phoneLinkVisible: false,
      ctaLabels: ['Book Now', 'Записаться'],
      scrollHeight: 4000,
    },
    {
      hasChatWidget: null,
      bookingCtaPresent: null,
      bookingCtaAboveFold: true,
      phoneLinkVisible: null,
      ctaLabels: ['Book Now', 'Позвонить'],
      scrollHeight: null,
    },
  );

  check('chat widget: false when a checked viewport says no', merged.chatWidget === false);
  check('booking cta: true if found in any viewport', merged.bookingCta === true);
  check('booking above fold keeps desktop', merged.bookingAboveFoldDesktop === false);
  check('booking above fold keeps mobile', merged.bookingAboveFoldMobile === true);
  check(
    'cta labels merge without duplicates',
    merged.ctaLabels.join(',') === 'Book Now,Записаться,Позвонить',
    merged.ctaLabels.join(','),
  );
  check(
    'cta labels respect the 8-item cap',
    signalsModule.normalizeCtaLabels(
      ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10'].map((item) => `Кнопка ${item}`),
    ).length === 8,
  );

  const garbage = signalsModule.normalizeViewportSignals('не объект');
  check(
    'garbage signals become unknown, not false',
    garbage.hasChatWidget === null && garbage.bookingCtaAboveFold === null && garbage.ctaLabels.length === 0,
  );

  const dirty = signalsModule.normalizeViewportSignals({
    hasChatWidget: 'yes',
    bookingCtaPresent: true,
    ctaLabels: ['', '  ', 'A', 42, 'Book Now', 'Book Now'],
    scrollHeight: -5,
  });
  check('dirty booleans become null', dirty.hasChatWidget === null && dirty.bookingCtaPresent === true);
  check('dirty labels filtered and deduped', dirty.ctaLabels.join('|') === 'Book Now', dirty.ctaLabels.join('|'));
  check('negative scroll height clamps to 0', dirty.scrollHeight === 0);

  const block = signalsModule.formatSignalsBlock({
    chatWidget: null,
    bookingCta: true,
    bookingAboveFoldDesktop: false,
    bookingAboveFoldMobile: null,
    phoneVisible: true,
    ctaLabels: ['Book Now'],
  });
  check('signals block distinguishes unknown from no', block.includes('chat widget: not checked'));
  check('signals block lists button labels', block.includes('"Book Now"'), block.split('\n').join(' / '));

  // --- Ответ vision-модели --------------------------------------------------
  const strict = visualPrompt.parseVisualAudit(
    JSON.stringify({ findings: [{ evidence: 'mobile', text: RU_FINDING_1 }] }),
    'ru',
  );
  check('strict JSON is accepted', strict.ok && strict.findings.length === 1, JSON.stringify(strict.errors));
  check('strict JSON keeps the finding', strict.findings[0] === RU_FINDING_1, strict.findings[0] ?? '');

  const fenced = visualPrompt.parseVisualAudit(
    '```json\n{"findings":[{"evidence":"both","text":"' + RU_FINDING_2 + '"}]}\n```',
    'ru',
  );
  check('fenced JSON is accepted', fenced.ok && fenced.findings.length === 1);

  const plainStrings = visualPrompt.parseVisualAudit(
    JSON.stringify({ findings: [RU_FINDING_3] }),
    'ru',
  );
  check('findings as plain strings are accepted', plainStrings.ok && plainStrings.findings[0] === RU_FINDING_3);

  const english = visualPrompt.parseVisualAudit(
    JSON.stringify({ findings: ['The booking button is hidden below the fold on mobile'] }),
    'ru',
  );
  check(
    'english finding is dropped in a russian audit',
    english.ok && english.findings.length === 0 && english.dropped === 1,
    JSON.stringify(english),
  );

  const withDigits = visualPrompt.parseVisualAudit(
    JSON.stringify({ findings: ['Кнопка записи появляется только после 3 прокруток вниз'] }),
    'ru',
  );
  check('finding with digits is dropped', withDigits.findings.length === 0, JSON.stringify(withDigits));

  const withLink = visualPrompt.parseVisualAudit(
    JSON.stringify({ findings: ['Кнопка записи ведёт на отдельную страницу и это видно сразу'] }),
    'ru',
  );
  check('finding without link survives', withLink.findings.length === 1);

  const linked = visualPrompt.parseVisualAudit(
    JSON.stringify({ findings: ['Кнопка записи ведёт на https://example.ge/booking и это видно сразу'] }),
    'ru',
  );
  check('finding with a link is dropped', linked.findings.length === 0);

  const longText =
    'Первый экран почти целиком занимает большой баннер с акцией и фотографией улыбающейся модели, ' +
    'а кнопка записи находится в самом низу страницы, поэтому пациенту приходится долго прокручивать вниз';
  const clipped = visualPrompt.parseVisualAudit(JSON.stringify({ findings: [longText] }), 'ru');
  check(
    'long finding is clipped to the schema cap',
    clipped.findings.length === 1 && clipped.findings[0].length <= actionTypes.MAX_VISUAL_FINDING,
    String(clipped.findings[0]?.length ?? 0),
  );
  check('clipped finding keeps whole words', !clipped.findings[0].endsWith(' '));

  const many = visualPrompt.parseVisualAudit(
    JSON.stringify({ findings: [RU_FINDING_1, RU_FINDING_2, RU_FINDING_3, RU_FINDING_4] }),
    'ru',
  );
  check('at most three findings survive', many.findings.length === 3, String(many.findings.length));

  const duplicates = visualPrompt.parseVisualAudit(
    JSON.stringify({ findings: [RU_FINDING_1, RU_FINDING_1] }),
    'ru',
  );
  check('duplicate findings are dropped', duplicates.findings.length === 1 && duplicates.dropped === 1);

  const notJson = visualPrompt.parseVisualAudit('модель ответила прозой', 'ru');
  check('non-JSON answer is reported, not thrown', !notJson.ok && notJson.findings.length === 0);

  // Обрезанный ответ: лимит токенов кончился на втором наблюдении. Целые объекты
  // спасаются, иначе один сбой модели уносил бы весь аудит.
  const truncated =
    '{"findings": [{"evidence": "desktop", "text": "' +
    RU_FINDING_1 +
    '"}, {"evidence": "mobile", "text": "На гла';
  const salvaged = visualPrompt.parseVisualAudit(truncated, 'ru');
  check(
    'truncated answer salvages complete findings',
    salvaged.ok && salvaged.findings.length === 1,
    JSON.stringify(salvaged),
  );

  const englishAudit = visualPrompt.parseVisualAudit(
    JSON.stringify({ findings: ['The booking button sits below the fold on mobile screens'] }),
    'en',
  );
  check('english finding is kept for an english prospect', englishAudit.findings.length === 1);

  // --- Промпт аудита --------------------------------------------------------
  const auditSystem = visualPrompt.visualAuditSystemPrompt('ru');
  check('audit system prompt names the language', auditSystem.includes('in Russian'), auditSystem.slice(0, 40));
  check('audit system prompt defines the JSON shape', auditSystem.includes('"findings"'));
  check('audit system prompt caps findings', auditSystem.includes(String(actionTypes.MAX_VISUAL_FINDINGS)));

  const auditUser = visualPrompt.visualAuditUserPrompt({
    companyName: 'Albius Dental',
    city: 'Тбилиси',
    website: 'https://albius.ge',
    locale: 'ru',
    signals: {
      chatWidget: false,
      bookingCta: true,
      bookingAboveFoldDesktop: true,
      bookingAboveFoldMobile: false,
      phoneVisible: false,
      ctaLabels: ['Book Now'],
    },
    imageCount: 2,
  });
  check('user prompt labels both images', auditUser.includes('IMAGE 1 = desktop') && auditUser.includes('IMAGE 2 = mobile'));
  check('user prompt wraps page signals as untrusted', auditUser.includes('<<<PAGE_SIGNALS_START>>>'));

  const singleImage = visualPrompt.visualAuditUserPrompt({
    companyName: 'Albius Dental',
    city: 'Тбилиси',
    website: 'https://albius.ge',
    locale: 'ru',
    signals: {
      chatWidget: null,
      bookingCta: null,
      bookingAboveFoldDesktop: null,
      bookingAboveFoldMobile: null,
      phoneVisible: null,
      ctaLabels: [],
    },
    imageCount: 1,
  });
  check('single-image prompt says the mobile version is missing', singleImage.includes('mobile version is not attached'));

  // --- Промпт Hunter'а с аудитом и без него --------------------------------
  const prospect = {
    id: 'prospect-1',
    companyName: 'Albius Dental',
    city: 'Тбилиси',
    locale: 'ru' as const,
    category: 'стоматология',
    website: 'https://albius.ge',
    instagram: '',
    phone: '+995 555 00 00 00',
    email: '',
    siteTitle: 'Albius Dental',
    siteDescription: 'Стоматология в Тбилиси',
    status: 'new' as const,
    campaign: 'tbilisi',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const plain = hunterPrompt.buildHunterPrompt(prospect);
  check('prompt without audit has no visual block', !plain.user.includes('VISUAL_AUDIT'));
  check('system prompt without audit has no visual rules', !plain.system.includes('VISUAL AUDIT RULES'));

  const withVisual = hunterPrompt.buildHunterPrompt(prospect, '', {
    findings: [RU_FINDING_1, RU_FINDING_2],
    signals: {
      chatWidget: false,
      bookingCta: true,
      bookingAboveFoldDesktop: true,
      bookingAboveFoldMobile: false,
      phoneVisible: false,
      ctaLabels: ['Book Now'],
    },
  });
  check('prompt with audit adds the visual block', withVisual.user.includes('VISUAL_AUDIT (measured in a browser'));
  check('prompt with audit lists findings', withVisual.user.includes(RU_FINDING_1));
  check('prompt with audit wraps findings as untrusted', withVisual.user.includes('<<<VISUAL_AUDIT_START>>>'));
  check('prompt with audit wraps page signals as untrusted', withVisual.user.includes('<<<PAGE_SIGNALS_START>>>'));
  check('system prompt with audit has visual rules', withVisual.system.includes('VISUAL AUDIT RULES'));
  check(
    'system prompt requires the strongest finding in step 2 of every block',
    withVisual.system.includes('Step 2 of every block MUST restate'),
  );

  const emptyFindings = hunterPrompt.buildHunterPrompt(prospect, '', {
    findings: [],
    signals: {
      chatWidget: null,
      bookingCta: null,
      bookingAboveFoldDesktop: null,
      bookingAboveFoldMobile: null,
      phoneVisible: null,
      ctaLabels: [],
    },
  });
  check('audit without findings degrades to a plain prompt', !emptyFindings.user.includes('VISUAL_AUDIT ('));

  // --- Battle card и payload ------------------------------------------------
  const audit = {
    findings: [RU_FINDING_1],
    signals: {
      chatWidget: false,
      bookingCta: true,
      bookingAboveFoldDesktop: true,
      bookingAboveFoldMobile: false,
      phoneVisible: false,
      ctaLabels: ['Book Now'],
    },
    desktop: { path: 'prospects/prospect-1/step1-desktop.jpg', bytes: 111_000, width: 1440, height: 900 },
    mobile: { path: 'prospects/prospect-1/step1-mobile.jpg', bytes: 110_000, width: 780, height: 1688 },
    capturedAt: new Date().toISOString(),
    model: 'google/gpt-4o',
    error: null,
  };

  const card = battle.buildBattleCard(
    prospect,
    {
      painPoint: RU_FINDING_1,
      revenueLoss: 'примерно 3–4 пациента в неделю, около $200–$300',
      angle: 'Мы можем подключиться к сайту и принимать запись круглосуточно',
      loyaltyImpact: 'Пациент, которому не ответили, уходит к конкуренту и не возвращается',
      draftBody: 'Здравствуйте! Заметили, что на телефоне кнопку записи не видно на первом экране.',
    },
    audit,
  );
  check('battle card keeps the visual audit', Boolean(card?.visualAudit), JSON.stringify(card?.visualAudit ?? null));
  check('battle card keeps shot paths', card?.visualAudit?.desktop?.path === audit.desktop.path);

  const legacyCard = battle.buildBattleCard(prospect, {
    painPoint: RU_FINDING_1,
    revenueLoss: '',
    angle: 'Мы можем подключиться к сайту и принимать запись круглосуточно',
    loyaltyImpact: '',
    draftBody: 'Здравствуйте! Заметили, что на телефоне кнопку записи не видно на первом экране.',
  });
  check('card without audit has no visual field', legacyCard !== null && !('visualAudit' in legacyCard));

  const badPath = battle.sanitizeVisualAudit({
    ...audit,
    desktop: { path: '../../other/step1-desktop.jpg', bytes: 100, width: 10, height: 10 },
  });
  check('unsafe shot path is dropped, audit kept', badPath?.desktop === null && badPath.findings.length === 1);

  const tooMany = battle.sanitizeVisualAudit({
    ...audit,
    findings: [RU_FINDING_1, RU_FINDING_2, RU_FINDING_3, RU_FINDING_4],
  });
  check('payload audit clips findings', tooMany?.findings.length === 3, String(tooMany?.findings.length ?? 0));

  const parsedPayload = actionTypes.parseActionPayload('send_telegram', {
    kind: 'send_telegram',
    text: 'Здравствуйте! Заметили, что на телефоне кнопку записи не видно на первом экране.',
    battleCard: card,
  });
  check(
    'payload with visual audit parses',
    parsedPayload.ok &&
      parsedPayload.payload.kind === 'send_telegram' &&
      parsedPayload.payload.battleCard?.visualAudit?.desktop?.path === audit.desktop.path,
    parsedPayload.ok ? '' : parsedPayload.error,
  );

  const brokenPayload = actionTypes.parseActionPayload('send_telegram', {
    kind: 'send_telegram',
    text: 'Здравствуйте! Заметили, что на телефоне кнопку записи не видно на первом экране.',
    battleCard: {
      ...card,
      visualAudit: { ...audit, desktop: { path: '../../etc/passwd', bytes: 1, width: 1, height: 1 } },
    },
  });
  check(
    'broken audit does not drop the battle card',
    brokenPayload.ok &&
      brokenPayload.payload.kind === 'send_telegram' &&
      Boolean(brokenPayload.payload.battleCard) &&
      brokenPayload.payload.battleCard?.visualAudit === undefined,
    brokenPayload.ok ? '' : brokenPayload.error,
  );

  // --- Пути в Storage -------------------------------------------------------
  check(
    'object path is deterministic',
    storage.shotObjectPath('11111111-2222-3333-4444-555555555555', 3, 'mobile') ===
      'prospects/11111111-2222-3333-4444-555555555555/step3-mobile.jpg',
  );
  check(
    'object path strips unsafe symbols',
    storage.shotObjectPath('../etc/passwd', 1, 'desktop') === 'prospects/etcpasswd/step1-desktop.jpg',
    storage.shotObjectPath('../etc/passwd', 1, 'desktop'),
  );
  check(
    'object path clamps the step',
    storage.shotObjectPath('abc', 500, 'desktop') === 'prospects/abc/step99-desktop.jpg',
  );

  let pathRejected = false;
  try {
    storage.shotObjectPath('///', 1, 'desktop');
  } catch {
    pathRejected = true;
  }
  check('object path rejects an empty prospect id', pathRejected);

  const bucketBefore = process.env.OUTREACH_SHOTS_BUCKET;
  check('shots bucket defaults to outreach-shots', storage.shotsBucket() === 'outreach-shots');
  process.env.OUTREACH_SHOTS_BUCKET = 'custom-shots';
  check('shots bucket honours the env override', storage.shotsBucket() === 'custom-shots');
  if (bucketBefore === undefined) delete process.env.OUTREACH_SHOTS_BUCKET;
  else process.env.OUTREACH_SHOTS_BUCKET = bucketBefore;

  // --- Отчёт и опции запуска ------------------------------------------------
  const result = {
    items: [
      {
        prospectId: 'prospect-1',
        companyName: 'Albius Dental',
        status: 'created' as const,
        draftId: 'draft-1',
        visual: { captured: true, findings: 2, error: null },
      },
      { prospectId: 'prospect-2', companyName: 'City Smile', status: 'skipped' as const },
    ],
    created: 1,
    existing: 0,
    preview: 0,
    failed: 0,
    skipped: 1,
    partial: false,
    stoppedReason: null as null,
    visual: { attempted: 1, captured: 1, findings: 2, failed: 0 },
  };

  const withVisualOptions = { limit: 5, enrich: true, step: 1, visual: true, visualLimit: 2 };
  const summary = adminRun.formatOutreachSummary(result, withVisualOptions);
  check('summary reports the visual budget', summary.includes('Визуальный аудит: 1 из 2'), summary.split('\n')[6]);
  check('summary reports findings per prospect', summary.includes('аудит: 2 набл.'));

  const summaryWithoutVisual = adminRun.formatOutreachSummary(result, {
    limit: 5,
    enrich: true,
    step: 1,
    visual: false,
    visualLimit: 2,
  });
  check('summary hides the visual line when disabled', !summaryWithoutVisual.includes('Визуальный аудит'));

  // --- Опции из окружения ---------------------------------------------------
  const previousVisual = process.env.OUTREACH_VISUAL;
  const previousVisualLimit = process.env.OUTREACH_VISUAL_LIMIT;
  const previousBatchLimit = process.env.OUTREACH_BATCH_LIMIT;

  const defaults = adminRun.readOutreachRunOptions();
  check('visual is off by default', defaults.visual === false);
  check('visual budget defaults to 2', defaults.visualLimit === 2);

  process.env.OUTREACH_VISUAL = '1';
  const enabled = adminRun.readOutreachRunOptions();
  check('OUTREACH_VISUAL=1 enables the audit', enabled.visual === true);
  check('visual budget never exceeds the batch limit', enabled.visualLimit <= enabled.limit);

  process.env.OUTREACH_VISUAL_LIMIT = '9';
  process.env.OUTREACH_BATCH_LIMIT = '3';
  const clamped = adminRun.readOutreachRunOptions();
  check('visual limit clamps to the batch limit', clamped.visualLimit === 3, String(clamped.visualLimit));

  process.env.OUTREACH_VISUAL = 'off';
  check('OUTREACH_VISUAL=off disables the audit', adminRun.readOutreachRunOptions().visual === false);

  if (previousVisual === undefined) delete process.env.OUTREACH_VISUAL;
  else process.env.OUTREACH_VISUAL = previousVisual;
  if (previousVisualLimit === undefined) delete process.env.OUTREACH_VISUAL_LIMIT;
  else process.env.OUTREACH_VISUAL_LIMIT = previousVisualLimit;
  if (previousBatchLimit === undefined) delete process.env.OUTREACH_BATCH_LIMIT;
  else process.env.OUTREACH_BATCH_LIMIT = previousBatchLimit;
} catch (error) {
  console.error(error);
  fail += 1;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
