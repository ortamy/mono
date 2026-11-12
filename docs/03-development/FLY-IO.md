# Переезд на Fly.io

> **Статус: подготовлено, не задеплоено.** Файлы `Dockerfile`, `.dockerignore`,
> `fly.toml` и правки сборки лежат в рабочем дереве и ждут ревью. Ничего не
> закоммичено и не запушено. Render остаётся каноном до отдельного решения.

## Зачем переезд

Render исчерпал лимиты, а сборка занимала ~15 минут: Chromium ставился на каждом
билде, а `next build` после webpack ещё ~6,7 минуты проверял типы. Цель — сборка
5–7 минут и хостинг на [Fly.io](https://fly.io/) без потери функций.

## Что уже изменено (Фаза 1)

| Файл | Изменение | Зачем |
|---|---|---|
| `render.yaml` | `buildCommand: npm ci && npm run build` | убрана установка Chromium (`npx playwright install --with-deps --only-shell chromium`), которая занимала минуты на каждой сборке |
| `render.yaml` | удалён `PLAYWRIGHT_BROWSERS_PATH` | браузеры больше не устанавливаются; переменная указывала в пустой каталог |
| `next.config.mjs` | `typescript: { ignoreBuildErrors: true }` | `next build` больше не запускает tsc; проверка типов перенесена в CI |
| `.github/workflows/ci.yml` | без изменений | `npm run typecheck` уже отдельный шаг и падает раньше сборки |

Chromium нужен только визуальному аудиту аутрича (`OUTREACH_VISUAL=1`), который по
умолчанию выключен. Публичному сканеру (`/api/ai-search/audit`) и сборке сайта
браузер не нужен. Включать аудит без отдельного шага установки браузера нельзя —
порядок возврата описан в комментарии к `OUTREACH_VISUAL` в `render.yaml`.

### Замер сборки

Старый лог CI (`tmp-ci-build.log`): webpack 7,3 мин + TypeScript 6,7 мин +
генерация страниц 1,2 мин — около 15 минут.

Проверка после правок, локально (standalone-сборка, тёплый `node_modules`):

```powershell
$env:NEXT_OUTPUT='standalone'
Measure-Command { npm run build }
```

Результат: **2,6 минуты** — webpack 52 с, `Skipping validation of types`, 225
статических страниц за 19 с. На 2-ядерном раннере GitHub останутся только
webpack и пререндер (≈8,5 минуты), поэтому финальную цифру даст билдер Fly.
Если понадобится гарантированно <7 минут и там — следующий шаг Turbopack
(`next build` без `--webpack`), но это отдельное изменение сборщика, а не
Pre-Flight.

Локальный `npm run build` теперь **не проверяет типы**. Перед пушем:

```powershell
npm run typecheck
npm test
```

## Что подготовлено для Fly.io (Фаза 2)

| Файл | Что делает |
|---|---|
| `Dockerfile` | multi-stage сборка Next.js в `standalone`, финальный образ без `node_modules` целиком и без Chromium |
| `.dockerignore` | не пускает в образ `node_modules`, `.next`, `.git`, `.env*`, логи, временные артефакты |
| `fly.toml` | приложение, регион `fra`, build args для `NEXT_PUBLIC_*`, health check `/api/health/`, одна always-on машина 512 МБ |
| `next.config.mjs` | `output: 'standalone'` включается env `NEXT_OUTPUT=standalone` (Dockerfile), Render продолжает работать через `next start` |

`output: 'standalone'` не включён жёстко: с ним `next start` не поддерживается, и
Render сломался бы до переезда. Dockerfile выставляет `NEXT_OUTPUT=standalone`,
поэтому standalone получает только контейнер. `npm run build:static` по-прежнему
перекрывает вывод на `output: 'export'`.

## Пошаговый деплой

### 1. Установить flyctl

Windows (PowerShell):

```powershell
iwr https://fly.io/install.ps1 -useb | iex
# перезапустить терминал, затем:
flyctl version
```

macOS / Linux:

```bash
curl -L https://fly.io/install.sh | sh
```

Дальше в инструкции используется `flyctl`. Если установщик добавил алиас `fly`,
команды работают и с ним.

### 2. Войти в аккаунт

```powershell
flyctl auth login
# новый аккаунт:
flyctl auth signup
```

У новой организации Fly обычно требует привязанную карту — оплата по факту
потребления, без «free tier навсегда», как у Render.

### 3. Создать приложение

Имя `mono-site` в `fly.toml` — заглушка: имена приложений глобальные. Если оно
занято, выберите своё и замените `app` в `fly.toml`.

```powershell
flyctl apps create mono-site
# если в аккаунте несколько организаций: добавьте --org <slug>
```

Альтернатива — `flyctl launch --no-deploy`: он увидит готовый `Dockerfile` и
`fly.toml`, но может переписать часть настроек. После него проверьте diff
`fly.toml` глазами.

### 4. Проверить fly.toml

Перед деплоем сверить:

- `app` — имя созданного приложения;
- `primary_region = "fra"` — ближайший к текущему Render (Frankfurt); при желании
  другой регион из `flyctl platform regions`;
- `[build.args]` — реальные публичные адреса (см. шаг 5);
- `[[vm]] memory = "512mb"` — как Render starter; при OOM поднять до `1gb`.

### 5. Публичные адреса — это build args, а не секреты

`NEXT_PUBLIC_*` инлайнятся в клиентский бандл **на сборке**. Если поменять их
только в секретах рантайма, canonical, OG и sitemap останутся старыми.

Для тестового прогона:

```toml
[build.args]
  NEXT_PUBLIC_SITE_URL = "https://mono-site.fly.dev"
  NEXT_PUBLIC_CANONICAL_URL = "https://mono-site.fly.dev"
  NEXT_PUBLIC_BASE_PATH = ""
  NEXT_PUBLIC_METRIKA_ID = ""
```

После подключения домена — заменить оба URL на финальный (например
`https://getmono.site`) и выполнить `flyctl deploy` заново. `NEXT_PUBLIC_METRIKA_ID`
можно продублировать в `[env]`, чтобы флаг `metrika` в `/api/health/` был
правдивым; на клиент это не влияет — он берёт значение из сборки.

### 6. Задать секреты

Серверные секреты хранятся только в Fly и приходят в рантайме. В `fly.toml` и
образ они не попадают (`.dockerignore` исключает `.env*`).

Минимум для полного прода (все значения переносятся из Render → **Environment**):

| Переменная | Обязательна | Зачем |
|---|---|---|
| `SUPABASE_URL` | да | Supabase (аккаунты, лиды, платежи, блог) |
| `SUPABASE_SERVICE_KEY` | да | только `service_role`, не anon |
| `TELEGRAM_BOT_TOKEN` | да для заявок | уведомления и HITL |
| `TELEGRAM_CHAT_ID` | да для заявок | общий чат студии |
| `TELEGRAM_WEBHOOK_SECRET` | да для вебхука | fail-closed защита `POST /api/widget/messages/` |
| `OPENROUTER_API_KEY` | да для чата | основной LLM |
| `DEEPSEEK_API_KEY` | рекомендуется | резерв при 402/502 |
| `DEEPSEEK_BASE_URL` | нет | по умолчанию `https://api.deepseek.com` |
| `VIBECODE_API_KEY` | нет | последний резерв агентов |
| `TYPESAFE_API_KEY` | нет | фильтр офтопа, без ключа fail-open |
| `TYPESAFE_API_URL` | нет | адрес шлюза Typesafe |
| `ADMIN_LOGIN` | для `/admin` | логин админки |
| `ADMIN_PASSWORD` | для `/admin` | пароль админки |
| `CRON_SECRET` | да для планировщика | заголовок `x-cron-secret`; тот же секрет в GitHub Secrets |
| `BLOCKBEE_API_KEY` | для криптоплатежей | BlockBee |
| `BLOCKBEE_IPN_SECRET` | для криптоплатежей | подпись уведомлений |
| `BLOCKBEE_DOMAIN_VERIFICATION` | для криптоплатежей | подтверждение домена, отдаётся через `/.well-known/blockbee-verification.txt` |
| `X402_PAY_TO` | для платного audit API | адрес USDC на Base; без него эндпоинт отвечает 503 |
| `RESEND_API_KEY` | для писем | `Sending access` из resend.com |
| `EMAIL_FROM` | для писем | адрес на подтверждённом домене |
| `EMAIL_REPLY_TO` | нет | обратный адрес |
| `EMAIL_ENABLED` | для писем | `1` включает письма, `0` — выключены |

Если в Render Environment есть что-то ещё (`OPENAI_API_KEY`, `VIBECODE_*`,
`VIBECODE_VISION_MODEL`, `AGENTS_VISION_MODEL`, `WIDGET_FREE_MODEL`,
`TELEGRAM_CLIENT_*`, `PAYMENTS_WEBHOOK_NONCE_SECRET`, `AEO_*` и т.п.) — перенесите
как есть: в коде эти переменные опциональны, но их отсутствие меняет поведение
соответствующих функций.

Способ 1 — пакетный импорт (без секретов в истории команд):

```powershell
# 1. Скопируйте из Render → Environment строки KEY=VALUE в tmp/fly.secrets.env.
#    tmp/ уже в .gitignore и исключён из Docker-контекста.
# 2. Импортируйте только строки вида KEY=VALUE:
Get-Content tmp/fly.secrets.env |
  Where-Object { $_ -match '^[A-Za-z_][A-Za-z0-9_]*=' } |
  flyctl secrets import
```

Способ 2 — поштучно:

```powershell
flyctl secrets set SUPABASE_URL="https://xxxx.supabase.co" SUPABASE_SERVICE_KEY="..."
```

Оговорки:

- `flyctl secrets set` перезапускает машины;
- значения с пробелами, `#` и кавычками задавайте поштучно в кавычках, чтобы
  dotenv-парсер не обрезал строку;
- `flyctl secrets list` показывает имена и digest, но не значения;
- `NEXT_PUBLIC_*` **не** добавляйте в секреты — это build args из шага 5.

### 7. Первый деплой

```powershell
flyctl deploy
```

Первый деплой может создать две машины (HA). Для одной:

```powershell
flyctl deploy --ha=false
flyctl machines list
```

Если машин две — `flyctl scale count 1`. `min_machines_running = 1` в
`fly.toml` держит её включённой, чтобы health check и cron не будили сайт с
холодного старта.

Сборка идёт на билдере Fly: `npm ci` + `next build` в standalone, Chromium не
ставится. Образ собирается из `Dockerfile`, кеш слоёв переиспользуется между
деплоями.

### 8. Проверить приложение

```powershell
flyctl status
flyctl logs
curl.exe -sS https://mono-site.fly.dev/api/health/ | ConvertFrom-Json
```

Ожидаемо: `"ok": true`, `checks.supabase = true`, `checks.telegram = true`, флаги
LLM-провайдеров соответствуют заданным ключам. Health check в `fly.toml` стоит на
`/api/health/` со слэшем: у сайта `trailingSlash = true`, и `/api/health` отвечает
308 на `/api/health/`.

Дальше — смоук по живому URL:

- `/`, `/en/`, `/pricing/`, `/agents/`, `/demo/dental-house/`;
- `/robots.txt`, `/sitemap.xml` — canonical и хосты уже новые;
- `/admin/docs` — внутренняя документация собралась из `docs/`;
- `/api/widget/config/` — виджет отвечает 200;
- чат виджета отвечает, заявка приходит в Telegram;
- `/api/ai-search/audit/paid/` без `PAYMENT-SIGNATURE` отдаёт 402 (а не 503).

### 9. Домен, canonical и внешние интеграции

Пока Fly живёт на `*.fly.dev`, canonical указывает туда — это нормально для
тестового прогона, но не для индексации. Перед переключением домена:

```powershell
flyctl certs add getmono.site
flyctl certs add www.getmono.site
flyctl certs show getmono.site
```

`flyctl certs show` покажет A/AAAA (apex) и CNAME (www), которые нужно завести в
DNS. После выпуска сертификата — поменять `[build.args]` на финальные URL,
`flyctl deploy`, затем проверить `curl.exe -I https://getmono.site/`.

После cutover обновить:

- **Telegram webhook** — иначе ответы менеджера продолжат идти на Render:

```powershell
$bot = 'ВСТАВЬТЕ_TELEGRAM_BOT_TOKEN'
$secret = 'ВСТАВЬТЕ_TELEGRAM_WEBHOOK_SECRET'
$payload = @{
  url = 'https://getmono.site/api/widget/messages/'
  secret_token = $secret
} | ConvertTo-Json -Compress

Invoke-RestMethod -Method Post `
  -Uri "https://api.telegram.org/bot$bot/setWebhook" `
  -ContentType 'application/json; charset=utf-8' `
  -Body ([System.Text.Encoding]::UTF8.GetBytes($payload))
```

- **GitHub Secrets** `SITE_URL` — на новый хост (`night-shift.yml`,
  `watchdog.yml`, `watchdog-incidents.yml`, `analytics-retention.yml` читают
  его). Иначе cron продолжит стучаться в Render.
- **`keep-alive.yml`** — в нём URL захардкожен (`BASE_URL`). После ревью
  заменить на новый хост или отключить workflow: Render больше не нужно будить,
  а Fly с `min_machines_running = 1` не засыпает.
- **BlockBee** — callback-URL собирается из `NEXT_PUBLIC_SITE_URL` на сборке
  (`pageUrl()` в `lib/marketplace/checkout.ts`). Новый хост должен быть
  подтверждён в BlockBee: домен верифицируется файлом
  `/.well-known/blockbee-verification.txt` (rewrite уже в `next.config.mjs`),
  значение — `BLOCKBEE_DOMAIN_VERIFICATION`. Если домен остаётся
  `getmono.site`, подтверждение не меняется. Уже выставленные счета Render
  продолжат слать callback на Render — не выключайте его, пока они не закроются.
- **Виджет на своих страницах** — `content/clients/mono-main.json` и
  `content/clients/mono-main-en.json` содержат белый список доменов. Если
  тестируете виджет на `*.fly.dev`, добавьте этот хост; при переезде на
  `getmono.site` список не меняется.
- **Render** — после 24–48 часов стабильной работы: выключить `autoDeploy` или
  suspend-нуть сервис. Не держите два хоста с auto-deploy дольше: оба пишут в
  Supabase (планировщик, действия админки, лиды).

### 10. Масштабирование и логи

```powershell
flyctl logs
flyctl ssh console
flyctl scale memory 1024
flyctl scale count 1
flyctl status
```

Одна машина — обязательное условие текущей архитектуры: файловые fallback'и
(`data/accounts.json`, `tmp-metrics/`, `tmp-demo-leads/`, брони) не разделяются
между машинами, rate limit частично внутрипроцессный. Не увеличивайте `count`
без выноса состояния в Supabase/Redis.

### 11. Откат

```powershell
flyctl releases
flyctl releases rollback <VERSION>
```

Если релиз не откатывается — задеплоить предыдущий образ
(`flyctl deploy --image <образ>`). Аварийный путь — вернуть DNS на Render; он
должен оставаться живым первые сутки после переезда.

## Ограничения Fly, которые нужно помнить

- Диск эфемерный: ISR-кеш и файловые fallback'и теряются при рестарте/деплое.
  Источник правды — Supabase, как и на Render.
- Нет фоновых воркеров: HITL и cron работают через webhook/GitHub Actions.
- Chromium в образе нет: `OUTREACH_VISUAL=1` без отдельного слоя с браузером
  сломает визуальный аудит (модуль грузится динамически и упадёт при запуске).
- 512 МБ рантайма. При OOM в `flyctl logs` — `flyctl scale memory 1024`.

## Чек-лист перед переключением

- [ ] `npm run typecheck` — зелёный (в CI он теперь единственный гейт типов).
- [ ] `npm test` — зелёный.
- [ ] `npm run build` — собирается; локально <7 минут.
- [ ] `flyctl deploy` прошёл, health check зелёный.
- [ ] Секреты заданы, `/api/health/` показывает нужные флаги.
- [ ] Домен и сертификат выпущены, `NEXT_PUBLIC_*` пересобраны.
- [ ] Telegram webhook и GitHub Secrets `SITE_URL` обновлены.
- [ ] BlockBee: домен подтверждён, старые счета закрыты.
- [ ] Render оставлен на сутки как откат, затем выключен.

## Связанные документы

- [Деплой](DEPLOYMENT.md) — текущий Render и переменные окружения.
- [Локальный запуск](SETUP.md)
- [Troubleshooting](TROUBLESHOOTING.md)
