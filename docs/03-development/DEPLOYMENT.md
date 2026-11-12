# Деплой

Проект живёт на одном хосте — Render. GitHub Pages и статическое зеркало не
используются: канонический сайт, API, виджет, Supabase и Telegram работают
только там.

Готовится переезд на Fly.io (Docker + standalone): файлы и пошаговая инструкция
лежат в [FLY-IO.md](FLY-IO.md). До cutover канон — Render, описанный ниже.

| Хост | Что | Зачем |
|---|---|---|
| **Render** `https://mono-79im.onrender.com` | Node-сервер, полный Next.js | Канон, API, виджет, Supabase, Telegram |
| **Fly.io** (подготовлено, не задеплоено) | Docker-образ, Next.js standalone | Целевой хост после ревью — см. [FLY-IO.md](FLY-IO.md) |

## Render (канон)

### Настройки сервиса

- Тип: **Web Service** из GitHub-репозитория `ortamy/mono`.
- Build: `npm ci && npm run build`. Chromium не ставится: публичному сканеру и сборке браузер не нужен, а установка добавляла минуты. Проверка типов вынесена из `next build` в CI (`npm run typecheck`), см. `typescript.ignoreBuildErrors` в `next.config.mjs`.
- Start: `npm start` (`next start`).
- Node: 20.
- Health check: `/`.

Бесплатный инстанс засыпает после ~15 минут простоя: первый посетитель ждёт до
~30 секунд. Это лечится `.github/workflows/keep-alive.yml` (пинг каждые 10 минут
и дневная сводка в Telegram), а не кодом.

### Переменные окружения Render

| Переменная | Обяз. | Зачем |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | да | Публичный корень сборки: `https://mono-79im.onrender.com` или свой домен. Используется для OG/metadataBase |
| `NEXT_PUBLIC_CANONICAL_URL` | нет | Canonical/sitemap/robots и сниппет виджета. Пусто — `https://mono-79im.onrender.com`; на домене укажите `https://<домен>` |
| `NEXT_PUBLIC_BASE_PATH` | нет | Пусто на своём домене |
| `OPENROUTER_API_KEY` | да для чата | Основной LLM |
| `DEEPSEEK_API_KEY` | рекомендуется | Резерв при 402/502 |
| `DEEPSEEK_BASE_URL` | нет | По умолчанию `https://api.deepseek.com` |
| `VIBECODE_API_KEY` | нет | Последний резерв агентов после OpenRouter и DeepSeek |
| `VIBECODE_BASE_URL` | нет | По умолчанию `https://vibecode.moe/v1` |
| `VIBECODE_MODEL` | нет | По умолчанию `gpt-6-sol` |
| `VIBECODE_VISION_MODEL` | нет | Модель зрения на том же шлюзе, по умолчанию `gemini-3-flash-preview`; второй рубеж после OpenRouter |
| `AGENTS_VISION_MODEL` | нет | Модель зрения в OpenRouter, по умолчанию `openai/gpt-4o`; нужен платный баланс |
| `OUTREACH_VISUAL` | нет | `1` включает визуальный аудит аутрича (Playwright + vision). По умолчанию выключен; Chromium в сборке не устанавливается — для включения сначала верните `npx playwright install --with-deps --only-shell chromium` в `buildCommand` |
| `OUTREACH_VISUAL_LIMIT` | нет | Сколько проспектов пакета снимать за запуск (1–5, по умолчанию 2) |
| `OUTREACH_SHOTS_BUCKET` | нет | Бакет скриншотов, по умолчанию `outreach-shots` (создаёт миграция 066) |
| `TYPESAFE_API_KEY` | нет | Фильтр офтопа; без него fail-open |
| `TELEGRAM_BOT_TOKEN` | да для заявок | Уведомления |
| `TELEGRAM_CHAT_ID` | да для заявок | Общий чат студии |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | нет | Только `service_role`, не anon |
| `ADMIN_LOGIN`, `ADMIN_PASSWORD` | для `/admin` | HttpOnly-сессия |
| `CRON_SECRET` | да для планировщика | Заголовок `x-cron-secret` в `POST /api/cron/tasks/`; без него роут 503. Тот же секрет — в GitHub Secrets |
| `RESEND_API_KEY` | для писем | `Sending access` из resend.com; без него доставка выключена |
| `EMAIL_FROM` | для писем | `mono. <hello@mail.getmono.site>` — адрес на подтверждённом домене |
| `EMAIL_REPLY_TO` | нет | Обратный адрес; пусто — Resend подставит `EMAIL_FROM` |
| `EMAIL_ENABLED` | для писем | `1` включает письма «оплата получена»; `0` — выключены (код деплоится раньше DNS). Флаг виден в `/api/health` |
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
2. Выполнить `supabase/migrations/000_legacy_tables.sql` — `clients`,
   `knowledge_base`, `chat_logs`. **Первым:** на чистой базе без него
   `002_system_client.sql` падает, потому что таблицы `clients` ещё нет.
3. Выполнить `supabase/migrations/001_add_source.sql`.
4. Выполнить `supabase/migrations/002_system_client.sql`.
5. Выполнить `supabase/migrations/003_admin_core.sql` — `accounts`,
   `account_sessions`, `account_chat_logs`, `leads`, `payments`,
   `admin_actions`, `parser_findings`.
6. Выполнить `supabase/migrations/004_security_rls.sql` — RLS, `revoke` для
   `anon`/`authenticated`, гранты `service_role`. Применена на проде 2026-10-25.
7. Выполнить `supabase/migrations/005_rate_limits.sql` — общий rate-limit
   (`rate_limits` + RPC `consume_rate_limit`). Применена на проде 2026-10-26;
   до применения работает внутрипроцессный fallback.
8. Только потом деплоить код, который пишет `source`/`chat_logs`.
9. Для текущего кода применить оставшиеся миграции `006`…`026` по порядку.
   `023_widget_booking_reference.sql` создаёт unique-индексы
   `payload->>'reference'` и `payload->>'idempotency_key'`; без него
   идемпотентность Booking Canvas остаётся только файловой, а не в Supabase.
   `024_bookings.sql` создаёт `bookings` и unique-индекс активного слота:
   без него два посетителя могут подтвердить одно время, пока код пишет
   брони в файловый fallback.
   `025_csuite_agents.sql` добавляет C-suite агентов (CEO, CTO, Sales, QA,
   Finance) и по задаче типа `manual` на каждого; скрипт идемпотентный.
   `026_agent_runs.sql` создаёт `agent_runs` для отчётов Agent Command Center:
   без неё кнопка «Запустить» вернёт 502, а карточки продолжат работать.

На существующей базе `000` — no-op: таблицы уже есть, добавляются только
недостающие индексы.

Иначе заявка уйдёт в Telegram, но не в БД; логи неизвестных ключей потеряются.

## Статический экспорт (не для прода)

`npm run build:static` по-прежнему собирает `out/`, но это только локальная
проверка и архив: GitHub Pages отключены, в проде статика не используется.

- ставит `STATIC_EXPORT=true` → `output: 'export'`;
- временно уводит серверные роуты `widget`, `account`, `admin`, `dashboard` в
  `app/api/_skip_static_export`, иначе экспорт падает на GET-роутах;
- после сборки возвращает их на место;
- перекладывает `out/api/og` → `out/og.png` и выставляет
  `NEXT_PUBLIC_OG_IMAGE=/og.png`.

## Canonical и SEO

- `CANONICAL_HOST = https://mono-79im.onrender.com` (`lib/site.ts`).
- `buildMetadata()` всегда ставит canonical на Render.
- `NEXT_PUBLIC_SITE_URL` — публичный корень сборки; на Render —
  `https://mono-79im.onrender.com`, без подкаталога.
- OG: сервер отдаёт `/api/og/`.

## Чек-лист выкладки

- [ ] `npm run typecheck` — зелёный.
- [ ] `npm run test` — зелёный.
- [ ] `npm run build` — собирается.
- [ ] Миграции применены **до** кода.
- [ ] Env на Render обновлены (после правки — redeploy).
- [ ] Smoke: `/`, `/demo/dental-house/`, `/pricing/`, `/dashboard/`.
- [ ] Виджет: config 200, чат отвечает, заявка приходит в Telegram.
- [ ] `/api/widget/metrics/daily/` не падает.
- [ ] В логах нет `supabase client failed` / `LLM request failed` без резерва.

## Откат

- Render: redeploy предыдущего коммита.
- Миграции откатывать вручную (SQL), код — первым. Не удалять колонку `source`,
  пока старый код ещё пишет её.

## Связанные документы

- [Переезд на Fly.io](FLY-IO.md)
- [Troubleshooting](TROUBLESHOOTING.md)
- [Карта системы](../02-architecture/SYSTEM_MAP.md)
- [API](../02-architecture/API_REFERENCE.md)
