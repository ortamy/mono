import { NextResponse, type NextRequest } from 'next/server';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  normalizePagePath,
  pagePathFrom,
  resolveAttribution,
} from '@/lib/leads/attribution';
import { lookupProductId } from '@/lib/leads/product-link';
import {
  LEAD_SEGMENTS,
  MAX_AGENT_INTEREST,
  normalizeAgentInterest,
} from '@/lib/leads/segments';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * Приём заявок с портфолио (/design).
 *
 * Отдельный роут, а не /api/lead: та форма собирает данные лендинга
 * (оборот, маркетплейсы), их здесь нет — а смешивать схемы значит
 * либо врать в БД, либо ломать валидацию основной формы.
 *
 * Токен Telegram читается только на сервере и не попадает в бандл.
 * Supabase здесь не используется: таблица landing_leads имеет колонки
 * лендинга (turnover, marketplaces), под портфолио нужна своя — она
 * добавляется отдельно, а пока Telegram остаётся основным каналом.
 */

export const runtime = 'nodejs';

// Telegram отклоняет весь запрос, если разметка не сойдётся, поэтому
// пользовательский ввод экранируется до подстановки в parse_mode: 'HTML'.
const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const schema = z.object({
  name: z.string().trim().min(2, 'Укажите имя').max(255),
  contact: z.string().trim().min(2, 'Укажите контакт').max(255),
  task: z.string().trim().max(2000).optional().default(''),
  budget: z.string().trim().max(100).optional().default(''),
  /** Сегментация (090): форма → pathname → unknown, как в /api/lead. */
  segment: z.enum(LEAD_SEGMENTS).optional(),
  /** Интерес к агенту/направлению (slug каталога). */
  agent_interest: z.string().trim().max(MAX_AGENT_INTEREST).optional().default(''),
  /** Pathname страницы; обычно выводится из Referer, это fallback. */
  page_path: z.string().trim().max(200).optional().default(''),
  // source различает точки входа: русские страницы шлют home/contact/design, а
  // с объединением лендингов в хаб решений добавился solutions (/for-small-business);
  // английские — en_landing (/en, /en/contact), en_concierge (/en/concierge) и
  // en_web (/en/web). Без этого заявка с /en приходила бы безликой «с дизайна»,
  // и было бы не видно, что клиент пришёл из английской версии.
  source: z
    .enum(['home', 'contact', 'design', 'solutions', 'en_landing', 'en_concierge', 'en_web'])
    .optional()
    .default('design'),
  /** Consent/UTM не блокируют отправку, но сохраняются в payload. */
  consent: z.union([z.boolean(), z.string().trim().max(40)]).optional(),
  utm: z.record(z.string(), z.string().trim().max(200)).optional(),
});

/** Мягкое ограничение частоты: один IP — не чаще 5 заявок в 10 минут. */
const RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 5 };

function ipOf(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
}

async function sendToTelegram(text: string): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { ok: false, error: 'TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID не заданы' };

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    });
    if (!response.ok) return { ok: false, error: `Telegram ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'сетевая ошибка' };
  }
}

/**
 * Сохранение заявки в landing_leads. До этого /design писал только в Telegram:
 * заявка существовала, пока жило сообщение в чате. Колонки лендинга
 * (turnover/marketplaces) не нужны — их значения по умолчанию допустимы.
 */
async function saveToSupabase(input: {
  name: string;
  contact: string;
  task: string;
  budget: string;
  source: string;
  segment: string;
  segmentSource: string | null;
  agentInterest: string | null;
  productId: string | null;
  pagePath: string | null;
  payload?: Record<string, unknown>;
}): Promise<{ ok: boolean; error?: string }> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return { ok: false, error: 'SUPABASE_URL / SUPABASE_SERVICE_KEY не заданы' };

  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { error } = await supabase.from('landing_leads').insert({
      name: input.name.slice(0, 255),
      phone: input.contact.slice(0, 50),
      product: [input.task, input.budget ? `Бюджет: ${input.budget}` : '']
        .filter(Boolean)
        .join('\n')
        .slice(0, 1000) || null,
      source: input.source,
      status: 'new',
      segment: input.segment,
      segment_source: input.segmentSource,
      agent_interest: input.agentInterest,
      product_id: input.productId,
      page_path: input.pagePath,
      marketplaces: [],
      payload: input.payload ?? null,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'сетевая ошибка' };
  }
}

/**
 * Файловый fallback: если не приняли ни БД, ни Telegram, заявку нельзя терять.
 * Каталог с префиксом tmp- уже в .gitignore.
 */
const FALLBACK_DIR = process.env.MONO_LEAD_FALLBACK_DIR || join(process.cwd(), 'tmp-lead-fallback');

function saveFallback(payload: Record<string, unknown>): boolean {
  try {
    mkdirSync(FALLBACK_DIR, { recursive: true });
    appendFileSync(
      join(FALLBACK_DIR, 'design-leads.jsonl'),
      `${JSON.stringify({ at: new Date().toISOString(), ...payload })}\n`,
      'utf8',
    );
    return true;
  } catch (error) {
    console.error('[design-lead] fallback write failed:', error instanceof Error ? error.message : error);
    return false;
  }
}

/** UTM и ref из Referer: браузер присылает адрес страницы, с которой ушла форма. */
function utmFrom(request: Request): Record<string, string> {
  const referer = request.headers.get('referer') || '';
  try {
    const url = new URL(referer);
    const utm: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      if ((key.startsWith('utm_') || key === 'ref') && value) utm[key] = value.slice(0, 200);
    });
    return utm;
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  const ip = ipOf(req);  const limit = await checkRateLimit(`design-lead:${ip}`, RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много заявок. Попробуйте позже.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Некорректный JSON' }, { status: 400 });
  }

  // safeParse, а не parse: parse бросает исключение и превращает ошибку
  // пользователя в 500 с деталями реализации в логах.
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { ok: false, error: first?.message ?? 'Проверьте поля формы' },
      { status: 400 },
    );
  }

  const data = parsed.data;

  // Атрибуция (090): Referer → pathname, сегмент — форма → pathname.
  const pagePath =
    pagePathFrom(req.headers.get('referer')) ?? normalizePagePath(data.page_path);
  const attribution = resolveAttribution({ segment: data.segment, pagePath });
  const agentInterest = normalizeAgentInterest(data.agent_interest);
  const productId = await lookupProductId(agentInterest);

  const sourceLabel =
    data.source === 'home'
      ? 'главной'
      : data.source === 'contact'
        ? 'контактов /contact'
        : data.source === 'solutions'
          ? 'хаба решений (/for-small-business)'
          : data.source === 'en_landing'
            ? 'английской версии (/en)'
            : data.source === 'en_concierge'
              ? 'английского лендинга консьержа (/en/concierge)'
              : data.source === 'en_web'
                ? 'английской витрины услуг (/en/web)'
                : 'портфолио /design';

  const [telegram, supabase] = await Promise.all([
    sendToTelegram(
      [
        `<b>🎨 Заявка с ${sourceLabel}</b>`,
        '',
        `Имя: ${escapeHtml(data.name)}`,
        `Контакт: ${escapeHtml(data.contact)}`,
        `Бюджет: ${data.budget ? escapeHtml(data.budget) : '—'}`,
        `Задача: ${data.task ? escapeHtml(data.task) : '—'}`,
      ].join('\n'),
    ),
    saveToSupabase({
      name: data.name,
      contact: data.contact,
      task: data.task,
      budget: data.budget,
      source: data.source,
      segment: attribution.segment,
      segmentSource: attribution.segmentSource,
      agentInterest,
      productId,
      pagePath,
      payload: {
        consent: data.consent ?? null,
        utm: { ...utmFrom(req), ...(data.utm ?? {}) },
      },
    }),
  ]);

  // Контракт как у /api/lead: ok:true только если заявка реально сохранена.
  if (!telegram.ok && !supabase.ok) {
    const saved = saveFallback({
      name: data.name,
      contact: data.contact,
      task: data.task,
      budget: data.budget,
      source: data.source,
      telegramText: `${data.name} / ${data.contact} / ${data.task}`,
    });
    if (!saved) {
      console.error('[design-lead] not saved anywhere', { telegram: telegram.error, supabase: supabase.error });
      return NextResponse.json({ ok: false, error: 'Не удалось отправить заявку' }, { status: 502 });
    }
    console.error('[design-lead] stored to file fallback', { telegram: telegram.error, supabase: supabase.error });
    return NextResponse.json({ ok: true, persisted: true, delivered: false, fallback: true });
  }

  if (!telegram.ok) console.error('[design-lead] telegram failed:', telegram.error);
  if (!supabase.ok) console.error('[design-lead] supabase insert failed:', supabase.error);

  return NextResponse.json({ ok: true, persisted: supabase.ok, delivered: telegram.ok });
}