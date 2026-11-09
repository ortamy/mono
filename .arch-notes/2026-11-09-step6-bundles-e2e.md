# Шаг 6 — связки live, FAQ, `next` и E2E биллинга

| | |
|---|---|
| **Статус** | реализовано; typecheck/build/test + E2E зелёные |
| **Дата** | 2026-11-09 |
| **Ветка** | `bigbang` |

## 1. Удалённое легаси

- `app/marketplace/page.tsx` и `app/en/marketplace/page.tsx` удалены; оба адреса
  по-прежнему отдают 301 на `/` и `/en/` из `lib/agents-redirects.mjs`.
- Удалены неиспользуемые компоненты витрины:
  `marketplace-hero.tsx`, `marketplace-hero-search.tsx`, `marketplace-sections.tsx`,
  `catalog-fallback.tsx`, `components/seo/marketplace-json-ld.tsx`.
- Полный каталог перенесён на главную: `<CatalogBrowser lang="ru|en" />` в
  `app/page.tsx` / `app/en/page.tsx`, обёрнут в `Suspense` (читает `?q=`).
- Ссылки «магазин» на главной и `FeaturedAgents` ведут на `#catalog`.
- В шапке/футере ссылки «Магазин» обновлены на `/#catalog` и `/en/#catalog`;
  `FeaturedAgents` и announcement ведут туда же. Промежуточного 301 больше нет.

## 2. FAQ и `/pricing?next`

### FAQ

`MarketplaceDetailCopy` получил `faqTitle` и `faq[]`; на детальной странице
выводится блок `<details>`:

- «Как это работает?»
- «Что входит в Agent OS?»
- «Можно ли купить агента без подписки?»

### `/pricing?next`

`/pricing` и `/en/pricing` получили `OsPurchaseCard`:

- цена `os-base` из каталога ($29/мес), 1000 кредитов;
- кнопка «Купить» открывает `MarketplaceCheckoutModal`;
- `next` читается из query, разрешены только локальные пути (`/...`, не `//`);
- после `granted` модалка вызывает `onCompleted` → `router.push(next)`;
- если ОС уже активна (trial/active), показывается «В окно кабинета» → `next`.

`MarketplaceCheckoutModal` получил `onCompleted?: () => void`; вызывается один
раз при первом `granted` (ref-защита от повторного redirect).

## 3. Связки live

Миграция `supabase/migrations/109_publish_bundles.sql`:

- публикует `bundle-ai-visibility` и `bundle-sales-team` (`status='live'`,
  `delivery_mode='self-serve'`);
- публикует `email-hunter` и `outreach-agent`: без них sales-team не проходит
  `validateBundleItems` (все компоненты должны быть live);
- пересчитывает Standard = −15% от суммы Standard-компонентов;
- Mindful = Standard × 3.5, Super Smart = 0;
- падает, если состав не 3 live-агента или цены нет.

Применено к Supabase и записано в `applied_migrations` (`109`). Фактические цены:

| Связка | Сумма по отдельности | Standard | Экономия |
|---|---:|---:|---:|
| `bundle-ai-visibility` | $297.00 | **$252.45** | $44.55 (15%) |
| `bundle-sales-team` | $397.00 | **$337.45** | $59.55 (15%) |

Build генерирует все четыре страницы:

```
● /bundles/bundle-ai-visibility
● /bundles/bundle-sales-team
● /en/bundles/bundle-ai-visibility
● /en/bundles/bundle-sales-team
```

Проверено curl: 200, состав, цена, экономия, «Купить», OS-gate, JSON-LD.

## 4. E2E биллинга

Файл: `tests/e2e-billing.test.mts`. Запуск только с тестовой Supabase:

```powershell
$env:MARKETPLACE_DB_TESTS='1'; npx tsx tests/e2e-billing.test.mts
```

Сценарий:

1. Регистрация через `POST /api/account/register` → `trial=true`.
2. `GET /api/marketplace/access` → `state=trial`, `canBuyAgents`, кредиты
   `limit=1000`, `used=0`, trial ≈ 7 дней.
3. Заказ `ax-designer` → `grantMarketplaceOrder` (симуляция вебхука) →
   entitlement, повторный webhook = `duplicate`.
4. Второй аккаунт: заказ `bundle-ai-visibility` → grant → 4 установки
   (3 компонента + связка), все entitlements.
5. Аккаунт с `ax-designer` пытается купить связку → **409
   `BUNDLE_COMPONENT_ACTIVE`**.
6. `finally`: удаление тестовых аккаунтов (каскад orders/subscriptions/
   entitlements).

Результат:

```
27 passed, 0 failed
cleanup: deleted 2 test account(s)
```

### Побочный фикс

E2E вскрыл, что `accountToSupabase()` всё ещё писал `plan`,
`plan_started_at`, `plan_expires_at` — колонки удалены в 105, регистрация
падала 500. Поля убраны из INSERT; аккаунт снова создаётся.

## 5. Проверки

| Проверка | Результат |
|---|---|
| `npm run typecheck` | ✅ |
| `npm run build` | ✅ |
| `npm test` | ✅ |
| `tests/e2e-billing.test.mts` | 27/27 (реальная Supabase) |
| `tests/marketplace-detail.test.mts` | 86/86 |
| `tests/marketplace-ui.test.mts` | 146/146 |
| `tests/marketplace.test.mts` | 50/50 |
| `tests/site-header.test.mts` | 198/198 |
| `tests/announcement-banner.test.mts` | 49/49 |

## 6. Доделки после ревью

- `/pricing` и `/en/pricing` переписаны: Agent OS $29/мес, что входит, агенты,
  FAQ, Enterprise-контакт. `OFFER_LADDER` и `IntelligenceSection` со страницы
  убраны; `components/pricing/intelligence-section.tsx` удалён.
- `SettingsPanel` больше не ссылается на удалённый `#intelligence`.
- На главной появился `CatalogJsonLd` (ItemList + Product/AggregateOffer) —
  каталог виден краулеру в сыром HTML, а не только после JS.
- Шапка/футер/анонс ведут на `#catalog`, а не на удалённый `/marketplace`.
- `tests/site-header` обновлён под новую ценовую страницу; `intelligence.test`
  проверяет, что старый блок уровней не вернулся.

## 7. Осталось

1. E2E разрушительный, поэтому не входит в `npm test`; запускается вручную с
   `MARKETPLACE_DB_TESTS=1`.
2. `intelligence`-уровни ещё живут в админке/старом кабинете, хотя страница
   тарифов их больше не продаёт. Удалить вместе со старым DashboardShell.
3. `/pricing` — динамическая страница (`ƒ`) из-за клиентского OS-блока; если
   понадобится полный static, вынести цену/наличие в серверный пропс.
