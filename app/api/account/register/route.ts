import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { AccountError, registerAccount } from '@/lib/accounts/server';
import { setAccountSessionCookie } from '@/lib/accounts/session-cookie';
import { REFERRAL_COOKIE, normalizeReferralCodeOrNull } from '@/lib/affiliate';
import { createReferralForAccount } from '@/lib/partners/server';
import { grantTrial } from '@/lib/marketplace/subscriptions';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * Регистрация self-serve клиента.
 *
 * Роут серверный (Node-рантайм): на GitHub Pages его нет, и клиент
 * (lib/accounts/browser.ts) автоматически уходит в localStorage-мок. На Render
 * и в `next dev` аккаунт создаётся по-настоящему — вместе с ключом `sk_live_…`,
 * который потом понимает /api/widget/config и /api/widget/chat.
 *
 * Партнёрская программа: если в cookie `mono_ref` (её ставит proxy.ts на 30
 * дней) лежит код существующего партнёра, после создания аккаунта появляется
 * `referrals` со статусом active. Cookie одноразовая — после успешной связки
 * удаляем её, чтобы клиент не приписался к партнёру второй раз при повторной
 * регистрации. Ошибка партнёрского шага не отменяет регистрацию: аккаунт важнее
 * статистики.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  email: z.string().trim().min(3).max(190),
  password: z.string().min(8).max(200),
  clinicName: z.string().trim().max(120).optional(),
  /** Запасной путь, если cookie не дошла: код из формы/страницы. */
  ref: z.string().trim().max(24).optional(),
});

/**
 * Антиабьюз: без лимита регистрация позволяет массово создавать аккаунты по
 * 200 бесплатных диалогов и сжигать бюджет LLM (P1 из аудита). 5 попыток на IP
 * за 15 минут: живому человеку хватает, скрипту — нет.
 */
const REGISTER_RATE_LIMIT = { windowMs: 15 * 60 * 1000, max: 5 };

function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

export async function POST(request: NextRequest) {
  const limit = await checkRateLimit(`account:register:${ipOf(request)}`, REGISTER_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { error: 'Слишком много попыток регистрации. Попробуйте позже.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Проверьте email и пароль (минимум 8 символов)' }, { status: 400 });
  }

  const cookieCode = request.cookies.get(REFERRAL_COOKIE)?.value ?? null;
  // Приоритет у cookie: её поставил proxy на входе по ссылке, и она переживает
  // переходы по сайту. Поле в теле — только fallback.
  const refCode = normalizeReferralCodeOrNull(cookieCode) ?? normalizeReferralCodeOrNull(parsed.data.ref);

  try {
    const { token, account } = await registerAccount(parsed.data);

    /*
     * Agent OS trial: 7 дней и 1000 кредитов сразу после регистрации.
     *
     * Best-effort: сбой trial не должен отменять созданный аккаунт — клиент
     * сможет подключить ОС вручную. Но успех фиксируем в ответе, чтобы UI
     * Шага 3 сразу показал «Пробный период», а не «нет подписки».
     */
    let trialStarted = false;
    try {
      await grantTrial(account.id);
      trialStarted = true;
    } catch (trialError) {
      console.error(
        '[api/account/register] trial failed:',
        trialError instanceof Error ? trialError.message : trialError,
      );
    }

    let referral: { id: string; partnerId: string; commissionRate: number } | null = null;
    if (refCode) {
      try {
        referral = await createReferralForAccount(account.id, refCode);
      } catch (referralError) {
        console.error(
          '[api/account/register] referral failed:',
          referralError instanceof Error ? referralError.message : referralError,
        );
      }
    }

    const response = NextResponse.json(
      { ok: true, token, account, referral: Boolean(referral), trial: trialStarted },
      { status: 201 },
    );

    // Кука сессии — для серверной шапки: сразу после регистрации профиль
    // рисуется в первом HTML. Bearer в теле остаётся для клиентского кабинета.
    setAccountSessionCookie(response, token);

    // Куку чистим только когда код действительно применён: иначе партнёрская
    // ошибка лишила бы клиента возможности привязаться при следующей попытке.
    if (referral) {
      response.cookies.set({ name: REFERRAL_COOKIE, value: '', path: '/', maxAge: 0 });
    }

    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[api/account/register]', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Не удалось создать аккаунт' }, { status: 500 });
  }
}
