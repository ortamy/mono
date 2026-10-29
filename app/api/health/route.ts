import { NextResponse } from 'next/server';

/**
 * Healthcheck для Render и внешнего мониторинга.
 *
 * Раньше /api/health отдавал 404: Render не мог отличить «живой сервис» от
 * «ответил 500», а keep-alive пинговал главную. Здесь только дешёвые проверки
 * без сети и БД: процесс отвечает, конфиг на месте. Секреты не раскрываем —
 * отдаём булевы флаги, а не значения.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const checks = {
    telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
    supabase: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY),
    blockbee: Boolean(process.env.BLOCKBEE_API_KEY || process.env.BLOCKBEE_DOMAIN_VERIFICATION),
    metrika: Boolean(process.env.NEXT_PUBLIC_METRIKA_ID),
  };

  return NextResponse.json(
    {
      ok: true,
      service: 'mono',
      uptime: Math.round(process.uptime()),
      checks,
      ts: new Date().toISOString(),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
