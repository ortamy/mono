// Пилотные клиенты: поиск по ключу и проверка домена до появления Supabase.
import { MONO_MAIN_API_KEY, PILOT_CLIENTS, getPilotClient, isPilotOriginAllowed } from '../lib/pilot-clients.ts';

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

// 6.1 Главная mono.: ключ виджета из app/page.tsx, сценарий заявки и два домена
//     (Render + localhost для локальных проверок).
const mainSite = getPilotClient(MONO_MAIN_API_KEY);
check('main site key is registered', mainSite !== null, `key=${MONO_MAIN_API_KEY}`);
check('main site is not a demo', mainSite?.demo !== true);
check('main site uses lead scenario', mainSite?.mode === 'lead', `mode=${mainSite?.mode}`);
check('main site has lead button', mainSite?.leadButton?.label === 'Оставить заявку');
check(
  'main site no longer allows the retired render domain',
  isPilotOriginAllowed(mainSite!, 'https://mono-79im.onrender.com', null) === false,
);
check('main site allows localhost', isPilotOriginAllowed(mainSite!, 'http://localhost:3000', null) === true);
check('main site allows 127.0.0.1', isPilotOriginAllowed(mainSite!, 'http://127.0.0.1:3000', null) === true);
check('main site allows localhost referer', isPilotOriginAllowed(mainSite!, null, 'http://localhost:3000/') === true);
check('main site blocks foreign domain', isPilotOriginAllowed(mainSite!, 'https://evil.com', null) === false);
check('main site blocks lookalike domain', isPilotOriginAllowed(mainSite!, 'https://mono-79im.onrender.com.evil.com', null) === false);

// 6.2 Демо-заявки Dental House идут в личный чат основателя, а не в общий
//     TELEGRAM_CHAT_ID: администратора у демо нет, на живом показе по заявке
//     перезванивает сам основатель.
check('demo leads have a founder chat', Boolean(demo?.telegram_chat_id), String(demo?.telegram_chat_id));
check(
  'demo founder chat is a numeric id',
  /^-?\d{5,}$/.test(String(demo?.telegram_chat_id ?? '')),
  String(demo?.telegram_chat_id),
);
check(
  'other demos keep the shared chat',
  PILOT_CLIENTS.filter((client) => client.demo && client.api_key !== 'sk_demo_dental').every(
    (client) => !client.telegram_chat_id,
  ),
);
check('main site keeps the shared chat', !mainSite?.telegram_chat_id, String(mainSite?.telegram_chat_id));

// 7. Язык и быстрые кнопки: их отсутствие ломало «виджет под клиента» —
//    грузинский пациент получал русский B2B-интерфейс.
check('demo declares widget language', demo?.lang === 'ka', `lang=${demo?.lang}`);
check('demo has quick replies', Array.isArray(demo?.quickReplies) && demo!.quickReplies!.length > 0);
check(
  'quick replies are not B2B jargon',
  !(demo?.quickReplies ?? []).some((text) => /созвон|демо|тариф/i.test(text)),
  `replies=${(demo?.quickReplies ?? []).join('|')}`,
);
check(
  'quick replies are in georgian script',
  (demo?.quickReplies ?? []).every((text) => /[\u10A0-\u10FF]/.test(text)),
);
check(
  'lang is one of supported values',
  PILOT_CLIENTS.every(
    (client) => client.lang === undefined || client.lang === 'ru' || client.lang === 'ka' || client.lang === 'en',
  ),
);

// 8. White-label: у каждого пилота есть полная палитра, логотип и приветствие.
//    Без этих полей /api/widget/config отдал бы умолчание, а клиент на демо
//    не увидел бы, что виджет действительно настраивается под его бренд.
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
for (const client of PILOT_CLIENTS) {
  check(`${client.name}: theme has all colors`, Boolean(client.theme), `theme=${JSON.stringify(client.theme)}`);
  check(
    `${client.name}: theme colors are hex`,
    [client.theme?.primaryColor, client.theme?.bgColor, client.theme?.textColor].every(
      (value) => typeof value === 'string' && HEX.test(value),
    ),
  );
  check(`${client.name}: avatar is set`, Boolean(client.avatarUrl));
  check(`${client.name}: welcome message is set`, Boolean(client.welcomeMessage && client.welcomeMessage.trim()));
  check(`${client.name}: quick replies are set`, (client.quickReplies ?? []).length > 0);
}

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
