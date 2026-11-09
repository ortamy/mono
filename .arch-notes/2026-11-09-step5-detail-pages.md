# Шаг 5 — детальные страницы агентов и связок

| | |
|---|---|
| **Статус** | реализовано; typecheck/build/test зелёные |
| **Дата** | 2026-11-09 |
| **Ветка** | `bigbang` |

## 1. Роуты

```
app/agents/[slug]/page.tsx        /agents/:slug        RU
app/en/agents/[slug]/page.tsx     /en/agents/:slug     EN
app/bundles/[slug]/page.tsx       /bundles/:slug       RU
app/en/bundles/[slug]/page.tsx    /en/bundles/:slug    EN
```

- `generateStaticParams()` — live-агенты/связки; `revalidate = 300`, `dynamic = 'force-static'`.
- `getCatalogItemBySlug()` — единственный источник. `draft`/`archived`/неизвестный slug → `notFound()` (404).
- Удалены meta-refresh заглушки `app/agents/*`, `app/en/agents/*`, `app/ka/agents/*`: они перехватывали бы новые slug'и.

## 2. Общий layout

`components/storefront/product-page.tsx`:

```
breadcrumbs → hero (icon, category, H1, summary, delivery)
  → grid: main content + sticky PurchasePanel
      main: «Что решает» → «Что входит» → «Как это работает»
            → состав связки (для bundle) → тарифы → похожие
      aside: цена, срок, CTA
```

- Один компонент на агента и связку; различие — `bundle`-блок и CTA.
- На мобиле панель покупки идёт первой.
- `components/storefront/purchase-panel.tsx` — клиентский остров: цена/срок/CTA и checkout-модалка.
- `components/seo/product-json-ld.tsx` — Product + Offer/AggregateOffer + BreadcrumbList.

### DTO

`lib/marketplace/dto.ts` — `toCatalogProductDto()`. Раньше маппинг жил в API-роуте; теперь его используют и API, и RSC-страница, и модалка. Один источник для `kind`, `deliveryMode`, `bundle`-скидки и тарифов.

### Связка

- Состав: `product.bundleItems` / DTO `bundle.items`.
- Экономия: `bundleSavings()` (15% в сиде).
- Если компонент уже активен: `PurchasePanel` показывает 409-состояние и не открывает модалку; серверный `POST /api/marketplace/orders` всё равно вернёт `BUNDLE_COMPONENT_ACTIVE` 409 при гонке.

## 3. SEO

- `generateMetadata`: title/description из `copy`, canonical своего языка.
- `hreflang`: `ru` ↔ `en` + `x-default` (RU).
- JSON-LD:
  - `Product` с `sku`, `category`, `brand`;
  - `AggregateOffer` только по активным тарифам с ценой > 0 (ноль = «по запросу», не $0);
  - `BreadcrumbList` (Главная → Каталог → товар).
- `app/sitemap.ts`: `/marketplace` убран (301 на `/`), добавлены все live SKU парами RU/EN с alternates.
- `<` экранируется при сериализации JSON-LD.

## 4. OS-gate

`PurchasePanel` на монтировании читает:

- `GET /api/marketplace/access/` → `canBuyAgents`;
- `GET /api/marketplace/entitlements/` → компоненты связки/владение.

Поведение:

| Состояние | Кнопка |
|---|---|
| нет ОС | `<Link href="/pricing?next=<pathname>">Подключить ОС</Link>` |
| гость (401) | «Купить» → модалка сама покажет вход |
| компонент связки активен | 409-блок, покупка запрещена |
| товар уже куплен | «Уже подключено» → `/dashboard/agents` |
| всё ок | «Купить» → `MarketplaceCheckoutModal` |

Ошибка чтения доступа не блокирует покупку: серверный заказ повторно проверяет OS и вернёт `OS_REQUIRED`.

## 5. Редиректы

`lib/agents-redirects.mjs`:

- `/marketplace` → `/`, `/en/marketplace` → `/en/` (301).
- `/agents` → `/`, `/agents/work/*` → `/ai-agents/work/*`, `/agents/pipeline` → `/ai-agents/pipeline/`.
- Удалён `/agents/:path*` — иначе он съедал новые `/agents/[slug]`.
- EN и KA-аналоги обновлены.

## 6. Каталог

Карточка больше не открывает модалку: вся карточка — `Link` на детальную страницу (`/agents/:slug` или `/bundles/:slug`). Модалка осталась только на детальной (`PurchasePanel`). `CatalogBrowser` больше не держит `selected`/`methods`.

## 7. Проверки

| Проверка | Результат |
|---|---|
| `npm run typecheck` | ✅ |
| `npm run build` | ✅ |
| `npm test` | ✅ |
| `tests/marketplace-detail.test.mts` | 69/69 |
| `tests/agents-redirects.test.mts` | 94/94 |

Live-проверки (`next start`, curl):

```
200 /agents/ax-designer/
200 /en/agents/ax-designer/
301 /marketplace/ → /
301 /en/marketplace/ → /en/
301 /agents/ → /
301 /agents/work/case-1/ → /ai-agents/work/case-1/
```

В HTML есть canonical, оба hreflang, Product/BreadcrumbList JSON-LD, цена и CTA.

## 8. Осталось

1. **Связки пока `draft`** — страница `/bundles/[slug]` отдаст 404 до Шага 7 (публикация состава и цены).
2. **`/pricing`** должен принимать `?next=` и возвращать в кабинет/на карточку после оплаты ОС; сейчас ссылка формируется, обработчик `next` проверить.
3. **Старый `app/marketplace/page.tsx`** оставлен, но 301 перекрывает его; удалить вместе с EN-двойником после переноса ссылок из шапки/футера.
4. **Карточки в шапке/футере** всё ещё ведут на `/marketplace` (один лишний 301-хоп); обновить на `/` в Шаге 6.
5. **FAQ на детальной** не выводится: в `copy` нет данных вопросов; добавить контент позже.
