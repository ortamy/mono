import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { logAdminAction } from '@/lib/admin/audit';
import { AccountError, accountById } from '@/lib/accounts/server';
import { featureUnlocked } from '@/lib/agents/intelligence';
import {
  normalizeCompetitors,
  readArtifacts,
  saveCompetitors,
  saveVisualAudit,
} from '@/lib/intelligence/artifacts';
import { runAccountVisualAudit } from '@/lib/intelligence/visual-audit';

/**
 * Админские артефакты уровня интеллекта: визуальный аудит и конкурентные заметки.
 *
 * GET  ?accountId=… — что уже сохранено (для карточки клиента).
 * POST action=audit — снять сайт и сохранить наблюдения.
 * POST action=competitors — заменить список заметок (до 6).
 *
 * Почему отдельный роут, а не поле в `/intelligence`: выдача уровня — мгновенная
 * операция, аудит — 10–15 секунд браузера и платный vision-вызов. Смешав их,
 * админ ждал бы аудит при каждом переключении селекта.
 *
 * Гейт аудита: Mindful и выше. Заметки можно готовить заранее — клиент их не
 * увидит, пока не оплачен Super Smart, но оператор не теряет введённый текст.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const accountQuery = z.string().uuid('Некорректный id аккаунта');

const competitorSchema = z.object({
  name: z.string().trim().min(1).max(80),
  website: z.string().trim().max(500).default(''),
  finding: z.string().trim().min(1).max(320),
});

const postSchema = z.discriminatedUnion('action', [
  z.object({ accountId: accountQuery, action: z.literal('audit') }),
  z.object({
    accountId: accountQuery,
    action: z.literal('competitors'),
    competitors: z.array(competitorSchema).max(6),
  }),
]);

function unauthorized() {
  return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
}

export async function GET(request: NextRequest) {
  if (!adminRequestLogin(request)) return unauthorized();

  const parsed = accountQuery.safeParse(request.nextUrl.searchParams.get('accountId'));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Некорректный id аккаунта' }, { status: 400 });
  }

  try {
    const artifacts = await readArtifacts(parsed.data);
    const response = NextResponse.json({ ok: true, artifacts });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.warn(
      '[api/admin/intelligence/artifacts] read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json({ ok: false, error: 'Не удалось загрузить артефакты' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) return unauthorized();

  const body = await request.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте данные' },
      { status: 400 },
    );
  }

  try {
    const account = await accountById(parsed.data.accountId);
    if (!account) {
      return NextResponse.json({ ok: false, error: 'Аккаунт не найден' }, { status: 404 });
    }

    if (parsed.data.action === 'competitors') {
      const competitors = await saveCompetitors(account.id, normalizeCompetitors(parsed.data.competitors));
      await logAdminAction({
        actor,
        action: 'intelligence_competitors_set',
        entityType: 'account',
        entityId: account.id,
        details: { count: competitors.length, names: competitors.map((item) => item.name) },
      });
      return NextResponse.json({ ok: true, competitors });
    }

    const level = account.intelligenceLevel ?? 'standard';
    if (!featureUnlocked(level, 'visual-audit')) {
      return NextResponse.json(
        { ok: false, error: 'Визуальный аудит доступен с уровня Mindful' },
        { status: 409 },
      );
    }

    const audit = await runAccountVisualAudit({
      accountId: account.id,
      clinicName: account.clinicName,
      domain: account.domain,
      // Браузер и vision не должны держать HTTP-запрос дольше пяти минут.
      deadlineAt: Date.now() + 240_000,
    });
    await saveVisualAudit(account.id, audit);

    await logAdminAction({
      actor,
      action: 'intelligence_visual_audit',
      entityType: 'account',
      entityId: account.id,
      details: {
        findings: audit.findings.length,
        signals: audit.signals.length,
        error: audit.error,
      },
    });

    return NextResponse.json({ ok: true, audit });
  } catch (error) {
    if (error instanceof AccountError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error(
      '[api/admin/intelligence/artifacts]',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось сохранить артефакты аудита' },
      { status: 500 },
    );
  }
}
