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
    // Почта включена только при явном флаге: сам ключ без EMAIL_ENABLED=1
    // ничего не отправляет (см. lib/email/config.ts).
    email: Boolean(
      process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.EMAIL_ENABLED === '1',
    ),
  };

  /**
   * Провайдеры LLM: «настроен», а не «здоров».
   *
   * Живость модели здесь не проверяется — это стоило бы денег на каждом
   * пинге. Здоровье смотрит Watchdog через журнал отказов.
   */
  const llm = {
    openrouter: Boolean(process.env.OPENROUTER_API_KEY),
    deepseek: Boolean(process.env.DEEPSEEK_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY),
    local: Boolean(process.env.LOCAL_LLM_BASE_URL && process.env.LOCAL_LLM_MODEL),
    vibecode: Boolean(process.env.VIBECODE_API_KEY),
  };

  return NextResponse.json(
    {
      ok: true,
      service: 'mono',
      uptime: Math.round(process.uptime()),
      checks,
      llm,
      ts: new Date().toISOString(),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
