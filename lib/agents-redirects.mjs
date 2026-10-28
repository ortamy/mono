/**
 * Редиректы локали раздела агентов.
 *
 * Канон RU — `/agents` (без /ru). `/ru/agents` и вложенные пути отдаём 301 на
 * `/agents`. Корень `/en` здесь больше не редиректится: это самостоятельная
 * английская главная (app/en/page.tsx), а не алиас лендинга агентов.
 *
 * Файл .mjs, а не .ts: next.config.mjs импортирует его напрямую.
 * Node 20 в GitHub Actions не грузит TypeScript из конфига и валит
 * `npm run build:static` за доли секунды — Pages остаются на старой сборке.
 */

const MOVED_PERMANENTLY = 301;

function moved(source, destination) {
  return { source, destination, permanent: false, statusCode: MOVED_PERMANENTLY };
}

export function agentsRedirects() {
  return [
    moved('/ru/agents', '/agents/'),
    moved('/ru/agents/', '/agents/'),
    moved('/ru/agents/:path*', '/agents/:path*'),
    moved('/wbdesign', '/mono/'),
    moved('/wbdesign/', '/mono/'),
    // Georgian redirects - forward to Russian equivalent since Ka is WIP
    moved('/ka/blog', '/ru/blog'),
    moved('/ka/blog/', '/ru/blog'),
  ];
}
