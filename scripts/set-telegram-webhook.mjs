#!/usr/bin/env node
/**
 * Перевыставляет вебхук Telegram-бота менеджера на боевой домен.
 *
 * Зачем: приёмник апдейтов (ответы менеджера в виджет, HITL) — POST
 * /api/widget/messages/. Адрес вебхука живёт в Telegram, а не в коде, поэтому
 * при переезде с Render его нужно перевыставить руками: иначе апдейты
 * продолжат идти на старый хост, а после его удаления бот замолчит.
 *
 * По умолчанию скрипт только показывает, что сейчас стоит в Telegram, и что
 * собирается поставить. Запись — с флагом --apply. Идемпотентен: повторный
 * запуск ставит тот же URL.
 *
 * Запуск:
 *   node scripts/set-telegram-webhook.mjs            # dry-run, ничего не меняет
 *   node scripts/set-telegram-webhook.mjs --apply    # переставить вебхук
 *   node scripts/set-telegram-webhook.mjs --apply --drop   # снять вебхук (polling)
 *
 * Переопределения:
 *   --url=https://<host>/api/widget/messages/  адрес приёмника
 *   --secret=<secret_token>                    тот же, что TELEGRAM_WEBHOOK_SECRET
 *
 * Токен берётся из TELEGRAM_BOT_TOKEN, а если переменной нет — из .env.local.
 * Токен и secret_token не печатаются: только длина секрета и хвост URL.
 *
 * ⚠️ Дефолт — захардкоженный боевой домен, а НЕ .env.local: локальный
 * NEXT_PUBLIC_SITE_URL указывает на старую витрину, и «умное» чтение из файла
 * увело бы вебхук на чужой хост.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULT_URL = 'https://getmono.site/api/widget/messages/';
/**
 * allowed_updates фиксируем явно: сейчас у вебхука стоит ["message"], и без
 * этого поля Telegram подписал бы бота на все типы апдейтов, включив
 * callback_query/message_reaction и т.п. Перестановка не должна менять
 * поведение приёмника.
 */
const ALLOWED_UPDATES = ['message'];

function readEnvFile() {
  const path = join(process.cwd(), '.env.local');
  if (!existsSync(path)) return {};

  const env = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    env[match[1]] = match[2].replace(/^["']|["']$/g, '').trim();
  }
  return env;
}

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const DROP = args.includes('--drop');
const argValue = (name) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3).trim() : '';
};

const fileEnv = readEnvFile();
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || fileEnv.TELEGRAM_BOT_TOKEN || '';
const SECRET = argValue('secret') || process.env.TELEGRAM_WEBHOOK_SECRET || fileEnv.TELEGRAM_WEBHOOK_SECRET || '';
const RAW_URL = argValue('url') || DEFAULT_URL;
const TARGET_URL = /\/$/.test(RAW_URL) ? RAW_URL : `${RAW_URL}/`;

if (!TOKEN) {
  console.error('[webhook] TELEGRAM_BOT_TOKEN не задан (ни в env, ни в .env.local)');
  process.exit(1);
}

function api(method, payload) {
  return fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  }).then(async (response) => {
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.ok !== true) {
      throw new Error(`${method}: HTTP ${response.status} ${body.description ?? ''}`.trim());
    }
    return body.result;
  });
}

async function info() {
  const result = await api('getWebhookInfo', {});
  const url = result?.url || '';
  console.log(`  url              : ${url || '(пусто — polling)'}`);
  console.log(`  pending_updates  : ${result?.pending_update_count ?? 0}`);
  console.log(`  allowed_updates  : ${(result?.allowed_updates ?? []).join(', ') || '(все)'}`);
  if (result?.last_error_message) {
    const when = result.last_error_date ? new Date(result.last_error_date * 1000).toISOString() : '?';
    console.log(`  last_error       : ${result.last_error_message} (${when})`);
  }
  return url;
}

console.log('[webhook] текущее состояние');
const currentUrl = await info();

if (DROP) {
  if (!APPLY) {
    console.log('\n[webhook] dry-run: сниму вебхук (--drop). Запустите с --apply, чтобы применить.');
    process.exit(0);
  }
  await api('deleteWebhook', { drop_pending_updates: false });
  console.log('\n[webhook] вебхук снят, бот вернулся на getUpdates/polling.');
  await info();
  process.exit(0);
}

console.log('\n[webhook] целевое состояние');
console.log(`  url              : ${TARGET_URL}`);
console.log(`  secret_token     : ${SECRET ? `задан (${SECRET.length} символов)` : 'НЕ задан — приёмник ответит 503 (fail-closed)'}`);
console.log(`  allowed_updates  : ${ALLOWED_UPDATES.join(', ')}`);

if (currentUrl === TARGET_URL) {
  console.log('\n[webhook] уже переставлен на этот адрес — делать нечего.');
  process.exit(0);
}

if (!APPLY) {
  console.log('\n[webhook] dry-run: ничего не изменил. Запустите с --apply, чтобы переставить.');
  process.exit(0);
}

// Без secret_token прод-приёмник отвечает 403 на каждый апдейт: формально
// вебхук «встанет», а бот замолчит. Такую перестановку разрешаем только явно.
if (!SECRET && !args.includes('--allow-no-secret')) {
  console.error(
    '\n[webhook] отказ: secret_token не задан, а прод-приёмник без него отвечает 403.\n' +
      '  Значение TELEGRAM_WEBHOOK_SECRET лежит в секретах Fly:\n' +
      '    flyctl ssh console -C "printenv TELEGRAM_WEBHOOK_SECRET"\n' +
      '  Передайте его через --secret=... или переменной окружения.\n' +
      '  Осознанно без секрета — добавьте --allow-no-secret.',
  );
  process.exit(1);
}

const payload = { url: TARGET_URL, allowed_updates: ALLOWED_UPDATES };
if (SECRET) payload.secret_token = SECRET;

await api('setWebhook', payload);
console.log('\n[webhook] setWebhook отправлен, проверяю результат');

const afterUrl = await info();
if (afterUrl !== TARGET_URL) {
  console.error(`[webhook] ОШИБКА: ожидался ${TARGET_URL}, в Telegram ${afterUrl || '(пусто)'}`);
  process.exit(1);
}

// Пробный апдейт, как это делает Telegram: без заголовка секрета приёмник
// обязан ответить 403/503 — это доказывает, что роут на новом хосте жив, а не
// что вебхук «встал» в пустоту.
try {
  const probe = await fetch(TARGET_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  const verdict = probe.status === 200
    ? '200 — роут принял запрос без секрета, проверьте TELEGRAM_WEBHOOK_SECRET'
    : `${probe.status} — fail-closed, как ожидается`;
  console.log(`[webhook] probe ${TARGET_URL} -> ${verdict}`);
} catch (error) {
  console.warn(`[webhook] probe не удался: ${error instanceof Error ? error.message : error}`);
}

console.log('\n[webhook] готово.');
