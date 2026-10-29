/**
 * Сид тестового клиента «Dental House» в Supabase.
 *
 * Запуск: node scripts/seed-client.mjs
 *
 * Ключи берутся из process.env (SUPABASE_URL, SUPABASE_SERVICE_KEY), а если их
 * нет — из .env.local: при `node script.mjs` Next-овский загрузчик env не
 * участвует, поэтому иначе скрипт видел бы undefined.
 */
import { readFileSync, existsSync } from 'node:fs';

const CLIENT = {
  name: 'Dental House',
  domain: 'localhost',
  api_key: 'sk_test_dental_123',
  status: 'active',
};

const KNOWLEDGE = [
  'Стоматология Dental House.',
  'Услуги: чистка зубов от 100 GEL, имплантация от 800 GEL, отбеливание от 300 GEL.',
  'Работаем с 10:00 до 20:00.',
  'Запись по телефону +995 XXX XX XX XX.',
].join(' ');

/** Достаёт пары KEY=VALUE из .env.local, не перетирая уже заданные переменные. */
function loadLocalEnv() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY) return;
  if (!existsSync('.env.local')) return;

  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key]) continue;
    process.env[key] = rawValue.trim().replace(/^["']|["']$/g, '');
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * POST в PostgREST с ретраями: сетевые сбои (DNS, таймаут) чаще всего
 * временные, поэтому пробуем трижды, прежде чем сдаться.
 */
async function post(table, body, { retries = 3 } = {}) {
  const url = `${process.env.SUPABASE_URL}/rest/v1/${table}`;
  let lastError;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          apikey: process.env.SUPABASE_SERVICE_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify(body),
      });

      const text = await res.text();
      if (!res.ok) {
        throw new Error(`${table}: HTTP ${res.status} — ${text.slice(0, 500)}`);
      }

      const data = text ? JSON.parse(text) : null;
      return Array.isArray(data) ? data[0] : data;
    } catch (err) {
      lastError = err;
      const cause = err.cause ? ` (${err.cause.code || err.cause.message})` : '';
      console.error(`[попытка ${attempt}/${retries}] ${table}: ${err.message}${cause}`);
      if (attempt < retries) await sleep(1500);
    }
  }

  throw new Error(`${table}: ${lastError.message}${lastError.cause ? ` (${lastError.cause.code})` : ''}`);
}

async function main() {
  loadLocalEnv();

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    throw new Error('Не заданы SUPABASE_URL / SUPABASE_SERVICE_KEY (ни в env, ни в .env.local)');
  }

  console.log(`Куда: ${process.env.SUPABASE_URL}`);

  const client = await post('clients', CLIENT);
  if (!client || !client.id) throw new Error('clients: в ответе нет id — проверьте схему таблицы');

  console.log(`Клиент создан: ${client.id}`);

  const kb = await post('knowledge_base', { client_id: client.id, content: KNOWLEDGE });

  console.log(
    JSON.stringify(
      {
        client_id: client.id,
        api_key: client.api_key,
        knowledge_base_id: kb && kb.id,
        knowledge_base_saved: Boolean(kb && kb.content),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('\nSEED FAILED:', err.message);
  process.exit(1);
});
