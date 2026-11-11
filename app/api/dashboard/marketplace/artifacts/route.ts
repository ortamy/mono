import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import * as store from '@/lib/agents/store';
import { getCatalogItemById } from '@/lib/marketplace/catalog';
import { isOneTimeProduct } from '@/lib/marketplace/purchase-mode';
import { getAccessSnapshot } from '@/lib/marketplace/subscriptions';

/**
 * GET /api/dashboard/marketplace/artifacts — пакет клиента для вкладки «Пакет».
 *
 * Аккаунт берётся из сессии, `productId` — только фильтр. Клиент видит лишь
 * свои файлы: запрос всегда содержит `account_id` из сессии, поэтому подставить
 * чужой id в query бесполезно.
 *
 * Два правила доступа, которые нельзя разносить по разным слоям:
 *   1. **Живая Agent OS.** Готовые файлы (`llms.txt`, `jsonld.json`,
 *      capability-манифест) — часть подписки Agent OS, а не разового отчёта.
 *      Без trial/active/past_due здесь нечего отдавать: иначе пакет уходил бы
 *      клиенту, который купил один отчёт за $49.
 *   2. **Разовый товар — только PDF.** AEO-аудитор продаётся разовым отчётом:
 *      его результат — PDF с проблемами и чек-листом, а не файлы для внедрения.
 *      Даже с Agent OS запрос пакета по этому SKU отклоняется: файлы — продукт
 *      других агентов, и смешивать их с разовым отчётом нельзя.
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

/** Живой период Agent OS: те же статусы, что у запуска агента (grace включён). */
const LIVE_OS_STATES: readonly string[] = ['trial', 'active', 'past_due'];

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

  /*
   * Снимок доступа читаем до каталога и до артефактов: без базы ответ «нет
   * подписки» был бы догадкой, поэтому недоступность проверки — fail closed
   * (503), а не пустой пакет.
   */
  let snapshot: Awaited<ReturnType<typeof getAccessSnapshot>>;
  try {
    snapshot = await getAccessSnapshot(account.id);
  } catch (error) {
    console.error(
      '[api/dashboard/marketplace/artifacts] access snapshot failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return NextResponse.json(
      {
        ok: false,
        code: 'access-unavailable',
        error: 'Не удалось проверить доступ к пакету. Попробуйте позже.',
      },
      { status: 503 },
    );
  }

  if (!snapshot) {
    return NextResponse.json(
      {
        ok: false,
        code: 'access-unavailable',
        error: 'Не удалось проверить доступ к пакету. Попробуйте позже.',
      },
      { status: 503 },
    );
  }

  if (snapshot.blocked) {
    return NextResponse.json(
      { ok: false, code: 'blocked', error: 'Аккаунт заблокирован администратором' },
      { status: 403 },
    );
  }

  const osLive = snapshot.os && LIVE_OS_STATES.includes(snapshot.state);
  if (!osLive) {
    return NextResponse.json(
      {
        ok: false,
        code: 'os-required',
        error: 'Готовые файлы доступны только с активной подпиской Agent OS',
      },
      { status: 403 },
    );
  }

  try {
    /*
     * Разовый SKU не имеет пакета по определению. Проверяем явно, а не полагаемся
     * на пустой `limits.artifacts`: если однажды артефакт для AEO создадут по
     * ошибке, роут не начнёт его раздавать молча.
     */
    if (parsed.data.productId) {
      const product = await getCatalogItemById(parsed.data.productId, {
        includeDraft: true,
        includeInactive: true,
      });
      if (!product) {
        return NextResponse.json(
          { ok: false, code: 'product-not-found', error: 'Товар не найден' },
          { status: 404 },
        );
      }
      if (isOneTimeProduct(product.slug)) {
        return NextResponse.json(
          {
            ok: false,
            code: 'artifacts-not-included',
            error: 'Разовый отчёт содержит только PDF: готовые файлы доступны в Agent OS',
          },
          { status: 403 },
        );
      }
    }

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
