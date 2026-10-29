# 02 — Данные: схема, аккаунты, лимиты, платежи, ENV

**Дата:** 2026-10-29  
**Роль:** senior backend/data-инженер, аудит **только чтение** (код/миграции/данные не менялись).  
**Область:** `supabase/migrations/000–019`, `supabase/landing_leads.sql`, `lib/accounts/*`,
`lib/payments/*`, `app/api/account/*`, `app/api/payments/blockbee/*`, `app/api/cron/payments-*`,
`app/api/admin/payment-intents|payments|accounts/plan|accounts/block`, `.github/workflows/*`,
`.env.example` / `.env.local` (только имена).

## 0. Что проверено и чем

**Прочитано:** `docs/02-architecture/DATA_MODEL.md`, `API_REFERENCE.md`, `docs/BLOCKBEE_PAYMENTS.md`,
`docs/01-product/PRICING.md`, `docs/03-development/{AGENTS,SETUP,DEPLOYMENT}.md`,
все миграции `000–019`, `supabase/landing_leads.sql`, `data/agent-packages.ts` (WIDGET_PLANS),
код аккаунтов/платежей/cron/admin-роутов.

**Живая проверка (только GET, без INSERT/UPDATE/DELETE):**

| Проверка | Результат |
|---|---|
| PostgREST OpenAPI `GET {SUPABASE_URL}/rest/v1/` (ключ из `.env.local`, host `dqdzvuirdujbquhhrgys.supabase.co`, значения не печатались) | 26 таблиц, состав колонок снят |
| `GET /rest/v1/<t>?select=id&limit=1000` | `accounts=1`, `payments=0`, `payment_intents=10`, `landing_leads=0`, `leads=1`, `clients=2`, `chat_logs=12`, `partners=0`, `commissions=0` |
| `GET /rest/v1/landing_leads?select=<col>&limit=1` по каждой колонке кода | `phone/email/telegram/marketplaces/product/calculated_savings/status/lead_sphere` → **42703 column does not exist**; `contact/goal/website/savings` → есть |
| `GET https://mono-79im.onrender.com/pricing/` | 200, в HTML `$49 / $99 / $199` — совпадает с `WIDGET_PLANS` |
| Единственный аккаунт в проде | `demo@clinic.ge`, `plan=free`, `blocked=false`, `plan_expires_at=null` (id `96f18c64…`, не совпадает с локальным `08108f6f…`) |
| `payment_intents` в проде | 10 строк, все `status=expired` → cron-сверка уже запускалась (вопреки `BLOCKBEE_PAYMENTS.md:209`) |

**Не проверено (честно):** RLS/grants и наличие индексов живьём (PostgREST это не отдаёт; `pg_*`
недоступен без SQL-доступа), фактические env Render (панель недоступна), реальные секреты GitHub
Actions, FK/каскады в живой БД (из OpenAPI не видны), приватные схемы. Выводы о RLS/EНV — по
миграциям и файлам, а не по живому состоянию.

---

## 1. Сводная таблица находок

Приоритеты: **P0** — деньги/данные теряются или доступны не тем; **P1** — рассинхрон схемы, обход
лимитов/подписки, потеря платежа; **P2** — гигиена.

| ID | P | Область | Файл:строка / миграция | Проблема | Воспроизведение / доказательство | Исправление | Оценка |
|---|---|---|---|---|---|---|---|
| D-01 | **P0** | landing_leads, схема | `app/api/lead/route.ts:181-200`; `app/api/widget/lead/route.ts:373-384`; `app/api/widget/chat/route.ts:278-295`; `supabase/landing_leads.sql:8-25`; `migrations/001_add_source.sql` | Код пишет колонки, которых нет в живой таблице: `phone,email,telegram,marketplaces,product,calculated_savings,status,lead_sphere,lead_daily_chats,lead_knowledge_base`. Живая `landing_leads` = `id,created_at,name,contact,turnover,goal,website,source,savings`. **Каждая заявка с лендинга/`/audit`/`/agents`/`/web`/`/voice` и пилотного виджета падает на insert** | Живо: `select=phone` → `42703 column landing_leads.phone does not exist`; `landing_leads` = 0 строк. В логах код пишет `[lead] supabase insert failed`, заявка остаётся только в Telegram | Миграция-020: привести таблицу к модели кода (или код — к живой таблице), перенести `contact→phone`, `goal→product`, `savings→calculated_savings`; добавить `status`, `email`, `telegram`, `marketplaces`; добавить тест «колонки insert ⊆ information_schema» | 0.5–1 день |
| D-02 | **P1** | Подписка | `lib/accounts/types.ts:194-220`; `app/api/widget/chat/route.ts:952-966`; `app/api/widget/config/route.ts:158-172`; `lib/accounts/lifecycle.ts:66-87` | Срок подписки нигде не проверяется: `usageOf` для любого платного плана даёт `exhausted=false`, `limit=Infinity`; `isPlanExpired/planPhaseOf` используются только в админке/метриках. Клиент, заплативший один раз, получает **бессрочный безлимит**; просрочка видна только админу в Telegram (dunning) | Оплатить `start`, дождаться `plan_expires_at < now` (или руками поставить дату в прошлом) → `POST /api/widget/chat` всё равно идёт в LLM без ограничений. Код: в chat/config нет ни `planPhaseOf`, ни `planExpiresAt` | В chat/config: `planPhaseOf({plan, expiresAt})`; `expired`→ либо free-лимит, либо 403 `plan_expired`; cron — авто-блок через grace-период; `usageOf` должен возвращать `paid` с `limit=null` | 0.5 дня |
| D-03 | **P1** | Платежи, гонки | `lib/payments/activate.ts:87-150` | Активация — не транзакция: `findPaymentByNote` → `accountById` → `updateAccountPlan` (+30 дней) → **потом** `createPayment`. Гонка вебхука и cron-сверки: второй процесс успевает прочитать старый `plan_expires_at` до записи платежа первого (или после) → **двойное продление при одной оплате**. Хуже: если `createPayment` падает не по 23505 (нет 017, FK, лимит БД), строки с `note` нет → **каждый повтор BlockBee продлевает подписку ещё на 30 дней** | Два одновременных вызова `activatePlan` с одинаковым `note`: оба проходят `findPaymentByNote→null`; один делает UPDATE плана, второй тоже. При постоянно падающем insert — неограниченное продление на ретраях | Сначала атомарный `insert payments(note)` (unique-индекс 017 — замок), при 23505 → `duplicate`; только после успешного insert — UPDATE плана; лучше одна RPC-транзакция `activate_plan(...)`; добавить счётчик/кап продлений | 0.5–1 день |
| D-04 | **P1** | Лимит free | `app/api/widget/chat/route.ts:232-234,758,952-966,1021`; `lib/accounts/types.ts:194-200` | Лимит 200 «диалогов» считается по `dialog_id`, который **приходит от клиента** (`dialogId` из тела). Один посетитель, меняя `dialog_id`, обходит 200 бесплатных за 200 запросов; лимит 10 req/мин на (key,ip) даёт 600 запросов/час бесплатно. Дополнительно `void appendChatLogs(...)` — запись лога fire-and-forget: при сбое БД счётчик не растёт (fail-open) | Слать `POST /api/widget/chat` с телом `{"dialog_id":"<random>"}` — каждый запрос уникальный диалог, лимит не наступает | Считать серверную сессию (cookie/подписанный session_id), а не клиентский `dialog_id`; инкремент счётчика до вызова LLM и атомарно (RPC/таблица `account_usage`); лог-запись — awaited или через очередь | 0.5–1 день |
| D-05 | **P1** | Потеря платежа | `app/api/payments/blockbee/create/route.ts:216-233`; `app/api/cron/payments-reconcile/route.ts:79-81` | Ошибка записи `payment_intents` **проглатывается**: клиент получает адрес и QR, но счёта в БД нет. Если вебхук потерян (Render free засыпает) — сверке нечего опрашивать, деньги пришли, тариф не включён, алерта нет | Смоделировать отсутствие таблицы 017 / ошибку insert → `create` отвечает 200 с адресом; в `payment_intents` пусто; reconcile ничего не находит | Fail-closed: не показывать адрес без записанного интента (или ретрай + 503); при ошибке — `notifyPaymentProblem` | 2–4 ч |
| D-06 | **P1** | Оплата частями | `app/api/payments/blockbee/callback/route.ts:199-212,197` | Учёт идемпотентности — адрес, а сумма сверяется **по одной транзакции** (`value_coin` из вебхука). Два перевода по $30 на $49 → оба «недоплата», интент закрывается `underpaid`, тариф не включается, деньги «висят». Второй **полный** платёж на уже оплаченный адрес (`note`=адрес) → `duplicate`, второй период не начисляется | Оплатить счёт двумя транзакциями по 50% → активации нет; оплатить дважды по $49 на один адрес → один период | Хранить в интенте накопленную `received_usd` (сумма по txid), активировать при достижении порога; `underpaid` не закрывать навсегда, а держать до истечения; для повторной оплаты — новый счёт | 0.5 дня |
| D-07 | **P1** | Fallback-сторы | `lib/store/supabase.ts:38-81`; `lib/accounts/server.ts:452-502`; `data/accounts.json` (71 КБ) | Два источника истины. При недоступной БД на старте (`probe` fail, окно 30 с) аккаунты/сессии/логи пишутся в файл; когда probe позже успешен и в `accounts` уже есть строки, файловые строки **никогда не мержатся** → клиент не входит, сессия «испарилась». `seedSupabaseFromFileOnce` копирует локальный `data/accounts.json` (6 аккаунтов, 219 логов, 14 токенов сессий, scrypt-хеши) в **любую** настроенную Supabase, если таблица пуста | Запустить dev с прод-Supabase и пустой `accounts` → в прод уедут тестовые аккаунты с паролями и логами; обратный сценарий — аккаунт, созданный в файловом режиме, невидим после включения Supabase | Один источник истины (только БД); seed — отдельный одноразовый скрипт с вайтлистом; запретить seed при `NODE_ENV=production`; убрать файловый стор аккаунтов из прода | 1 день |
| D-08 | **P1** | PII / retention | `data/leads.json` (61 КБ), `tmp-demo-leads/leads.jsonl` (`app/api/widget/lead/route.ts:139,196-208`), `account_chat_logs`, `leads`, `landing_leads`; `app/api/account/*` | Нет удаления аккаунта (в `app/api/account/` только `login/logout/me/key/integrations/register`) → каскады 003/006/017 не срабатывают никогда; телефоны и тексты диалогов хранятся бессрочно; на диске лежат реальные заявки (`data/leads.json`), резервный файл заявок и полный журнал (усечён до 2000 символов, но это PII посетителей). Заметок о 152-ФЗ/GDPR/ретеншене в коде нет | `grep -r "deleteAccount"` → 0 совпадений; в `data/leads.json` — телефоны; `pruneLogs` режет только файловый стор по 500 записей, в Supabase ретеншена нет | `DELETE /api/account` (или админский) с каскадным удалением/анонимизацией; cron-ретеншен: `chat_logs/account_chat_logs` 90–180 дней, `tmp-*`/`data/leads.json` — запретить в проде; политика хранения в docs | 1–2 дня |
| D-09 | **P1** | Схема/миграции | `supabase/landing_leads.sql`; нет таблицы `schema_migrations`; порядок только в `DATA_MODEL.md:298-323` | Нет учёта применённых миграций: фактический рассинхрон уже случился (D-01). `create table if not exists` не исправляет существующую таблицу — `001` добавил только `source`, остальные колонки «потерялись» | Живая схема `landing_leads` ≠ DDL. Аналогично нельзя доказать, применены ли 004/019 (RLS) | Ввести `schema_migrations` + идемпотентные `ALTER ... ADD COLUMN IF NOT EXISTS` на каждую колонку; добавить CI-проверку «код ⊆ живая схема» (OpenAPI snapshot) | 0.5 дня + разово 0.5 |
| D-10 | **P2** | Платежи, комиссии | `lib/payments/activate.ts` (нет вызова), `app/api/admin/accounts/plan/route.ts:184` | Партнёрская комиссия создаётся **только** при ручной активации в админке; крипто-активация (`activatePlan`) её не создаёт. Партнёр, приведший клиента, который платит криптой, не получает ничего | `grep createCommissionForPayment` → только admin/plan/route.ts | Вызвать `createCommissionForPayment` в `activatePlan` (после `createPayment`), с учётом валюты | 2–4 ч |
| D-11 | **P2** | Деньги/валюта | `lib/partners/server.ts:828-900`; `app/api/admin/accounts/plan/route.ts:47-48,192-206` | Комиссия = 20% от `amount` без учёта `currency`: платёж 200 GEL даёт комиссию «$40» (в Telegram `$${amount}`, в `commissions.amount` — просто число). `commissions`/`partners.balance` не хранят валюту | Активировать тариф с `currency=GEL, amount=200` → комиссия 40, отчёт смешивает GEL и USD | Хранить `currency` в `commissions/payments` и пересчитывать в одну базовую валюту; в Telegram печатать валюту | 2–4 ч |
| D-12 | **P2** | UI лимитов | `lib/accounts/types.ts:210-219`; `components/dashboard/dashboard-shell.tsx:199`; `components/dashboard/overview-panel.tsx:242` | Для платного аккаунта `usage.remaining=0`, `limit=200`: кабинет показывает «осталось 0 из 200» платящему клиенту (хотя фактически безлимит) | Войти под `start/growth` → бейдж/прогресс «0 из 200» | `AccountUsage` с `unlimited: true`, `remaining: null`; UI — «Безлимит» | 1–2 ч |
| D-13 | **P2** | Блокировка | `app/api/widget/chat/route.ts:942`, `app/api/widget/lead/route.ts:269`, `app/api/widget/config/route.ts:129-172` | `blocked` проверяется в chat и lead, но **не в config**: заблокированный виджет всё равно открывает окно и показывает приветствие. Непроблема для утечек, но несогласованное поведение | Заблокировать аккаунт → `GET /api/widget/config` → 200 с конфигом | Одинаковый guard в config (403/флаг `blocked`) | 1 ч |
| D-14 | **P2** | Сессии | `migrations/003_admin_core.sql:38-45`; `lib/accounts/server.ts:754-778` | `account_sessions` без TTL: токен живёт вечно, вход на каждом устройстве добавляет строку, старые не чистятся. Утечка токена = вечный доступ | Токен из `login` работает через год; в файловом сторе — то же | `expires_at` + проверка/SQL-очистка; ограничить число сессий | 2–4 ч |
| D-15 | **P2** | Производительность | `lib/accounts/server.ts:536-554` | `listSupabaseAdmins` грузит **все** строки `account_chat_logs` (`client_id, dialog_id`) без фильтра/лимита на каждый показ списка клиентов — память и время растут с журналом | Открыть `/admin` при 100k логов | `count(distinct dialog_id) group by client_id` через RPC/представление; ограничить периодом | 2–4 ч |
| D-16 | **P2** | Регистрация/демо | `lib/accounts/server.ts:623-646,715-724` | Гонка `ensureDemoAccount`/демо-логина: два параллельных запроса не находят демо и оба вставляют → уникальный `email` даёт 23505 → 500 (в `ensureDemoAccount` 23505 не маппится) | Два параллельных `POST /api/account/login` с демо-паролем на пустой БД | `insert ... on conflict (email) do nothing` + повторное чтение | 1–2 ч |
| D-17 | **P2** | ENV / дефолты | `.env.example`; `lib/payments/blockbee.ts:33-38`; `lib/widget-agent.ts`; `lib/meta.ts`; `lib/education.ts`; `lib/blog-ai.ts` | В `.env.example` отсутствуют реально читаемые в app/lib переменные: `WIDGET_FREE_MODEL`, `NEXT_PUBLIC_OG_IMAGE`, `NEXT_PUBLIC_GITHUB_REPO`, `NEXT_PUBLIC_DEMO_URL`, `AGENTS_CONTENT_MODEL`, `BLOG_LLM_MODEL`, `BLOG_CRITIC_MODEL`, `DEEPSEEK_MODEL`, `INTEGRATIONS_ALLOW_LOCAL`, `MONO_*` (9 сторов), `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY`. `NEXT_PUBLIC_SUPABASE_*` читаются мёртвой `createSupabaseClient()` (`utils/supabase/client.ts:42-51`) | `git diff` имён из `grep process.env` и `.env.example` | Дополнить пример; удалить мёртвый клиент; пометить server-only | 2–4 ч |
| D-18 | **P2** | ENV локально | `.env.local` (13 имён) | Нет `CRON_SECRET`, `BLOCKBEE_*`, `TELEGRAM_WEBHOOK_SECRET` — локально нельзя проверить ни сверку, ни крипто-оплату, ни вебхук менеджера; `.env.example` содержит `BLOCKBEE_DOMAIN_VERIFICATION`, которого нет в локали (это ок) | Список имён `.env.local` | Добавить dev-заглушки в `.env.example`/README, mock BlockBee уже есть (`scripts/blockbee-mock.mjs`) | 1 ч |
| D-19 | **P2** | Подпись вебхука | `app/api/payments/blockbee/callback/route.ts:65-82,135`; `lib/payments/blockbee.ts:254-280` | Для POST подписывается **только тело**: query-параметр `t` (токен счёта) не покрыт подписью. Валидно подписанное тело можно переотправить с другим `t` (нужна утечка подписи). Для GET подписан полный URL — там ок | Переслать реальный POST-вебхук, заменив `?t=` на токен другого счёта | Для POST брать `t` из подписанного тела (BlockBee шлёт callback-параметры) или требовать совпадения с интентом по адресу (сейчас проверка только при найденном интенте, `callback:161-169`) | 2–4 ч |
| D-20 | **P2** | Срок жизни счёта | `lib/payments/blockbee.ts:161`; `lib/payments/intents.ts:25`; `app/api/payments/blockbee/callback/route.ts:135-144` | Токен счёта живёт 24 ч, а интент/таймер в UI — 30 мин. Оплата адреса позже 24 ч: деньги пришли, вебхук → «токен недействителен», только Telegram-алерт. Ротация `PAYMENTS_WEBHOOK_NONCE_SECRET` закрывает все открытые счета как `expired` (`cron/payments-reconcile:92-98`) | Оплатить адрес через сутки после выдачи | Согласовать TTL (24 ч и в UI), при просроченном токене — искать интент по `address_in` и активировать вручную/автоматически | 2–4 ч |
| D-21 | **P2** | Данные платежа | `app/api/cron/payments-reconcile/route.ts:148` vs `callback/route.ts:219` | `provider_payment_id` пишется то адресом (сверка), то `uuid` (вебхук) — по одному и тому же платежу значения разной природы; сверка с блокчейном/дашбордом путается | Сравнить строки `payments` после вебхука и сверки | Всегда `uuid` (из `/info/` или вебхука), адрес — в `note`/отдельной колонке | 1–2 ч |
| D-22 | **P2** | Целостность | `migrations/017_payment_intents.sql:18`; `migrations/006_affiliate.sql` | `payment_intents.account_id` и `referrals.account_id` — `on delete cascade`: удаление аккаунта уничтожит историю счетов и комиссий (аудит/деньги партнёра). Сейчас удаления нет (D-08), но появится — сработает | `\d payment_intents` / код 017 | `on delete set null` + `account_email`-снимок, или soft-delete аккаунтов | 1–2 ч |
| D-23 | **P2** | Данные/мёртвый код | живая `landing_leads`; `lib/leads/server.ts:50-63,131-146` | Мёртвые колонки живой `landing_leads`: `contact, goal, website, savings` (0 строк, кода нет). `leads.payload` пишется (`server.ts:159`), но `LeadRow`/`mapRow` его не читают — колонка write-only | OpenAPI живой схемы; grep `payload` в `lib/leads` | Удалить/задокументировать; выровнять D-01 | 1–2 ч |
| D-24 | **P2** | Cron / workflows | `.github/workflows/payments-reconcile.yml:33`; `night-shift.yml:8`; `lib/site.ts:21`; `docs/03-development/DEPLOYMENT.md:9` | `payments-reconcile` шлёт на `SITE_URL`, fallback — `https://getmono.site`, тогда как канон и `NEXT_PUBLIC_SITE_URL` = `https://mono-79im.onrender.com`. Если `getmono.site` — другая сборка/старый секрет, получим 403 и `exit 1` (workflow различает 403 явно). Расписание `*/15` совпадает с `MIN_AGE=10 мин` и `BATCH=25` — это ок. Секреты `SITE_URL`/`CRON_SECRET` в GitHub проверить нельзя | Сравнить `FALLBACK_URL` с `lib/site.ts`/DEPLOYMENT | Один источник URL (переменная репозитория), убрать захардкоженный `getmono.site` или подтвердить, что это тот же сервис | 1 ч |
| D-25 | **P2** | Документация | `docs/01-product/PRICING.md:39-52`; `docs/BLOCKBEE_PAYMENTS.md:167-168,209`; `docs/02-architecture/DATA_MODEL.md:75-97,248-272` | Доки противоречат коду/живой БД: PRICING «автоматической активации по вебхуку нет, оплата вручную» — есть `callback`+`activatePlan`; BLOCKBEE «срока действия тарифа в БД нет» — есть 018/`plan_expires_at`; DATA_MODEL перечисляет колонки `landing_leads`, которых нет живьём, и модель `accounts` без `blocked/plan_expires_at`; «ни одного запуска сверки» — в проде 10 `expired` интентов | Сверка текстов с кодом | Обновить доки; заявленные цены $0.10/сообщение сверх лимита нигде не реализованы — либо убрать, либо реализовать | 2–4 ч |
| D-26 | **P2** | Платежи/возвраты | `migrations/003_admin_core.sql:99-110`; `docs/BLOCKBEE_PAYMENTS.md:173` | Нет модели возвратов/чарджбеков: `payments.amount >= 0`, нет `refunded_at/refund_amount/status`. Возврат «вручную в USDT» нигде не фиксируется → MRR завышен | `\d payments` | Колонки возврата + учёт в отчётах | 2–4 ч |
| D-27 | **P2** | Логин/регистрация | `app/api/account/login/route.ts` (нет rate-limit), `register/route.ts` | Нет rate-limit на вход/регистрацию: перебор пароля и спам-регистрации (scrypt на каждый запрос — ещё и CPU-нагрузка) | 100 `POST /api/account/login` подряд → все обрабатываются | `checkRateLimit` по IP/email | 1–2 ч |
| D-28 | **P2** | Время/таймзоны | `lib/payments/activate.ts:69-74`; `app/api/payments/blockbee/callback/route.ts:223` | `paid_at` = `toISOString().slice(0,10)` (UTC): оплата в 00:00–03:59 по Тбилиси (UTC+4) запишется **вчерашним** числом; срок подписки считается от ISO-таймстампа и корректен, а книга выручки смещается на день. Dunning/админка печатают даты в Asia/Tbilisi — расхождение | Оплатить в 01:00 Тбилиси → `payments.paid_at` = предыдущая дата | Считать `paid_at` в Tbilisi (или хранить timestamptz) | 1–2 ч |
| D-29 | **P2** | ENV fail-open | `lib/integrations/url.ts` (`INTEGRATIONS_ALLOW_LOCAL`), `docs/03-development/DEPLOYMENT.md:35` | Флаги/дефолты: TLS-фильтр офтопа fail-open без `TYPESAFE_API_KEY` (документировано), `INTEGRATIONS_ALLOW_LOCAL` при `true` разрешает локальные webhook/ICS (SSRF), `WIDGET_FREE_MODEL` без значения — дефолт в коде. Секретов с `NEXT_PUBLIC_` **нет** — хорошо; `NEXT_PUBLIC_SUPABASE_ANON_KEY` публичный по смыслу, но не задан | Чтение кода | Оставить fail-closed для интеграций в проде; добавить проверку «в проде `INTEGRATIONS_ALLOW_LOCAL` не true» | 1 ч |
| D-30 | **P2** | Публичная подпись | `lib/payments/blockbee.ts:33-38` | Публичный ключ BlockBee зашит в код; при ротации у провайдера все вебхуки начнут отдавать 401 (деньги не активируются), пока не зададут env. Ошибка видна только в логах/Telegram | Ротация ключа на стороне BlockBee | Алерт при серии 401 + документированная процедура (уже частично в доке) | 1 ч |

---

## 2. Схема vs код: матрица таблиц

Проверка: колонки кода — по `.from(...)`, `select/insert/update`; живая схема — PostgREST OpenAPI
(2026-10-29). «✅» — код и БД согласованы, «⚠️» — расхождение/риск.

| Таблица | Миграция | Live | Код: чтение/запись | Вердикт |
|---|---|---|---|---|
| `clients` | 000 | ✅ `id,name,domain,api_key,status,subscription_ends_at,created_at` | `widget/config:193`, `widget/lead:338`, `chat:1044`, `widget-guard` (`subscription_ends_at`) | ✅ |
| `knowledge_base` | 000 | ✅ `id,client_id,content,updated_at` | `chat:1102`, `dashboard/knowledge:124,137` | ✅ (уникальный индекс `client_id` есть) |
| `chat_logs` | 000 | ✅ `id,client_id,role,message,created_at` | `chat:167` | ⚠️ нет `dialog_id` → лимит в этой ветке не считается (задокументировано) |
| `accounts` | 003 + 014 + 018 | ✅ все колонки 003/014/018 (`blocked*`,`plan_started_at`,`plan_expires_at`,`webhook_url`,`ics_url`) | `server.ts` (select `*`, insert/update со всеми полями) | ✅ |
| `account_sessions` | 003 | ✅ (`token` PK, без `id` — поэтому `select=id` даёт 400) | `server.ts:413-418,760-770,784` | ⚠️ нет TTL (D-14) |
| `account_chat_logs` | 003 | ✅ `id,client_id,dialog_id,role,message,created_at` | `server.ts:431-443,516-534,1062` | ✅ |
| `leads` | 003 | ✅ все 13 колонок | `lib/leads/server.ts` (insert/update/list), `widget/lead:115` | ✅ (но `payload` не читается — D-23) |
| `parser_findings` | 003 | ✅ | `lib/parser-findings.ts` | ✅ |
| `payments` | 003 + 017 | ✅ `provider,provider_payment_id,value_forwarded` есть | `lib/admin/payments.ts`, `activate.ts` | ✅ (нет модели возвратов — D-26) |
| `admin_actions` | 003 | ✅ | `lib/admin/audit.ts`, `activate.ts:157` | ✅ |
| `landing_leads` | `landing_leads.sql` + 001 | ❌ **`id,created_at,name,contact,turnover,goal,website,source,savings`** | `app/api/lead:181-200`, `widget/lead:373-384`, `widget/chat:278-295`; кода на чтение нет | **P0 D-01**: пишем 10 несуществующих колонок; 4 живые — мёртвые |
| `rate_limits` | 005 | ✅ (нет `id` — так и задумано: `bucket` PK) | только RPC `consume_rate_limit` (`lib/rate-limit.ts:71-78`) | ✅ табличный код не ходит напрямую |
| `partners` | 006 | ✅ | `lib/partners/server.ts` | ✅ |
| `partner_sessions` | 006 | ✅ | `partners/server.ts:343,620-662` | ✅ (TTL 30 дней в приложении, не в БД) |
| `partner_clicks` | 006 | ✅ | `partners/server.ts:399,712` | ✅ |
| `referrals` | 006 | ✅ (unique `account_id`) | `partners/server.ts:376,766,836` | ✅ (cascade на удаление аккаунта — D-22) |
| `commissions` | 006 | ✅ | `partners/server.ts:387,854` | ⚠️ нет валюты (D-11) |
| `widget_events` | 007 | ✅ | `lib/widget-events.ts:97,132` | ✅ |
| `agents` | 008 | ✅ | `lib/agents/store.ts` | ✅ |
| `tasks` | 008 + 015 | ✅ | `lib/agents/store.ts` | ✅ (`last_run_id` без FK — осознанно) |
| `task_runs` | 008 | ✅ | `lib/agents/store.ts` | ✅ |
| `blog_posts` | 009 + 011 + 013 | ✅ `lang,review_status,review_issues` | `lib/blog.ts`, `blog-critic.ts`, `admin/blog` | ✅ (RLS добавлен только 019) |
| `widget_feedback` | 010 | ✅ | `app/api/widget/feedback:91` | ✅ |
| `newsletter_subscribers` | 012 | ✅ | `app/api/newsletter:68` | ✅ |
| `education_feedback` | 016 | ✅ | `lib/agents/education-sync.ts:142`, `admin/education/feedback` | ✅ |
| `payment_intents` | 017 | ✅ полное совпадение | `lib/payments/intents.ts` | ✅ схема; логика — D-03/D-05/D-06 |
| `clients`/`knowledge_base`/`chat_logs` в File-сторе | — | — | `data/accounts.json`, `data/payments.json`, `data/leads.json` | ⚠️ второй источник истины (D-07) |

**Итог по схеме:** все таблицы миграций 000–019 в живой БД есть (26 шт., включая `payment_intents`,
`rate_limits`, `blog_posts` с колонками 011/013). Единственный жёсткий рассинхрон — `landing_leads`
(живая таблица старее DDL, ни одна миграция её не выравнивает). Плюс «мусорные» колонки там же.
RLS/grants живьём не проверены; по коду 004/019/006/007/008/010/016 закрывают таблицы, политик нет,
`service_role` — единственный путь. `payment_intents` RLS включён в 017.

---

## 3. Аккаунты: жизненный цикл, лимиты, даты

### 3.1 Как сейчас
- Регистрация: `registerAccount` (`server.ts:649-709`) → `plan='free'`, `plan_expires_at=null`,
  200 диалогов (`FREE_DIALOGS` из `WIDGET_PLANS.start.free_messages`).
- Лимит: `usageOf` (`types.ts:203-220`): **free** — `limit=200`, `exhausted = used>=200`;
  **платный** — `limit=200` (в ответе!), `remaining=0`, `exhausted=false` → фактически `Infinity`.
- Проверка лимита: только `app/api/widget/chat/route.ts:952-966` (до LLM), конфиг отдаёт
  `limit_exhausted` (`config:168`), заявки не ограничены.
- Срок: `plan_started_at`/`plan_expires_at` пишутся `updateAccountPlan` (`server.ts:872-905`) из
  админки и из `activatePlan`; расчёт — `nextPlanExpiry` = `max(оплата, текущий срок)+30 дней`
  (`lifecycle.ts:99-114`). Пустой срок = «бессрочно» (`planPhaseOf → open`).
- Блокировка: `blocked/blocked_reason/blocked_at` (018), проверяется в chat/lead, **не в config**.
- Dunning: `app/api/cron/payments-dunning` только шлёт дайджест админу (21:00? — по крону; сам роут
  идемпотентен по `admin_actions.details.day` в Asia/Tbilisi). Авто-блокировки нет.

### 3.2 Проблемы
1. **P1 D-02** — истёкшая подписка не ограничивает ничего. `isPlanExpired` импортируется только
   админкой; в пользовательском пути его нет. Это contradicts ожиданию «оплачено до» и делает
   первый платёж фактически пожизненным. Цена: недополученная выручка с каждого платящего.
2. **P1 D-04** — free-лимит обходится клиентским `dialog_id`; кроме того, запись лога
   fire-and-forget — при сбое БД лимит не расходуется.
3. **P1 D-03** — гонка/повтор активации продлевает срок дважды (TOCTOU) или бесконечно (сбой
   `createPayment`).
4. **P1 D-07** — переключение Supabase↔файл теряет аккаунты/сессии; seed из `data/accounts.json`
   может утащить локальные тестовые аккаунты (6 шт., из них 2 «платных») в прод-БД.
5. **P2 D-12/D-13/D-14** — отображение «0 из 200» у платных, config без проверки `blocked`,
   бессрочные сессии.
6. **P1 D-08** — нет удаления аккаунта и ретеншена PII.

### 3.3 Даты/таймзоны
- Срок подписки — UTC ISO, продление от `max(paidAt, currentExpiry)` — логика корректна, таймзона
  на срок не влияет. **Но** `payments.paid_at` — `date` из UTC-строки (`activate.ts:69-74`) → у
  платежей 00:00–03:59 Тбилиси дата сдвигается на день назад (D-28).
- Dunning/админка печатают даты в `Asia/Tbilisi` (`payments-dunning:43-64`,
  `admin/accounts/plan:63-73`) — то есть запись (UTC date) и отображение (Tbilisi) могут
  разъезжаться на день.
- `parseIso` (`lifecycle.ts:52-56`) битую дату трактует как «срока нет» → `open` (бессрочно):
  осознанно, но при порче данных это скрывает просрочку (лучше, чем погасить оплаченный виджет, —
  компромисс зафиксирован в комментарии).

---

## 4. Платежи

### 4.1 Что проверено
- Сумма и план берутся **из каталога** (`CRYPTO_PAYMENT_PLANS` ← `WIDGET_PLANS`), не из тела:
  `create` принимает только `planId` и сессию (`create:64-66,109-112`); `callback` берёт план из
  подписанного токена (`callback:146`) и сумму — из каталога (`callback:199,222`). **Подмена суммы
  в теле невозможна**. ✅
- Привязка: HMAC-токен `account+plan+iat` (`blockbee.ts:176-241`), TTL 24 ч; адрес сверяется с
  интентом (`callback:161-169`). ✅
- Идемпотентность: `payments.note = "BlockBee payment <address>"`, unique-индекс 017:64-66. ✅ по
  схеме, но реализация активации TOCTOU — D-03.
- Подпись: RSA-SHA256, проверяется до разбора (`callback:98`, `blockbee.ts:254-280`). ✅
- Статус: `pending=1` игнорируется, `pending=0` → перепроверка `/info/` (`callback:177-186`). ✅
- Недоплата: `<95%` → тариф не включается, интент `underpaid`, Telegram (`callback:199-212`). ✅
- Переиспользование счёта: `findReusableIntent` (25 мин, запас 10 мин) — уменьшает плодение адресов.
  ⚠️ Если интент не записался (D-05) — переиспользования нет, каждый клик создаёт новый адрес.
- Продление: +30 дней от `max(paidAt, expiry)` (`activate.ts:103`). ⚠️ Всегда 1 период; повторная
  оплата того же адреса не кредитуется (D-06).
- Дубли/гонки: см. D-03.
- BlockBee недоступен: `create` → 502 с `providerStatus`, `Domain verification` → 503 + алерт
  (раз в час) (`create:253-296`); сверка — `info=null` → счёт ждёт (`reconcile:106-122`). ✅
- Возвраты/чарджбеки: модели нет (D-26); крипта необратима — осознанно, но в отчётности не видно.

### 4.2 Живое состояние
`payments=0`, `payment_intents=10` (все `expired`), реальных оплат не было — совпадает с
`BLOCKBEE_PAYMENTS.md:205-209`, кроме устаревшей строки «ни одного запуска cron» (10 `expired`
доказывают, что сверка работала).

### 4.3 Цены vs тексты
`WIDGET_PLANS` = $49/99/199; прод-`/pricing` содержит `$49/$99/$199` (GET 200, 2026-10-29) —
согласовано. Но:
- `PRICING.md:22-23` обещает «$0,10 за сообщение сверх лимита» — в коде такой механики нет.
- `PRICING.md:33-36` «Старт — 200 диалогов/мес» — платный `start` не ограничивается вообще
  (D-02/D-12), то есть тариф «200 в месяц» не реализован.
- `PRICING.md:39-52` описывает ручную активацию и отсутствие вебхука — устарело (есть BlockBee
  callback + `activatePlan`).
- `BLOCKBEE_PAYMENTS.md:167-168` «срока действия тарифа в БД нет» — неверно после 018.

---

## 5. ENV: код vs `.env.example` vs `.env.local`

Метод: `grep process.env.<NAME>` по `app/ lib/ components/ scripts/ tests/` + имена из
`.env.example` (27) и `.env.local` (13). Значения не читались/не печатались.

**Есть в коде, отсутствуют в `.env.example` (P2 D-17):**
`WIDGET_FREE_MODEL` (`lib/widget-agent.ts`), `NEXT_PUBLIC_OG_IMAGE` (`lib/meta.ts`),
`NEXT_PUBLIC_GITHUB_REPO` (`lib/education.ts`), `NEXT_PUBLIC_DEMO_URL` (`lib/blog-ai.ts`),
`AGENTS_CONTENT_MODEL` (`lib/agents/handlers.ts`), `BLOG_LLM_MODEL`, `BLOG_CRITIC_MODEL`,
`DEEPSEEK_MODEL`, `INTEGRATIONS_ALLOW_LOCAL` (`lib/integrations/url.ts`),
`MONO_ACCOUNT_STORE`, `MONO_ADMIN_ACTIONS_STORE`, `MONO_AGENTS_STORE_DIR`, `MONO_CHAT_DIR`,
`MONO_FOUND_CHATS_STORE`, `MONO_LEADS_STORE`, `MONO_PARTNERS_STORE`, `MONO_PAYMENT_INTENTS_STORE`,
`MONO_PAYMENTS_STORE`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
(последние два — только в мёртвой `createSupabaseClient()`).
Служебные скриптовые (`BASE_URL`, `CDP_PORT`, `CHROME_PATH`, `GITHUB_TOKEN`, `OPENAI_API_KEY`,
`ANTHROPIC_API_KEY`, `WIDGET_E2E_*`, `SHOT_*`, `STATIC_EXPORT` и т.п.) — вне прод-конфига, но в
примере их тоже нет.

**Есть в `.env.example`, но в `.env.local` нет:** `CRON_SECRET`, `TELEGRAM_WEBHOOK_SECRET`,
все `BLOCKBEE_*`, `PAYMENTS_WEBHOOK_NONCE_SECRET` → локально нельзя проверить крипто-путь и cron
(D-18).

**Не выявлено утечек:** ни один секрет не назван `NEXT_PUBLIC_*`. `NEXT_PUBLIC_SUPABASE_ANON_KEY`
(если появится) — публичный по смыслу, но этой функции в коде нет вызовов.

**Fail-open/fail-closed:** админка — fail-closed без `ADMIN_LOGIN/PASSWORD` (`admin/auth.ts:42-66`);
`/api/cron/payments-reconcile` — 503 без `CRON_SECRET` (`:56-62`); dunning — 503 (`:67-73`);
`/api/widget/messages` — 503 без `TELEGRAM_WEBHOOK_SECRET` (по DEPLOYMENT:40-41).
Fail-open: фильтр офтопа без `TYPESAFE_API_KEY` (документировано), rate-limit → память при
недоступной RPC (документировано, fail-safe в рамках процесса), `INTEGRATIONS_ALLOW_LOCAL=true`
разрешил бы локальные URL (D-29), пин публичного ключа BlockBee (D-30).

---

## 6. Мёртвые данные / код / cron

| Что | Состояние |
|---|---|
| `data/accounts.json` (71 КБ, 6 аккаунтов, 219 логов, 14 сессий, scrypt-хеши, email) | Второй источник истины; gitignored, но лежит на диске; может уехать в прод через seed (D-07). Локальные 2 «платных» аккаунта не имеют `planExpiresAt` → в админке `open`, в виджете — безлимит |
| `data/payments.json` | 2 записи GEL 100/200 (`bank_transfer`/`card`, note «local test activation»/«P0 UI test») — локальные тесты, не прод (в проде `payments=0`) |
| `data/leads.json` (61 КБ) | Реальные заявки с телефонами; gitignored, но PII на диске (D-08) |
| `data/payment-intents.json` | Файловый fallback для интентов (`intents.ts:21-22`); в проде не используется (таблица есть) |
| `data/agents*.json`, `data/partners.json`, `data/admin-actions.json` | Файловые fallback-сторы (`MONO_*`), дублируют Supabase-таблицы |
| `tmp-*` (chrome-профили, shots, `tmp-chrome-probe-*` и т.п.) | Десятки каталогов в корне (сотни МБ, `.gitignore`), к данным отношения не имеют, но мешают поиску и утечке PII-скриншотов (в `tmp-shots` есть скриншоты кабинета) |
| `tmp-metrics/`, `tmp-chat/`, `tmp-demo-leads/` | Эфемерные (Render теряет) — задокументировано |
| Мёртвые колонки `landing_leads`: `contact, goal, website, savings` | 0 строк, кода нет |
| `leads.payload` | Пишется, не читается (D-23) |
| `account_chat_logs` в админке | Грузится целиком (D-15) |
| `.github/workflows/*` | 6 workflow: `payments-reconcile` (`*/15`, POST, x-cron-secret), `night-shift` (`*/15`), `keep-alive`, `education`, `security`, `seo-agent`. Расписание сверки ↔ код (MIN_AGE 10 мин/BATCH 25) согласовано; URL-fallback расходится с каноном (D-24). Факт наличия secrets `SITE_URL`/`CRON_SECRET` не проверяем |
| `rate_limits` | Реальная таблица + RPC 005; in-memory — только fallback (`lib/rate-limit.ts:36-46,114-144`). Живьём RPC не вызывалась (это запись) — «существует/работает» не подтверждено, но `rate_limits` в OpenAPI есть |

---

## 7. Целостность, orphan-записи, FK, JSON, PII

- **FK/каскады (по DDL):** `account_sessions/account_chat_logs` → `accounts` cascade ✅;
  `leads.account_id` → set null ✅; `widget_events/widget_feedback` → set null ✅;
  `payment_intents.account_id` → **cascade** ⚠️ (D-22); `referrals.account_id` → cascade ⚠️;
  `commissions`/`partner_sessions`/`partner_clicks` → cascade ✅ (осмысленно).
  `tasks.last_run_id` — без FK (осознанно, `DATA_MODEL.md:214-216`).
  FK в живой БД не проверены (OpenAPI их не отдаёт).
- **Уникальные ключи:** `accounts.email`, `accounts.api_key`, `clients.api_key`,
  `knowledge_base.client_id`, `payments.note` (partial, 017), `payment_intents.token`,
  `widget_feedback.message_id`, `newsletter.email`, `partners.email/referral_code`,
  `referrals.account_id`, `parser_findings(url,widget)`. ✅
- **JSON без валидации на уровне БД:** `accounts.onboarding`, `accounts.widget`, `leads.payload`,
  `tasks.config` (`tasks.config` валидируется zod в приложении — `docs/03-development/AGENTS.md`),
  `widget_events.metadata`. Приложение нормализует `widget/onboarding` при чтении
  (`server.ts:142-175,334-359`) — ок для чтения, но кривой JSON (не объект) не отвергается.
- **Orphan-риски:** `seedSupabaseFromFileOnce`/`seedLeadsFromFileOnce` (`lib/leads/server.ts:72-111`)
  переносят файловые записи с сохранением `id`, но **без FK-сверки** — лид с `account_id`
  несуществующего аккаунта даст FK-ошибку и потеряется тихо.
- **PII:** телефоны/имена — `leads`, `landing_leads` (живьём 0), `tmp-demo-leads`; email+хеш пароля —
  `accounts`; тексты вопросов посетителей — `chat_logs/account_chat_logs` (2000 символов);
  `data/accounts.json`/`data/leads.json` — на диске. Ретеншена нет, удаления аккаунта нет,
  заметок 152-ФЗ/GDPR в коде/доках нет (D-08). `publicAccount` корректно вырезает
  `passwordHash/passwordSalt` из API-ответов ✅; `payments`/`accounts` RLS без политик + revoke
  anon/authenticated (004/019) — по коду закрыто ✅ (живьём не проверено).

---

## 8. Что не удалось проверить (и почему)

1. **RLS/grants живьём** — PostgREST не отдаёт `pg_class.relrowsecurity`/`role_table_grants`, SQL-
   доступа нет. Вывод по миграциям 004/006/007/008/010/016/017/019.
2. **Индексы и FK живьём** — не видны в OpenAPI; `payments_note_unique`/`accounts_plan_expires_idx`
   считаются существующими по факту применения 017/018 (колонки 018 в живой таблице есть).
3. **Реальные env Render / secrets GitHub** — панели недоступны; проверены только файлы.
4. **RPC `consume_rate_limit`** — вызов был бы записью; не выполнялся.
5. **Доставка вебхука BlockBee и реальная подпись** — нет реальной оплаты (в проде `payments=0`).

---

## 9. Приоритетный план

**Немедленно (P0/P1, до первых платящих клиентов):**
1. D-01: выровнять `landing_leads` (миграция 020) + тест «колонки кода ⊆ схема»; до этого заявки
   живут только в Telegram.
2. D-02: проверять срок в `widget/chat` и `widget/config`; `usageOf` — `unlimited` вместо `remaining 0`.
3. D-03: активация «сначала платёж (unique note), потом план» или одна RPC-транзакция; защита от
   цикла продлений при сбое записи платежа.
4. D-04: серверный `session_id` вместо клиентского `dialog_id`; инкремент лимита до LLM.
5. D-05/D-06: не показывать адрес без записанного интента; накопление частичных оплат.
6. D-07: один источник истины; отключить seed в проде; убрать файловый стор аккаунтов.
7. D-08: `DELETE /api/account` + ретеншен + политика PII.

**Далее (P2):** D-09…D-30 по таблице (порядок: D-10/D-11 комиссии, D-19 подпись POST, D-20 TTL,
D-24 URL cron, D-25 доки, D-28 таймзона `paid_at`).

**Оценка суммарно:** P0/P1 ≈ 4–6 рабочих дней, P2 ≈ 2–3 дня, включая тесты и миграцию-020.

---

*Отчёт создан в режиме чтения. Код, миграции, `data/*.json` и Supabase не изменялись; живые
проверки — только HTTP GET к PostgREST (OpenAPI/select/count) и к прод-странице `/pricing`.*
