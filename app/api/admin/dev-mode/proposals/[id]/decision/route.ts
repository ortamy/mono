import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { decideDevProposal, type DevDecisionCode } from '@/lib/admin/dev-mode-store';

/**
 * POST /api/admin/dev-mode/proposals/[id]/decision — HITL-гейт Developer Mode.
 *
 * Почему решение принимает сервер, а не лист: в `action_queue` и у
 * мета-оркестратора гейт живёт на сервере (ARCHITECTURE.md §7.7), и здесь тот
 * же принцип. Тело запроса — только `decision` и версия; `before`/`after`,
 * селектор и severity клиент прислать не может, иначе «одобрить» означало бы
 * «применить любой патч».
 *
 * `expectedVersion` — защита от устаревшего диффа: пока лист висел открытым,
 * предложение могло измениться, и решение по старой версии отклоняется (409).
 * Повторный клик после успеха придёт с той же версией и получит 409
 * `ALREADY_DECIDED` — идемпотентность без второго поля состояния.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  decision: z.enum(['approve', 'reject']),
  expectedVersion: z.number().int().min(0, 'Некорректная версия предложения'),
});

const STATUS_BY_CODE: Record<DevDecisionCode, number> = {
  NOT_FOUND: 404,
  CONFLICT: 409,
  ALREADY_DECIDED: 409,
};

/**
 * Проверка источника POST.
 *
 * Кука `admin_token` — HttpOnly и SameSite=Lax, поэтому чужая форма уже не
 * приложит её к запросу. Заголовок `Origin` — вторая линия: если он есть и не
 * совпадает с хостом, это не наша страница. `Origin` у same-origin fetch есть
 * всегда, но отсутствие не считаем ошибкой (curl, серверные вызовы).
 */
function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;

  const host = request.headers.get('host');
  if (!host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  if (!sameOrigin(request)) {
    return NextResponse.json({ ok: false, error: 'Запрос с чужого источника' }, { status: 403 });
  }

  const { id } = await params;
  // Id — не uuid: демо-предложения имеют читаемые ключи. Формат ограничен,
  // чтобы значение нельзя было превратить в путь или шаблон.
  if (!/^[a-z0-9-]{1,64}$/i.test(id)) {
    return NextResponse.json({ ok: false, error: 'Некорректный id предложения' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте решение' },
      { status: 400 },
    );
  }

  const result = decideDevProposal(id, parsed.data.decision, parsed.data.expectedVersion, actor);
  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error,
        code: result.code,
        proposal: result.proposal ?? null,
      },
      { status: STATUS_BY_CODE[result.code] },
    );
  }

  await logAdminAction({
    actor,
    // Отдельные имена, а не `dev_mode.decision`: по журналу должно быть видно,
    // одобрил человек правку или отклонил.
    action: parsed.data.decision === 'approve' ? 'dev_mode.approved' : 'dev_mode.rejected',
    entityType: 'dev_proposal',
    entityId: result.proposal.id,
    details: {
      selector: result.proposal.selector,
      targetPath: result.proposal.targetPath,
      kind: result.proposal.kind,
      severity: result.proposal.severity,
      version: result.proposal.version,
      // Правка применена только в превью — это часть контракта, а не оговорка.
      appliedToProduction: false,
    },
  });

  const response = NextResponse.json({ ok: true, proposal: result.proposal });
  response.headers.set('cache-control', 'no-store');
  return response;
}
