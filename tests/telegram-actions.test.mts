// Транспорт Telegram: кнопки, превью, гиперссылки, диагностика и таймаут.
//
// Зачем отдельный тест: Watchdog отправляет inline-кнопки («пополнить
// провайдера»), и если транспорт их не пробрасывает, алерт снова становится
// текстом без действия. Второй контур — ссылки: сообщение должно оставаться
// компактным текстом с гиперссылкой, а не карточкой предпросмотра сайта.
// Третья половина — диагностика: описание ошибки Telegram («chat not found»)
// раньше терялось, и разбор был невозможен.
import { readFileSync } from 'node:fs';

const telegram = await import('../lib/telegram.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const env = { ...process.env };
const restore = () => {
  for (const key of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID']) {
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
};

const realFetch = globalThis.fetch;
let captured: { url: string; body: Record<string, unknown> } | null = null;

function stub(response: Response) {
  captured = null;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    captured = { url, body };
    return response;
  }) as typeof fetch;
}

try {
  /* --------------------------- конфиг отсутствует -------------------------- */

  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
  const missing = await telegram.sendTelegram('hello');
  check('missing token is an error', !missing.ok);
  check(
    'the error names the variables',
    (missing.error ?? '').includes('TELEGRAM_BOT_TOKEN'),
    missing.error,
  );

  process.env.TELEGRAM_BOT_TOKEN = '123:abc';
  process.env.TELEGRAM_CHAT_ID = '-1001';

  /* ------------------------------- отправка -------------------------------- */

  stub(new Response(JSON.stringify({ ok: true, result: { message_id: 7, chat: { id: -1001 } } }), { status: 200 }));
  const simple = await telegram.sendTelegram('привет');
  check('a plain message succeeds', simple.ok);
  check('the message id is returned', simple.messageId === 7, String(simple.messageId));
  check('parse_mode is HTML', captured?.body.parse_mode === 'HTML');
  check('the default chat is used', captured?.body.chat_id === '-1001');
  check('no reply_markup without buttons', captured?.body.reply_markup === undefined);
  check('the bot endpoint is used', Boolean(captured?.url.includes('/bot123:abc/sendMessage')));

  /* -------------------------------- кнопки --------------------------------- */

  const markup = {
    inline_keyboard: [[{ text: 'Пополнить OpenRouter', url: 'https://openrouter.ai/settings/credits' }]],
  };
  stub(new Response(JSON.stringify({ ok: true, result: { message_id: 8 } }), { status: 200 }));
  await telegram.sendTelegram('алерт', undefined, { replyMarkup: markup });
  check('reply_markup is forwarded', JSON.stringify(captured?.body.reply_markup) === JSON.stringify(markup));
  check(
    'the button keeps the provider url',
    JSON.stringify(captured?.body.reply_markup).includes('openrouter.ai'),
  );

  /* ------------------------------ превью ссылок ---------------------------- */

  stub(new Response(JSON.stringify({ ok: true, result: { message_id: 9 } }), { status: 200 }));
  await telegram.sendTelegram('ссылка https://getmono.site/admin/');
  const previewOptions = captured?.body.link_preview_options as { is_disabled?: boolean } | undefined;
  check(
    'link previews are disabled by default',
    previewOptions?.is_disabled === true,
    JSON.stringify(previewOptions),
  );
  check('the legacy preview flag is set too', captured?.body.disable_web_page_preview === true);

  stub(new Response(JSON.stringify({ ok: true, result: { message_id: 10 } }), { status: 200 }));
  await telegram.sendTelegram('счёт', undefined, { linkPreview: true });
  check('previews can be enabled per message', captured?.body.link_preview_options === undefined);
  check('the legacy flag follows the option', captured?.body.disable_web_page_preview === undefined);

  /* --------------------------- гиперссылки в тексте ------------------------ */

  const links = await import('../lib/telegram-links.ts');
  check(
    'a tab with its own route keeps the path form',
    links.adminTabUrl('leads').endsWith('/admin/leads/'),
    links.adminTabUrl('leads'),
  );
  check(
    'a query-only tab is opened through ?tab=',
    links.adminTabUrl('actions').endsWith('/admin/?tab=actions'),
    links.adminTabUrl('actions'),
  );
  check(
    'clients does not fabricate a /admin/clients/ route',
    links.adminTabUrl('clients').endsWith('/admin/?tab=clients'),
    links.adminTabUrl('clients'),
  );
  check(
    'overview points at the admin root, not /admin/overview/',
    links.adminTabUrl('overview').endsWith('/admin/'),
    links.adminTabUrl('overview'),
  );
  check(
    'query urls keep the trailing slash before the query',
    links.adminTabUrl('actions').includes('/admin/?tab=actions') &&
      !links.adminTabUrl('actions').includes('actions/'),
  );
  check('the bare admin url is used without a tab', links.adminTabUrl().endsWith('/admin/'));
  check(
    'a link is rendered as an anchor',
    links.tgLink('https://getmono.site/admin/leads/', 'Лиды') ===
      '<a href="https://getmono.site/admin/leads/">Лиды</a>',
  );
  check(
    'the href attribute escapes quotes',
    links.tgLink('https://x/"onclick="alert(1)', 'x').includes('&quot;'),
    links.tgLink('https://x/"onclick="alert(1)', 'x'),
  );
  check(
    'the label is escaped as text',
    links.tgLink('https://x/', '<b>x</b>').includes('&lt;b&gt;'),
  );
  check('tabs are listed for the admin', links.ADMIN_TABS.includes('actions'));

  /* --------------------------- диагностика ошибки -------------------------- */

  stub(
    new Response(JSON.stringify({ ok: false, description: 'Bad Request: chat not found' }), {
      status: 400,
    }),
  );
  const bad = await telegram.sendTelegram('x');
  check('a non-ok answer fails', !bad.ok);
  check('the status is kept', (bad.error ?? '').includes('400'), bad.error);
  check(
    'the Telegram description is kept',
    (bad.error ?? '').includes('chat not found'),
    bad.error,
  );

  /* --------------------------- сеть и таймаут ------------------------------ */

  globalThis.fetch = (async () => {
    throw new Error('fetch failed');
  }) as typeof fetch;
  const network = await telegram.sendTelegram('x');
  check('a network error fails cleanly', !network.ok);
  check('the network reason is kept', (network.error ?? '').includes('fetch failed'), network.error);

  /* --------------------------- проверка исходника -------------------------- */

  const source = readFileSync(new URL('../lib/telegram.ts', import.meta.url), 'utf8');
  check('the transport has a timeout', source.includes('AbortSignal.timeout'));
  check('the founder alert is wired in the cron route', readFileSync(
    new URL('../app/api/cron/watchdog/route.ts', import.meta.url),
    'utf8',
  ).includes('TELEGRAM_FOUNDER_CHAT_ID'));
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
} finally {
  globalThis.fetch = realFetch;
  restore();
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
