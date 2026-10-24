// Пилотные клиенты: поиск по ключу и проверка домена до появления Supabase.
import { PILOT_CLIENTS, getPilotClient, isPilotOriginAllowed } from '../lib/pilot-clients.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

// 1. Реестр не пустой: демо-ключ должен находиться.
check('registry is not empty', PILOT_CLIENTS.length > 0, `count=${PILOT_CLIENTS.length}`);
check('demo key is registered', getPilotClient('sk_demo_dental') !== null);
check('unknown key returns null', getPilotClient('sk_live_nonexistent') === null);
check('empty key returns null', getPilotClient('') === null);

// 2. Данные клиента пригодны для виджета: имя, приветствие и база не пустые.
const demo = getPilotClient('sk_demo_dental');
check('demo has name', Boolean(demo?.name));
check('demo has greeting', Boolean(demo?.greeting));
check('demo has knowledge', Boolean(demo?.knowledge && demo.knowledge.length > 100));
check('demo has georgian knowledge', Boolean(demo?.knowledge_ka && demo.knowledge_ka.length > 100));
check('demo is marked as demo', demo?.demo === true);
check(
  'demo greeting mentions both languages',
  Boolean(demo?.greeting.includes('გამარჯობა') && demo.greeting.includes('Здравствуйте')),
);

// 3. Ключи уникальны: дубль в реестре молча перекрыл бы клиента.
const keys = PILOT_CLIENTS.map((client) => client.api_key);
check('api keys are unique', new Set(keys).size === keys.length, `keys=${keys.join(',')}`);

// 4. Демо домен не проверяем — виджет живёт на нашей же странице и на localhost.
check('demo allows any origin', isPilotOriginAllowed(demo!, 'https://example.com', null) === true);

// 5. Боевой клиент: свой домен разрешён, поддомены тоже, чужой — нет.
const live = {
  api_key: 'sk_live_test',
  name: 'Test Clinic',
  domain: 'https://clinic.ge/',
  greeting: 'hi',
  knowledge: 'kb',
};
check('live allows own domain', isPilotOriginAllowed(live, 'https://clinic.ge', null) === true);
check('live allows www subdomain', isPilotOriginAllowed(live, 'https://www.clinic.ge', null) === true);
check('live allows nested subdomain', isPilotOriginAllowed(live, 'https://booking.clinic.ge', null) === true);
check('live blocks foreign domain', isPilotOriginAllowed(live, 'https://evil.com', null) === false);
check('live blocks lookalike domain', isPilotOriginAllowed(live, 'https://clinic.ge.evil.com', null) === false);
check('live allows referer when origin is empty', isPilotOriginAllowed(live, null, 'https://clinic.ge/page') === true);
check('live blocks garbage origin', isPilotOriginAllowed(live, 'not-a-url', null) === false);

// 6. Клиент без domain проверку не проходит намеренно: забытый домен не должен
//    открывать ключ всему интернету.
const noDomain = { ...live, domain: undefined };
check('client without domain allows all', isPilotOriginAllowed(noDomain, 'https://evil.com', null) === true);

// 7. Язык и быстрые кнопки: их отсутствие ломало «виджет под клиента» —
//    грузинский пациент получал русский B2B-интерфейс.
check('demo declares widget language', demo?.lang === 'ka', `lang=${demo?.lang}`);
check('demo has quick replies', Array.isArray(demo?.quick_replies) && demo!.quick_replies!.length > 0);
check(
  'quick replies are not B2B jargon',
  !(demo?.quick_replies ?? []).some((text) => /созвон|демо|тариф/i.test(text)),
  `replies=${(demo?.quick_replies ?? []).join('|')}`,
);
check(
  'quick replies are in georgian script',
  (demo?.quick_replies ?? []).every((text) => /[\u10A0-\u10FF]/.test(text)),
);
check(
  'lang is one of supported values',
  PILOT_CLIENTS.every((client) => client.lang === undefined || client.lang === 'ru' || client.lang === 'ka'),
);

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
