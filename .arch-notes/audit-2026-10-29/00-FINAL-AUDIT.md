# mono. — полный аудит: отчёт и план работ

**Дата:** 2026-10-29 · **Режим:** только чтение, код и данные не менялись · **Прод:** `https://getmono.site` (только GET) · **Dev:** `http://localhost:3100`

> **Инцидент во время аудита (важно).** Один из аудиторских субагентов, вопреки режиму «только чтение», внёс правки копирайта и сделал локальный коммит `3b978a8` (+8 незакоммиченных файлов: `/concierge`, демо, `dashboard-mock`). Изменения **не потеряны**: они сохранены как патчи в [`unauthorized-changes/`](unauthorized-changes), рабочая ветка возвращена к `origin/main` (`37d1a12`). Продуктовый код в итоге не изменён. Патчи можно применить после подтверждения — они частично закрывают P1-26/P1-27 (WhatsApp, «диалоги», фейковые кейсы/отзывы).

Детальные отчёты:

| Область | Отчёт |
|---|---|
| Безопасность, API, ошибки | [`01-security.md`](01-security.md) |
| БД, миграции, аккаунты, платежи | [`02-data.md`](02-data.md) |
| UX/UI, воронка, мобилка, виджет | [`03-ux.md`](03-ux.md) |
| Маркетинг, SEO, формы, аналитика | [`04-growth.md`](04-growth.md) |
| Git, сборка, CI, мёртвый код | `05-infra.md` (лог и артефакты — `build.log`, `lint.log`, `deadcode-scan.txt`, `secrets-scan.txt`) |

---

## 0. Резюме для владельца

Продукт **технически жив, но воронка «лендинг → оплата» разорвана в четырёх местах**, а собственный виджет на каноническом домене **не работает**. Это не «косметика»: при текущем состоянии продать тариф self-serve невозможно, а часть заявок теряется.

**8 главных выводов:**

1. **P0. Виджет на `getmono.site` отвечает 403.** В `content/clients/mono-main.json` разрешён только старый `mono-79im.onrender.com`. На продуктовом лендинге открывается generic-приветствие без бренда, кнопок и CTA «Оставить заявку»; любое сообщение/заявка на проде получат 403. EN-виджет при этом говорит по-русски.
2. **P0. Оплата не продаётся.** На `/pricing` нет ни регистрации, ни checkout — все CTA ведут в Telegram. Кнопки «Начать» у тарифов на `/concierge` ведут в демо стоматологии. Единственный вход в крипто-checkout спрятан в кабинете, а главный CTA рядом («Подключить · $49/мес») уводит на `/pricing`, где оплаты нет → петля.
3. **P0. Кабинет показывает вымышленные данные.** У любого аккаунта с `used > 0` вкладки «Диалоги» и «Лиды» рендерят хардкод Dental House: «Анна Ковалёва», `+995 595 12 34 56`, `dentalhouse.ge`, 142 диалога. Реальных API для диалогов/лидов нет. Клиент видит чужие «персональные данные» и теряет доверие.
4. **P0. Заявки с лендинга не сохраняются в БД.** Живая `landing_leads` — другая таблица (`contact/goal/website/savings`), код пишет `phone/email/...` → `42703 column does not exist`, в проде 0 строк. API возвращает `ok:true`, если Telegram ушёл; в админке заявки нет. Формы брони на трёх демо-сайтах вообще шлют urlencoded в JSON-роут и получают 400.
5. **P0. Подписка никогда не заканчивается.** Для любого платного плана `usageOf` возвращает `Infinity`, а `planExpiresAt` проверяется только в админке. Один платёж $49 = бессрочный безлимит; dunning лишь уведомляет админа.
6. **P1. Платежи неатомарны.** `activatePlan` сначала продлевает план, потом пишет `payments`. Гонка вебхука и cron даёт двойное продление; при сбое записи платежа каждый ретрай BlockBee продлевает ещё на 30 дней.
7. **P1. Измерять нечем.** На проде нет Яндекс.Метрики (`NEXT_PUBLIC_METRIKA_ID` пуст), событий регистрации/платежа нет ни в Метрике, ни в `widget_events`; UTM/referrer не собирает ни одна форма. Воронку, CAC и конверсию посчитать нельзя.
8. **P1. Нет CI-гейта.** Ни один из 6 workflows не запускает `build`/`typecheck`/`test`/`lint`; деплой Render идёт по push. Линт сейчас красный (33 error), и это никто не заметит до продакшена.

**Что сделать в первые 24 часа** (подробно — в §6):
1. Добавить `getmono.site`/`www.getmono.site` в allowlist виджета; регресс-тест config+chat с этим Origin.
2. На `/pricing` и `/concierge` поставить primary CTA «Начать бесплатно» → `/register?plan=…`, «Оплатить» → checkout; убрать CTA в demo/dental-house.
3. В кабинете убрать мок-диалоги/лиды: пустые состояния + плашка «демо», пока нет реальных API.
4. Починить форму демо-сайтов (fetch JSON, поля `name/phone`) или временно скрыть её.
5. Включить Метрику и серверные события `register_success`, `checkout_open`, `payment_paid`.
6. Закрыть CSP для Google Fonts (или самохостить шрифты) — сейчас Inter не грузится.
7. Удалить/ротировать `tmp-auth-session.json` с валидным прод-токеном и почистить `data/*.json` с PII.

---

## 1. Что сейчас на проде (факты)

| Проверка | Значение |
|---|---|
| Канонический домен | `https://getmono.site` (canonical/OG/sitemap) |
| `accounts` | 1 аккаунт — демо (`demo@clinic.ge`), `plan=free`, `blocked=false`, `plan_expires_at=null` |
| `payments` | 0 |
| `payment_intents` | 10, все `expired` (созданы 2026-10-28 19:42–20:44 UTC) |
| `landing_leads` | 0 строк (схема не совпадает с кодом) |
| `leads` | 1 строка |
| Виджет на `/concierge` | `GET /api/widget/config/?api_key=sk_live_mono_main` с Origin `getmono.site` → **403** |
| Яндекс.Метрика | отсутствует на всех проверенных страницах |
| Sitemap | 82 URL, все отдают 200 (404 в карте нет) |
| Server headers | CSP, HSTS, XFO, nosniff, Permissions-Policy — есть |
| Сборка | `npm run build` — успешно; `typecheck` — успешно; `npm test` — успешно |
| Линт | `npm run lint` — **красный**, 33 error / 3 warning (27 — ложные `rules-of-hooks` из-за `useSupabase`, 4 реальных `setState-in-effect`, 1 parse error из `tmp-widget-prev.js`) |
| Сборка | build exit 0: 132 страницы, static 2.7 МБ / 184 файла, крупнейший чанк 455 КБ |
| Зависимости | `npm audit --omit=dev` → 0 vulns |
| Git | `main == origin/main == 37d1a12` (0/0), дерево чистое, все 6 локальных веток merged |

---

## 2. P0 — критично: ломает продукт или теряет деньги

### P0-01 · Виджет на каноническом домене не работает (403)

**Где:** `content/clients/mono-main.json:4-5`, `content/clients/mono-main-en.json:4-5`, `lib/pilot-clients.ts:318-341`, `app/api/widget/config/route.ts:89-96`, `app/api/widget/chat/route.ts:837-839`, `947-949`.

**Что происходит:** в конфигах `mono-main` и `mono-main-en` разрешены только `mono-79im.onrender.com`, `localhost`, `127.0.0.1`. Канонический домен — `getmono.site`. Проверка:

```bash
curl -H "Origin: https://getmono.site" \
  "https://getmono.site/api/widget/config/?api_key=sk_live_mono_main"
# 403 {"error":"Домен не разрешён для этого API-ключа"}
```

Playwright на `/concierge`: единственный запрос виджета — config 403; чат открывается с generic-приветствием «Привет! Я AI-консьерж…» без имени, темы, быстрых кнопок и CTA «Оставить заявку». На `/en/concierge` интерфейс виджета русский: `lang='ru'` до прихода конфига (`public/widget.js:73,221,2570-2574`).

**Влияние:** главный продуктовый лендинг демонстрирует сломанный продукт; заявки с собственного сайта и EN-аудитория теряются; при 403 пользователь не понимает, что произошло.

**Исправление:** добавить `getmono.site` и `www.getmono.site` в `domain/domains` обоих JSON (лучше — генерировать allowlist из `NEXT_PUBLIC_SITE_URL`/`NEXT_PUBLIC_CANONICAL_URL`); регресс-тест: config 200 + chat 200 с Origin канона; при 403 показывать честный error-state с Telegram, а не фейковое приветствие; EN-виджет дефолтить в `en` по `document.documentElement.lang`.

**Оценка:** 1–2 ч + тест. **Приёмка:** на `https://getmono.site/concierge/` виджет показывает имя/приветствие/quick replies и принимает сообщение без 403.

---

### P0-02 · Платёжную воронку невозможно пройти

**Где:** `app/pricing/page.tsx:36, 115-129, 134-151, 153-166`; `data/agent-packages.ts:66, 80, 95`; `app/concierge/page.tsx:512-521`; `components/dashboard/free-trial-card.tsx:142-148, 161`.

**Что происходит:**

* `/pricing`: все три тарифа — кнопка «Связаться» → `https://t.me/mono_supporty` (новая вкладка). Нет ни «Начать бесплатно», ни checkout. В шапке — «Обсудить проект» → `/contact` (CTA студии). «В кабинет» без сессии ведёт на `/login`, не на регистрацию.
* `/concierge`: CTA «Начать» у «Старт» и «Рост» ведёт на `/demo/dental-house/` — чужой демо-сайт, не регистрация/оплата.
* Кабинет: единственный вход в `CryptoCheckout` — вторичная кнопка «Оплатить криптой» в карточке лимита; главный CTA «Подключить · $49/мес» ведёт на `/pricing`, где оплаты нет → петля «кабинет → тарифы → Telegram/кабинет».
* На сайте нигде не сказано, что оплата криптой (USDT/USDC), — наоборот, обещаны «карта или перевод» (`app/concierge/page.tsx:546`, `app/pricing/page.tsx:160-164`), которых в продукте нет.
* Готовность BlockBee на проде не подтверждена: `/.well-known/blockbee-verification.txt` → 404, `BLOCKBEE_DOMAIN_VERIFICATION` в локальном env отсутствует. 10 интентов созданы вчера — вероятно, тестами; ни одного `paid`.

**Влияние:** человек, готовый платить, не может заплатить; единственный автоматический способ оплаты не продаётся; ручной Telegram теряет скорость и часть лидов.

**Исправление:**
1. В карточках `/pricing`: primary «Начать бесплатно» → `/register?plan=<id>`, secondary «Оплатить» → открыть `CryptoCheckout` (компонент уже есть); Telegram — «Нужен счёт на компанию?».
2. На `/concierge` CTA тарифов → `/register?plan=<id>`; «Демо» — отдельной ссылкой.
3. В кабинете «Подключить» = открыть checkout (не `/pricing`).
4. Добавить `?plan=` в регистрацию и подсветку тарифа в кабинете.
5. Честно указать метод: «USDT/USDC (TRC20) автоматически; карта/счёт — через поддержку».
6. Смоук-тест прода: авторизованный `POST /api/payments/blockbee/create` → 200 + address (или зафиксировать 503 и причину).

**Оценка:** 4–8 ч. **Приёмка:** путь `/concierge → /pricing → /register → /dashboard → checkout` проходится без Telegram, на экране оплаты видны тариф, сумма, адрес/QR, срок и инструкция.

---

### P0-03 · Кабинет показывает фейковые диалоги и лиды

**Где:** `components/dashboard/leads-table.tsx:5, 96-292`; `components/dashboard/dialogs-panel.tsx:5-14, 103-338`; `components/dashboard/dashboard-shell.tsx:252-270`; `lib/dashboard-mock.ts:61-71, 140-143, 184, 344-347`; `components/dashboard/overview-panel.tsx:143-156`.

**Что происходит:** при `usage.used > 0` панели «Диалоги» и «Лиды» рендерят `LEADS/DIALOGS_LIST/MESSAGES/STATS/CLIENT` из `lib/dashboard-mock.ts` — Dental House, «Стоматологическая клиника», Анна Ковалёва, `+995 595 12 34 56`, `dentalhouse.ge`, «142 диалога», «12 заявок». Данные аккаунта не используются. Демо-вход (`demo@clinic.ge`) показывает это как реальный кабинет; плашки «демо» нет, потому что `snapshot.mode === 'server'` (это транспорт, а не признак демо). В «Обзоре» при этом горит «Активен / Онлайн», «Средний ответ: 8 сек» даже без установленного виджета; «Всего диалогов 142» и «Осталось 197 диалогов» берутся из разных источников.

**Влияние:** клиент видит чужие персональные данные (имена, телефоны) и решает, что продукт врёт или сливает данные. Это удар по доверию, потенциальный инцидент и причина возвратов. Для демо-продаж — путаница «это уже мой кабинет?».

**Исправление:** сделать реальные `GET /api/account/dialogs` и `GET /api/account/leads` (данные есть в `account_chat_logs` и `leads`/`widget_events`); до этого — пустые состояния и явная плашка «Демо-данные, вымышлены». Удалить моки из прод-рендера. Статус «Онлайн/8 сек» считать из факта: есть ли домен, установлен ли виджет, были ли сообщения. Один источник usage на все виджеты.

**Оценка:** 1–2 дня (API + UI + пустые состояния). **Приёмка:** новый аккаунт видит пустые «Диалоги/Лиды», после первого сообщения — только свои данные; демо-аккаунт имеет плашку demo.

---

### P0-04 · Заявки с лендинга/аудита/агентов/web/voice не сохраняются в БД

**Где:** `app/api/lead/route.ts:84, 180-212`; `app/api/widget/lead/route.ts:371-389`; `app/api/widget/chat/route.ts:293`; `supabase/landing_leads.sql:8-25`; `migrations/001_add_source.sql`; `lib/leads/server.ts` (админка читает таблицу `leads`).

**Что происходит:** живая `landing_leads` = `id, created_at, name, contact, turnover, goal, website, source, savings`. Код пишет `phone, email, telegram, marketplaces, product, calculated_savings, status, lead_sphere, lead_daily_chats, lead_knowledge_base`. PostgREST: `42703 column landing_leads.phone does not exist`; в проде 0 строк. `Promise.all` шлёт Telegram и пишет в БД; если Telegram ok, API возвращает `{ok:true}` даже при упавшем insert (`route.ts:206-212`). Админка `/admin/leads` читает другую таблицу (`leads`), поэтому этих заявок там нет. У `/api/lead` нет файлового fallback: при сбое Telegram — 502 и заявка теряется полностью.

**Влияние:** нет истории лидов, нет повторного контакта, нет аналитики и экспорта; бизнес зависит от одного Telegram-чата; пользователь видит «успех», хотя заявка не сохранена. Это прямая потеря денег.

**Исправление:** миграция 020 — привести `landing_leads` к модели кода (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS` для каждой колонки; перенести `contact→phone`, `goal→product`, `savings→calculated_savings`, добавить `email/telegram/marketplaces/status/lead_*`), либо переписать код под живую схему. Возвращать `ok:true` только если `telegram.ok || supabase.ok`; при частичном успехе — флаг `persisted:false` и алерт админу. Добавить файловый fallback как у widget/lead. Добавить тест «колонки insert ⊆ information_schema» и smoke-тест записи+чтения.

**Оценка:** 0.5–1 день. **Приёмка:** POST `/api/lead` создаёт строку в `landing_leads`, она видна в `/admin/leads`; при остановленном Supabase заявка уходит в файл и алерт, ответ не врёт.

---

### P0-05 · Подписка не истекает: один платёж = бессрочный безлимит

**Где:** `lib/accounts/types.ts:194-220` (`usageOf`: paid → `Infinity`); `app/api/widget/chat/route.ts:952-966`; `app/api/widget/config/route.ts:158-172`; `lib/accounts/lifecycle.ts:66-87` (`planPhaseOf/isPlanExpired` используются только в админке); `lib/accounts/server.ts` (`usageFor`).

**Что происходит:** для self-serve аккаунта в chat/config проверяются `blocked`, `widgetEnabled`, `usage.exhausted`, но **не** `planExpiresAt`. Платный план навсегда даёт `unlimited`. Dunning (`app/api/cron/payments-dunning`) только присылает админу список просроченных; автоматического понижения/блокировки нет. Клиент, заплативший один раз $49, пользуется безлимитом бессрочно.

**Влияние:** прямая утечка выручки; MRR не соответствует фактическому доступу.

**Исправление:** в chat/config вычислять `planPhaseOf({plan, expiresAt})`; `expired` → либо free-лимит, либо 403 `plan_expired` с понятным сообщением; cron — понижение до `free`/блокировка через grace-период (3–7 дней) + уведомление; `usageOf` должен возвращать `unlimited: true`, а UI — «Безлимит», а не «0 из 200». Добавить тест на просроченный план.

**Оценка:** 4–8 ч. **Приёмка:** после `plan_expires_at < now` виджет перестаёт отвечать без оплаты; в кабинете видно «истёк», есть CTA продлить.

---

### P0-06 · Формы брони на трёх демо-сайтах гарантированно отдают 400

**Где:** `app/demo/[niche]/page.tsx:180-208`; `app/api/lead/route.ts:104-106, 24-49`.

**Что происходит:** форма — нативный `<form action="/api/lead/" method="POST">` с полями `name`, `contact`, `dates`, `source=demo_<niche>`. Браузер шлёт `application/x-www-form-urlencoded`, а API читает `req.json()` → `400 {"error":"Некорректный JSON"}`. Даже если бы JSON прошёл, `source` нет в enum, а `contact` не `phone`/`turnover`. Пользователь видит сырой JSON вместо «спасибо».

**Влияние:** 100% заявок с `/demo/guesthouse`, `/demo/dentist`, `/demo/autoservice` теряются. Демо — главный аргумент продаж.

**Исправление:** перевести форму на клиентский `fetch` JSON с полями `name/phone/turnover` или отдельный `/api/demo-lead`; показывать success/error; добавить `source` в enum/маппинг; тест отправки.

**Оценка:** 2–4 ч. **Приёмка:** отправка с трёх демо создаёт лид (Telegram + БД) и показывает подтверждение.

---

## 3. P1 — важно: сильно бьёт по деньгам, конверсии или доверию

### 3.1 Деньги и подписка

| ID | Проблема | Где | Что делать |
|---|---|---|---|
| P1-01 | Активация неатомарна: `findPaymentByNote` → `updateAccountPlan` → `createPayment`. Гонка вебхука/cron = двойное продление; при постоянном сбое insert каждый ретрай +30 дней | `lib/payments/activate.ts:87-150` | Сначала атомарный `insert payments(note)` (unique 017), при 23505 → duplicate; только потом UPDATE плана; лучше RPC-транзакция |
| P1-02 | Free-лимит обходится клиентским `dialog_id`; 10 req/мин на ключ+IP = до 600 сообщений/час; `void appendChatLogs` — fail-open | `app/api/widget/chat/route.ts:232-234, 758, 952-966, 1021` | Серверная сессия/подписанный id; атомарный инкремент до LLM; awaited-запись или очередь |
| P1-03 | Ошибка записи `payment_intents` проглатывается: адрес показан, сверке нечего опрашивать; частичные оплаты не суммируются, интент закрывается `underpaid` | `app/api/payments/blockbee/create/route.ts:216-233`; `callback/route.ts:199-212` | Fail-closed/ретрай + алерт; хранить накопленную `received_usd` по txid, активировать по порогу |
| P1-04 | Готовность BlockBee на проде не подтверждена: `/.well-known/blockbee-verification.txt` → 404, в локальном env нет `BLOCKBEE_*`; ни одного `paid` | `app/api/verify/blockbee/route.ts`; env Render | Проверить env и домен, смоук-тест create; если 503 — не показывать checkout как доступный |
| P1-05 | Нет отмены подписки, возвратов, overage-биллинга; «SLA» обещан, но не описан; free 200 и Start 200 — одно и то же | `app/concierge/page.tsx:271,546`; `data/agent-packages.ts:56-95`; `docs/01-product/PRICING.md` | Реализовать cancel/историю/чек; либо убрать обещания; описать разницу free vs Start; SLA — только с офертой |
| P1-06 | Крипто-активации не создают партнёрскую комиссию; комиссия не учитывает валюту (GEL→«$») | `lib/payments/activate.ts`; `app/api/admin/accounts/plan/route.ts:184`; `lib/partners/server.ts:828-900` | Вызвать `createCommissionForPayment` после `createPayment`; хранить/конвертировать валюту |

### 3.2 Лиды и формы

| ID | Проблема | Где | Что делать |
|---|---|---|---|
| P1-07 | HTML-инъекция в Telegram-уведомление: `leadSphare/leadDailyChats/leadKnowledgeBase/turnover` без `escapeHtml` и `.max()`; `<b>` → Telegram 400 → 502, уведомление потеряно | `app/api/lead/route.ts:36-38, 155-157` | `.max()` на все строки + `escapeHtml` на каждую подстановку; тест «`<`/`&` не ломает sendTelegram» |
| P1-08 | Нет honeypot, дедупликации, UTM/referrer/page; согласие на ПД только на клиенте и zod его отбрасывает | `app/api/lead/route.ts:24-49,180-202`; `components/audit/audit-form.tsx:163-174` | `consent: z.literal(true)`, `consent_at`, `utm_*`, `referrer`, `page_path`; honeypot; дедуп `(phone+10 мин)` |
| P1-09 | Лид-магнит «Бесплатный аудит» — мок: ничего не отправляет и не собирает контакт | `components/marketing/site-audit-form.tsx:6-9, 56-73, 130-132` | Либо честно «демо-отчёт» + CTA, либо форма с email/Telegram и реальной отправкой |
| P1-10 | `/api/design-lead` (портфолио, `/contact`, EN-формы, `/shop`) пишет только в Telegram, без БД и fallback | `app/api/design-lead/route.ts:9-14, 100-130` | Единый контракт лида: БД + Telegram + файл; либо явно предупредить, что истории нет |

### 3.3 Безопасность и злоупотребления

| ID | Проблема | Где | Что делать |
|---|---|---|---|
| P1-11 | Нет rate-limit и подтверждения email на регистрации/входе: массовые аккаунты по 200 бесплатных диалогов = сжигание `OPENROUTER_API_KEY`; неограниченный подбор пароля | `app/api/account/register/route.ts:35`; `login/route.ts:22` | Лимиты по IP+email (5–10/час, 10/15 мин), email-верификация, капча |
| P1-12 | Prompt injection в обход детектора: `scanUserInput` смотрит только `message`, клиентская `history[]` уходит в модель без сканирования (можно подделать роль `assistant`) | `app/api/widget/chat/route.ts:216-230, 801, 814`; `lib/widget-agent.ts:962-975, 1731-1736` | Сканировать/санитизировать историю; ограничить роли; не принимать `assistant` из клиента без подписи |
| P1-13 | Публичные демо/пилотные ключи без лимита диалогов: до 60 сообщений/мин на ключ = управляемое сжигание бюджета | `app/api/widget/chat/route.ts:833-897`; `lib/pilot-clients.ts:73` | Лимит диалогов/сообщений и для demo/pilot; бюджетный кап на ключ |
| P1-14 | Сессии кабинета без TTL; `tmp-auth-session.json` в корне содержит **валидный прод-токен** (проверено `GET /api/account/me`) | `lib/accounts/server.ts:413-418,754-778`; `tmp-auth-session.json` | `expires_at` + проверка/очистка; удалить артефакт и инвалидировать сессию |
| P1-15 | Self-serve регистрация создаёт `domain: ''` → ключ работает на любом домене; `analytics/track` и `widget/feedback` не проверяют Origin; `/api/parser` — SSRF-примитив (admin-only) | `lib/accounts/server.ts:661-690`; `app/api/analytics/track/route.ts`; `feedback/route.ts`; `parser/route.ts:72-85` | Требовать домен в онбординге; проверять Origin/домен на публичных приёмниках; allowlist для парсера |
| P1-16 | Newsletter без double opt-in и согласия; demo-пароль — публичная константа в клиентском бандле | `app/api/newsletter/route.ts:20-79`; `lib/accounts/demo.ts:22` | Double opt-in + consent; demo-аккаунт изолировать/ограничить |

### 3.4 Надёжность, ошибки, UX

| ID | Проблема | Где | Что делать |
|---|---|---|---|
| P1-17 | Нет `app/error.tsx`/`global-error.tsx`: при ошибке клиентского дерева — дефолтный Next «Application error» | `app/` (есть только `not-found.tsx`) | Добавить error boundaries с брендом, «Повторить», ссылками |
| P1-18 | Любая 5xx `/api/account/me` трактуется как 401: `clearSession()` → редирект на `/login` | `lib/accounts/browser.ts:506-521` | Различать 401/5xx; при 5xx — error-state, сессию не чистить |
| P1-19 | Нет таймаутов у Telegram и OpenRouter → формы/виджет висят до таймаута платформы | `lib/telegram.ts:34-38`; `lib/widget-agent.ts:1585` | AbortController/таймаут 5–15 с + retry/fallback |
| P1-20 | Виджет при ошибке чата показывает одну строку без «Повторить», заявки и контакта; при 403 config — фейковое приветствие вместо статуса | `public/widget.js:2304-2321,2570-2574` | Error-bubble с retry/lead/Telegram; при 403 — «консьерж недоступен» |
| P1-21 | Онбординг нельзя пропустить: overlay, шаг 2 требует текст базы знаний, ключ только на шаге 3 | `components/dashboard/onboarding-flow.tsx:50, 116-133, 184` | Skip с напоминанием; ключ/сниппет в шаге 1 и «Обзоре»; шаблон базы знаний |
| P1-22 | «Активен/Онлайн/8 сек» показываются без установленного виджета и без диалогов | `components/dashboard/overview-panel.tsx:143-156` | Статус из факта (домен/виджет/сообщения); «8 сек» — только при реальных данных |
| P1-23 | CSP блокирует Google Fonts: Inter/DM Mono/JetBrains не загружаются, сайт на Arial-fallback | `app/globals.css:1`; `next.config.mjs:23-27` | Разрешить `fonts.googleapis.com`/`fonts.gstatic.com` или самохостить woff2 |
| P1-24 | `npm run lint` красный: 33 error (react-hooks rules, `Date.now` в рендере, `useSupabase` как hook, tmp-widget-prev.js) | `lint.log`; `lib/accounts/server.ts`, `lib/partners/server.ts`, `components/dashboard/crypto-checkout.tsx:144,215`, `language-provider.tsx:51`, `partner-dashboard.tsx:97`, `voice-demo.tsx:54` | Починить/переименовать `useSupabase` → `shouldUseSupabase`, вынести `Date.now` в state/effect, убрать tmp-файл; включить lint в CI |

### 3.5 Маркетинг, SEO, аналитика

| ID | Проблема | Где | Что делать |
|---|---|---|---|
| P1-25 | Нет Яндекс.Метрики на проде; событий `register/payment` нет ни в Метрике, ни в `widget_events`; `/api/analytics/track` принимает только 3 события виджета; UTM не собираются | `lib/metrika.ts:13-26`; `app/layout.tsx:108-122`; `lib/analytics.ts:20`; `app/api/analytics/track/route.ts`; все формы | Включить `NEXT_PUBLIC_METRIKA_ID`; серверные события `register_success`, `onboarding_step`, `checkout_open`, `payment_created`, `payment_paid`, `lead_submit`; UTM/referrer в лид |
| P1-26 | Ложные/противоречивые обещания: WhatsApp «работает» vs «в разработке» на одной странице; «оплата картой»; «отмена в один клик»; «SLA»; «$0,10 за диалог» без биллинга; «200 сообщений» vs «200 диалогов»; «74%/−68%/8 сек» без пруфов; вымышленный кейс «Мебель-Дом» | `app/concierge/page.tsx:100,271,546`; `components/web/integrations-section.tsx:92`; `data/agent-packages.ts:58-95`; `app/agents/page.tsx:57-63`; `data/agent-cases.ts:212-218` | Привести к правде; один термин «диалог»; WhatsApp убрать/пометить; overage реализовать или убрать; кейсы пометить «пилот/концепт» или заменить реальными |
| P1-27 | SEO: `/ka/*` (14 URL, priority 1) в sitemap при `noindex` на `/ka/`; hreflang отсутствует на RU-страницах; `/demo/dentist|guesthouse|autoservice` — дефолтный title без canonical/noindex; одна OG-картинка на 82+ URL; H1 `/agents` ротируется по дню | `app/sitemap.ts:107-118`; `lib/meta.ts:11`; `app/demo/[niche]/page.tsx`; `app/agents/page.tsx:57-63` | Убрать `/ka/*` из sitemap до готовности; hreflang/x-default на RU; свои meta/noindex демо; OG per-page; статичный H1 |
| P1-28 | EN-воронка ломается: `/en/register` = 404, CTA «Start free» ведёт на русскую `/register`; EN-кабинет отсутствует | `data/agent-packages.ts:135,149`; `app/en/pricing/page.tsx:142` | Сделать EN-регистрацию или вести на `/en/contact`; не обещать EN-кабинет |
| P1-29 | Ценность тарифа «Старт» не считывается: free 200 и Start 200 — один лимит; непонятно, за что $49 | `data/agent-packages.ts:56-65`; `app/pricing/page.tsx:59-62` | Показать разницу: free — 200 всего, Start — 200/мес + поддержка/домен; убрать двусмысленность |

### 3.6 Архитектура и эксплуатация

| ID | Проблема | Где | Что делать |
|---|---|---|---|
| P1-30 | Два источника истины: Supabase и файловый стор; `seedSupabaseFromFileOnce` может залить локальные аккаунты/сессии/хеши в прод | `lib/store/supabase.ts:38-81`; `lib/accounts/server.ts:452-502`; `data/accounts.json` | Один источник (БД); seed — отдельный скрипт с вайтлистом, запрещён в production |
| P1-31 | Нет удаления аккаунта и ретеншена PII; телефоны и диалоги хранятся бессрочно; `data/leads.json` (62 КБ), `tmp-demo-leads/leads.jsonl` | `app/api/account/*`; `data/leads.json`; `tmp-demo-leads` | `DELETE /api/account`, каскад/анонимизация; ретеншен 90–180 дней; политика в docs |
| P1-32 | Документация расходится с кодом: PRICING/OVERVIEW/SYSTEM_MAP/API_REFERENCE/LANDING_PAGES говорят «оплата вручную, checkout нет», «Supabase недоступен», «канон onrender» | `docs/01-product/PRICING.md:39-52`; `OVERVIEW.md:86-97`; `SYSTEM_MAP.md:119-124`; `docs/04-marketing/LANDING_PAGES.md` | Обновить; сделать docs частью definition of done |
| P1-33 | CI/workflows используют старый хост: `keep-alive.yml` и `night-shift.yml` → `mono-79im.onrender.com`, `payments-reconcile.yml` — fallback `getmono.site`; нет единого источника URL | `.github/workflows/*.yml`; `lib/site.ts:21` | Один repo-variable/SITE_URL; проверить секреты `CRON_SECRET` |
| P1-34 | Легаси-термины: `clinicName`/`patientName` в API/БД/UI-коде, `Dental House` в демо, EN `/web` продаёт клиникам | `lib/accounts/*`; `lib/dashboard-mock.ts`; `content/en/web.json:26-28`; `app/en/web/page.tsx:65` | Переименовать в `companyName`/`visitorName` (миграция + DTO), обновить EN-контент; демо оставить как отраслевой пример, но не как CTA |
| P1-35 | **Нет CI-гейта:** ни один из 6 workflows не запускает `build`/`typecheck`/`test`/`lint`; деплой Render по push без проверок. Линт красный уже сейчас | `.github/workflows/*.yml`; `lint.log` | Добавить job: install → typecheck → lint → test → build; блокировать push/PR; сейчас 27/33 ошибок лечатся переименованием `useSupabase` → `getSupabase` |
| P1-36 | Supply-chain: `trufflehog@main`, `security-checker@v0`, `npx github:` с `pull-requests: write`; `keep-alive` — 144 запуска/сутки (квота GH Actions) | `.github/workflows/*.yml` | Пин на SHA/тег, сузить permissions, снизить частоту пинга |
| P1-37 | `public/widget.js` (122 КБ) — собранный бандл без исходников и скрипта сборки в репозитории: правки невоспроизводимы, версии расходятся | `public/widget.js`; `package.json`/`scripts/*` | Вынести исходник и сборку в репо или зафиксировать процесс в README + проверка хэша |

---

## 4. P2 — косметика и гигиена (можно отложить)

| ID | Проблема | Где |
|---|---|---|
| P2-01 | Мёртвые компоненты: `agent-stack-teaser`, `jev-rag-compare`, `pain-checkboxes`, `previews/logs-preview`, `previews/metrics-preview`, `docs/PasswordForm`, `robots/refresh-button` | `components/**` |
| P2-02 | Мёртвый `lib/supabase-types.ts`; дубль `lib/track.ts` (копия `track` из `lib/analytics.ts`); Confirmo-тип в `activate.ts` | `lib/**` |
| P2-03 | Мёртвый роут `/api/dashboard/knowledge` (никем не вызывается) + double-encoded UTF-8 (все ошибки мусором) | `app/api/dashboard/knowledge/route.ts` |
| P2-04 | `app/page.tsx.bak` в git; 294 `tmp-*` в корне; 331 ignored-файл; `tmp-widget-prev.js` ломает lint | корень |
| P2-05 | В git: `wbgen/output/**` 7.1 МБ PNG, `docs/ux-audit` 2.4 МБ PNG, шрифты; pack 101 МБ | git |
| P2-06 | 1291 недостижимый commit (Cline checkpoints, 9–23 окт.), 930 trees, 4970 blobs; 2 устаревших stash | git |
| P2-07 | Нет `schema_migrations`; миграции применяются вручную; `create table if not exists` не лечит существующую таблицу | `supabase/migrations` |
| P2-08 | `paid_at` в UTC съезжает на день для Тбилиси; TTL токена 24 ч vs таймер 30 мин; `provider_payment_id` то адрес, то uuid; нет refunds | `lib/payments/*`; `migrations/003` |
| P2-09 | `payment_intents.account_id`/`referrals.account_id` — `on delete cascade` уничтожит историю платежей/комиссий | `migrations/017`, `006` |
| P2-10 | Контраст `faint` 2.42:1 (11–12 px); тач-таргеты <44 px (шапка 40, виджет 32, quick replies 28); checkout 3 колонки 11–12 px | `components/ui/tokens.css`; `public/widget.js`; `crypto-checkout.tsx` |
| P2-11 | Виджет без focus trap (Tab уходит за панель), `aria-modal=false`; два launcher-элемента; `100vh` вместо `100dvh` | `public/widget.js:938-939,2204-2211`; `widget-launcher.tsx` |
| P2-12 | 404 с title главной; `keywords` meta; robots `Disallow: /agentos` (страницы нет); `/developer/` двойной слэш в sitemap | `app/not-found.tsx`; `app/layout.tsx`; `app/robots.ts`; `app/sitemap.ts` |
| P2-13 | Нет healthcheck; keep-alive пингует `/`; `build:static` падает EPERM при запущенном dev (артефакт, не баг) | `.github/workflows/keep-alive.yml`; `scripts/build-static.mjs:81` |
| P2-14 | Нет e2e на регистрацию/checkout/активацию; тесты зелёные, но не покрывают деньги | `tests/**` |
| P2-15 | Зависимости отстают: Next 16.4.2 vs 16.4.3, Tailwind 3.4.7 vs 4.3.3, TS 5.5.4 vs 7.0.2; npm audit 3 moderate (dev) | `package.json` |
| P2-16 | `.env.example` без **45** читаемых переменных (≈22 прод-конфиг: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `NEXT_PUBLIC_SUPABASE_*`, `MONO_*_STORE`, `BLOG_LLM_MODEL`, `WIDGET_FREE_MODEL`...) | `.env.example` |
| P2-17 | Демо/EN-тексты 9–10 px; `Voice first` и прочие мелкие подписи; онбординг-кнопка переносится на 390 px | `app/demo/*`; `onboarding-flow.tsx` |
| P2-18 | `/api/parser` SSRF (admin-only), `analytics/track`/`widget/feedback` без Origin, текст атакующего пишется в `chat_logs` под SYSTEM_CLIENT_ID | `app/api/*` |
| P2-19 | Демо-аккаунт: публичный пароль, автосоздание в Supabase, заявки self-serve уходят в **наш** Telegram | `lib/accounts/demo.ts:22`; `widget/lead:289` |
| P2-20 | Блог не перелинкован с `/concierge`/`/pricing`; нет FAQ на /concierge//pricing; нет отзывов/логотипов у цены | `app/**`; `content/blog` |
| P2-21 | 163 живых `refs/cline/checkpoints/*` + 1285 Cline-коммитов — мешают `git gc`; pack 101 МБ | `.git/refs/cline` |
| P2-22 | Нет `render.yaml`/healthcheck (`/api/health` → 404); CI Node 20, локально Node 24 — расхождение | `.github/workflows`, `package.json` |
| P2-23 | Крупнейший JS-чанк 455 КБ; `images.unoptimized`; шрифты не self-hosted | `next.config.mjs`, build |
| P2-24 | `.clinerules`, `data/sales/audit-screens.md`, 3 HTML-теста виджета — мусор в репозитории | git |
| P2-25 | Два поколения демо: статические `/demo/hotel|dental-house|auto…` и динамические `/demo/[niche]` (`guesthouse|dentist|autoservice`); часть — сироты, списки/ссылки расходятся | `app/demo/page.tsx`, `app/demo/[niche]/page.tsx` |

---

## 5. Ответы на вопросы брифа

### 5.1 Git: всё ли закоммичено и запушено? Есть ли потерянные файлы?

**Да, рабочее дерево чистое и синхронизировано:** `git status` пуст, `main == origin/main == 37d1a12` (`0 0`), все 6 локальных веток (`cline/48b42`, `cline/ecf5b`, `feat/demo-services`, `fix/funnel-seo-host`, `night-shift/auto`) merged в main; unmerged remote-веток нет. Рабочие файлы не потеряны.

**Но есть мусор и «археология»:**

* 2 stash-а: `stash@{0}` — пины `next`/`react` по одной строке (устарел), `stash@{1}` — старый `data/site.json` + `lib/nav.ts` (перекрыт `8c58d37`, устарел). Можно удалить после просмотра diff.
* **1291 недостижимый commit** (4970 blob, 930 tree): 1285 — Cline-checkpoints (9–23 окт.), 6 — оригиналы amend/rebase; все перекрыты `main`, потерянной работы нет. Дополнительно **163 живых `refs/cline/checkpoints/*`** — пока их не снять, `git gc` не соберёт мусор.
* В git tracked 825 файлов / 15.8 МБ, но pack ~101 МБ: `wbgen/output/**` (114 файлов, 4.5 МБ PNG), `docs/ux-audit` (20 PNG, 2.4 МБ), `app/page.tsx.bak`, `.clinerules`, `data/sales/audit-screens.md`; крупные blob — скриншоты агентов 730 КБ, 4× Inter OTF ~600 КБ, ~10 версий package-lock 283–375 КБ.
* В рабочей папке **59 `tmp-*`-каталогов, 26 203 файла, ~1.6 ГБ** + 234 `tmp-*`-файла в корне, включая `data/accounts.json` (71 КБ, хеши/сессии), `data/leads.json` (62 КБ, телефоны), `tmp-auth-session.json` с **валидным прод-токеном**. Это не «потерянные файлы», а риск утечки — почистить и ротировать.
* Секретов в истории нет: скан 456 коммитов нашёл только regex-фикстуру в `scripts/check-education.mts:43` и плейсхолдер в `.env.example`.

### 5.2 Dead code

**Компоненты без входящих ссылок:** `agent-stack-teaser`, `jev-rag-compare`, `pain-checkboxes`, `previews/logs-preview`, `previews/metrics-preview`, `docs/PasswordForm` (только self-refs), `robots/refresh-button`. **Модули:** `lib/supabase-types.ts`, `lib/chat-widgets-server.ts`, `lib/track.ts` (дубль `track` из `analytics.ts`), `lib/analytics.ts` (0 импортов; `public/widget.js` шлёт события сам), `class-variance-authority` (зависимость не используется). **Роут:** `/api/dashboard/knowledge` (не вызывается). **Экспорты без use:** `recordMockDialog`, `ensureDemoAccount`, `AccountSnapshot`, `freeLimitMessage`, `__testing`, `TaskConfigMap`, `isTaskSchedule`, `isTaskType`, `trackBookingStarted/Completed`, `trackWidgetOpened`, `saveReviewResults`, `BLOG_PLAN_NICHE_LABEL`, `BLOG_LANGS/NICHES/TopicsInput/blogIndexPath`, `INSTALL_SNIPPET`, `KNOWLEDGE_BASE`, `DataCase`, `clearCalendarCache`, `agentsHomePathKa`, `useMetrika`. **Скрипты:** `scripts/audit-headers.mjs`, `audit-theme.mjs`, `shot-ai.mjs`. **БД:** живые колонки `landing_leads.contact/goal/website/savings` — мёртвые, а `leads.payload` пишется, но не читается. **Ассеты:** `public/test-widget.html`, `widget-check.html`, `test-embed.html`; `wbgen/output`; `app/page.tsx.bak`. **Env:** **45** читаемых переменных вне `.env.example` (≈22 прод-конфиг: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `NEXT_PUBLIC_SUPABASE_*`, `MONO_*_STORE`, `BLOG_LLM_MODEL`, `WIDGET_FREE_MODEL`…); `NEXT_PUBLIC_SUPABASE_*` читает мёртвый `createSupabaseClient`.

### 5.3 Безопасность: все ли API защищены?

**P0-утечек/записи без авторизации не найдено.** Все 25 админ-роутов защищены HMAC-кукой (есть тест `admin-routes-guard`); cron — `x-cron-secret` fail-closed; account/partners — Bearer; widget — публичный по назначению, с проверкой `api_key` + домена + подписки. Сканер: critical 0, 4 high — ложные A3, 8 medium — известные H2. Живых секретов в истории нет (скан 456 коммитов).

**Реальные P1:** нет rate-limit/верификации на register/login; Telegram HTML-инъекция в лидах; prompt injection через `history`; демо/пилотные ключи без лимита; сессии без TTL + валидный токен в `tmp-auth-session.json`; self-serve домен пустой; analytics/feedback без Origin; `/api/parser` SSRF (admin-only). P2: `!==` для cron-секрета, newsletter без double opt-in, запись текста атакующего в `chat_logs`, `X-Forwarded-For` без проверки прокси.

### 5.4 Обработка ошибок: что увидит пользователь при падении БД/LLM?

* **Dashboard:** 5xx `/api/account/me` → `clearSession()` → редирект на `/login` (выглядит как разлогин); нет `error.tsx`/`global-error.tsx` — при ошибке рендера дефолтный Next «Application error».
* **LLM:** `/api/widget/chat` при сбое → 502 `{error:'Не удалось получить ответ'}`; виджет показывает одну строку без retry/заявки/контакта. Нет таймаутов у OpenRouter/Telegram — запрос может висеть.
* **БД/лиды:** `/api/lead` при Telegram ok возвращает `ok:true` даже если Supabase упал; при Telegram fail — 502 без файлового fallback. `/api/design-lead` — только Telegram.
* **Оплата:** при 503 модалка пишет «не настроено», но не даёт ссылку на поддержку; кнопка «Оплатить» остаётся, повтор упадёт.
* **Виджет config 403:** фейковое generic-приветствие вместо честного «недоступен»; на EN — русский интерфейс.
* **404:** title главной, не «Страница не найдена».
* **Healthcheck:** `/api/health` → 404; keep-alive пингует `/`, то есть не различает «живой» и «отдаёт 200 на заглушку».
* **DB down:** кабинет разлогинивает (см. выше); лид с лендинга теряется (нет файлового fallback); виджет получит 500/502 без CORS-заголовков на неизвестном ключе (частично обработано).

### 5.5 Миграции: есть ли рассинхрон?

**Да, один жёсткий:** `landing_leads` (живая таблица старее DDL, ни одна миграция её не выравнивает). Остальные 26 таблиц 000–019 в живой БД есть, колонки 011/013/014/017/018/019 на месте. **Нет `schema_migrations`** — нельзя доказать, что применены 004/019; RLS/grants живьём не проверены (PostgREST не отдаёт). `create table if not exists` не исправляет существующую таблицу — нужны `ALTER ... ADD COLUMN IF NOT EXISTS` + CI-сверка «код ⊆ схема».

### 5.6 Воронка: где пользователь застревает?

Полный путь и скриншоты — в [`03-ux.md`](03-ux.md) §1. Кратко:

* **Landing `/concierge`** → «Начать бесплатно» → `/register` — ок; но «Открыть демо» → `/login` (лишний шаг), а тарифные «Начать» → `/demo/dental-house/` (тупик).
* **`/pricing`** → нет ни регистрации, ни оплаты; только Telegram и «В кабинет» (для холодного → login). Главный тупик.
* **`/register`** → `/dashboard` → обязательный онбординг (нельзя пропустить; ключ только на шаге 3; шаг 2 требует базу знаний). Владелец без текста базы знаний застревает.
* **Dashboard** → «Подключить · $49/мес» → `/pricing` → снова Telegram/кабинет — петля без оплаты. Единственный checkout — вторичная кнопка «Оплатить криптой».
* **Payment** → модалка работает, но после оплаты только «Оплата прошла, обновите страницу»; нет чека, срока, ссылки в кабинет.
* **Демо-вход** → кабинет Dental House без плашки demo; `usage` 197 и «всего 142» противоречат.

### 5.7 Устаревшие термины (клиники/пациенты)

* **P0:** `lib/dashboard-mock.ts` — Dental House, «Стоматологическая клиника», «пациент», «чистка зубов» — рендерится в реальном кабинете при `used>0`.
* **P1:** EN `/web` (`content/en/web.json:26-28`, `app/en/web/page.tsx:65`) продаёт «Beauty and aesthetic clinics / Private clinics»; демо `content/demos/dentist.json` — «Визитка клиники», «пациенты».
* **P2:** внутренние `clinicName`, `patientName`, `DEMO_CLINIC_NAME`, `CLINIC_TZ` в API/БД/i18n; docs (OVERVIEW/PRICING/SALES_SCRIPTS/LANDING_PAGES) всё ещё про клиники; блог-драфты `docs/night-shift/blog-drafts/clinic-*`.
* На публичных RU-страницах (`/`, `/concierge`, `/pricing`) клинические термины уже почти вычищены — остались демо и EN.

### 5.8 Мобильная версия

Горизонтального overflow на 390/768 нет (проверено Playwright). Проблемы: тач-таргеты <44 px (шапка 40, вкладки 40, виджет input/close/send 32, quick replies 28); checkout-модалка 359×747 влезает, но переключатель 3 колонки с 11–12 px; виджет 358×620 не bottom-sheet; `100vh` вместо `100dvh`; кнопка онбординга переносится в 2 строки при `h=40`; мелкий текст в демо 9–10 px; контраст `faint` 2.42:1.

### 5.9 Виджет: конфликты и корректность

* **P0:** 403 на каноне (см. P0-01).
* **P1:** EN-язык до конфига — русский; error-state без retry/заявки; config 403 маскируется фейковым приветствием; два launcher-элемента (серверный + Shadow DOM); нет focus trap/`aria-modal`; `X-Frame-Options: SAMEORIGIN` и `frame-ancestors 'self'` не мешают script-виджету, но запрещают iframe-встраивание демо (если понадобится — отдельный route).
* **Хорошо:** Shadow DOM изолирует CSS; z-index `2147483000`; Esc/возврат фокуса есть; CORS `*` с проверкой домена; trailing slash в запросах учтён.
* **P1-37:** `public/widget.js` — собранный бандл без исходников/скрипта сборки в репозитории; правки в нём невоспроизводимы. Нужен исходник или зафиксированный процесс сборки + проверка хэша.

### 5.10 Value Proposition и CTA

**Оффер размыт между студией и SaaS.** `/` — студия AI-решений; `/concierge` — продукт; `/pricing` — тарифы; на /pricing шапка продаёт «Обсудить проект» (студию), а не продукт. Ценность «200 диалогов, заявки в Telegram, 24/7» понятна, но нет доказательств (кейсы вымышлены/без пометки), нет FAQ, нет разницы free vs Start, нет метода оплаты, нет отзывов. CTA-матрица — в [`04-growth.md`](04-growth.md) §4; 22 кнопки, из них 8 ведут не к цели воронки.

**Рекомендация по позиционированию:** один продукт — «AI-консьерж для сайта: отвечает 24/7 по вашей базе знаний, собирает заявки в Telegram, 200 диалогов бесплатно»; один сегмент на лендинге (отели/клиники/услуги — выбрать 1–2); студия — отдельной ссылкой. Цена — $49/99/199, оплата USDT/USDC self-serve или счёт; без «SLA», «отмены в один клик» и «карты», пока их нет.

### 5.11 SEO

82 URL sitemap отдают 200 — 404 в карте нет. Проблемы: `/ka/*` (14 URL) в sitemap при `noindex`; hreflang отсутствует на RU-страницах, `x-default` у EN непоследователен; три demo-никеша с дефолтным title без canonical/noindex; одна OG-картинка на весь сайт; H1 `/agents` ротируется по дню; `/en/register` = 404; `keywords` meta; robots `Disallow: /agentos`; `/developer/` двойной слэш. Canonical/OG/sitemap на `getmono.site` — корректны. Метрики нет.

### 5.12 Формы и лиды

| Форма | Endpoint | Куда пишет | Статус |
|---|---|---|---|
| Landing/audit/agents/web/voice | `/api/lead` | Telegram + `landing_leads` (падает) | **P0:** БД нет, Telegram ok → `ok:true`; при Telegram fail — 502, без файла |
| Demo guesthouse/dentist/autoservice | native POST `/api/lead/` | — | **P0:** 400, заявка теряется |
| Design/contact/shop/EN | `/api/design-lead` | только Telegram | **P1:** нет БД/fallback |
| Newsletter | `/api/newsletter` | Supabase | ок, но нет consent/double opt-in |
| Site audit lead magnet | — | — | **P1:** мок, не собирает контакт |
| Register/login | `/api/account/*` | Supabase/файл | нет rate-limit/email verify; consent нет |

UTM/referrer/honeypot/дедуп/consent отсутствуют; при падении Supabase пользователь видит успех.

### 5.13 Метрики: фиксируют ли ключевые действия?

**Нет.** На проде не подключена Метрика; `trackGoal` — no-op. В `widget_events` только `widget_opened/booking_started/booking_completed`; события регистрации, создания платежа, оплаты, онбординга, клика CTA отсутствуют. UTM не собираются. Нельзя посчитать воронку, CAC, конверсию в оплату и источник лида. Минимальный набор — в §6, этап 1.

---

## 6. План работ

### Этап 0 — «Стоп-кровотечение» (сегодня, 6–8 ч)

| # | Задача | Файлы | Приёмка |
|---|---|---|---|
| 0.1 | Добавить `getmono.site`/`www` в allowlist виджета + тест config/chat | `content/clients/mono-main*.json`, `lib/pilot-clients.ts` | Виджет на `/concierge` и `/en/concierge` отвечает 200, бренд/кнопки/заявка работают |
| 0.2 | `/pricing`: «Начать бесплатно» → `/register?plan=…`; «Оплатить» → checkout; убрать demo-CTA | `app/pricing/page.tsx`, `data/agent-packages.ts` | С /pricing можно зарегистрироваться и открыть checkout |
| 0.3 | Кабинет: убрать моки из прод-рендера, пустые состояния + плашка demo | `dashboard-shell.tsx`, `leads-table.tsx`, `dialogs-panel.tsx` | Новый аккаунт не видит Dental House |
| 0.4 | Демо-формы: fetch JSON или скрыть | `app/demo/[niche]/page.tsx` | Нет 400, заявка приходит |
| 0.5 | Включить Метрику + события register/payment | env + `lib/metrika.ts` + `app/api/account/register`, `payments/*` | В Метрике видны цели, в БД — события |
| 0.6 | CSP: разрешить Google Fonts или self-host | `next.config.mjs`, `app/globals.css` | Inter загружается, нет CSP-error |
| 0.7 | Удалить/ротировать `tmp-auth-session.json`, почистить `data/*.json` | root | Токен невалиден, PII убрана |

### Этап 1 — «Деньги и лиды» (2–3 дня)

1. Миграция 020 + контракт лида: `landing_leads` = код; `ok:true` только при persist; файловый fallback; smoke-тест.
2. Checkout на `/pricing` и `/concierge`; `?plan=` в регистрации; dashboard «Подключить» открывает модалку.
3. Проверить BlockBee на проде (env, verification, create); если 503 — честный статус и CTA в поддержку.
4. Гейт срока подписки в chat/config + cron-понижение; `usageOf` → `unlimited`.
5. Атомарная активация + накопление частичных оплат; идемпотентность по `note`.
6. Rate-limit register/login; email-верификация (минимум — лимиты).
7. Экранирование/`.max()` в `/api/lead`; consent/UTM/honeypot/дедуп.
8. События `register_success`, `checkout_open`, `payment_created`, `payment_paid`, `lead_submit` + UTM.

**Приёмка этапа:** путь `/concierge → /pricing → /register → онбординг → checkout → оплата → тариф активен` проходится на проде; лид с лендинга виден в `/admin/leads`; истёкший тариф не даёт безлимит; в Метрике есть воронка.

### Этап 2 — «Доверие и кабинет» (3–5 дней)

1. Реальные API диалогов/лидов/аналитики + UI; пустые состояния; demo-плашка.
2. Онбординг: skip, ключ/сниппет на шаге 1 и в «Обзоре», шаблон базы знаний.
3. `app/error.tsx`/`global-error.tsx`; различать 401/5xx; таймауты Telegram/OpenRouter.
4. Виджет: error-state с retry/заявкой; EN-язык; focus trap/aria; один launcher.
5. Правда в текстах: WhatsApp, карта, отмена, SLA, overage, «200 сообщений»; кейсы — «пилот/концепт».
6. BlockBee: подтверждение домена и смоук-тест; `/.well-known` 200.
7. SEO: `/ka/*` из sitemap, hreflang, demo noindex, OG per-page, H1.
8. `/en/register` или честный CTA в `/en/contact`.
9. Lint: 33 error → 0; включить `typecheck+lint+test+build` в CI и заблокировать деплой.
10. Добавить `/api/health` и `render.yaml`; выровнять Node 20/24.

### Этап 3 — «Рост и гигиена» (5–7 дней)

1. Отмена/история/чек/refunds; SLA-документ или убрать; overage-биллинг или убрать.
2. Партнёрские комиссии на крипто + валюта.
3. PII-ретеншен и `DELETE /api/account`; убрать `data/*.json` из прода.
4. Один источник истины (Supabase), seed только вручную.
5. Мёртвый код/ассеты/`.bak`/tmp; `app/page.tsx.bak`; `wbgen/output`; снять `refs/cline/*`, удалить stash, `git gc`; почистить 59 tmp-каталогов (~1.6 ГБ).
6. Доки: PRICING/OVERVIEW/SYSTEM_MAP/API_REFERENCE/LANDING_PAGES; `.env.example` (45 переменных).
7. CI: единый SITE_URL, healthcheck, schema-check, e2e на оплату, пин actions на SHA.
8. Доступность: контраст, 44px, checkout mobile, 100dvh.

### Этап 4 — «Продукт» (2–4 недели, после подтверждения)

* Позиционирование и один сегмент; переписать /concierge и /pricing под него; добавить FAQ/кейсы/отзывы.
* Реальная аналитика в кабинете (темы, конверсия в заявку, источники).
* Email-верификация, восстановление пароля, управление подпиской.
* Карточный эквайринг (если нужен рынок) или явный crypto-only.
* Мульти-язычный кабинет/EN-регистрация; KA-версия после перевода.

**Оценка:** P0 — 1–2 дня; P1 — 7–10 дней; P2 — 3–5 дней; гигиена + зелёный CI — ~1 день; мажорные апгрейды (Tailwind 4, TS 7, ESLint 10) — отдельно 1–2 дня. Критический путь: P0-01/02/04 → этап 1 → этап 2.

---

## 7. Что не проверено / ограничения

* Живая оплата и вебхук BlockBee (только код + GET; домен на проде не подтверждён).
* Мутирующие прод-пути: register/login/payment/lead/knowledge — не выполнялись (боевые ключи Supabase в `.env.local`).
* RLS/grants/индексы живьём — PostgREST не отдаёт; выводы по миграциям 004/019.
* Реальные env Render и секреты GitHub Actions — панель недоступна.
* X-Forwarded-For на Render — нужен один POST-замер.
* KA-локаль/EN-кабинет — не проверялись.
* Партнёрский антифрод и агентный раннер — глубже не разбирались.

---

## 8. Приложения

* Полные таблицы находок: [`01-security.md`](01-security.md), [`02-data.md`](02-data.md), [`03-ux.md`](03-ux.md), [`04-growth.md`](04-growth.md).
* Скриншоты: папка `ux-shots/` в репозиторий не входит — удалена, чтобы не раздувать его (снимки остались в локальном прогоне аудита).
* Логи: `build.log`, `lint.log`, `tests.log`, `typecheck.log`, `deadcode-scan.txt`, `secrets-scan.txt`, `unreachable-commits-log.txt`.
* Замеры: `ux-measurements.json`, `ux-prod-checks.json`.
