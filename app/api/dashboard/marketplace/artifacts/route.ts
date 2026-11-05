import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import * as store from '@/lib/agents/store';

/**
 * GET /api/dashboard/marketplace/artifacts — пакет клиента для вкладки «Пакет».
 *
 * Аккаунт берётся из сессии, `productId` — только фильтр. Клиент видит лишь
 * свои файлы: запрос всегда содержит `account_id` из сессии, поэтому подставить
 * чужой id в query бесполезно.
 *
 * Содержимое отдаётся вместе с метаданными: файлы маленькие (llms.txt ≤ 8 КБ,
 * JSON-LD — единицы КБ), и отдельный роут на скачивание добавил бы второй
 * контракт доступа ради экономии, которой нет. UI делает Blob-скачивание.
 *
 * `status` — жизненный цикл: `draft` создан агентом, `approved` одобрен в
 * очереди действий, `rejected` отклонён. Клиенту показываем все три, чтобы
 * история не исчезала.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  productId: z.string().uuid('Некорректный productId').optional(),
});

export async function GET(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const parsed = querySchema.safeParse({
    productId: request.nextUrl.searchParams.get('productId') ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте productId' },
      { status: 400 },
    );
  }

  try {
    const artifacts = await store.listAgentArtifacts({
      accountId: account.id,
      ...(parsed.data.productId ? { productId: parsed.data.productId } : {}),
      limit: 60,
    });

    const response = NextResponse.json({
      ok: true,
      artifacts: artifacts.map((artifact) => ({
        id: artifact.id,
        kind: artifact.kind,
        path: artifact.path,
        version: artifact.version,
        status: artifact.status,
        bytes: artifact.bytes,
        sha256: artifact.sha256,
        artifactKey: artifact.artifactKey,
        createdAt: artifact.createdAt,
        // Содержимое — только владельцу и только по сессии. Прогон уже оплачен,
        // файл создан из фактов и одобрение не требуется для чтения.
        content: artifact.content,
      })),
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    console.error(
      '[api/dashboard/marketplace/artifacts]',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      { ok: false, error: 'Не удалось прочитать пакет. Попробуйте позже.' },
      { status: 500 },
    );
  }
}
