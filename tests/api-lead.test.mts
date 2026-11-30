// Интеграционная проверка app/api/lead/route.ts: импортирует настоящий роут и
// подменяет глобальный fetch, поэтому Telegram/Supabase не трогаются. Секреты
// в окружении — фиктивные; проверяется логика роута, а не сеть.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';

process.env.TELEGRAM_BOT_TOKEN = 'test123:FAKE';
process.env.TELEGRAM_CHAT_ID = '-100999';
process.env.SUPABASE_URL = 'https://fake.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'fake-key';

const captured = { telegram: [], supabase: [] };
/** Переключатели сбоев: нужны, чтобы проверить контракт ok/persisted/delivered. */
const outage = { supabase: false, telegram: false, catalog: false };

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url.includes('api.telegram.org')) {
    if (outage.telegram) return new Response('{}', { status: 500 });
    const body = JSON.parse(init.body);
    captured.telegram.push(body);
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
  }
  if (url.includes('/rpc/consume_rate_limit')) {
    // Лимитер тоже ходит в Supabase, но это не строка заявки: его ответ не
    // должен попадать в captured.supabase и сдвигать ожидаемые insert-ы.
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (url.includes('/rest/v1/marketplace_products')) {
    // Резолв slug → product_id (090). Отдельная ветка, чтобы не попадать в
    // captured.supabase и не сдвигать проверки insert-ов.
    if (outage.catalog) {
      return new Response(JSON.stringify({ message: 'catalog down' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const slug = new URL(url).searchParams.get('slug')?.replace(/^eq\./, '') ?? '';
    const known: Record<string, string> = {
      'ax-designer': 'prod-ax',
      'sales-outreach': 'prod-sales',
    };
    const id = known[slug];
    return new Response(JSON.stringify(id ? [{ id, slug }] : []), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (url.includes('supabase')) {
    captured.supabase.push({ url, body: init.body });
    if (outage.supabase) {
      return new Response(JSON.stringify({ message: 'insert failed' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return realFetch(input, init);
};

const { POST } = await import('../app/api/lead/route.ts');

function req(body: unknown, headers: Record<string, string> = {}) {
  return new Request('http://localhost/api/lead/', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) as any;
}

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const VALID = {
  name: 'Иван', phone: '+79991234567', turnover: '1-3M',
  marketplaces: ['WB', 'Ozon'], product: 'Косметика',
};

// 1. Успешный путь
let res = await POST(req(VALID));
let json = await res.json();
check('valid lead -> 200 ok', res.status === 200 && json.ok === true, `status=${res.status}`);
check('telegram sent', captured.telegram.length === 1);
check('supabase sent', captured.supabase.length === 1);

const tg = captured.telegram[0];
const sb = JSON.parse(captured.supabase[0].body);
check('telegram chat_id', tg.chat_id === '-100999', String(tg.chat_id));
check('telegram has name/phone', tg.text.includes('Иван') && tg.text.includes('+79991234567'));
check('telegram marketplaces', tg.text.includes('WB, Ozon'));
check('telegram economics 1-3M = $26,700', tg.text.includes('$26,700'));
check('supabase savings int', sb.calculated_savings === 26700, String(sb.calculated_savings));
check('supabase row shape', sb.name === 'Иван' && sb.turnover === '1-3M' && Array.isArray(sb.marketplaces) && sb.source === 'landing');

// 2. Все диапазоны оборота из формы дают верную экономию
const EXPECT: Record<string, number> = {
  '100-500k': 3300, '500k-1M': 10000, '1-3M': 26700,
  '3-10M': 86700, '10M+': 200000,
};
for (const [turnover, savings] of Object.entries(EXPECT)) {
  const before = captured.supabase.length;
  await POST(req({ ...VALID, turnover }, { 'x-forwarded-for': '10.0.0.9' }));
  const row = JSON.parse(captured.supabase[before].body);
  check(`savings ${turnover}`, row.calculated_savings === savings, `${row.calculated_savings}`);
}

// 3. Экранирование HTML в parse_mode: 'HTML'
await POST(req({ ...VALID, name: '<b>hack</b>', product: '<i>x</i>' }, { 'x-forwarded-for': '10.0.0.8' }));
const escaped = captured.telegram[captured.telegram.length - 1].text;
check('html escaped in telegram', escaped.includes('&lt;b&gt;hack&lt;/b&gt;') && !escaped.includes('<b>hack'), '');

// 4. Валидация
const cases: Array<[string, unknown, number]> = [
  ['short name -> 400', { ...VALID, name: 'A' }, 400],
  ['missing name -> 400', { phone: '+79991234567', turnover: '1-3M' }, 400],
  ['short phone -> 400', { ...VALID, phone: '123' }, 400],
  ['empty turnover -> 400', { ...VALID, turnover: '' }, 400],
  ['bad email -> 400', { ...VALID, email: 'не-почта' }, 400],
  ['malformed json -> 400', '{oops', 400],
];
for (const [name, body, want] of cases) {
  const r = await POST(req(body, { 'x-forwarded-for': `10.1.0.${Math.floor(Math.random() * 250) + 1}` }));
  check(name, r.status === want, `got ${r.status}`);
}

// 5. Опциональные поля: пустой email допустим
const r2 = await POST(req({ name: 'Анна', phone: '+79990001122', turnover: '500k-1M', email: '' }, { 'x-forwarded-for': '10.2.0.1' }));
check('empty email accepted', r2.status === 200);

// 6. Заявка со страницы /audit: source: 'audit' — без расчёта экономии маркетплейса
const r3 = await POST(req(
  { name: 'Олег', phone: '+79995554433', turnover: '3-10M', product: 'https://example.com', source: 'audit' },
  { 'x-forwarded-for': '10.5.0.1' },
));
check('audit lead -> 200', r3.status === 200, `status=${r3.status}`);
const auditText = captured.telegram[captured.telegram.length - 1].text;
check('audit lead marked in telegram', auditText.includes('UX-аудит'));
check('audit lead keeps project link', auditText.includes('https://example.com'));
check('audit lead has no marketplace savings', !auditText.includes('экономия') && !auditText.includes('Маркетплейсы'));
const auditRow = JSON.parse(captured.supabase[captured.supabase.length - 1].body);
check('audit row: source=audit', auditRow.source === 'audit', String(auditRow.source));
check('audit row: no marketplace savings', auditRow.calculated_savings === null, String(auditRow.calculated_savings));
const badSource = await POST(req({ ...VALID, source: 'spam' }, { 'x-forwarded-for': '10.5.0.2' }));
check('unknown source -> 400', badSource.status === 400, `got ${badSource.status}`);

// 7. Rate limit: 5 запросов с одного IP проходят, 6-й отклоняется
let rateStatus = 0;
for (let i = 0; i < 6; i++) {
  const r = await POST(req({ ...VALID, name: 'Лид' + i }, { 'x-forwarded-for': '10.3.0.1' }));
  rateStatus = r.status;
}
check('6th lead from same IP -> 429', rateStatus === 429, `got ${rateStatus}`);

// 8. Заявка со страницы /agents: source: 'agents' — свой заголовок, без экономики маркетплейса
const r4 = await POST(req(
  { name: 'Мария', phone: '+79991112233', turnover: '1-3M', product: 'Агент поддержки', source: 'agents' },
  { 'x-forwarded-for': '10.6.0.1' },
));
check('agents lead -> 200', r4.status === 200, `status=${r4.status}`);
const agentsText = captured.telegram[captured.telegram.length - 1].text;
// Маршрут переехал: заголовок заявки называет новый адрес /ai-agents.
check('agents lead marked in telegram', agentsText.includes('/ai-agents'));
check('agents lead keeps task', agentsText.includes('Агент поддержки'));
check('agents lead has no marketplace savings', !agentsText.includes('Потенциальная экономия') && !agentsText.includes('Маркетплейсы'));
const agentsRow = JSON.parse(captured.supabase[captured.supabase.length - 1].body);
check('agents row: source=agents', agentsRow.source === 'agents', String(agentsRow.source));
check('agents row: no marketplace savings', agentsRow.calculated_savings === null, String(agentsRow.calculated_savings));

// 9. Заявка со страницы /web: source: 'web' — телефон не обязателен
// (контакт приходит в Telegram), экономия маркетплейса не считается.
const r5 = await POST(req(
  { name: 'Пётр', phone: '', telegram: '@petr', turnover: '200-500k', product: '5M', source: 'web' },
  { 'x-forwarded-for': '10.7.0.1' },
));
check('web lead without phone -> 200', r5.status === 200, `status=${r5.status}`);
const webText = captured.telegram[captured.telegram.length - 1].text;
check('web lead marked in telegram', webText.includes('/web'));
check('web lead keeps telegram contact', webText.includes('@petr'));
check('web lead has no marketplace savings', !webText.includes('Потенциальная экономия') && !webText.includes('Маркетплейсы'));
const webRow = JSON.parse(captured.supabase[captured.supabase.length - 1].body);
check('web row: source=web', webRow.source === 'web', String(webRow.source));
check('web row: no marketplace savings', webRow.calculated_savings === null, String(webRow.calculated_savings));

// 9b. Заявка с /agentic: source='agentic' — только имя, email/Telegram и
// описание утечки; телефон и оборот не требуются, экономия не считается.
const agenticBefore = captured.supabase.length;
const agenticRes = await POST(req(
  {
    name: 'John',
    phone: '',
    email: 'john@example.com',
    telegram: '',
    turnover: '',
    product: 'Missed calls after 18:00',
    source: 'agentic',
    consent: 'true',
  },
  { 'x-forwarded-for': '10.7.0.2' },
));
check('agentic lead without phone/turnover -> 200', agenticRes.status === 200, `status=${agenticRes.status}`);
const agenticText = captured.telegram[captured.telegram.length - 1].text;
// Кампанийный лендинг стал частью раздела AI-агентов: /ai-agents/clinics-hotels.
check('agentic lead marked in telegram', agenticText.includes('/ai-agents/clinics-hotels'));
check('agentic lead keeps email', agenticText.includes('john@example.com'));
check('agentic lead keeps the leak', agenticText.includes('Missed calls after 18:00'));
check(
  'agentic lead has no turnover/marketplace lines',
  !agenticText.includes('Оборот:') && !agenticText.includes('Потенциальная экономия') && !agenticText.includes('Маркетплейсы'),
);
const agenticRow = JSON.parse(captured.supabase[agenticBefore].body);
check('agentic row: source=agentic', agenticRow.source === 'agentic', String(agenticRow.source));
check('agentic row: empty phone accepted', agenticRow.phone === '', JSON.stringify(agenticRow.phone));
check('agentic row: no marketplace savings', agenticRow.calculated_savings === null, String(agenticRow.calculated_savings));

const noContact = await POST(req(
  { name: 'John', email: '', telegram: '', product: '', source: 'agentic' },
  { 'x-forwarded-for': '10.7.0.3' },
));
check('agentic without contact -> 400', noContact.status === 400, `got ${noContact.status}`);

// 10. Заявка со страницы /voice: source: 'voice' — свой заголовок, без оборота
// и экономии маркетплейса; клиника и тариф приходят в product.
const r6 = await POST(req(
  {
    name: 'Нино',
    phone: '+995555123456',
    turnover: 'voice',
    product: 'Тариф: Голосовой пилот — 150 GEL/мес · Клиника: Dental House',
    source: 'voice',
  },
  { 'x-forwarded-for': '10.10.0.1' },
));
check('voice lead -> 200', r6.status === 200, `status=${r6.status}`);
const voiceText = captured.telegram[captured.telegram.length - 1].text;
check('voice lead marked in telegram', voiceText.includes('/voice') && voiceText.includes('AI-администратора'));
check('voice lead keeps clinic and plan', voiceText.includes('Dental House') && voiceText.includes('Голосовой пилот'));
check('voice lead has no turnover line', !voiceText.includes('Оборот:') && !voiceText.includes('Потенциальная экономия'));
const voiceRow = JSON.parse(captured.supabase[captured.supabase.length - 1].body);
check('voice row: source=voice', voiceRow.source === 'voice', String(voiceRow.source));
check('voice row: no marketplace savings', voiceRow.calculated_savings === null, String(voiceRow.calculated_savings));

// 10b. Заявка с /concierge: source: 'high_ticket' — без обязательного оборота,
// свой заголовок в Telegram и без экономии маркетплейса.
const htBefore = captured.supabase.length;
const htRes = await POST(
  req(
    {
      name: 'Давид',
      phone: '+995555987654',
      telegram: '@david',
      turnover: '',
      product: 'Внедрение под ключ',
      source: 'high_ticket',
    },
    { 'x-forwarded-for': '10.9.0.1' },
  ),
);
check('high-ticket lead without turnover -> 200', htRes.status === 200, `status=${htRes.status}`);
const htText = captured.telegram[captured.telegram.length - 1].text;
check('high-ticket marked in telegram', htText.includes('внедрение под ключ') && htText.includes('/concierge'));
check('high-ticket keeps telegram contact', htText.includes('@david'));
check(
  'high-ticket has no turnover/marketplace lines',
  !htText.includes('Оборот:') && !htText.includes('Потенциальная экономия') && !htText.includes('Маркетплейсы'),
);
const htRow = JSON.parse(captured.supabase[htBefore].body);
check('high-ticket row: source=high_ticket', htRow.source === 'high_ticket', String(htRow.source));
check('high-ticket row: no turnover', htRow.turnover === '', JSON.stringify(htRow.turnover));
check('high-ticket row: no marketplace savings', htRow.calculated_savings === null, String(htRow.calculated_savings));

// 10c. Английская версия блока (/en/concierge): source='high_ticket_en' —
// та же таблица landing_leads, тот же оффер, но отдельный тег воронки и
// английский заголовок в Telegram. Оборот не требуется, как и в RU-ветке.
const hteBefore = captured.supabase.length;
const hteRes = await POST(
  req(
    {
      name: 'John',
      phone: '+14155550123',
      telegram: '@john',
      turnover: '',
      product: 'Turnkey implementation',
      source: 'high_ticket_en',
    },
    { 'x-forwarded-for': '10.9.0.2' },
  ),
);
check('high-ticket EN lead without turnover -> 200', hteRes.status === 200, `status=${hteRes.status}`);
const hteText = captured.telegram[captured.telegram.length - 1].text;
check('high-ticket EN marked in telegram', hteText.includes('High-ticket request') && hteText.includes('/en/concierge'));
check('high-ticket EN keeps the product format', hteText.includes('Turnkey implementation'));
check('high-ticket EN keeps telegram contact', hteText.includes('@john'));
check('high-ticket EN has no turnover/marketplace lines', !hteText.includes('Оборот:') && !hteText.includes('Потенциальная экономия'));
const hteRow = JSON.parse(captured.supabase[hteBefore].body);
check('high-ticket EN row: source=high_ticket_en', hteRow.source === 'high_ticket_en', String(hteRow.source));
check('high-ticket EN row: same landing_leads insert', captured.supabase[hteBefore].url.includes('landing_leads'));
check('high-ticket EN row: no marketplace savings', hteRow.calculated_savings === null, String(hteRow.calculated_savings));

// 10d. Заявка с /waitlist: source='waitlist' — ниша, CRM и Telegram вместо
// телефона и оборота. Ниша/CRM дополнительно лежат в payload, а product
// собирается для менеджера.
const wlBefore = captured.supabase.length;
const wlRes = await POST(
  req(
    {
      name: 'Елена',
      phone: '',
      email: '',
      telegram: '@elena_clinic',
      turnover: '',
      niche: 'Стоматология',
      crm: 'Altegio / YCLIENTS',
      product: 'Стоматология · Altegio / YCLIENTS',
      source: 'waitlist',
      agent_interest: 'waitlist-double-control',
      page_path: '/waitlist',
    },
    { 'x-forwarded-for': '10.9.0.3' },
  ),
);
check('waitlist lead without phone/turnover -> 200', wlRes.status === 200, `status=${wlRes.status}`);
const wlText = captured.telegram[captured.telegram.length - 1].text;
check('waitlist lead marked in telegram', wlText.includes('/waitlist') && wlText.includes('пилот'));
check('waitlist keeps niche and CRM', wlText.includes('Стоматология') && wlText.includes('Altegio / YCLIENTS'));
check('waitlist keeps telegram contact', wlText.includes('@elena_clinic'));
check('waitlist has no turnover line', !wlText.includes('Оборот:'));
const wlRow = JSON.parse(captured.supabase[wlBefore].body);
check('waitlist row: source=waitlist', wlRow.source === 'waitlist', String(wlRow.source));
check('waitlist row: no marketplace savings', wlRow.calculated_savings === null, String(wlRow.calculated_savings));
check(
  'waitlist row: niche and crm in payload',
  wlRow.payload?.niche === 'Стоматология' && wlRow.payload?.crm === 'Altegio / YCLIENTS',
  JSON.stringify(wlRow.payload),
);

// 11. Без source телефон по-прежнему обязателен: лендинг и /audit без него ломаются.
const noPhone = await POST(req(
  { name: 'Анна', phone: '@anna', turnover: '1-3M', product: 'x', source: 'landing' },
  { 'x-forwarded-for': '10.8.0.1' },
));
check('landing without long phone -> 400', noPhone.status === 400, `got ${noPhone.status}`);

// 12. Демо-бронь (P0-06): JSON с лендинга /demo/*, без оборота, source=demo.
// Раньше форма слала urlencoded в JSON-роут и получала 400 на каждой заявке.
const demoBefore = captured.supabase.length;
const demoRes = await POST(req(
  {
    name: 'Гость',
    phone: '+995555000111',
    product: 'Даты и пожелания: 12–14 ноября',
    source: 'demo',
  },
  { 'x-forwarded-for': '10.11.0.1' },
));
const demoJson = await demoRes.json();
check('demo lead -> 200 ok', demoRes.status === 200 && demoJson.ok === true, `status=${demoRes.status} ${JSON.stringify(demoJson)}`);
const demoRow = JSON.parse(captured.supabase[demoBefore].body);
check('demo row: source=demo', demoRow.source === 'demo', String(demoRow.source));
check('demo row: no turnover', demoRow.turnover === '', JSON.stringify(demoRow.turnover));
check('demo row: no marketplace savings', demoRow.calculated_savings === null, String(demoRow.calculated_savings));
const demoTg = captured.telegram[captured.telegram.length - 1].text;
check('demo telegram: booking title', demoTg.includes('Бронь с демо-сайта'));
check('demo telegram: no marketplace savings line', !demoTg.includes('Потенциальная экономия'));
check('demo telegram: dates present', demoTg.includes('12–14 ноября'));

// 13. Контракт (P0-04): ok:true только при сохранении. Если БД упала, но
// Telegram принял заявку — 200 с persisted:false, а не молчаливый «успех».
outage.supabase = true;
const partialRes = await POST(req({ ...VALID }, { 'x-forwarded-for': '10.12.0.1' }));
const partialJson = await partialRes.json();
outage.supabase = false;
check('partial: 200 ok', partialRes.status === 200 && partialJson.ok === true, JSON.stringify(partialJson));
check('partial: persisted=false', partialJson.persisted === false, String(partialJson.persisted));
check('partial: delivered=true', partialJson.delivered === true, String(partialJson.delivered));

// 14. Двойной сбой: заявка уходит в файловый fallback, а не теряется.
const fallbackPath = new URL('../tmp-lead-fallback/leads.jsonl', import.meta.url);
const beforeFallback = existsSync(fallbackPath)
  ? readFileSync(fallbackPath, 'utf8').trim().split('\n').filter(Boolean).length
  : 0;
outage.supabase = true;
outage.telegram = true;
const fallbackRes = await POST(req({ ...VALID, name: 'Фолбэк' }, { 'x-forwarded-for': '10.13.0.1' }));
const fallbackJson = await fallbackRes.json();
outage.supabase = false;
outage.telegram = false;
check(
  'fallback: 200 ok + fallback:true',
  fallbackRes.status === 200 && fallbackJson.ok === true && fallbackJson.fallback === true,
  JSON.stringify(fallbackJson),
);
check('fallback: файл создан', existsSync(fallbackPath));
const afterFallback = existsSync(fallbackPath)
  ? readFileSync(fallbackPath, 'utf8').trim().split('\n').filter(Boolean).length
  : 0;
check('fallback: строка добавлена', afterFallback === beforeFallback + 1, `${beforeFallback} -> ${afterFallback}`);

// 15. Сегментация и атрибуция (миграция 090)
// Форма важнее страницы, страница важнее оборота; marketplace не выводит
// сегмент из pathname, а продукт резолвится по slug каталога.

const segBefore = captured.supabase.length;
const segRes = await POST(req(
  { ...VALID, segment: 'smb' },
  { 'x-forwarded-for': '10.20.0.1', referer: 'http://localhost/for-mid-market?utm_source=x' },
));
check('segment lead -> 200', segRes.status === 200, `status=${segRes.status}`);
const segRow = JSON.parse(captured.supabase[segBefore].body);
check(
  'explicit segment wins, provenance form',
  segRow.segment === 'smb' && segRow.segment_source === 'form',
  `${segRow.segment}/${segRow.segment_source}`,
);
check('page_path from referer strips query', segRow.page_path === '/for-mid-market', String(segRow.page_path));
check('no agent -> product_id null', segRow.product_id === null && segRow.agent_interest === null);

const defBefore = captured.supabase.length;
await POST(req(
  { name: 'Дефолт', phone: '+79990000001', turnover: '', product: 'Внедрение', source: 'high_ticket' },
  { 'x-forwarded-for': '10.20.0.2' },
));
const defRow = JSON.parse(captured.supabase[defBefore].body);
check('no segment/no turnover -> unknown', defRow.segment === 'unknown' && defRow.segment_source === null);
check('no referer -> page_path null', defRow.page_path === null);

const pathBefore = captured.supabase.length;
await POST(req(
  { name: 'Путь', phone: '+79990000002', turnover: '', product: 'Внедрение', source: 'high_ticket' },
  { 'x-forwarded-for': '10.20.0.3', referer: 'https://mono.ge/for-enterprise?x=1' },
));
const pathRow = JSON.parse(captured.supabase[pathBefore].body);
check(
  'segment from pathname',
  pathRow.segment === 'enterprise' && pathRow.segment_source === 'page',
  `${pathRow.segment}/${pathRow.segment_source}`,
);

const explicitPathBefore = captured.supabase.length;
await POST(req(
  {
    name: 'Явный путь',
    phone: '+79990000003',
    turnover: '',
    product: 'Внедрение',
    source: 'high_ticket',
    page_path: '/for-small-business?from=form',
  },
  { 'x-forwarded-for': '10.20.0.4' },
));
const explicitPathRow = JSON.parse(captured.supabase[explicitPathBefore].body);
check(
  'page_path fallback from body',
  explicitPathRow.page_path === '/for-small-business' && explicitPathRow.segment === 'smb',
  `${explicitPathRow.page_path}/${explicitPathRow.segment}`,
);

const auditPathBefore = captured.supabase.length;
await POST(req(
  { name: 'Аудит-путь', phone: '+79990000004', turnover: '1-3M', product: 'https://example.com', source: 'audit' },
  { 'x-forwarded-for': '10.20.0.9', referer: 'https://mono.ge/audit?utm_source=x' },
));
const auditPathRow = JSON.parse(captured.supabase[auditPathBefore].body);
check(
  'audit lead-magnet maps to smb',
  auditPathRow.segment === 'smb' && auditPathRow.segment_source === 'page',
  `${auditPathRow.segment}/${auditPathRow.segment_source}`,
);

const aiSearchPathBefore = captured.supabase.length;
await POST(req(
  { name: 'AI-путь', phone: '+79990000005', turnover: '1-3M', product: 'AEO', source: 'landing' },
  { 'x-forwarded-for': '10.20.0.10', referer: 'https://mono.ge/ai-search' },
));
const aiSearchPathRow = JSON.parse(captured.supabase[aiSearchPathBefore].body);
check(
  'ai-search lead-magnet maps to smb',
  aiSearchPathRow.segment === 'smb' && aiSearchPathRow.segment_source === 'page',
  `${aiSearchPathRow.segment}/${aiSearchPathRow.segment_source}`,
);

const mpBefore = captured.supabase.length;
const mpRes = await POST(req(
  {
    name: 'Маркет',
    phone: '',
    email: 'market@example.com',
    telegram: '',
    turnover: '',
    product: 'AX-дизайнер · Standard',
    source: 'marketplace',
    agent_interest: 'ax-designer',
    page_path: '/marketplace/ax-designer',
  },
  { 'x-forwarded-for': '10.20.0.5' },
));
const mpRow = JSON.parse(captured.supabase[mpBefore].body);
check('marketplace lead -> 200', mpRes.status === 200, `status=${mpRes.status}`);
check('marketplace agent_interest saved', mpRow.agent_interest === 'ax-designer', String(mpRow.agent_interest));
check('marketplace product_id resolved', mpRow.product_id === 'prod-ax', String(mpRow.product_id));
check('marketplace page_path saved', mpRow.page_path === '/marketplace/ax-designer');
check(
  'marketplace does not infer segment from product page',
  mpRow.segment === 'unknown' && mpRow.segment_source === null,
  `${mpRow.segment}/${mpRow.segment_source}`,
);

// Сбой каталога не должен терять заявку: product_id = null, лид сохранён.
outage.catalog = true;
const catalogFailBefore = captured.supabase.length;
const catalogFailRes = await POST(req(
  {
    name: 'Маркет-сбой',
    phone: '',
    email: 'fail@example.com',
    telegram: '',
    turnover: '',
    product: 'Sales Outreach · Standard',
    source: 'marketplace',
    agent_interest: 'sales-outreach',
    page_path: '/marketplace/sales-outreach',
  },
  { 'x-forwarded-for': '10.20.0.6' },
));
outage.catalog = false;
const catalogFailRow = JSON.parse(captured.supabase[catalogFailBefore].body);
check('catalog failure still saves lead', catalogFailRes.status === 200, `status=${catalogFailRes.status}`);
check('catalog failure -> product_id null', catalogFailRow.product_id === null, String(catalogFailRow.product_id));
check('catalog failure keeps slug', catalogFailRow.agent_interest === 'sales-outreach', String(catalogFailRow.agent_interest));

// Невалидный slug не роняет заявку и не попадает в колонку.
const badAgentBefore = captured.supabase.length;
const badAgentRes = await POST(req(
  {
    name: 'Плохой агент',
    phone: '',
    email: 'bad@example.com',
    telegram: '',
    turnover: '',
    product: 'AX Designer',
    source: 'marketplace',
    agent_interest: 'AX Designer',
  },
  { 'x-forwarded-for': '10.20.0.7' },
));
const badAgentRow = JSON.parse(captured.supabase[badAgentBefore].body);
check('invalid agent slug -> 200', badAgentRes.status === 200, `status=${badAgentRes.status}`);
check('invalid agent slug -> null', badAgentRow.agent_interest === null, String(badAgentRow.agent_interest));

// Неизвестный сегмент — ошибка валидации, а не «тихо unknown».
const badSegment = await POST(req(
  { ...VALID, segment: 'gov' },
  { 'x-forwarded-for': '10.20.0.8' },
));
check('unknown segment literal -> 400', badSegment.status === 400, `status=${badSegment.status}`);

console.log(`\npass=${pass} fail=${fail}`);
if (fail > 0) process.exitCode = 1;
