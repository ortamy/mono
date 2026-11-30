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
import { savingsForBand, turnoverLabel } from '@/lib/turnover';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * Приём лидов с лендинга.
 *
 * Токен Telegram бота и ключ Supabase читаются из окружения сервера и никогда не
 * попадают в клиентский бандл — в отличие от NEXT_PUBLIC_* переменных, которые
 * Next.js инлайнит в JavaScript и любой посетитель может посмотреть в исходниках.
 */

export const runtime = 'nodejs';

// Telegram отклоняет весь запрос, если разметка не сойдётся, поэтому
// пользовательский ввод экранируется до подстановки в parse_mode: 'HTML'.
// Без этого имя вида "<b>" ломает сообщение, а больше — позволяет разметить
// произвольную ссылку в уведомлении.
const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const schema = z.object({
  name: z.string().trim().min(2, 'Укажите имя').max(255),
  // Телефон обязателен для лендинга, /audit и /ai-agents. На /web клиент
  // оставляет контакт в Telegram (@username), а не в телефоне, поэтому там
  // поле необязательное — иначе заявка с сайта уходила бы в 400.
  phone: z.string().trim().max(50),
  email: z.union([z.email('Некорректный email'), z.literal('')]).optional().default(''),
  telegram: z.string().trim().max(100).optional().default(''),
  /**
   * Поля кампанийного waitlist: ниша и CRM. Отдельных колонок в landing_leads
   * под них нет, поэтому они дополнительно кладутся в payload, а в product
   * уходит готовая строка для менеджера.
   */
  niche: z.string().trim().max(120).optional().default(''),
  crm: z.string().trim().max(80).optional().default(''),
  /**
   * Оборот обязателен для маркетплейс-воронок, но не для демо-брони: на
   * /demo/* человек бронирует номер или стол, а не выбирает диапазон оборота.
   * Требование вынесено в superRefine ниже, чтобы не менять поведение остальных
   * источников (тесты api-lead фиксируют 400 на пустой оборот с лендинга).
   */
  turnover: z.string().trim().default(''),
  /**
   * Сегментация (миграция 090). Необязательна: старые формы присылают заявку
   * без сегмента, и это не ошибка. Если поле пустое, сервер выводит сегмент из
   * pathname страницы или оборота (`lib/leads/attribution.ts`), а не выдумывает
   * его здесь.
   */
  segment: z.enum(LEAD_SEGMENTS).optional(),
  /** Какой агент/направление интересует (для marketplace и AI-воронок). */
  agent_interest: z.string().trim().max(MAX_AGENT_INTEREST).optional().default(''),
  /** Pathname страницы; обычно выводится из Referer, это fallback. */
  page_path: z.string().trim().max(200).optional().default(''),
  marketplaces: z.array(z.string().trim().max(50)).max(10).optional().default([]),
  product: z.string().trim().max(1000).optional().default(''),
  // Новые поля квалификации из квиза на /ai-agents
  leadSphare: z.string().trim().optional().default(''),
  leadDailyChats: z.string().trim().optional().default(''),
  leadKnowledgeBase: z.string().trim().optional().default(''),
  /**
   * Согласие и UTM: не блокируют отправку формы (пока нет чекбокса на всех
   * формах), но складываются в payload — потом можно доказать, откуда пришёл
   * лид и что человек видел. UTM дополнительно парсим из Referer.
   */
  consent: z.union([z.boolean(), z.string().trim().max(40)]).optional(),
  utm: z.record(z.string(), z.string().trim().max(200)).optional(),
  // Откуда пришла заявка: лендинг главной, страница бесплатного UX-аудита,
  // страница сборки AI-агентов, кампанийный лендинг /ai-agents/clinics-hotels, витрина услуг
  // /web, /developer, тестовая страница голосового администратора /voice или
  // high-ticket блок на /concierge. high_ticket_en — тот же оффер на английском
  // лендинге /en/concierge: одна таблица landing_leads, но воронки в дашборде
  // разные. Поле необязательное с дефолтом 'landing' — старые клиенты и тесты
  // не ломаются, а роут понимает, что аудит-, agents-, agentic-, web-, voice-
  // и high-ticket-лиду не нужен расчёт экономии маркетплейса.
  source: z
    .enum([
      'landing',
      'audit',
      'agents',
      'agentic',
      'web',
      'developer',
      'voice',
      'demo',
      'high_ticket',
      'high_ticket_en',
      'marketplace',
      'waitlist',
    ])
    .optional()
    .default('landing'),
}).superRefine((data, ctx) => {
  const isHighTicket = data.source === 'high_ticket' || data.source === 'high_ticket_en';
  const isAgentic = data.source === 'agentic';
  // Магазин агентов: заявка на товар без цены. Телефон и оборот не спрашиваем —
  // человек выбирает агента и тариф, а не рассказывает про бизнес; контакт
  // (email или Telegram) обязателен, иначе лид некуда отправить.
  const isMarketplace = data.source === 'marketplace';
  // Waitlist /waitlist: ниша, CRM и Telegram-контакт. Телефон и оборот не
  // спрашиваем — это заявка на пилот, а не звонок в отдел продаж.
  const isWaitlist = data.source === 'waitlist';

  // /ai-agents/clinics-hotels собирает email или Telegram вместо телефона: это B2B-аудит,
  // а не заявка на звонок. Контакт всё равно обязателен — иначе лид некуда
  // отправить, даже если имя и описание утечки заполнены.
  if (data.source !== 'web' && !isAgentic && !isMarketplace && !isWaitlist && data.phone.length < 10) {
    ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Укажите телефон' });
  }
  if ((isAgentic || isMarketplace || isWaitlist) && !data.email && !data.telegram) {
    ctx.addIssue({ code: 'custom', path: ['email'], message: 'Укажите email или Telegram' });
  }
  // Демо-бронь, внедрение под ключ и AI-аудит обходятся без оборота: это не
  // магазин и не маркетплейс, а услуга/бронь. Оборот у high-ticket не
  // спрашиваем — для не-IT заказчика лишний вопрос только повышает барьер.
  if (
    data.source !== 'demo' &&
    !isHighTicket &&
    !isAgentic &&
    !isMarketplace &&
    !isWaitlist &&
    !data.turnover
  ) {
    ctx.addIssue({ code: 'custom', path: ['turnover'], message: 'Выберите оборот' });
  }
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

async function saveToSupabase(row: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return { ok: false, error: 'SUPABASE_URL / SUPABASE_SERVICE_KEY не заданы' };

  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { error } = await supabase.from('landing_leads').insert(row);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'сетевая ошибка' };
  }
}

/**
 * Файловый fallback для заявки, которую не принял ни Supabase, ни Telegram.
 *
 * Терять лид нельзя даже при двойном сбое: пишем JSONL в tmp-каталог (он в
 * .gitignore), откуда заявку можно достать руками и переотправить. В лог —
 * отдельный alert, чтобы сбой был виден.
 */
const FALLBACK_DIR = process.env.MONO_LEAD_FALLBACK_DIR || join(process.cwd(), 'tmp-lead-fallback');

function saveFallback(payload: Record<string, unknown>): boolean {
  try {
    mkdirSync(FALLBACK_DIR, { recursive: true });
    appendFileSync(
      join(FALLBACK_DIR, 'leads.jsonl'),
      `${JSON.stringify({ at: new Date().toISOString(), ...payload })}\n`,
      'utf8',
    );
    return true;
  } catch (error) {
    console.error('[lead] fallback write failed:', error instanceof Error ? error.message : error);
    return false;
  }
}

/** UTM и ref из Referer: браузер присылает полный адрес страницы, с которого ушла форма. */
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
  const ip = ipOf(req);
  const limit = await checkRateLimit(`lead:${ip}`, RATE_LIMIT);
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

  // safeParse, а не parse: parse бросает исключение и превращает обычную
  // ошибку пользователя в 500 с деталями реализации в логах.
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { ok: false, error: first?.message ?? 'Проверьте поля формы' },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const savings = savingsForBand(data.turnover);

  // Атрибуция (090): страница — из Referer (query отбрасываем), сегмент —
  // форма → pathname → оборот. Это аналитика, а не права: значения не должны
  // влиять на цены и доступ.
  const pagePath =
    pagePathFrom(req.headers.get('referer')) ?? normalizePagePath(data.page_path);
  const attribution = resolveAttribution({
    segment: data.segment,
    pagePath,
    turnover: data.turnover,
  });
  const agentInterest = normalizeAgentInterest(data.agent_interest);
  // Сбой каталога не роняет заявку: product_id останется null, лид сохранится.
  const productId = await lookupProductId(agentInterest);

  // Заявка с /audit — это запрос на разбор продукта, с /ai-agents — на AI-агента,
  // с /voice — на голосового администратора: площадок у них нет, и
  // «потенциальная экономия маркетплейса» в уведомлении только путала бы.
  // Поэтому заголовок и хвост сообщения зависят от source.
  const isAudit = data.source === 'audit';
  const isAgents = data.source === 'agents';
  const isWeb = data.source === 'web';
  const isVoice = data.source === 'voice';
  const isDemo = data.source === 'demo';
  const isAgentic = data.source === 'agentic';
  // Заявка из магазина агентов: пришёл не с лендинга, а с карточки товара.
  // В уведомлении важно, КАКОЙ агент и тариф выбран.
  const isMarketplace = data.source === 'marketplace';
  const isWaitlist = data.source === 'waitlist';
  // High-ticket: внедрение консьержа под ключ с /concierge или с английского
  // /en/concierge. В заявке нет оборота и площадок — только контакт и запрос
  // на консультацию. Тег source различает страницы, чтобы в дашборде было
  // видно, пришёл лид из русской или английской воронки.
  const isHighTicketEn = data.source === 'high_ticket_en';
  const isHighTicket = isHighTicketEn || data.source === 'high_ticket';
  const title = isHighTicketEn
    ? '💎 High-ticket request (/en/concierge)'
    : isHighTicket
      ? '💎 Заявка на внедрение под ключ (/concierge)'
      : isAudit
        ? '🎯 Заявка на бесплатный UX-аудит (/audit)'
        : isAgents
          ? '🤖 Заявка на AI-агента (/ai-agents)'
          : isAgentic
            ? '🎯 Заявка на AI-аудит (/ai-agents/clinics-hotels)'
            : isWeb
              ? '🌐 Заявка с витрины услуг (/web)'
              : isDemo
                ? '🏨 Бронь с демо-сайта'
                : isVoice
                  ? '🎙️ Заявка на голосового AI-администратора (/voice)'
                  : isWaitlist
                    ? '🛡️ Заявка в пилот getmono.site (/waitlist)'
                    : isMarketplace
                      ? '🛒 Заявка из магазина агентов (/marketplace)'
                      : '🔥 Новая заявка с лендинга mono';
  const lines = [
    `<b>${title}</b>`,
    '',
    `Имя: ${escapeHtml(data.name)}`,
    `Телефон: ${escapeHtml(data.phone || '—')}`,
    `Telegram: ${data.telegram ? escapeHtml(data.telegram) : '—'}`,
    `Email: ${data.email ? escapeHtml(data.email) : '—'}`,
  ];

  // Сегмент и агент — то, по чему менеджер решает, кому звонить. Пустое
  // «unknown» без интереса не печатаем: это шум в уведомлении.
  if (attribution.segment !== 'unknown' || agentInterest) {
    lines.push(
      `Сегмент: ${escapeHtml(attribution.segment)}${agentInterest ? ` · Агент: ${escapeHtml(agentInterest)}` : ''}`,
    );
  }

  // У голосовой заявки нет ни оборота магазина, ни маркетплейсов: в форме
  // компания и тариф. У демо-брони — даты проживания/визита, у high-ticket —
  // контакт и запрос консультации. Печатать «Оборот: —» во всех трёх случаях
  // бессмысленно.
  if (!isVoice && !isDemo && !isHighTicket && !isAgentic && !isMarketplace && !isWaitlist) {
    lines.push(
      `Оборот: ${escapeHtml(turnoverLabel(data.turnover))}`,
      `Сфера: ${data.leadSphare ? escapeHtml(data.leadSphare) : '—'}`,
      `Чаты/день: ${data.leadDailyChats ? escapeHtml(data.leadDailyChats) : '—'}`,
      `База знаний: ${data.leadKnowledgeBase ? escapeHtml(data.leadKnowledgeBase) : '—'}`,
    );
  }

  if (isAudit) {
    lines.push(`Проект: ${data.product ? escapeHtml(data.product) : '—'}`);
  } else if (isAgents) {
    lines.push(`Задача: ${data.product ? escapeHtml(data.product) : '—'}`);
  } else if (isAgentic) {
    lines.push(`Главная утечка: ${data.product ? escapeHtml(data.product) : '—'}`);
  } else if (isWeb) {
    // У заявки с /web нет площадок и нет экономии маркетплейса: там приходят
    // цель по выручке и ссылка на текущий сайт.
    lines.push(`Цель по выручке: ${data.product ? escapeHtml(data.product) : '—'}`);
  } else if (isVoice) {
    lines.push(`Компания и тариф: ${data.product ? escapeHtml(data.product) : '—'}`);
  } else if (isDemo) {
    // Демо-бронь: даты и пожелания гостя. Площадок и экономии здесь нет.
    lines.push(`Даты и пожелания: ${data.product ? escapeHtml(data.product) : '—'}`);
  } else if (isHighTicket) {
    // Формат услуги: видно, что это high-ticket, а не подписка на виджет.
    // У английской формы product уже английский («Turnkey implementation»),
    // поэтому подставляем только если поле пустое.
    lines.push(`Формат: ${data.product ? escapeHtml(data.product) : 'Внедрение под ключ'}`);
  } else if (isWaitlist) {
    // Заявка в пилот: менеджеру нужны ниша и CRM, чтобы понять, подходит ли
    // компания под первые 10 мест. Оборот и площадки здесь не спрашивают.
    lines.push(
      `Ниша: ${data.niche ? escapeHtml(data.niche) : '—'}`,
      `CRM: ${data.crm ? escapeHtml(data.crm) : '—'}`,
    );
  } else if (isMarketplace) {
    // Агент и тариф: в одной строке, потому что это единственное, что нужно
    // менеджеру для ответа. Оборот и площадки у такой заявки не спрашивают.
    lines.push(`Агент и тариф: ${data.product ? escapeHtml(data.product) : '—'}`);
  } else {
    lines.push(
      `Маркетплейсы: ${data.marketplaces.length ? escapeHtml(data.marketplaces.join(', ')) : '—'}`,
      `Товар: ${data.product ? escapeHtml(data.product) : '—'}`,
      '',
      `💰 Потенциальная экономия: ~$${savings.toLocaleString('en-US')}/год`,
    );
  }

  const row = {
    name: data.name,
    phone: data.phone,
    email: data.email || null,
    telegram: data.telegram || null,
    turnover: data.turnover,
    marketplaces: data.marketplaces,
    product: data.product || null,
    // source различает воронки: заявки с главной и с /audit лежат в одной
    // таблице landing_leads, и без колонки их не разделить в дашборде.
    // Требует миграции supabase/migrations/001_add_source.sql.
    source: data.source,
    // Сегментация (090). `unknown` — законное значение: его получают формы,
    // которые ещё не спрашивают размер бизнеса.
    segment: attribution.segment,
    segment_source: attribution.segmentSource,
    agent_interest: agentInterest,
    product_id: productId,
    page_path: pagePath,
    // Для /audit, /ai-agents, /web, /voice, /demo, high-ticket и магазина
    // экономия маркетплейса не считается — площадок у заявки нет, поэтому в БД
    // пишется NULL, а не бессмысленное число.
    calculated_savings:
      isAudit || isAgents || isAgentic || isWeb || isVoice || isDemo || isHighTicket || isMarketplace || isWaitlist
        ? null
        : savings,
    lead_sphere: data.leadSphare,
    lead_daily_chats: data.leadDailyChats,
    lead_knowledge_base: data.leadKnowledgeBase,
    // Согласие и UTM — в payload (колонка JSONB из миграции 021). Отправку не
    // блокируем: если форма не прислала consent, пишем null, а не 400.
    payload: {
      consent: data.consent ?? null,
      utm: { ...utmFrom(req), ...(data.utm ?? {}) },
      // Ниша и CRM нужны для разбора waitlist-заявки; отдельных колонок под
      // них нет, поэтому они живут в JSONB рядом с атрибуцией.
      ...(isWaitlist ? { niche: data.niche, crm: data.crm } : {}),
    },
  };

  const [supabase, telegram] = await Promise.all([saveToSupabase(row), sendToTelegram(lines.join('\n'))]);

  /**
   * Контракт ответа (P0-04). Раньше `ok:true` означал «Telegram ушёл», даже
   * если insert в БД упал: заявка пропадала из истории, а клиент видел успех.
   *
   * Теперь: `ok:true` только если заявка реально сохранена — в БД, в Telegram
   * или в файловый fallback. `persisted` говорит, легла ли она в БД,
   * `delivered` — ушла ли в чат. Если не сработало ничего, сохраняем JSONL на
   * диск (каталог в .gitignore), чтобы заявку можно было достать вручную, и
   * только при отказе диска отвечаем 502.
   */
  const persisted = supabase.ok;
  const delivered = telegram.ok;

  if (!persisted && !delivered) {
    const fallbackSaved = saveFallback({ ...row, telegramText: lines.join('\n') });
    if (!fallbackSaved) {
      console.error('[lead] not saved anywhere', { telegram: telegram.error, supabase: supabase.error });
      return NextResponse.json({ ok: false, error: 'Не удалось отправить заявку' }, { status: 502 });
    }
    console.error('[lead] stored to file fallback', { telegram: telegram.error, supabase: supabase.error });
    return NextResponse.json({ ok: true, persisted: true, delivered: false, fallback: true });
  }

  // Частичный успех не скрываем: заявка сохранена, но один из каналов упал.
  if (!persisted) console.error('[lead] supabase insert failed:', supabase.error);
  if (!delivered) console.error('[lead] telegram failed:', telegram.error);

  return NextResponse.json({ ok: true, persisted, delivered });
}