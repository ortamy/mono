// Outreach MVP: дедупликация очереди, проспекты, промпт и валидаторы.
//
// Тест оффлайновый: Supabase и LLM не нужны. Файловые сторы — настоящий код
// (lib/agents/store.ts, lib/outreach/prospects.ts), поэтому проверяется и
// запись, и чтение, а не только чистые функции.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-outreach-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_OUTREACH_STORE_DIR = dir;
process.env.MONO_ADMIN_ACTIONS_STORE = join(dir, 'admin-actions.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENROUTER_API_KEY;
delete process.env.DEEPSEEK_API_KEY;
delete process.env.VIBECODE_API_KEY;

const store = await import('../lib/agents/store.ts');
const { draftAction, rejectAction } = await import('../lib/agents/tools/action-tools.ts');
const { parseActionPayload } = await import('../lib/agents/action-types.ts');
const battle = await import('../lib/outreach/battle-card.ts');
const prospects = await import('../lib/outreach/prospects.ts');
const prompt = await import('../lib/outreach/prompt.ts');
const { formatOutreachSummary, readOutreachRunOptions } = await import('../lib/outreach/admin-run.ts');
const { AgentDeadlineError, callAgentText } = await import('../lib/agents/llm.ts');
const { prospectInputSchema } = await import('../lib/outreach/types.ts');

try {
  // --- Агент и дедупликация очереди -----------------------------------------
  const agents = await store.listAgents();
  const hunter = agents.find((row) => row.slug === 'outreach-hunter');
  check('outreach-hunter is seeded', Boolean(hunter), hunter?.slug ?? 'missing');
  if (!hunter) throw new Error('outreach-hunter is missing from the seed');

  const payload = { kind: 'send_telegram' as const, text: 'Тестовое сообщение' };
  const first = await draftAction(hunter.id, null, 'send_telegram', payload, {
    dedupeKey: 'outreach:test:p1:step1',
  });
  const second = await draftAction(hunter.id, null, 'send_telegram', payload, {
    dedupeKey: 'outreach:test:p2:step1',
  });

  check('different dedupe keys create different drafts', first.id !== second.id);
  check('dedupe key is stored on the draft', first.dedupeKey === 'outreach:test:p1:step1');

  const repeated = await draftAction(hunter.id, null, 'send_telegram', payload, {
    dedupeKey: 'outreach:test:p1:step1',
  });
  check('same pending key returns the same draft', repeated.id === first.id);

  const pending = await store.listActionDrafts({ status: 'pending' });
  check('two pending drafts coexist for one agent and null account', pending.length === 2, String(pending.length));

  await store.updateActionDraft(first.id, { status: 'rejected' });
  const redrafted = await draftAction(hunter.id, null, 'send_telegram', payload, {
    dedupeKey: 'outreach:test:p1:step1',
  });
  check('rejected draft can be redrafted under the same key', redrafted.id !== first.id);

  await store.updateActionDraft(second.id, { status: 'approved' });
  const afterApproval = await draftAction(hunter.id, null, 'send_telegram', payload, {
    dedupeKey: 'outreach:test:p2:step1',
  });
  check('approved draft is never recreated', afterApproval.id === second.id);

  // --- Проспекты: импорт, дедупликация, статусы ------------------------------
  const imported = await prospects.createProspects([
    {
      companyName: 'Smile Studio',
      website: 'https://www.smilestudio.ge/',
      phone: '+995 555 111 222',
      city: 'Tbilisi',
    },
    {
      companyName: 'Smile Studio Duplicate',
      website: 'smilestudio.ge',
      city: 'Tbilisi',
    },
    {
      companyName: 'Braces Tbilisi',
      phone: '+995 555 333 444',
      city: 'Tbilisi',
    },
  ]);

  check('import inserts unique prospects only', imported.inserted === 2, JSON.stringify(imported));
  check('import reports the skipped duplicate', imported.skipped === 1, JSON.stringify(imported));

  const list = await prospects.listProspects({ status: 'new', limit: 10 });
  check('prospects are readable', list.length === 2, String(list.length));

  const smile = list.find((row) => row.companyName === 'Smile Studio');
  check('website dedupe key uses the host', Boolean(smile && smile.dedupeKey === 'web:smilestudio.ge'));
  check('website is normalized with a scheme', Boolean(smile && smile.website === 'https://smilestudio.ge'));

  const braces = list.find((row) => row.companyName === 'Braces Tbilisi');
  check('phone dedupe key normalizes digits', Boolean(braces && braces.dedupeKey === 'tel:995555333444'));

  const updated = smile ? await prospects.updateProspectStatus(smile.id, 'drafted') : null;
  check('prospect status is updated', updated?.status === 'drafted');
  const afterUpdate = await prospects.listProspects({ status: 'new', limit: 10 });
  check('updated prospect leaves the new queue', afterUpdate.length === 1);

  // --- Отклонение черновика возвращает проспекта в очередь -------------------
  if (!smile) throw new Error('Smile Studio is missing after import');
  const retryDraft = await draftAction(
    hunter.id,
    null,
    'send_telegram',
    { kind: 'send_telegram', text: 'Тестовый черновик для повторной попытки' },
    { dedupeKey: 'outreach:test:smile:step1', prospectId: smile.id },
  );
  const rejected = await rejectAction(retryDraft.id, 'test');
  const reopened = await prospects.getProspect(smile.id);
  check(
    'a rejected outreach draft returns the prospect to new',
    rejected.ok && reopened?.status === 'new',
    reopened?.status ?? 'missing',
  );

  // --- Настройки и summary админского запуска -------------------------------
  delete process.env.OUTREACH_BATCH_LIMIT;
  delete process.env.OUTREACH_ENRICH;
  const defaults = readOutreachRunOptions();
  check(
    'defaults: limit 5, enrich on, step 1',
    defaults.limit === 5 && defaults.enrich === true && defaults.step === 1,
    JSON.stringify(defaults),
  );

  process.env.OUTREACH_BATCH_LIMIT = '99';
  process.env.OUTREACH_ENRICH = '0';
  const fromEnv = readOutreachRunOptions();
  check(
    'env overrides clamp limit to 10 and disable enrich',
    fromEnv.limit === 10 && fromEnv.enrich === false && fromEnv.step === 1,
    JSON.stringify(fromEnv),
  );

  process.env.OUTREACH_BATCH_LIMIT = 'not-a-number';
  delete process.env.OUTREACH_ENRICH;
  const badEnv = readOutreachRunOptions();
  check(
    'invalid env falls back to the defaults',
    badEnv.limit === 5 && badEnv.enrich === true,
    JSON.stringify(badEnv),
  );
  delete process.env.OUTREACH_BATCH_LIMIT;

  let deadlineError = false;
  try {
    await callAgentText({
      system: 'test',
      user: 'test',
      deadlineAt: Date.now() - 1,
    });
  } catch (error) {
    deadlineError = error instanceof AgentDeadlineError;
  }
  check('an expired deadline fails before any provider call', deadlineError);

  const summary = formatOutreachSummary(
    {
      items: [
        {
          prospectId: 'p1',
          companyName: 'Smile | Studio',
          status: 'created',
          draftId: 'draft-1',
          relayText: 'SECRET_BODY_SHOULD_NOT_APPEAR',
        },
        { prospectId: 'p2', companyName: 'Braces', status: 'existing', draftId: 'draft-2' },
      ],
      created: 1,
      existing: 0,
      preview: 0,
      failed: 0,
      skipped: 1,
      partial: true,
      stoppedReason: 'deadline',
    },
    { limit: 5, enrich: true, step: 1 },
  );
  check('summary reports created count', summary.includes('Создано: 1'));
  check('summary reports the deadline stop', summary.includes('Остановлено по дедлайну'));
  check('summary names the company without breaking the list', summary.includes('Smile  Studio'));
  check('summary never includes the draft body', !summary.includes('SECRET_BODY_SHOULD_NOT_APPEAR'));

  // --- Промпт и заголовок ---------------------------------------------------
  if (!smile) throw new Error('Smile Studio is missing after import');

  const withPhone = { ...smile, phone: '+995 555 111 222', instagram: '@smilestudio' };
  const phoneRelay = prompt.composeRelayText(withPhone, 'Body text.');
  check('relay header names the company', phoneRelay.includes('«Smile Studio»'));
  check('phone is the first contact', phoneRelay.includes('phone +995 555 111 222'));
  check('body follows the header', phoneRelay.includes('\n\nBody text.'));

  const instagramOnly = { ...withPhone, phone: '', instagram: '@smilestudio' };
  check('instagram is the second contact', prompt.composeRelayText(instagramOnly, 'Body.').includes('Instagram @smilestudio'));

  check('website-only prospect has no manual contact', !prompt.hasOutreachContact({ ...smile, phone: '', instagram: '', email: '' }));

  check(
    'dedupe key is stable',
    prompt.outreachDedupeKey(withPhone) === `outreach:${withPhone.campaign}:${withPhone.id}:step1`,
  );

  // --- Battle Card: сборка и хранение ---------------------------------------
  const card = battle.buildBattleCard(withPhone, {
    painPoint: 'Нет онлайн-записи на сайте',
    angle: 'Сайт с AI-консьержем, заявки приходят в Telegram',
    draftBody: 'Тело сообщения.',
  });
  check(
    'battle card names the clinic and the city',
    card?.clinicName === 'Smile Studio' && card?.city === 'Tbilisi',
  );
  check('phone-first prospect recommends the phone channel', card?.recommendedChannel === 'phone');
  check(
    'instagram handle becomes a profile link',
    Boolean(
      card?.targetSocials.some(
        (link) => link.kind === 'instagram' && link.href === 'https://instagram.com/smilestudio',
      ),
    ),
  );
  check(
    'the website chip keeps the scheme',
    Boolean(
      card?.targetSocials.some(
        (link) => link.kind === 'website' && link.href === 'https://smilestudio.ge/',
      ),
    ),
  );
  check(
    'the phone chip is a tel link',
    Boolean(
      card?.targetSocials.some(
        (link) => link.kind === 'phone' && link.href === 'tel:+995555111222',
      ),
    ),
  );
  check(
    'the card is not built without a pain point',
    battle.buildBattleCard(withPhone, { painPoint: '', angle: 'Угол', draftBody: 'Тело.' }) === null,
  );

  const instagramCard = battle.buildBattleCard(instagramOnly, {
    painPoint: 'No online booking',
    angle: 'AI concierge answers 24/7 and sends requests to Telegram',
    draftBody: 'Body.',
  });
  check(
    'an instagram-only prospect recommends instagram',
    instagramCard?.recommendedChannel === 'instagram',
  );

  if (!card) throw new Error('battle card was not built');
  const relayWithCard = prompt.composeRelayText(withPhone, card.draftBody);
  const withCard = await draftAction(
    hunter.id,
    null,
    'send_telegram',
    { kind: 'send_telegram', text: relayWithCard, battleCard: card },
    { dedupeKey: 'outreach:test:card:step1', prospectId: smile.id },
  );
  check(
    'the battle card is persisted in the payload',
    withCard.payload.kind === 'send_telegram' &&
      withCard.payload.battleCard?.painPoint === card.painPoint,
  );
  check(
    'the payload keeps the relay text unchanged',
    withCard.payload.text === relayWithCard && relayWithCard.startsWith('Ready to send to'),
  );

  // Доставку нельзя ломать из-за карточки: битое поле отбрасывается схемой.
  const malformedCard = parseActionPayload('send_telegram', {
    kind: 'send_telegram',
    text: 'Valid text',
    battleCard: { painPoint: 5 },
  });
  check(
    'a malformed battle card is dropped without blocking the message',
    malformedCard.ok &&
      malformedCard.payload.kind === 'send_telegram' &&
      malformedCard.payload.battleCard === undefined,
  );

  const legacyPayload = parseActionPayload('send_telegram', {
    kind: 'send_telegram',
    text: 'Legacy draft without a card',
  });
  check('a legacy payload without a card still parses', legacyPayload.ok);

  // --- Валидаторы -----------------------------------------------------------
  const english =
    'Smile Studio lists implants and orthodontics but has no online booking, so patients who find you after hours leave. We build clinics a fast site with an AI concierge that answers 24/7 and sends every request to your Telegram. Interested in seeing a 2-min demo?';
  const englishCheck = prompt.validateHunterDraft(english, 'en');
  check('a good 3-sentence draft passes', englishCheck.ok, englishCheck.errors.join('; '));

  const hunterSystem = prompt.hunterSystemPrompt('en');
  check(
    'hunter prompt carries the Altegio capability hook',
    hunterSystem.includes('Altegio') && hunterSystem.includes('we can hook into Altegio'),
  );
  check(
    'hunter prompt asks for the JSON battle-card envelope',
    hunterSystem.includes('"message"') &&
      hunterSystem.includes('"pain_point"') &&
      hunterSystem.includes('"angle"'),
  );
  check(
    'hunter prompt keeps the notes internal',
    hunterSystem.includes('internal notes for the operator'),
  );

  const hunterUser = prompt.buildHunterPrompt(withPhone, '').user;
  check('user prompt asks for the JSON object', hunterUser.includes('Return only the JSON object'));
  const correctionUser = prompt.buildHunterPrompt(withPhone, 'answer is not a JSON object').user;
  check(
    'the retry carries the rejection reason',
    correctionUser.includes('answer is not a JSON object') &&
      correctionUser.includes('corrected JSON object'),
  );

  const fencedJson = prompt.parseHunterOutput(
    '```json\n{"message":"Hello there?","pain_point":"No online booking","angle":"Site and AI concierge"}\n```',
  );
  check('a fenced JSON answer is parsed', fencedJson.ok);
  if (fencedJson.ok) {
    check(
      'JSON keys are mapped to camelCase',
      fencedJson.value.painPoint === 'No online booking' &&
        fencedJson.value.angle === 'Site and AI concierge',
    );
  }
  check('plain text is not a JSON envelope', !prompt.parseHunterOutput('Three sentences without JSON.').ok);
  check(
    'an envelope without angle is rejected',
    !prompt.parseHunterOutput('{"message":"Hi?","pain_point":"No booking"}').ok,
  );

  const goodNotes = prompt.validateBattleNotes(
    'Нет онлайн-записи на сайте',
    'Сайт с AI-консьержем: заявки приходят в Telegram',
    'ru',
  );
  check('good Russian notes pass', goodNotes.ok, goodNotes.errors.join('; '));

  const notes24 = prompt.validateBattleNotes(
    'No online booking on the site',
    'AI concierge answers 24/7 and sends requests to Telegram',
    'en',
  );
  check('24/7 is allowed in the angle', notes24.ok, notes24.errors.join('; '));

  check(
    'a price in the notes is rejected',
    !prompt.validateBattleNotes('No online booking', 'Only $49 per month', 'en').ok,
  );
  check(
    'a link in the notes is rejected',
    !prompt.validateBattleNotes('No booking', 'See https://example.ge for the demo', 'en').ok,
  );
  check(
    'notes in the wrong language are rejected',
    !prompt.validateBattleNotes('No online booking', 'AI concierge answers 24/7', 'ka').ok,
  );
  check(
    'an overlong pain is rejected',
    !prompt.validateBattleNotes('no booking '.repeat(20), 'AI concierge answers 24/7', 'en').ok,
  );

  const altegioDraft = english.replace(
    'We build clinics a fast site with an AI concierge that answers 24/7 and sends every request to your Telegram.',
    'We build clinics a fast site with an AI concierge that answers 24/7, sends every request to your Telegram, and can hook into Altegio so bookings land in your system.',
  );
  const altegioCheck = prompt.validateHunterDraft(altegioDraft, 'en');
  check(
    'an Altegio capability mention still passes the validator',
    altegioCheck.ok,
    altegioCheck.errors.join('; '),
  );

  const priced = english.replace('Interested in seeing a 2-min demo?', 'Interested for $49?');
  check('a price is rejected', !prompt.validateHunterDraft(priced, 'en').ok);

  const linked = english.replace('Interested in seeing a 2-min demo?', 'Interested in https://getmono.site ?');
  check('a link is rejected', !prompt.validateHunterDraft(linked, 'en').ok);

  const noQuestion = english.replace('Interested in seeing a 2-min demo?', 'Interested in a demo.');
  check('a draft without a question is rejected', !prompt.validateHunterDraft(noQuestion, 'en').ok);

  const russian =
    'Клиника на сайте рассказывает об имплантации, но записаться онлайн нельзя, поэтому пациенты уходят. Мы делаем клиникам быстрый сайт с AI-консьержем, который отвечает круглосуточно и присылает заявки в Telegram. Интересно посмотреть двухминутное демо?';
  const russianCheck = prompt.validateHunterDraft(russian, 'ru');
  check('a good Russian draft passes', russianCheck.ok, russianCheck.errors.join('; '));
  check('a Russian draft fails the Georgian locale check', !prompt.validateHunterDraft(russian, 'ka').ok);

  // Регрессия: именно эти две формы модель выдала в первых боевых черновиках.
  const typoKoncirzh = prompt.validateHunterDraft(russian.replace('AI-консьержем', 'AI-концирж'), 'ru');
  check(
    '«AI-концирж» is normalized to AI-консьерж',
    typoKoncirzh.text.includes('AI-консьерж') && !typoKoncirzh.text.includes('концирж'),
  );

  const typoKoncige = prompt.validateHunterDraft(russian.replace('AI-консьержем', 'AI-конциerge'), 'ru');
  check(
    '«AI-конциerge» is normalized to AI-консьерж',
    typoKoncige.text.includes('AI-консьерж') && !typoKoncige.text.includes('конциerge'),
  );

  check(
    'English keeps the correct “AI concierge”',
    englishCheck.text.includes('AI concierge') && !englishCheck.text.includes('консьерж'),
  );

  const tooLong = `${english} ${'ещё'.repeat(400)}`;
  check('an overlong draft is rejected', !prompt.validateHunterDraft(tooLong, 'en').ok);

  // --- Вход импорта ---------------------------------------------------------
  const parsed = prospectInputSchema.safeParse({
    companyName: 'Clinic\nWith Break',
    city: 'Tbilisi',
    website: 'clinic.ge',
  });
  check('input schema accepts a minimal row', parsed.success);
  if (parsed.success) {
    const normalized = prospects.normalizeProspectInput(parsed.data);
    check('company name is collapsed to one line', normalized.companyName === 'Clinic With Break');
    check('website gets a scheme', normalized.website === 'https://clinic.ge');
  }
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
