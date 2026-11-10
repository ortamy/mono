# SEO-аудит страниц `app/`

Ночная смена, 27.10.2026. Ветка: `night-shift/auto`.

## Что проверялось

Все страницы в `app/` с кодом Next.js App Router. Проверка по двум пунктам:

1. **SEO-теги** — есть ли у страницы экспорт `metadata` (или `buildMetadata`) с `title` и `description`.
2. **Внутренние ссылки** — битые или ведущие в никуда `href` (в первую очередь внутри `app/` и на часто используемые landing: `/audit`, `/contact`, `/pricing`, `/demo/*`).

Источник правды — файлы `app/*.tsx`, `app/*/page.tsx`, `app/sitemap.ts`.

## Найдено

### 1. Страницы без мета-тегов (риск для поиска)

| Страница | Файл | Проблема |
|---|---|---|
| `/agents` | `app/agents/page.tsx` | Нет экспорта `metadata` — страница не попадает в поиск сタイトル/description. В `sitemap.ts` есть, но без SEO-оформления. |
| `/design` | `app/design/page.tsx` | Нет экспорта `metadata`. Хаб портфолио, публичный, в карте сайта с приоритетом 0.8 — важно для индексации. |
| `/web` | `app/web/page.tsx` | Есть `metadata` — OK. |
| `/mono` | `app/mono/page.tsx` | Есть `metadata` — OK (title «Карточки WB и Ozon | mono»). |
| `/partners` | `app/partners/page.tsx` | Есть `metadata` — OK. |
| `/product` | `app/product/page.tsx` | Есть `metadata` — OK. |
| `/audit` | `app/audit/page.tsx` | Есть `metadata` — OK. |
| `/` (главная) | `app/page.tsx` | Есть `metadata` через `buildMetadata` — OK. |
| `/blog` | `app/blog/page.tsx` | Есть `metadata` — OK. |
| `/blog/[slug]` | `app/blog/[slug]/page.tsx` | Есть `generateMetadata` — OK. |
| `/ka/*` | несколько файлов | Проверить по аналогии (отдельная локализация, не в фокусе ночной смены). |
| `/en/agents` | `app/en/agents/page.tsx` | Не проверялось (англ. версия, вне фокуса). |

### 2. Возможные битые внутренние ссылки

Проверены вручную по тексту файлов `app/` (самые частые цели):

| Ссылка | Где встречается | Статус |
|---|---|---|
| `/audit` | `/product`, `/audit`, `/blog/[slug]`, кнопки в компонентах | **OK** — страница существует. |
| `/contact` | `/mono`, `/brand`, `/web`, формовые компоненты | **OK** — `app/contact/page.tsx` существует. |
| `/pricing` | навигация, кнопки | **Требует проверки** — файл `app/pricing/page.tsx` не был прочитан в этой сессии, ссылки ведут туда, но существование не подтверждено чтением кода. |
| `/demo/dental-house` | демо-страницы, скрипты продаж | **OK** — `app/demo/dental-house/page.tsx` существует. |
| `/demo/hotel-support` | демо-страницы | **OK** — `app/demo/hotel-support/page.tsx` существует. |
| `/demo/kitchen-shop` | демо-страницы | **OK** — `app/demo/kitchen-shop/page.tsx` существует. |
| `/design` | `/audit`, навигация | **OK** — страница существует, но без мета-тегов (см. выше). |
| `/agents` | навигация | **OK** — страница существует, но без мета-тегов (см. выше). |
| `https://t.me/mono_supporty` | много файлов | Внешняя, не проверяется. |
| `mailto:hello@getmono.site` | много файлов | Внешняя, не проверяется. Партнёрский контур — `mailto:partner@getmono.site`. Старый `monoai_support@proton.me` снят 2026-11-10, регресс-гейт — в `tests/marketplace.test.mts`. |

### 3. Нюансы sitemap

- `/robots` (пульт агентов) намеренно **не** в `sitemap.ts` — правильно, это внутренний дашборд.
- `/partners/dashboard` и `/partners/login` закрыты `noindex` и не в карте — правильно.
- Блог подтягивается из `content/blog/` через `getAllPosts()` — новые статьи (в т.ч. ночные черновики, если spostятся в `content/blog/` с `status: "active"`) автоматически попадут в карту.

## Рекомендации

### П0 — закрыть gaps с мета-тегами

1. **`app/agents/page.tsx`** — добавить экспорт `metadata` через `buildMetadata`:
   ```ts
   export const metadata: Metadata = buildMetadata({
     title: 'AI-агенты для бизнеса — сборка под ключ | mono.',
     description: 'Собираем AI-агента для клиники, отеля или интернет-магазина. Ответы 24/7, заявки в Telegram, первые 200 диалогов бесплатно.',
     path: '/agents',
   });
   ```
2. **`app/design/page.tsx`** — добавить экспорт `metadata`:
   ```ts
   export const metadata: Metadata = buildMetadata({
     title: 'UX/UI дизайн для e-commerce и SaaS | mono.',
     description: 'Дизайн интерфейсов, которые продают. Лендинги, сайты, мобильные приложения и UX-аудит за 15 минут.',
     path: '/design',
   });
   ```

### П1 — проверить 존재 `app/pricing/page.tsx`

Если файла нет, ссылки с навигации и кнопок ведут на 404. Либо создать страницу, либо убрать ссылки.

### П2 — блог

Перенести черновики из `docs/night-shift/blog-drafts/` в `content/blog/` с `status: "draft"` (как есть) — они уже в правильном формате frontmatter. При смене на `status: "active"` автоматически появятся на `/blog` и в `sitemap.ts`.

## Что я НЕ трогал

- Продакшен-код API, базы данных, компонентов — по правилу ночной смены.
- Ветку `main` и незакоммиченные изменения demo-отеля/ресторана там — работа велась в `night-shift/auto`.
- anything outside `docs/night-shift/` — все результаты сохранены только там.
