import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@/utils/supabase/client';
import { isAdminRequest } from '@/lib/admin/auth';
import { accountByToken } from '@/lib/accounts/server';
import { scanUserInput } from '@/lib/ai-guard';

/**
 * РЎРѕС…СЂР°РЅРµРЅРёРµ Р±Р°Р·С‹ Р·РЅР°РЅРёР№ РєР»РёРµРЅС‚Р° РёР· РєР°Р±РёРЅРµС‚Р°.
 *
 * POST /api/dashboard/knowledge
 * { "client_id": "...", "content": "..." }
 *
 * РџРёС€РµРј service_role-РєР»СЋС‡РѕРј: С‚Р°Р±Р»РёС†Р° knowledge_base Р·Р°РєСЂС‹С‚Р° RLS, Р° РєР»РёРµРЅС‚СЃРєРѕРіРѕ
 * РєР»СЋС‡Р° РІ Р±СЂР°СѓР·РµСЂРµ РЅРµС‚.
 *
 * РђР’РўРћР РР—РђР¦РРЇ (Р±С‹Р»Рѕ: РµС‘ РЅРµ Р±С‹Р»Рѕ РІРѕРѕР±С‰Рµ). Р РѕСѓС‚ РїРёСЃР°Р» РІ С‡СѓР¶СѓСЋ Р±Р°Р·Сѓ Р·РЅР°РЅРёР№ РїРѕ
 * client_id РёР· С‚РµР»Р° Р·Р°РїСЂРѕСЃР° service_role-РєР»СЋС‡РѕРј вЂ” С‚Рѕ РµСЃС‚СЊ Р»СЋР±РѕР№ Р°РЅРѕРЅРёРјРЅС‹Р№
 * РїРѕСЃРµС‚РёС‚РµР»СЊ РјРѕРі РїРµСЂРµРїРёСЃР°С‚СЊ РєРѕРЅС‚РµРЅС‚ РР-РєРѕРЅСЃСЊРµСЂР¶Р° Р»СЋР±РѕРіРѕ РєР»РёРµРЅС‚Р° Рё С‚РµРј СЃР°РјС‹Рј
 * СѓРїСЂР°РІР»СЏС‚СЊ РѕС‚РІРµС‚Р°РјРё Р±РѕС‚Р° (prompt poisoning С‡РµСЂРµР· system prompt) Р»РёР±Рѕ СЃС‚РµСЂРµС‚СЊ
 * Р±Р°Р·Сѓ. РўРµРїРµСЂСЊ РґРѕСЃС‚СѓРїРЅС‹ РґРІР° РїСѓС‚Рё:
 *   1. Р°РґРјРёРЅРєР° (HttpOnly-РєСѓРєР° admin_token) вЂ” РјРѕР¶РµС‚ РїРёСЃР°С‚СЊ Р»СЋР±РѕРјСѓ client_id;
 *   2. РєР°Р±РёРЅРµС‚ РєР»РёРµРЅС‚Р° (Authorization: Bearer <token>) вЂ” С‚РѕР»СЊРєРѕ СЃРІРѕР№ client_id,
 *      Р·РЅР°С‡РµРЅРёРµ РёР· С‚РµР»Р° РёРіРЅРѕСЂРёСЂСѓРµС‚СЃСЏ, С‡С‚РѕР±С‹ РЅРµР»СЊР·СЏ Р±С‹Р»Рѕ РїРѕРґСЃС‚Р°РІРёС‚СЊ С‡СѓР¶РѕР№.
 *
 * RLS РІ Supabase Р·РґРµСЃСЊ РЅРµ СЃРїР°СЃР°РµС‚: service_role РµС‘ РѕР±С…РѕРґРёС‚, РїРѕСЌС‚РѕРјСѓ РїСЂРѕРІРµСЂРєР°
 * РѕР±СЏР·Р°РЅР° Р±С‹С‚СЊ РІ РїСЂРёР»РѕР¶РµРЅРёРё.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  client_id: z.string().trim().min(1, 'РќРµ СѓРєР°Р·Р°РЅ РєР»РёРµРЅС‚').max(100).optional(),
  content: z
    .string()
    .min(1, 'Р‘Р°Р·Р° Р·РЅР°РЅРёР№ РЅРµ РјРѕР¶РµС‚ Р±С‹С‚СЊ РїСѓСЃС‚РѕР№')
    .max(200_000, 'РЎР»РёС€РєРѕРј Р±РѕР»СЊС€РѕР№ С‚РµРєСЃС‚ вЂ” СЃРѕРєСЂР°С‚РёС‚Рµ Р±Р°Р·Сѓ Р·РЅР°РЅРёР№')
    .refine((value) => value.trim().length > 0, 'Р‘Р°Р·Р° Р·РЅР°РЅРёР№ РЅРµ РјРѕР¶РµС‚ Р±С‹С‚СЊ РїСѓСЃС‚РѕР№'),
});

function fail(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

/** Bearer-С‚РѕРєРµРЅ РєР°Р±РёРЅРµС‚Р°: С‚Р° Р¶Рµ СЃС…РµРјР°, С‡С‚Рѕ РІ /api/account/*. */
function tokenFrom(request: NextRequest): string | null {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

/**
 * РђРІС‚РѕСЂРёР·Р°С†РёСЏ Р·Р°РїСЂРѕСЃР°. РћС‚РґРµР»СЊРЅРѕРµ РёРјСЏ (`require*`) вЂ” РЅРµ РєРѕСЃРјРµС‚РёРєР°: СЃС‚Р°С‚РёС‡РµСЃРєРёРµ
 * Р°РЅР°Р»РёР·Р°С‚РѕСЂС‹ (РІ С‚.С‡. nextjs-supabase-stripe-security-checker, РїСЂРѕРІРµСЂРєР° A3 РІ CI)
 * РёС‰СѓС‚ РїСЂРѕРІРµСЂРєСѓ РїРѕ РёРјРµРЅРё С…РµР»РїРµСЂР° Рё РёРЅР°С‡Рµ СЃС‡РёС‚Р°СЋС‚ СЂРѕСѓС‚ РѕС‚РєСЂС‹С‚С‹Рј. РЇРІРЅРѕРµ РёРјСЏ
 * РґРµР»Р°РµС‚ РїСЂРѕРІРµСЂРєСѓ РІРёРґРёРјРѕР№ Рё РґР»СЏ С‡РµР»РѕРІРµРєР°, С‡РёС‚Р°СЋС‰РµРіРѕ diff.
 */
async function requireUserAccount(request: NextRequest) {
  if (isAdminRequest(request)) return { kind: 'admin' as const, account: null };
  const account = await accountByToken(tokenFrom(request));
  return account ? { kind: 'account' as const, account } : null;
}

export async function POST(request: NextRequest) {
  const auth = await requireUserAccount(request);

  if (!auth) {
    return fail('РўСЂРµР±СѓРµС‚СЃСЏ РІС…РѕРґ РІ РєР°Р±РёРЅРµС‚ РёР»Рё Р°РґРјРёРЅРєСѓ', 401);
  }

  const admin = auth.kind === 'admin';
  const account = auth.account;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail('РќРµРєРѕСЂСЂРµРєС‚РЅС‹Р№ JSON', 400);
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'РџСЂРѕРІРµСЂСЊС‚Рµ РїРѕР»СЏ', 400);
  }

  // РљР»РёРµРЅС‚ РєР°Р±РёРЅРµС‚Р° РїРёС€РµС‚ С‚РѕР»СЊРєРѕ СЃРІРѕСЋ Р±Р°Р·Сѓ Р·РЅР°РЅРёР№ вЂ” client_id РёР· С‚РµР»Р° РЅРµ
  // РёСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ. РђРґРјРёРЅРєР° РјРѕР¶РµС‚ СѓРєР°Р·Р°С‚СЊ Р»СЋР±РѕРіРѕ РєР»РёРµРЅС‚Р°.
  const clientId = admin ? parsed.data.client_id : account?.id;
  if (!clientId) {
    return fail('РќРµ СѓРєР°Р·Р°РЅ РєР»РёРµРЅС‚', 400);
  }

  if (!admin && parsed.data.client_id && parsed.data.client_id !== clientId) {
    console.warn('[dashboard/knowledge] client_id mismatch rejected', {
      accountId: clientId,
      requested: parsed.data.client_id,
    });
    return fail('РќРµС‚ РґРѕСЃС‚СѓРїР° Рє Р±Р°Р·Рµ Р·РЅР°РЅРёР№ СЌС‚РѕРіРѕ РєР»РёРµРЅС‚Р°', 403);
  }

  const { content } = parsed.data;

  // Р‘Р°Р·Р° Р·РЅР°РЅРёР№ РїРѕРґСЃС‚Р°РІР»СЏРµС‚СЃСЏ РІ СЃРёСЃС‚РµРјРЅС‹Р№ РїСЂРѕРјРїС‚, РїРѕСЌС‚РѕРјСѓ Р·Р°РїРёСЃС‹РІР°РµРј РІ Р»РѕРі
  // РїРѕРїС‹С‚РєСѓ РёРЅСЉРµРєС†РёРё: СЌС‚Рѕ Р»РёР±Рѕ СЃРєРѕРјРїСЂРѕРјРµС‚РёСЂРѕРІР°РЅРЅС‹Р№ РєР°Р±РёРЅРµС‚, Р»РёР±Рѕ РёСЃРїРѕСЂС‡РµРЅРЅС‹Р№
  // РёРјРїРѕСЂС‚. РќРµ Р±Р»РѕРєРёСЂСѓРµРј вЂ” С‚РµРєСЃС‚ РїСЂРёРЅР°РґР»РµР¶РёС‚ РєР»РёРµРЅС‚Сѓ, Р° РїРѕСЃР»РµРґСЃС‚РІРёСЏ РѕРіСЂР°РЅРёС‡РµРЅС‹
  // РµРіРѕ Р¶Рµ Р±РѕС‚РѕРј (РіСЂР°РЅРёС†С‹ РґРѕРІРµСЂРёСЏ РІ СЃРёСЃС‚РµРјРЅРѕРј РїСЂРѕРјРїС‚Рµ, lib/widget-agent.ts).
  const guard = scanUserInput(content);
  if (guard.decision !== 'allow') {
    console.warn('[dashboard/knowledge] knowledge base contains injection patterns', {
      clientId,
      categories: guard.categories,
      score: guard.score,
    });
  }

  try {
    // createServiceClient Р±СЂРѕСЃР°РµС‚ РїРѕРЅСЏС‚РЅСѓСЋ РѕС€РёР±РєСѓ, РµСЃР»Рё env РЅРµ Р·Р°РґР°РЅ: РµС‘
    // Р»РѕРіРёСЂСѓРµРј Рё РѕС‚РґР°С‘Рј РєР»РёРµРЅС‚Сѓ РѕР±С‰РёР№ 500, РЅРµ СЂР°СЃРєСЂС‹РІР°СЏ РґРµС‚Р°Р»Рё РєРѕРЅС„РёРіСѓСЂР°С†РёРё.
    const supabase = createServiceClient();
    const updatedAt = new Date().toISOString();

    const { data, error } = await supabase
      .from('knowledge_base')
      .update({ content, updated_at: updatedAt })
      .eq('client_id', clientId)
      .select('id');

    if (error) {
      console.error('[dashboard/knowledge] update failed:', error.message);
      return fail('РќРµ СѓРґР°Р»РѕСЃСЊ СЃРѕС…СЂР°РЅРёС‚СЊ Р±Р°Р·Сѓ Р·РЅР°РЅРёР№', 500);
    }

    // РЈ РєР»РёРµРЅС‚Р° РјРѕР¶РµС‚ РµС‰С‘ РЅРµ Р±С‹С‚СЊ СЃС‚СЂРѕРєРё Р±Р°Р·С‹ Р·РЅР°РЅРёР№ вЂ” СЃРѕР·РґР°С‘Рј РµС‘. Р•СЃР»Рё
    // client_id РЅРµ СЃСѓС‰РµСЃС‚РІСѓРµС‚, СЃСЂР°Р±РѕС‚Р°РµС‚ РІРЅРµС€РЅРёР№ РєР»СЋС‡, Рё РјС‹ С‡РµСЃС‚РЅРѕ РІРµСЂРЅС‘Рј 500.
    if (!data || data.length === 0) {
      const { error: insertError } = await supabase.from('knowledge_base').insert({
        client_id: clientId,
        content,
        updated_at: updatedAt,
      });

      if (insertError) {
        console.error('[dashboard/knowledge] insert failed:', insertError.message);
        return fail('РќРµ СѓРґР°Р»РѕСЃСЊ СЃРѕС…СЂР°РЅРёС‚СЊ Р±Р°Р·Сѓ Р·РЅР°РЅРёР№', 500);
      }
    }

    return NextResponse.json({ ok: true, updatedAt });
  } catch (error) {
    console.error(
      '[dashboard/knowledge] unexpected error:',
      error instanceof Error ? error.message : error,
    );
    return fail('РќРµ СѓРґР°Р»РѕСЃСЊ СЃРѕС…СЂР°РЅРёС‚СЊ Р±Р°Р·Сѓ Р·РЅР°РЅРёР№', 500);
  }
}
