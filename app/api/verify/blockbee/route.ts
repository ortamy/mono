import { NextResponse } from 'next/server';

/**
 * Подтверждение домена для BlockBee (HTTPS-файл).
 *
 * Зачем: BlockBee принимает `callback` только на домене, подтверждённом в его
 * дашборде. На общем хостинге (onrender.com, vercel.app, herokuapp.com) TXT-запись
 * добавить нельзя — эти домены принадлежат платформе, поэтому остаётся файл:
 * на `https://<домен>/.well-known/blockbee-verification.txt` должен лежать ровно
 * тот текст, что показывает дашборд (`blockbee-verification=<token>`), ответ 200
 * без редиректа.
 *
 * Файл отдаёт этот роут через rewrite в next.config.mjs: путь с точкой в имени
 * нельзя положить в `app/` обычной папкой, а `public/` для таких файлов ведёт
 * себя по-разному на разных хостингах.
 *
 * Токен не секрет (он и есть публичное доказательство контроля над доменом),
 * но живёт в env: при удалении и повторном добавлении домена BlockBee выдаёт
 * новый токен, и менять его нужно без правки кода.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const token = (process.env.BLOCKBEE_DOMAIN_VERIFICATION || '').trim();

  if (!token) {
    // 404 — честнее пустого 200: BlockBee сразу скажет «файл не найден», а не
    // «неверное содержимое», и причина будет видна без догадок.
    return new NextResponse('not configured', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  return new NextResponse(token.endsWith('\n') ? token : `${token}\n`, {
    status: 200,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}
