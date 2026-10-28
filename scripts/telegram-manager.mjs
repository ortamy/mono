#!/usr/bin/env node
/**
 * Пульт менеджера для демо Human-in-the-Loop.
 *
 * Бот присылает в Telegram уведомление «[ЧЕЛОВЕК] Клиент просит помочь».
 * Менеджер отвечает реплаем на это уведомление (или начинает ответ с кода
 * #a1b2c3), а этот скрипт раз в 2 секунды забирает getUpdates и кладёт ответ
 * в tmp-chat/active-session.json. Оттуда его читает GET /api/widget/messages
 * и показывает виджету. Без привязки ответ доставляется только при одной
 * ждущей сессии — иначе проще отказать, чем ответить не тому клиенту.
 *
 * Почему polling, а не webhook: демо живёт на localhost/Render без публичного
 * HTTPS-эндпоинта с валидным сертификатом. Для продакшена у бота уже есть
 * вебхук — POST /api/widget/messages/ (см. handleTelegramUpdate в
 * app/api/widget/chat/route.ts).
 *
 * Запуск:
 *   node scripts/telegram-manager.mjs
 *
 * Токен берётся из TELEGRAM_BOT_TOKEN, а если переменной нет — из .env.local.
 * Скрипт не зависит от Next и от TypeScript: его можно запустить рядом с
 * dev-сервером отдельным процессом.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const POLL_INTERVAL_MS = 2000;
const ONCE = process.env.TELEGRAM_MANAGER_ONCE === '1';
const CHAT_DIR = process.env.MONO_CHAT_DIR || join(process.cwd(), 'tmp-chat');
const SESSION_FILE = join(CHAT_DIR, 'active-session.json');
const OFFSET_FILE = join(CHAT_DIR, 'telegram-offset.json');
const LOG_FILE = join(CHAT_DIR, 'manager.log');

const startedAt = Date.now();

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

const fileEnv = readEnvFile();
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || fileEnv.TELEGRAM_BOT_TOKEN || '';

if (!TOKEN) {
  console.error('[manager] TELEGRAM_BOT_TOKEN не задан (ни в env, ни в .env.local)');
  process.exit(1);
}

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  try {
    mkdirSync(CHAT_DIR, { recursive: true });
    writeFileSync(LOG_FILE, `${line}\n`, { encoding: 'utf8', flag: 'a' });
  } catch {
    /* лог не критичен */
  }
}

function readJson(path, fallback) {
  try {
    if (!existsSync(path)) return fallback;
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(temp, path);
}

function readStore() {
  const parsed = readJson(SESSION_FILE, { sessions: {} });
  if (!parsed || typeof parsed !== 'object' || !parsed.sessions || typeof parsed.sessions !== 'object') {
    return { sessions: {} };
  }
  return parsed;
}

/** Сессия, которую обслуживает менеджер: активная или последняя ждущая. */
export function activeWaitingSession(store) {
  const explicit = store.activeSessionId ? store.sessions[store.activeSessionId] : null;
  if (explicit && explicit.status === 'waiting_manager') return explicit;

  return (
    Object.values(store.sessions)
      .filter((session) => session && session.status === 'waiting_manager')
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0] || null
  );
}

function waitingSessions(store) {
  return Object.values(store.sessions).filter((session) => session && session.status === 'waiting_manager');
}

/** Тот же код, что в lib/widget-sessions.ts: первые 6 hex от sha256(сессия). */
function sessionCode(sessionId) {
  return createHash('sha256').update(String(sessionId)).digest('hex').slice(0, 6);
}

/** Сессия по реплаю на уведомление; чат должен совпадать, если записан. */
function sessionByTelegramMessage(store, message) {
  const replyId = Number(message && message.reply_to_message && message.reply_to_message.message_id);
  if (!Number.isFinite(replyId)) return null;

  const chatId = message && message.chat && message.chat.id != null ? String(message.chat.id) : '';
  return (
    Object.values(store.sessions).find((session) => {
      const ids = Array.isArray(session && session.telegramMessageIds) ? session.telegramMessageIds : [];
      if (!ids.includes(replyId)) return false;
      if (chatId && session.telegramChatId && String(session.telegramChatId) !== chatId) return false;
      return true;
    }) || null
  );
}

function sessionByCode(store, code) {
  const normalized = String(code || '').replace(/^#/, '').toLowerCase();
  if (!/^[a-f0-9]{6}$/.test(normalized)) return null;
  return Object.values(store.sessions).find((session) => sessionCode(session.sessionId) === normalized) || null;
}

function makeMessage(text, from) {
  const random = Math.random().toString(36).slice(2, 8);
  return {
    id: `m-${Date.now().toString(36)}-${random}`,
    text: text.slice(0, 4000),
    at: new Date().toISOString(),
    ...(from ? { from: String(from).slice(0, 80) } : {}),
  };
}

async function telegram(method, params = {}) {
  const response = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.ok !== true) {
    const description = data && data.description ? data.description : `HTTP ${response.status}`;
    throw new Error(description);
  }
  return data.result;
}

let offset = 0;
let consecutiveErrors = 0;

function loadOffset() {
  const saved = readJson(OFFSET_FILE, null);
  if (saved && Number.isFinite(saved.offset)) offset = Number(saved.offset);
}

function saveOffset() {
  try {
    writeJson(OFFSET_FILE, { offset, updatedAt: new Date().toISOString() });
  } catch (error) {
    log(`не удалось сохранить offset: ${error.message}`);
  }
}

/** Ответ менеджера → файл сессии. Возвращает текст подтверждения или null. */
export function storeManagerReply(message) {
  let text = typeof message.text === 'string' ? message.text.trim() : '';
  if (!text) return null;
  if (text.startsWith('/')) return null;

  const store = readStore();
  const codeMatch = /^#([a-f0-9]{6})\b\s*/i.exec(text);
  const byReply = sessionByTelegramMessage(store, message);
  const byCode = codeMatch ? sessionByCode(store, codeMatch[1]) : null;

  let session = byReply || byCode;

  // Уведомление без ID или текст без кода: безопасно доставить только если
  // ждущая сессия ровно одна. Иначе лучше отказать, чем ответить не тому.
  if (!session && !byReply && !codeMatch) {
    const waiting = waitingSessions(store);
    if (waiting.length === 1) session = waiting[0];
  }

  if (!session) {
    log('не удалось определить сессию — ответьте реплаем на уведомление или добавьте #код');
    return null;
  }

  // Тот же отказ, что в lib/widget-sessions.appendManagerMessage: отвечать можно
  // только в сессию, которая реально ждёт. Без проверки скрипт (второй писатель
  // файла сессий) дописывал ответ в уже закрытое обращение, и менеджер видел
  // «отправлено» там, где клиент ничего не получит.
  if (session.status !== 'waiting_manager') {
    log(`сессия ${session.sessionId} уже не ждёт менеджера — ответ не сохранён`);
    return null;
  }

  // Allowlist чата: ответ из постороннего чата (пересланное сообщение, другой
  // бот) не должен попадать клиенту. Если список пуст, проверка пропускается —
  // так же ведёт себя вебхук.
  const allowedChats = [process.env.TELEGRAM_CHAT_ID, session.telegramChatId]
    .map((value) => (value === undefined || value === null ? '' : String(value).trim()))
    .filter(Boolean);
  const incomingChat = message.chat && message.chat.id !== undefined ? String(message.chat.id) : '';
  if (incomingChat && allowedChats.length > 0 && allowedChats.indexOf(incomingChat) === -1) {
    log(`сообщение из постороннего чата ${incomingChat} проигнорировано`);
    return null;
  }

  if (codeMatch) {
    text = text.slice(codeMatch[0].length).trim();
    if (!text) return null;
  }

  // Старые сообщения из истории чата не должны попасть в новый диалог.
  const sessionCreated = Date.parse(session.createdAt || '');
  const messageDate = Number(message.date) * 1000;
  if (Number.isFinite(sessionCreated) && Number.isFinite(messageDate) && messageDate < sessionCreated - 5 * 60 * 1000) {
    log(`старое сообщение (${new Date(messageDate).toISOString()}) пропущено`);
    return null;
  }

  const from =
    (message.from && (message.from.first_name || message.from.username)) || 'менеджер';

  session.messages = Array.isArray(session.messages) ? session.messages : [];
  session.messages.push(makeMessage(text, from));
  if (session.messages.length > 100) session.messages = session.messages.slice(-100);
  session.updatedAt = new Date().toISOString();

  store.sessions[session.sessionId] = session;
  store.activeSessionId = session.sessionId;
  writeJson(SESSION_FILE, store);

  log(`ответ менеджера сохранён: session=${session.sessionId} client=${session.clientName || '—'}`);
  return `✅ Отправлено клиенту ${session.clientName || session.sessionId}`;
}

async function poll() {
  const updates = await telegram('getUpdates', {
    offset: offset || undefined,
    timeout: 0,
    limit: 20,
    allowed_updates: ['message'],
  });

  if (!Array.isArray(updates) || updates.length === 0) return;

  for (const update of updates) {
    const updateId = Number(update.update_id);
    if (Number.isFinite(updateId)) offset = Math.max(offset, updateId + 1);

    const message = update.message;
    if (!message || !message.from || message.from.is_bot) continue;

    const confirmation = storeManagerReply(message);
    if (confirmation && message.chat && message.chat.id) {
      await telegram('sendMessage', {
        chat_id: message.chat.id,
        text: confirmation,
      }).catch((error) => log(`подтверждение не отправлено: ${error.message}`));
    }
  }

  saveOffset();
}

async function main() {
  loadOffset();
  mkdirSync(CHAT_DIR, { recursive: true });

  log(`polling запущен, интервал ${POLL_INTERVAL_MS} мс, offset=${offset || 0}`);
  log(`сессии: ${SESSION_FILE}`);

  // Первый опрос сразу: не ждём 2 секунды после старта.
  while (true) {
    try {
      await poll();
      consecutiveErrors = 0;
    } catch (error) {
      consecutiveErrors += 1;
      // Сеть/бот-токен могут моргнуть; шумим в лог не чаще раза в 10 ошибок.
      if (consecutiveErrors === 1 || consecutiveErrors % 10 === 0) {
        log(`getUpdates failed (${consecutiveErrors}): ${error.message}`);
      }
    }

    if (ONCE) {
      log('один опрос выполнен (TELEGRAM_MANAGER_ONCE=1)');
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

process.on('SIGINT', () => {
  log(`остановлен, проработал ${Math.round((Date.now() - startedAt) / 1000)} с`);
  process.exit(0);
});
process.on('SIGTERM', () => {
  log('остановлен по SIGTERM');
  process.exit(0);
});

/** Скрипт запускают напрямую; импорт нужен тестам и не должен стартовать polling. */
function isMain() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
}

if (isMain()) {
  main().catch((error) => {
    log(`фатальная ошибка: ${error.message}`);
    process.exit(1);
  });
}
