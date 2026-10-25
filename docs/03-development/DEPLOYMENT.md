# Деплой

Проект живёт на двух хостах:

| Хост | Что | Зачем |
|---|---|---|
| **Render** `https://mono-79im.onrender.com` | Node-сервер, полный Next.js | Канон, API, виджет, Supabase, Telegram |
| **GitHub Pages** `https://ortamy.github.io/mono/` | Статический экспорт `out/` | Витрина, зеркало; API нет, `noindex` |

## Render (канон)

### Настройки сервиса

- Тип: **Web Service** из GitHub-репозитория `ortamy/mono`.
- Build: `npm ci && npm run build` (или `npm install && npm run build`).
- Start: `npm start` (`next start`).
- Node: 20.
- Health check: `/`.

Бесплатный инстанс засыпает после ~15 минут простоя: первый посетитель ждёт до
~30 секунд. Это лечится `.github/workflows/keep-alive.yml` (пинг каждые 10 минут
и дневная сводка в Telegram), а не кодом.

### Переменные окружения Render

| Переменная | Обяз. | Зачем |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | да | `https://mono-79im.onrender.com` — canonical, OG |
| `NEXT_PUBLIC_BASE_PATH` | нет | Пусто на своём домене |
| `OPENROUTER_API_KEY` | да для чата | Основной LLM |
| `DEEPSEEK_API_KEY` | рекомендуется | Резерв при 402/502 |
| `DEEPSEEK_BASE_URL` | нет | По умолчанию `https://api.deepseek.com` |
| `TYPESAFE_API_KEY` | нет | Фильтр офтопа; без него fail-open |
| `TELEGRAM_BOT_TOKEN` | да для заявок | Уведомления |
| `TELEGRAM_CHAT_ID` | да для заявок | Общий чат студии |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | нет | Только `service_role`, не anon |
| `ADMIN_LOGIN`, `ADMIN_PASSWORD` | для `/admin` | HttpOnly-сессия |
| `TELEGRAM_WEBHOOK_SECRET` | да для вебхука | Защита `POST /api/widget/messages`; без него роут отвечает 503 (fail-closed). Передать в `setWebhook` как `secret_token` |
| `NEXT_PUBLIC_METRIKA_ID` | нет | Яндекс.Метрика |
| `WIDGET_FREE_MODEL` | нет | Бесплатная модель-страховка демо |

Секреты (`OPENROUTER_API_KEY`, `TELEGRAM_BOT_TOKEN`, `SUPABASE_SERVICE_KEY`,
`ADMIN_PASSWORD`) — только в панели хостинга. В клиентский бандл они не попадают,
потому что без префикса `NEXT_PUBLIC_`.

### Telegram webhook (обязательно для ответов менеджера)

`POST /api/widget/messages/` работает fail-closed: без `TELEGRAM_WEBHOOK_SECRET`
роут отвечает `503`. Порядок:

1. Сгенерировать секрет (PowerShell):

```powershell
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 32
$rng.GetBytes($bytes)
$secret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
$secret
```

2. Render → **Environment** → добавить `TELEGRAM_WEBHOOK_SECRET` = секрет →
   **Save**, дождаться статуса **Live**.
3. Поставить вебхук (токен — значение `TELEGRAM_BOT_TOKEN`):

```powershell
$bot = 'ВСТАВЬТЕ_TELEGRAM_BOT_TOKEN'
$secret = 'ВСТАВЬТЕ_СЕКРЕТ'
$payload = @{
  url = 'https://mono-79im.onrender.com/api/widget/messages/'
  secret_token = $secret
} | ConvertTo-Json -Compress

Invoke-RestMethod -Method Post `
  -Uri "https://api.telegram.org/bot$bot/setWebhook" `
  -ContentType 'application/json; charset=utf-8' `
  -Body ([System.Text.Encoding]::UTF8.GetBytes($payload))
```

4. Проверить:

```powershell
Invoke-RestMethod "https://api.telegram.org/bot$bot/getWebhookInfo" | ConvertTo-Json -Depth 5
```

Должны быть правильный `url` (со слэшем), `pending_update_count: 0` и пустой
`last_error_message`. `POST` на роут без заголовка
`X-Telegram-Bot-Api-Secret-Token` должен отвечать `403`.

Не запускайте одновременно `scripts/telegram-manager.mjs`: он использует
`getUpdates`, а Telegram запрещает polling при установленном вебхуке.

### Ограничения Render Free

- Диск эфемерный: `data/accounts.json`, `tmp-chat/`, `tmp-metrics/`,
  `tmp-demo-leads/` теряются при рестарте/переезде.
- Один инстанс: файловые сессии и метрики не разделяются между инстансами.
- Нет фоновых воркеров: HITL-ответы менеджера работают через webhook или
  отдельный polling-скрипт.

### Миграции перед деплоем

1. Выполнить `supabase/landing_leads.sql` (если база новая).
2. Выполнить `supabase/migrations/001_add_source.sql`.
3. Выполнить `supabase/migrations/002_system_client.sql`.
4. Выполнить `supabase/migrations/003_admin_core.sql` — `accounts`,
   `account_sessions`, `account_chat_logs`, `leads`, `payments`,
   `admin_actions`, `parser_findings`.
5. Выполнить `supabase/migrations/004_security_rls.sql` — RLS, `revoke` для
   `anon`/`authenticated`, гранты `service_role`. Применена на проде 2026-10-25.
6. Только потом деплоить код, который пишет `source`/`chat_logs`.

Иначе заявка уйдёт в Telegram, но не в БД; логи неизвестных ключей потеряются.

## GitHub Pages (статика)

Автоматически: пуш в `main` (кроме чисто `.md`) запускает
`.github/workflows/deploy.yml`:

```text
checkout → node 20 → npm ci → configure-pages → npm run typecheck
→ npm run build:static → touch out/.nojekyll → upload out/ → deploy-pages
```

Локально то же самое:

```bash
npm run build:static
```

Что делает `scripts/build-static.mjs`:

- ставит `STATIC_EXPORT=true` → `output: 'export'`;
- временно уводит серверные роуты `widget`, `account`, `admin` в
  `app/api/_skip_static_export`, иначе экспорт падает на GET-роутах;
- после сборки возвращает их на место;
- перекладывает `out/api/og` → `out/og.png` и выставляет
  `NEXT_PUBLIC_OG_IMAGE=/og.png`.

Переменные сборки Pages:

- `NEXT_PUBLIC_BASE_PATH=/mono` (подкаталог репозитория);
- `NEXT_PUBLIC_SITE_URL=https://ortamy.github.io/mono` (уже с подкаталогом).

В metadata подкаталог не добавлять повторно: получится `/mono/mono/...`.

### Чего на Pages нет

- POST `/api/lead`, `/api/design-lead`, `/api/widget/*` — формы показывают
  fallback «Написать в Telegram».
- Кабинет работает в `mock`-режиме localStorage; данные не уходят на сервер.
- Админка честно пишет «API недоступен».
- Виджет на Pages не подключён к API; для живого чата нужен Render.

## Canonical и SEO

- `CANONICAL_HOST = https://mono-79im.onrender.com` (`lib/site.ts`).
- `buildMetadata()` всегда ставит canonical на Render, даже если сборка идёт на
  Pages.
- Зеркало `github.io` — `noindex, nofollow`, закрыто в `robots.txt`, не в sitemap.
- `NEXT_PUBLIC_SITE_URL` — публичный корень конкретной сборки, с подкаталогом.
- OG: сервер отдаёт `/api/og/`; в статике — `/og.png`.

## Чек-лист выкладки

- [ ] `npm run typecheck` — зелёный.
- [ ] `npm run test` — зелёный.
- [ ] `npm run build` — собирается.
- [ ] Миграции применены **до** кода.
- [ ] Env на Render обновлены (после правки — redeploy).
- [ ] Smoke: `/`, `/demo/dental-house/`, `/pricing/`, `/dashboard/`.
- [ ] Виджет: config 200, чат отвечает, заявка приходит в Telegram.
- [ ] `/api/widget/metrics/daily/` не падает.
- [ ] На Pages открывается главная, формы показывают Telegram-fallback.
- [ ] В логах нет `supabase client failed` / `LLM request failed` без резерва.

## Откат

- Render: redeploy предыдущего коммита.
- Pages: перезапустить workflow на предыдущем коммите.
- Миграции откатывать вручную (SQL), код — первым. Не удалять колонку `source`,
  пока старый код ещё пишет её.

## Связанные документы

- [Troubleshooting](TROUBLESHOOTING.md)
- [Карта системы](../02-architecture/SYSTEM_MAP.md)
- [API](../02-architecture/API_REFERENCE.md)
