# Шаг 4 — зачистка, Trial и Pre-Flight детальных страниц

| | |
|---|---|
| **Статус** | cleanup + trial реализованы; детальные страницы — план |
| **Дата** | 2026-11-09 |
| **Ветка** | `bigbang` |
| **Проверки** | typecheck ✅ · build ✅ · npm test ✅ |

## 1. Trial при регистрации

`app/api/account/register/route.ts`:

```ts
const { token, account } = await registerAccount(parsed.data);

let trialStarted = false;
try {
  await grantTrial(account.id); // 7 дней + os-entitlement, 1000 кредитов
  trialStarted = true;
} catch (error) {
  // аккаунт важнее trial: регистрация не отменяется
}

return NextResponse.json({ ok: true, token, account, trial: trialStarted });
```

`grantTrial` — RPC `grant_os_trial` (108): создаёт `subscriptions(status='trial', period_end=+7 дней)` и `entitlements(kind='os', sku='os-base')`. Повторный вызов не перезапускает период.

## 2. Что удалено

| Объект | Причина |
|---|---|
| `components/dashboard/crypto-checkout.tsx` | старый биллинг виджета; API `/api/payments/blockbee/create` удалён |
| `components/dashboard/intelligence-checkout.tsx` | аддон Intelligence снесён в 105 |
| `components/dashboard/free-trial-card.tsx` | старый freemium-контур |
| `lib/payments/{activate,checkout,intents,intelligence-activate,intelligence-purchases,checkout-notify}.ts` | stateful-биллинг старой модели |
| `lib/email/deliver-paid.ts`, `templates/aeo-paid.ts` | письма гостевого AEO-счёта |
| `lib/competitor/scan.ts` | платный competitor-addon; API удалён |
| `app/api/cron/{emails,payments-dunning}`, `app/api/admin/payment-intents`, `app/api/competitor-report`, `app/api/dashboard/intelligence/offer` | старые биллинг- и AEO-роуты |
| `.github/workflows/emails-dispatch.yml` | cron удалённого роута |

`/dashboard/settings` и `/dashboard/integrations` теперь `redirect('/dashboard')`: старый `DashboardShell` с `accounts.plan` и моками больше не рендерится.

## 3. Что осталось в `lib/payments`

- `blockbee.ts`, `qr.ts` — вебхук/адрес/QR.
- `plans.ts` — `isAmountSufficient` (порог 95%).
- `sku.ts` — разбор `planId` в токене.
- `addons.ts`, `service-plans.ts` — **каталоги SKU**, ещё используются старым
  AEO-апселлом в `components/lead-gen/*` и типами админки. Это не биллинг-машина;
  удаляются вместе с выкупом этих блоков (следующая зачистка).

## 4. Pre-Flight: `/agents/[slug]` и `/bundles/[slug]`

### Роуты

```
app/agents/[slug]/page.tsx          RU
app/en/agents/[slug]/page.tsx       EN
app/bundles/[slug]/page.tsx         RU
app/en/bundles/[slug]/page.tsx      EN
app/bundles/page.tsx                индекс связок (футер/SEO)
```

`/agents` (голый) → 301 `/`; правило `/agents/:path*` → `/ai-agents/*` **снять**,
иначе карточки уедут в 404. Зарезервировать slug `work`, `new`, `pipeline`, `os-base`.

### Данные

- `lib/marketplace/catalog.ts` — единственный loader: `getCatalogItemBySlug` + `listCatalog`.
- Вынести маппинг `MarketplaceCatalogItem → CatalogProductDto` из route handler в
  `lib/marketplace/dto.ts`, чтобы API, RSC-страница и JSON-LD строились из одного места.
- Страница — server component: metadata/JSON-LD и начальный контент в HTML.
- `generateStaticParams()` по live-товарам, `revalidate = 300`, `dynamicParams = true`;
  неизвестный/`draft`/`archived` slug → `notFound()` (404, не 301).
- Бандл: состав из `marketplace_bundle_items`; `bundleSavings` для экономии;
  `BUNDLE_PROMO_ALLOWED=false`.

### Общий layout

```
components/storefront/product-page.tsx
  ├─ ProductBreadcrumbs (Главная / Каталог / {name})
  ├─ ProductHero (icon, category, H1, summary, price, CTA)
  ├─ две колонки:
  │    main: ProductPain → ProductFeatures → ProductHow → ProductProof → TierTable
  │    aside: PurchasePanel (sticky; цена, «Купить», OS-gate)
  ├─ RelatedProducts / BundleCrossSell
  └─ ProductFaq
```

`ProductPage` принимает `product`, `lang`, `mode: 'agent' | 'bundle'`, `related`,
`children`; страницы агента и связки отличаются только набором секций и CTA.
`PurchasePanel` переиспользует `MarketplaceCheckoutModal` (пока модалка — точка
покупки); после Шага 5 модалку можно оставить как быстрый checkout.

### SEO

- `generateMetadata`: `copy[lang].name/summary`, canonical, hreflang ru/en.
- JSON-LD: `Product` + `Offer` (цена, available), `BreadcrumbList`; в связке —
  `ItemList` состава / `AggregateOffer`.
- Нулевая цена не публикуется как «$0»; `priceCurrency: USD`.
- `/marketplace` и `/agents/[slug]` — 301/канон по Pre-Flight v2 §4.4.
- Хлебные крошки — ссылки на `/` и `/marketplace` (пока он жив) или `/` после 301.

### Проверки

1. `curl` 200 для live-агента, 404 для draft, 301 для `/agents/work/*`.
2. JSON-LD содержит ровно один `Product` с ценой из каталога.
3. `sitemap` включает live-агентов/связки; canonical без query.
4. EN-двойник отдаёт тот же SKU и hreflang.
5. OS-gate: без подписки CTA «Подключить ОС», а не «Купить».
6. Связка: состав, сумма по отдельности, экономия; повторная покупка компонента — 409.

### Открытые вопросы

1. Делаем EN-двойники сразу или only RU в первом релизе?
2. `/marketplace` 301 на `/` до или после появления детальных страниц?
3. FAQ брать из `copy jsonb` (ручной контент) или генерировать из тарифов?
4. Кнопка «Купить» на детальной — модалка или отдельный `/checkout`?
