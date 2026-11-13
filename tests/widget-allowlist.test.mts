// P0-01: allowlist собственного виджета для getmono.site (и www) + регресс-тест
// config/chat с канонического Origin. Проверяем главное: канон получает 200,
// чужой Origin — 403, а старый onrender не сломан (на него завязаны закладки
// и уже вставленные сниппеты).
import {
  getPilotClient,
  isPilotOriginAllowed,
  MONO_MAIN_API_KEY,
  MONO_MAIN_EN_API_KEY,
} from '../lib/pilot-clients.ts';
import { GET as configGET } from '../app/api/widget/config/route.ts';
import { POST as chatPOST } from '../app/api/widget/chat/route.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const ru = getPilotClient(MONO_MAIN_API_KEY);
const en = getPilotClient(MONO_MAIN_EN_API_KEY);
if (!ru || !en) throw new Error('pilot clients mono-main/mono-main-en missing');

// 1. Allowlist: канон, www, отказ чужому и пустому Origin. Старый домен onrender
//    убран намеренно: после удаления сервиса этот поддомен может занять кто
//    угодно, и чужой Origin получил бы доступ к публичному api_key виджета.
check('RU: getmono.site разрешён', isPilotOriginAllowed(ru, 'https://getmono.site', null));
check('RU: www.getmono.site разрешён', isPilotOriginAllowed(ru, 'https://www.getmono.site', null));
check('EN: getmono.site разрешён', isPilotOriginAllowed(en, 'https://getmono.site', null));
check(
  'старый onrender убран из allowlist',
  !isPilotOriginAllowed(ru, 'https://mono-79im.onrender.com', null),
);
check('localhost для локальных проверок', isPilotOriginAllowed(ru, 'http://localhost:3000', null));
check('чужой Origin отклонён', !isPilotOriginAllowed(ru, 'https://evil.example', null));
check('без Origin и Referer — отказ', !isPilotOriginAllowed(ru, null, null));

// 2. Config: 200 с брендом и кнопками для канона, 403 для чужого Origin.
const configUrl = (key: string) =>
  `https://getmono.site/api/widget/config/?api_key=${encodeURIComponent(key)}`;

const okConfig = await configGET(
  new Request(configUrl(MONO_MAIN_API_KEY), { headers: { origin: 'https://getmono.site' } }),
);
check('config 200 с getmono.site', okConfig.status === 200, String(okConfig.status));

const configBody = (await okConfig.json()) as {
  name?: string;
  greeting?: string;
  quickReplies?: unknown;
};
check(
  'config отдаёт имя, приветствие и quick replies',
  typeof configBody.name === 'string' &&
    configBody.name.length > 0 &&
    typeof configBody.greeting === 'string' &&
    configBody.greeting.length > 0 &&
    Array.isArray(configBody.quickReplies),
);

// Dental House — демо с настроенным менеджером: handoff-карточка должна
// получить имя и роль из конфига, а не выдумывать их на клиенте.
const dentalConfig = await configGET(
  new Request(
    `https://getmono.site/api/widget/config/?api_key=${encodeURIComponent('sk_demo_dental')}`,
    { headers: { origin: 'https://getmono.site' } },
  ),
);
const dentalBody = (await dentalConfig.json()) as {
  manager?: { name?: string; role?: string; responseTimeText?: string };
};
check('demo config has manager', dentalBody.manager?.name === 'Нино', String(dentalBody.manager?.name));
check('demo manager keeps role', dentalBody.manager?.role === 'администратор');
check('demo manager keeps eta', Boolean(dentalBody.manager?.responseTimeText));

const deniedConfig = await configGET(
  new Request(configUrl(MONO_MAIN_API_KEY), { headers: { origin: 'https://evil.example' } }),
);
check('config 403 с чужого Origin', deniedConfig.status === 403, String(deniedConfig.status));

// 3. Chat: домен проверяется до LLM. Сеть подменяем, чтобы тест не звал модель
// и не зависел от ключей: интересует только статус доменной проверки.
const realFetch = globalThis.fetch;
globalThis.fetch = () => Promise.reject(new Error('network disabled in allowlist test'));
try {
  const chatBody = JSON.stringify({
    api_key: MONO_MAIN_API_KEY,
    message: 'Здравствуйте! Расскажите, что вы делаете',
    dialog_id: 'test-allowlist',
  });

  const allowedChat = await chatPOST(
    new Request('https://getmono.site/api/widget/chat/', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://getmono.site' },
      body: chatBody,
    }),
  );
  check('chat не 403 с getmono.site', allowedChat.status !== 403, String(allowedChat.status));

  const deniedChat = await chatPOST(
    new Request('https://getmono.site/api/widget/chat/', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: chatBody,
    }),
  );
  check('chat 403 с чужого Origin', deniedChat.status === 403, String(deniedChat.status));
} finally {
  globalThis.fetch = realFetch;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
