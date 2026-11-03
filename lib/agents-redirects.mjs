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

/**
 * Снятая заглушка среднего бизнеса → Agent OS.
 *
 * 2026-11-03: пункт меню «Агентная система» (/mid-market/agentic-system) снят,
 * а продукт переехал в колонку «Средний бизнес» под именем Agent OS. Старый
 * адрес — пустая плашка «В разработке» без собственного контента, поэтому
 * держать его самостоятельным URL незачем: он отдаёт 301 на живой лендинг
 * /agent-os, чтобы закладки, внешние ссылки и сниппеты не попадали в тупик и
 * не конкурировали с ним как дубль.
 *
 * Нужны оба варианта пути (со слэшем и без) в каждой локали: сайт канонизирует
 * URL со слэшем (trailingSlash: true в next.config.mjs), и source без слэша не
 * матчит /mid-market/agentic-system/. EN-двойник ведёт на свой адрес: с
 * английской страницы нельзя уводить на русский лендинг.
 *
 * На статическом экспорте (GitHub Pages) этот блок не собирается — там старые
 * адреса обслуживают meta-refresh заглушки app/mid-market/agentic-system и
 * app/en/mid-market/agentic-system (тот же приём, что в app/system).
 */
export function midMarketAgenticRedirects() {
  return [
    moved('/mid-market/agentic-system', '/agent-os/'),
    moved('/mid-market/agentic-system/', '/agent-os/'),
    moved('/en/mid-market/agentic-system', '/en/agent-os/'),
    moved('/en/mid-market/agentic-system/', '/en/agent-os/'),
  ];
}

/**
 * Редиректы лендингов, объединённых в хаб решений.
 *
 * 2026-10-31 два перекрывающихся лендинга продавали одно и то же по частям:
 * /system (SMB-оффер «Система лидов») и /product (длинный лендинг студии).
 * Теперь есть одна страница — /solutions с EN-двойником /en/solutions, — а
 * старые адреса отдают 301, чтобы закладки, внешние ссылки и сниппеты в поиске
 * не попадали в 404 и не конкурировали с хабом как дубли.
 *
 * Живёт в этом файле, хотя имя про агентов: здесь уже лежат неагентские
 * редиректы (/wbdesign, /brand, /mono, /e-commerce), а отдельный модуль
 * заставил бы next.config.mjs держать второй import — ровно та развилка, из-за
 * которой правила перестают находиться.
 *
 * Нужны оба варианта пути (со слэшем и без) и `:path*` для вложенных: сайт
 * канонизирует URL со слэшем (trailingSlash: true), и source без слэша не
 * матчит /product/.
 *
 * На статическом экспорте (GitHub Pages) этот блок не собирается вовсе —
 * redirects() объявлен только для серверной сборки. Там старые адреса
 * обслуживают страницы-заглушки app/system, app/en/system и app/product:
 * meta refresh + noindex, тот же приём, что в app/robots.
 */
export function solutionsRedirects() {
  return [
    // /product — студийный лендинг «сайты и ИИ-агенты под ключ». Его уникальные
    // блоки (freemium, шаблон базы знаний, процесс запуска) переехали на хаб.
    moved('/product', '/solutions/'),
    moved('/product/', '/solutions/'),
    moved('/product/:path*', '/solutions/'),
    // /system — SMB-оффер стал первым уровнем хаба. Оба языковых варианта ведут
    // на своего двойника: англоязычного клиента нельзя уводить на русский хаб.
    moved('/system', '/solutions/'),
    moved('/system/', '/solutions/'),
    moved('/system/:path*', '/solutions/'),
    moved('/en/system', '/en/solutions/'),
    moved('/en/system/', '/en/solutions/'),
    moved('/en/system/:path*', '/en/solutions/'),
  ];
}
