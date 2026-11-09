/**
 * Редиректы локали раздела агентов.
 *
 * Канон RU — `/ai-agents` (без /ru). `/ru/ai-agents` и вложенные пути отдаём 301 на
 * `/ai-agents`. Корень `/en` здесь больше не редиректится: это самостоятельная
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
    // 2026-11-05: канонический адрес раздела переехал с /ai-agents на /ai-agents
    // (новая IA: «AI-агенты для бизнеса»). /ru/ai-agents — исторический алиас
    // локали, теперь он ведёт сразу на новый канон, без цепочки через /ai-agents.
    moved('/ru/ai-agents', '/ai-agents/'),
    moved('/ru/ai-agents/', '/ai-agents/'),
    moved('/ru/ai-agents/:path*', '/ai-agents/:path*'),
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
 * Теперь есть одна страница — /for-small-business с EN-двойником /en/for-small-business, — а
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
    moved('/product', '/for-small-business/'),
    moved('/product/', '/for-small-business/'),
    moved('/product/:path*', '/for-small-business/'),
    // /system — SMB-оффер стал первым уровнем хаба. Оба языковых варианта ведут
    // на своего двойника: англоязычного клиента нельзя уводить на русский хаб.
    moved('/system', '/for-small-business/'),
    moved('/system/', '/for-small-business/'),
    moved('/system/:path*', '/for-small-business/'),
    moved('/en/system', '/en/for-small-business/'),
    moved('/en/system/', '/en/for-small-business/'),
    moved('/en/system/:path*', '/en/for-small-business/'),
  ];
}

/**
 * Реструктуризация URL под новое позиционирование (2026-11-05).
 *
 * Продукт перестал продаваться как «Growth AI Team» / «AI-команда», и IA
 * выровнена под две опоры — Agent OS и AI-агенты для бизнеса. Заодно из адресов
 * убраны сегментные префиксы (/mid-market/*), которые ничего не сообщали
 * клиенту и давали 404 на самом /mid-market (индексной страницы у него нет).
 *
 * Пары RU ↔ EN сохраняют язык: с /en/... нельзя уводить на русский адрес —
 * это отдельное требование tests/agents-redirects.test.mts.
 *
 * Цепочек нет: каждый старый адрес ведёт сразу на финальный, иначе краулер
 * тратит лишний хоп, а вес ссылки теряется на промежуточном редиректе.
 *
 * Статический экспорт (GitHub Pages) redirects() не собирает — там те же адреса
 * обслуживают meta-refresh заглушки с noindex: app/agentic, app/lead-gen,
 * app/solutions, app/mid-market/growth-ai-team и их EN-двойники.
 */
export function positioningRedirects() {
  return [
    /* --------------- /marketplace → /agents (каталог агентов) ---------------- */
    // Шаг 7 (каталог на отдельной странице): полный каталог больше не живёт на
    // главной, у него собственный e-commerce-адрес `/agents`. Старый
    // `/marketplace` ведёт туда же, а не на `/`, иначе внешние ссылки и закладки
    // попадали бы на лендинг студии вместо витрины. Правило стоит первым: иначе
    // его перехватило бы более общее правило ниже.
    moved('/marketplace', '/agents/'),
    moved('/marketplace/', '/agents/'),
    moved('/en/marketplace', '/en/agents/'),
    moved('/en/marketplace/', '/en/agents/'),

    /* ---------------- /agents и /agents/[slug] — раздел каталога ------------ */
    // `/agents` — настоящая страница каталога (app/agents/page.tsx), у неё есть
    // EN-двойник /en/agents. Голые адреса НЕ редиректятся: иначе правило в
    // next.config перехватило бы роут раньше файловой системы и каталог стал бы
    // недоступен. Редиректы остаются только у легаси-поддерева: кейсы ушли на
    // /ai-agents/work/*, пайплайн — на /ai-agents/pipeline.
    // Wildcard `/agents/:path*` не объявляем: он съел бы /agents/<slug>.
    moved('/agents/work', '/ai-agents/'),
    moved('/agents/work/', '/ai-agents/'),
    moved('/agents/work/:path*', '/ai-agents/work/:path*'),
    moved('/agents/pipeline', '/ai-agents/pipeline/'),
    moved('/agents/pipeline/', '/ai-agents/pipeline/'),

    moved('/en/agents/work', '/en/ai-agents/'),
    moved('/en/agents/work/', '/en/ai-agents/'),
    moved('/en/agents/work/:path*', '/en/ai-agents/work/:path*'),
    moved('/en/agents/pipeline', '/en/ai-agents/pipeline/'),
    moved('/en/agents/pipeline/', '/en/ai-agents/pipeline/'),

    moved('/ka/agents', '/ka/ai-agents/'),
    moved('/ka/agents/', '/ka/ai-agents/'),
    moved('/ka/agents/work', '/ka/ai-agents/'),
    moved('/ka/agents/work/', '/ka/ai-agents/'),
    moved('/ka/agents/work/:path*', '/ka/ai-agents/work/:path*'),
    moved('/ka/agents/pipeline', '/ka/ai-agents/pipeline/'),
    moved('/ka/agents/pipeline/', '/ka/ai-agents/pipeline/'),

    /* --------- /agentic → /ai-agents/clinics-hotels (кампанийный) ---------- */
    moved('/agentic', '/ai-agents/clinics-hotels/'),
    moved('/agentic/', '/ai-agents/clinics-hotels/'),
    moved('/en/agentic', '/en/ai-agents/clinics-hotels/'),
    moved('/en/agentic/', '/en/ai-agents/clinics-hotels/'),

    /* ------- /mid-market/* → плоские продуктовые адреса (средний бизнес) --- */
    moved('/mid-market/growth-ai-team', '/revenue-engine/'),
    moved('/mid-market/growth-ai-team/', '/revenue-engine/'),
    moved('/en/mid-market/growth-ai-team', '/en/revenue-engine/'),
    moved('/en/mid-market/growth-ai-team/', '/en/revenue-engine/'),
    moved('/mid-market/customer-ai-team', '/omnichannel-ai/'),
    moved('/mid-market/customer-ai-team/', '/omnichannel-ai/'),
    moved('/en/mid-market/customer-ai-team', '/en/omnichannel-ai/'),
    moved('/en/mid-market/customer-ai-team/', '/en/omnichannel-ai/'),

    /* ------------ /lead-gen → /ai-search (адрес = название продукта) ------- */
    moved('/lead-gen', '/ai-search/'),
    moved('/lead-gen/', '/ai-search/'),
    moved('/lead-gen/:path*', '/ai-search/:path*'),
    moved('/en/lead-gen', '/en/ai-search/'),
    moved('/en/lead-gen/', '/en/ai-search/'),
    moved('/en/lead-gen/:path*', '/en/ai-search/:path*'),

    /* ----- /solutions → /for-small-business (единый хаб разбит по сегментам) */
    moved('/solutions', '/for-small-business/'),
    moved('/solutions/', '/for-small-business/'),
    moved('/solutions/:path*', '/for-small-business/:path*'),
    moved('/en/solutions', '/en/for-small-business/'),
    moved('/en/solutions/', '/en/for-small-business/'),
    moved('/en/solutions/:path*', '/en/for-small-business/:path*'),
  ];
}
