import { SHOT_PATH_PATTERN, type VisualViewport } from '@/lib/agents/action-types';
import { serviceClient } from '@/lib/store/supabase';

/**
 * Скриншоты проспектов в приватном Supabase Storage.
 *
 * Почему Storage, а не диск и не base64 в payload:
 *   • диск Render эфемерный: после деплоя очередь показывала бы битые картинки;
 *   • base64 в `action_queue.payload` — это +200 КБ JSONB на черновик, который
 *     грузится в список очереди целиком;
 *   • бакет закрытый, а отдаёт картинки только админский роут — URL не утекает
 *     наружу и не истекает, как подписанная ссылка.
 *
 * Путь детерминированный (`prospects/<id>/step1-desktop.jpg`), поэтому повторный
 * запуск перезаписывает те же объекты: до 2 файлов на проспект и никаких
 * сирот, которые никто не удалит.
 */

export const DEFAULT_SHOTS_BUCKET = 'outreach-shots';

export function shotsBucket(): string {
  return process.env.OUTREACH_SHOTS_BUCKET?.trim() || DEFAULT_SHOTS_BUCKET;
}

/**
 * Путь объекта. Шаблон — не косметика: этот же путь читает админский роут по
 * данным из JSONB, поэтому всё, что не совпало с `SHOT_PATH_PATTERN`, обязано
 * отсекаться ещё при записи.
 */
export function shotObjectPath(
  prospectId: string,
  step: number,
  viewport: VisualViewport,
): string {
  const safeId = prospectId.replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
  if (!safeId) throw new Error('некорректный id проспекта для пути скриншота');

  const safeStep = Math.max(1, Math.min(99, Math.floor(step)));
  const path = `prospects/${safeId}/step${safeStep}-${viewport}.jpg`;
  if (!SHOT_PATH_PATTERN.test(path)) {
    throw new Error('путь скриншота не прошёл проверку');
  }
  return path;
}

/**
 * Загрузить скриншот. Возвращает `false`, если Storage недоступен: аудит — не
 * повод ронять пакет, оператор в худшем случае увидит текст без картинок.
 */
export async function uploadShot(path: string, buffer: Buffer): Promise<boolean> {
  if (!SHOT_PATH_PATTERN.test(path)) {
    throw new Error('недопустимый путь скриншота');
  }

  const client = serviceClient();
  if (!client) return false;

  try {
    const { error } = await client.storage.from(shotsBucket()).upload(path, buffer, {
      contentType: 'image/jpeg',
      upsert: true,
      cacheControl: '3600',
    });
    if (error) {
      console.warn('[outreach/visual] screenshot upload failed:', error.message.slice(0, 200));
      return false;
    }
    return true;
  } catch (error) {
    console.warn(
      '[outreach/visual] screenshot upload threw:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return false;
  }
}

/** Скачать скриншот для админского роута. `null` — объекта нет. */
export async function downloadShot(path: string): Promise<Buffer | null> {
  if (!SHOT_PATH_PATTERN.test(path)) {
    throw new Error('недопустимый путь скриншота');
  }

  const client = serviceClient();
  if (!client) return null;

  const { data, error } = await client.storage.from(shotsBucket()).download(path);
  if (error || !data) {
    if (error) {
      console.warn('[outreach/visual] screenshot download failed:', error.message.slice(0, 200));
    }
    return null;
  }

  return Buffer.from(await data.arrayBuffer());
}
