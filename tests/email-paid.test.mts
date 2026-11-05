// Письмо «оплата получена» (миграция 096): шаблон, экранирование, конфиг,
// маппинг ошибок Resend и условие захвата. Тест не ходит в сеть и в БД.
import { readFileSync } from 'node:fs';

import {
  EMAIL_MAX_ATTEMPTS,
  SUPPORT_TELEGRAM_URL,
  emailConfigured,
  parseEmailFrom,
  parseReplyTo,
} from '../lib/email/config.ts';
import { deliverPaidEmail } from '../lib/email/deliver-paid.ts';
import { mapResendFailure, paidEmailIdempotencyKey } from '../lib/email/resend.ts';
import {
  emailSiteLabel,
  formatEmailMoney,
  formatEmailPaidAt,
  renderPaidEmail,
} from '../lib/email/templates/aeo-paid.ts';
import { isEmailClaimable, type CheckoutSession } from '../lib/payments/checkout.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const readMaybe = (rel: string) => {
  try {
    return readFileSync(new URL(rel, import.meta.url), 'utf8');
  } catch {
    return '';
  }
};

const CYRILLIC = /[А-Яа-яЁё]/;

function session(overrides: Partial<CheckoutSession> = {}): CheckoutSession {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    publicTokenHash: 'hash',
    email: 'client@example.com',
    planId: 'aeo_starter',
    amountUsd: 199,
    auditUrl: 'https://www.example.com/about',
    auditScore: 74,
    lang: 'ru',
    status: 'paid',
    coin: 'trc20_usdt',
    addressIn: 'TXYZ',
    intentId: null,
    provider: 'blockbee',
    providerPaymentId: 'uuid',
    paidAmountUsd: 199,
    accountId: null,
    fulfilledAt: null,
    emailSentAt: null,
    emailAttempts: 0,
    emailLastError: null,
    emailLockedUntil: null,
    emailProviderId: null,
    createdAt: '2026-11-06T00:00:00.000Z',
    expiresAt: '2026-11-06T00:30:00.000Z',
    paidAt: '2026-11-06T00:10:00.000Z',
    lastCheckedAt: null,
    ...overrides,
  };
}

/* ------------------------------ конфиг ----------------------------------- */

process.env.EMAIL_ENABLED = '1';
process.env.RESEND_API_KEY = 're_test_key';
process.env.EMAIL_FROM = 'mono. <hello@mail.getmono.site>';

check('почта включена при флаге, ключе и from', emailConfigured());

const parsed = parseEmailFrom('mono. <hello@mail.getmono.site>');
check('EMAIL_FROM: имя и адрес', parsed?.name === 'mono.' && parsed?.address === 'hello@mail.getmono.site');
check('EMAIL_FROM: formatted для Resend', parsed?.formatted === 'mono. <hello@mail.getmono.site>');
check(
  'EMAIL_FROM без имени — только адрес',
  parseEmailFrom('hello@mail.getmono.site')?.formatted === 'hello@mail.getmono.site',
);
check('EMAIL_FROM: адрес приводится к нижнему регистру', parseEmailFrom('HELLO@Example.COM')?.address === 'hello@example.com');
check('EMAIL_FROM: мусор → null', parseEmailFrom('not-an-email') === null);
check('EMAIL_FROM: пусто → null', parseEmailFrom('   ') === null);
check(
  'EMAIL_FROM: CRLF не протекает в заголовок',
  !/[\r\n]/.test(parseEmailFrom('mono.\r\nBcc: evil <hi@mail.getmono.site>')?.formatted ?? '\r\n'),
);
check('EMAIL_REPLY_TO: валидный адрес', parseReplyTo(' hello@getmono.site ') === 'hello@getmono.site');
check('EMAIL_REPLY_TO: мусор → null', parseReplyTo('hello@') === null);

delete process.env.RESEND_API_KEY;
check('без RESEND_API_KEY почта выключена', !emailConfigured());
process.env.RESEND_API_KEY = 're_test_key';

process.env.EMAIL_FROM = '';
check('без EMAIL_FROM почта выключена', !emailConfigured());
process.env.EMAIL_FROM = 'mono. <hello@mail.getmono.site>';

process.env.EMAIL_ENABLED = '0';
check('EMAIL_ENABLED=0 — kill switch', !emailConfigured());
process.env.EMAIL_ENABLED = '1';

/* ------------------------------ шаблон ----------------------------------- */

const ru = renderPaidEmail({
  sessionId: 's1',
  planTitle: 'Starter',
  amountUsd: 199,
  auditUrl: 'https://www.Example.com/pricing',
  lang: 'ru',
  paidAt: '2026-11-06T01:57:00.000Z',
});

check('домен из URL: www и путь отброшены', ru.site === 'example.com');
check('тема RU: оплата и домен', ru.subject.includes('Оплата получена') && ru.subject.includes('example.com'));
check('RU: обещание 48 часов', ru.html.includes('48 часов') && ru.text.includes('48 часов'));
check('RU: приветствие по домену', ru.html.includes('Оплата аудита для') && ru.html.includes('example.com'));
check('RU: пакет и сумма в чеке', ru.html.includes('Starter') && ru.html.includes('$199'));
check('RU: время оплаты в UTC', ru.html.includes('2026-11-06 01:57 UTC'));
check('RU: футер обязательной формулировкой', ru.html.includes('Это письмо автоматическое. По всем вопросам пишите в Telegram:'));
check('RU: ссылка поддержки — канонический Telegram', ru.html.includes(SUPPORT_TELEGRAM_URL) && ru.text.includes(SUPPORT_TELEGRAM_URL));
check('письмо — валидный HTML-документ', ru.html.startsWith('<!doctype html>') && ru.html.includes('</html>'));
check('в письме нет картинок и внешних стилей', !/<img/i.test(ru.html) && !/<style/i.test(ru.html));

const en = renderPaidEmail({
  sessionId: 's1',
  planTitle: 'Starter',
  amountUsd: 199,
  auditUrl: 'example.com',
  lang: 'en',
  paidAt: '2026-11-06T01:57:00.000Z',
});

check('EN: обещание 48 hours', en.html.includes('within 48 hours') && en.text.includes('within 48 hours'));
check('EN: футер переведён', en.html.includes('This is an automated email. For any questions, message us on Telegram:'));
check('EN: кириллицы нет ни в одном поле', !CYRILLIC.test(`${en.subject}${en.html}${en.text}`));
check('EN: домен без схемы распознан', en.site === 'example.com');

const noSite = renderPaidEmail({
  sessionId: 's2',
  planTitle: 'Pro',
  amountUsd: 499,
  auditUrl: null,
  lang: 'ru',
  paidAt: null,
});
check('без сайта письмо не ломается', !noSite.html.includes('для null') && noSite.text.includes('$499'));
check('без paidAt строки «Оплачено» нет', !noSite.html.includes('Оплачено'));

/* ------------------------- экранирование и домен ------------------------- */

check('URL без схемы: домен извлекается', emailSiteLabel('example.com/audit') === 'example.com');
check('javascript: не становится доменом', emailSiteLabel('javascript:alert(1)') === null);
check('мусор без точки не становится доменом', emailSiteLabel('не url') === null);
check('пустой URL → null', emailSiteLabel('') === null);

const injected = renderPaidEmail({
  sessionId: 's3',
  planTitle: '<script>alert(1)</script>',
  amountUsd: 199,
  auditUrl: 'https://example.com/<script>alert(2)</script>',
  lang: 'ru',
  paidAt: null,
});
check('payload в URL не попадает в HTML', !injected.html.includes('<script>alert'));
check('payload в названии пакета экранирован', injected.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

check('сумма: целые без копеек', formatEmailMoney(199) === '$199');
check('сумма: копейки сохраняются', formatEmailMoney(199.5) === '$199.50');
check('сумма: мусор не даёт NaN', formatEmailMoney(Number.NaN) === '$0');
check('дата: невалидная строка → null', formatEmailPaidAt('вчера') === null);
check('дата: ISO → UTC', formatEmailPaidAt('2026-11-06T01:57:00.000Z') === '2026-11-06 01:57 UTC');

/* -------------------------- ошибки Resend -------------------------------- */

check('400 — повторять бессмысленно', mapResendFailure(400, 'bad from').retryable === false);
check('401 — сломанный ключ, бессмысленно', mapResendFailure(401, 'unauthorized').retryable === false);
check('403 — бессмысленно', mapResendFailure(403, 'forbidden').retryable === false);
check('422 — невалидный адрес, бессмысленно', mapResendFailure(422, 'invalid to').retryable === false);
check('429 — повторить', mapResendFailure(429, 'rate limit').retryable === true);
check('500 — повторить', mapResendFailure(500, 'boom').retryable === true);
check('409 concurrent — повторить', mapResendFailure(409, '{"name":"concurrent_idempotent_requests"}').retryable === true);
check('409 invalid — не повторять', mapResendFailure(409, '{"name":"invalid_idempotent_request"}').retryable === false);
check('текст ошибки обрезан', mapResendFailure(500, 'x'.repeat(1000)).error.length <= 320);
check(
  'Idempotency-Key привязан к сессии',
  paidEmailIdempotencyKey('abc') === 'aeo-paid/abc' && paidEmailIdempotencyKey('abc').length < 256,
);

/* -------------------------- условие захвата ------------------------------ */

const now = new Date('2026-11-06T01:00:00.000Z');
check('paid + письма нет → можно брать', isEmailClaimable(session(), now, 5));
check('письмо отправлено → нельзя', !isEmailClaimable(session({ emailSentAt: '2026-11-06T00:11:00.000Z' }), now, 5));
check('лимит попыток исчерпан → нельзя', !isEmailClaimable(session({ emailAttempts: 5 }), now, 5));
check(
  'активный lease → нельзя',
  !isEmailClaimable(session({ emailLockedUntil: '2026-11-06T01:02:00.000Z' }), now, 5),
);
check(
  'истёкший lease → можно',
  isEmailClaimable(session({ emailLockedUntil: '2026-11-06T00:59:00.000Z' }), now, 5),
);
check(
  'битый lease не блокирует навсегда',
  isEmailClaimable(session({ emailLockedUntil: 'не дата' }), now, 5),
);
check('underpaid письма не получает', !isEmailClaimable(session({ status: 'underpaid' }), now, 5));
check('open письма не получает', !isEmailClaimable(session({ status: 'open' }), now, 5));

/* ---------------------------- выключенная почта -------------------------- */

process.env.EMAIL_ENABLED = '0';
const disabled = await deliverPaidEmail(session().id);
check('EMAIL_ENABLED=0: доставка не идёт и БД не трогается', disabled.status === 'not_configured');
check('пустой id не падает', (await deliverPaidEmail('')).status === 'skipped');
process.env.EMAIL_ENABLED = '1';

/* --------------------------- провод в роутах ----------------------------- */

const callbackRoute = readMaybe('../app/api/payments/blockbee/callback/route.ts');
check('вебхук ставит письмо в фон через after()', callbackRoute.includes('after(async ()'));
check('вебхук зовёт deliverPaidEmail', callbackRoute.includes('deliverPaidEmail'));
const afterIndex = callbackRoute.indexOf('after(async () =>');
const awaitEmailIndex = callbackRoute.indexOf('await deliverPaidEmail');
check(
  'вебхук не ждёт письмо синхронно (только внутри after)',
  afterIndex > 0 && awaitEmailIndex > afterIndex,
);
check(
  'письмо ставится только на paid',
  /schedulePaidEmail\(settlement\.session\.id\)/.test(callbackRoute) &&
    callbackRoute.indexOf('schedulePaidEmail(settlement.session.id)') >
      callbackRoute.indexOf("result === 'paid'"),
);

const cronRoute = readMaybe('../app/api/cron/emails/route.ts');
check('cron-свип защищён CRON_SECRET', cronRoute.includes('process.env.CRON_SECRET') && cronRoute.includes('x-cron-secret'));
check('cron-свип читает долг из БД', cronRoute.includes('listPaidEmailBacklog'));
check('cron-свип не работает без конфига', cronRoute.includes('emailConfigured'));

const health = readMaybe('../app/api/health/route.ts');
check('health отдаёт флаг email', health.includes('email:') && health.includes('EMAIL_ENABLED'));

/* ------------------------------ миграция --------------------------------- */

const migration = readMaybe('../supabase/migrations/096_email_delivery.sql');
check('миграция добавляет email_attempts', migration.includes('add column if not exists email_attempts'));
check('миграция добавляет lease', migration.includes('add column if not exists email_locked_until'));
check('миграция добавляет последнюю ошибку', migration.includes('add column if not exists email_last_error'));
check('миграция добавляет id провайдера', migration.includes('add column if not exists email_provider_id'));
check('миграция создаёт частичный индекс', migration.includes('aeo_checkout_sessions_email_backlog_idx') && migration.includes("where status = 'paid' and email_sent_at is null"));
check('миграция пишется в журнал', migration.includes("values ('096', '096_email_delivery')"));
check('миграция не отключает RLS', !/disable row level security/i.test(migration));

const envExample = readMaybe('../.env.example');
check('env example: ключ Resend', envExample.includes('RESEND_API_KEY='));
check('env example: kill switch', envExample.includes('EMAIL_ENABLED='));
check('env example: отправитель и reply-to', envExample.includes('EMAIL_FROM=') && envExample.includes('EMAIL_REPLY_TO='));

const renderYaml = readMaybe('../render.yaml');
check('render.yaml: env Resend объявлены', renderYaml.includes('RESEND_API_KEY') && renderYaml.includes('EMAIL_ENABLED'));

const workflow = readMaybe('../.github/workflows/emails-dispatch.yml');
check('workflow: расписание каждые 5 минут', workflow.includes("'*/5 * * * *'"));
check('workflow: зовёт /api/cron/emails/', workflow.includes('/api/cron/emails/'));

/* ---------------------------------- итог --------------------------------- */

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
