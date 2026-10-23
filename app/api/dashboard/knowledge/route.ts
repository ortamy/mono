import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@/utils/supabase/client';

/**
 * Сохранение базы знаний клиента из кабинета.
 *
 * POST /api/dashboard/knowledge
 * { "client_id": "...", "content": "..." }
 *
 * Пишем service_role-ключом: таблица knowledge_base закрыта RLS, а клиентского
 * ключа в браузере нет. В кабинете пока демо-сессия, поэтому client_id приходит
 * из моковых данных; после авторизации его будет подставлять сервер.
 */

const schema = z.object({
  client_id: z.string().trim().min(1, 'Не указан клиент').max(100),
  content: z
    .string()
    .min(1, 'База знаний не может быть пустой')
    .max(200_000, 'Слишком большой текст — сократите базу знаний')
    .refine((value) => value.trim().length > 0, 'База знаний не может быть пустой'),
});

function fail(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail('Некорректный JSON', 400);
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'Проверьте поля', 400);
  }

  const { client_id, content } = parsed.data;

  try {
    // createServiceClient бросает понятную ошибку, если env не задан: её
    // логируем и отдаём клиенту общий 500, не раскрывая детали конфигурации.
    const supabase = createServiceClient();
    const updatedAt = new Date().toISOString();

    const { data, error } = await supabase
      .from('knowledge_base')
      .update({ content, updated_at: updatedAt })
      .eq('client_id', client_id)
      .select('id');

    if (error) {
      console.error('[dashboard/knowledge] update failed:', error.message);
      return fail('Не удалось сохранить базу знаний', 500);
    }

    // У клиента может ещё не быть строки базы знаний — создаём её. Если
    // client_id не существует, сработает внешний ключ, и мы честно вернём 500.
    if (!data || data.length === 0) {
      const { error: insertError } = await supabase.from('knowledge_base').insert({
        client_id,
        content,
        updated_at: updatedAt,
      });

      if (insertError) {
        console.error('[dashboard/knowledge] insert failed:', insertError.message);
        return fail('Не удалось сохранить базу знаний', 500);
      }
    }

    return NextResponse.json({ ok: true, updatedAt });
  } catch (error) {
    console.error(
      '[dashboard/knowledge] unexpected error:',
      error instanceof Error ? error.message : error,
    );
    return fail('Не удалось сохранить базу знаний', 500);
  }
}
