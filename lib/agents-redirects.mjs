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
    // /wbdesign был алиасом страницы E-commerce (/mono). Оба направления
    // удалены из навигации, а страницы — из проекта, поэтому старый адрес
    // ведёт на главную, а не на несуществующий /mono.
    moved('/wbdesign', '/'),
    moved('/wbdesign/', '/'),
    // Удалённые направления (реструктуризация навигации 2026-10-29):
    // E-commerce (/mono, /en/mono, /ka/mono, /e-commerce) и Brand
    // (/brand, /en/brand, /ka/brand). Постоянные 301 на главную своей локали,
    // чтобы внешние ссылки и закладки не попадали в 404. Нужны оба варианта
    // пути из-за trailingSlash: source без слэша не матчит /brand/.
    moved('/e-commerce', '/'),
    moved('/e-commerce/', '/'),
    moved('/e-commerce/:path*', '/'),
    moved('/brand', '/'),
    moved('/brand/', '/'),
    moved('/brand/:path*', '/'),
    moved('/en/brand', '/en/'),
    moved('/en/brand/', '/en/'),
    moved('/en/brand/:path*', '/en/'),
    moved('/ka/brand', '/ka/'),
    moved('/ka/brand/', '/ka/'),
    moved('/ka/brand/:path*', '/ka/'),
    moved('/mono', '/'),
    moved('/mono/', '/'),
    moved('/mono/:path*', '/'),
    moved('/en/mono', '/en/'),
    moved('/en/mono/', '/en/'),
    moved('/en/mono/:path*', '/en/'),
    moved('/ka/mono', '/ka/'),
    moved('/ka/mono/', '/ka/'),
    moved('/ka/mono/:path*', '/ka/'),
    // Georgian redirects - forward to Russian equivalent since Ka is WIP
    moved('/ka/blog', '/ru/blog'),
    moved('/ka/blog/', '/ru/blog'),
  ];
}
