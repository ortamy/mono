import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { resolveEntitlementBySlug } from '@/lib/marketplace/entitlements';
import {
  hasPublicHostname,
  IntegrationUrlError,
  isPrivateHostname,
} from '@/lib/integrations/url-policy';
import { normalizeAuditUrl } from '@/lib/site-facts/fetch';
import { escapeHtml, sendTelegram } from '@/lib/telegram';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/dashboard/marketplace/aeo-request — бриф на AEO-аудит.
 *
 * AEO переведён в `assisted`: клиент покупает аудит, но прогон и PDF делает
 * студия в админке. Поэтому кнопка «Запустить» в кабинете заменена этой
 * заявкой. Роут:
 *   1. проверяет сессию и купленный entitlement (чужой аккаунт не закажет
 *      аудит за наш счёт);
 *   2. валидирует публичный http(s)-адрес сайта и до трёх конкурентов;
 *   3. пишет заявку в audit log (durable backup) и отправляет её в Telegram
 *      студии.
 *
 * Отсутствие Telegram не теряет заявку: `admin_actions` остаётся. Если не
 * удалось ни то, ни другое — 503, чтобы клиент не думал, что заявка ушла.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const requestSchema = z.object({
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Адрес слишком длинный'),
  competitors: z
    .array(z.string().trim().min(1, 'Пустой адрес конкурента').max(500, 'Адрес слишком длинный'))
    .max(10, 'Слишком много конкурентов')
    .optional(),
  note: z.string().trim().max(1000, 'Комментарий слишком длинный').optional(),
});

/** Один аккаунт — не чаще пяти заявок в час: защита от повторного клика. */
const RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 5 };

const MAX_COMPETITORS = 3;

/**
 * Публичный http(s)-адрес для будущего прогона.
 *
 * `normalizeAuditUrl` (тот же, что у `/api/aeo-agent/run`) оставляет http как
 * есть: клиника может жить без сертификата, и отказывать ей на этапе заявки
 * незачем. Приватные и односоставные хосты отсекаем здесь, чтобы в Telegram и
 * `admin_actions` не попадал мусор.
 */
function publicSite(raw: string): string {
  const normalized = normalizeAuditUrl(raw);
  const url = new URL(normalized);
  if (isPrivateHostname(url.hostname)) {
    throw new IntegrationUrlError('Внутренние адреса и частные сети запрещены.', 'private_host');
  }
  if (!hasPublicHostname(url.hostname)) {
    throw new IntegrationUrlError('Нужен домен, например clinic.ge.', 'invalid_host');
  }
  url.hash = '';
  return url.toString();
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

export async function POST(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  // Блокировка аккаунта закрывает и заявки: иначе заблокированный клиент
  // продолжал бы создавать работу студии.
  if (account.blocked) {
    return NextResponse.json(
      { ok: false, error: 'Аккаунт заблокирован администратором', code: 'blocked' },
      { status: 403 },
    );
  }

  const limit = await checkRateLimit(`aeo-request:${account.id}`, RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много заявок подряд — попробуйте позже' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте заявку' },
      { status: 400 },
    );
  }

  /**
   * Заявка имеет смысл только для купленного AEO. Без проверки любой аккаунт
   * мог бы бесплатно заказать аудит через тот же роут.
   */
  const entitlement = await resolveEntitlementBySlug(account.id, 'aeo-auditor').catch(
    (error: unknown) => {
      console.warn(
        '[api/dashboard/marketplace/aeo-request] entitlement failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
      return null;
    },
  );
  if (!entitlement) {
    return NextResponse.json(
      {
        ok: false,
        error: 'AEO-аудит не подключён к аккаунту. Оформите тариф в каталоге.',
        code: 'no-entitlement',
      },
      { status: 403 },
    );
  }

  let siteUrl: string;
  try {
    siteUrl = publicSite(parsed.data.url);
  } catch (error) {
    const message =
      error instanceof IntegrationUrlError ? error.message : 'Некорректный адрес сайта';
    return NextResponse.json({ ok: false, error: message, code: 'bad-url' }, { status: 400 });
  }

  const siteOrigin = originOf(siteUrl);
  const seen = new Set<string>([siteOrigin]);
  const competitors: string[] = [];
  const skipped: Array<{ input: string; reason: string }> = [];

  for (const raw of parsed.data.competitors ?? []) {
    try {
      const normalized = publicSite(raw);
      const origin = originOf(normalized);
      if (origin === siteOrigin) {
        skipped.push({ input: raw, reason: 'own_site' });
        continue;
      }
      if (seen.has(origin)) {
        skipped.push({ input: raw, reason: 'duplicate' });
        continue;
      }
      if (competitors.length >= MAX_COMPETITORS) {
        skipped.push({ input: raw, reason: 'limit' });
        continue;
      }
      seen.add(origin);
      competitors.push(normalized);
    } catch {
      skipped.push({ input: raw, reason: 'invalid_url' });
    }
  }

  const note = parsed.data.note?.trim() ?? '';
  const company = account.clinicName.trim() || account.email;

  const lines = [
    '🧭 <b>Заявка на AEO-аудит</b>',
    `Аккаунт: <b>${escapeHtml(company)}</b> · ${escapeHtml(account.email)}`,
    `Сайт: ${escapeHtml(siteUrl)}`,
    competitors.length > 0
      ? `Конкуренты (${competitors.length}): ${competitors.map(escapeHtml).join(', ')}`
      : 'Конкуренты: не указаны',
    note ? `Комментарий: ${escapeHtml(note)}` : 'Комментарий: —',
    `ID аккаунта: <code>${escapeHtml(account.id)}</code>`,
  ];

  const details = {
    productSlug: 'aeo-auditor',
    siteUrl,
    competitors,
    skipped,
    note,
    accountEmail: account.email,
  };

  const [telegram, logged] = await Promise.allSettled([
    sendTelegram(lines.join('\n')),
    logAdminAction({
      actor: 'client',
      action: 'aeo.request',
      entityType: 'account',
      entityId: account.id,
      details,
    }),
  ]);

  const notified = telegram.status === 'fulfilled' && telegram.value.ok;
  const saved = logged.status === 'fulfilled';

  if (!notified && !saved) {
    console.error(
      '[api/dashboard/marketplace/aeo-request] neither telegram nor audit log succeeded',
      telegram.status === 'rejected' ? telegram.reason : telegram.value,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось сохранить заявку. Напишите в поддержку.' },
      { status: 503 },
    );
  }

  const response = NextResponse.json({ ok: true, notified, skipped });
  response.headers.set('cache-control', 'no-store');
  return response;
}
