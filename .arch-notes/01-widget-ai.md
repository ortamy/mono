# 01. AI-виджет: клиент, роуты, агент, «запись в календарь»

Read-only ревизия кода (mono., Next.js 16 App Router). Все утверждения — со ссылками `file:line`.
Читалось на коммите рабочего дерева 2026-10-28.

> Замечание по съёмке: во время исследования чужой `npm run build:static` увёл `app/api/**` в `app/api/_skip_static_export/**`
> (`scripts/build-static.mjs:36`, механика `renameSync`). Роуты читались из копии в `_skip_static_export/widget/*`
> (содержимое идентично); после восстановления проверено, что файлы снова на `app/api/widget/*`. Номера строк ниже — от
> восстановленных файлов (совпадают с копией).

---

## 0. TL;DR по главному вопросу

**Записи события в календарь в коде НЕТ.** Интеграция с календарём реализована только на чтение:

| Что | Есть? | Где |
|---|---|---|
| Сетка своих слотов (L0) | да | `lib/booking.ts` |
| Чтение занятости из ICS (L1) | да | `lib/integrations/calendar.ts` + `lib/integrations/ics.ts` |
| Запись события в Google/ICS/БД (L2) | **нет** | в репозитории нет ни `events.insert`, ни `calendar/v3`, ни `googleapis` (grep: 0 совпадений вне docs) |
| Таблица `bookings` | **нет** | grep `create table … bookings` — 0; роадмап: «таблица `bookings` — следующая задача» (`docs/02-architecture/INTEGRATIONS_ROADMAP.md:152`) |

Куда реально попадает запись после `book_appointment`:
1. `landing_leads` (Supabase) — **только legacy-ветка** (`app/api/widget/chat/route.ts:292-296`);
2. Telegram (`sendTelegram`) — **основной канал**, всегда (`route.ts:347`);
3. `tmp-demo-leads/leads.jsonl` — файловый резерв, если в БД не сохранилось (`route.ts:353-359`);
4. исходящий webhook клиники `{name, phone, date, time, service}` — если включён (`route.ts:364-376`, `lib/integrations/webhook.ts:33`);
5. метрика `booking` в `widget_events` (из браузера, `public/widget.js:2371` → `app/api/analytics/track/route.ts:112-118`).

Календарь влияет на запись **только косвенно**: занятость из ICS вычитается из предлагаемых слотов
(`app/api/widget/chat/route.ts:581-596`). Своей брони система не помнит между диалогами (два пациента,
записавшиеся на одно время в разных сессиях, не пересекутся только если время занято в ICS) — это же зафиксировано
в `INTEGRATIONS_ROADMAP.md:161-163`.

---

## 1. `public/widget.js` (vanilla, 2681 строка, без сборки)

| Аспект | Факт | Ссылка |
|---|---|---|
| Подключение | `<script src="…/widget.js" data-api-key="…">`; доп. атрибут `data-api-base` | `widget.js:6-11`, `50-63` |
| Ключ | `data-api-key`, иначе `console.warn` и выход | `widget.js:50-54` |
| apiBase | `data-api-base` или `origin` от `script.src` | `widget.js:56-63` |
| Изоляция стилей | `host.attachShadow({mode:'open'})`, `:host{all:initial}`, `box-sizing` только внутри | `widget.js:523-544` |
| Хост | `position:fixed;inset:0;z-index:2147483000;pointer-events:none` | `widget.js:527-528` |
| Двойной запуск | гард `window.__monoWidgetLoaded` | `widget.js:33-34` |
| Таймаут запросов | `REQUEST_TIMEOUT = 30000` мс, `withTimeout` | `widget.js:67`, `2214-2233` |
| Хранилище истории | `localStorage['mono-ai-widget:<apiKey>']`, до 60 реплик | `widget.js:65-66`, `468-517` |
| id диалога | `sessionStorage` (новая вкладка = новый диалог), префикс `d…` | `widget.js:2268-2279` |
| HITL-флаг | `sessionStorage['mono-widget-waiting:<key>']` | `widget.js:1994-2002` |
| Teaser | через 15 с, флаг в `sessionStorage` | `widget.js:2096-2136` |

### Сетевые вызовы (все — `fetch`, `credentials:'omit'`)

| Метод/путь | Когда | Тело/кэш | Ссылка |
|---|---|---|---|
| `GET /api/widget/config/?api_key=` | при инициализации | `{name, greeting, welcomeMessage, theme, avatarUrl, quickReplies, quick_replies, lang, mode, leadButton, demo}`; ошибка → `null`, виджет рисуется в дефолтной теме | `widget.js:2235-2258`; `app/api/widget/config/route.ts:105-117` |
| `POST /api/widget/chat/` | каждое сообщение | `{api_key, message, dialog_id, history[≤12]}`; ответ `{reply}` \| `booking_card` \| `booking_form` \| `human_escalation` \| `waiting_manager` | `widget.js:2304-2322`; `2356-2425` |
| `POST /api/widget/lead/` | отправка формы записи | `{api_key,name,phone,date,service}` — **без `time`** | `widget.js:1726-1742` |
| `POST /api/widget/lead/` | отправка формы заявки (lead) | `{api_key,name,phone,goal}` | `widget.js:1779+`, `1874-1891` |
| `GET /api/widget/messages/?session_id=&api_key=` | polling **раз в 3000 мс**, только в статусе `waiting_manager`; стоп при `status:'closed'` | — | `widget.js:2017-2090` |
| `POST /api/analytics/track/` | `widget_opened` (1 раз/страницу), `booking_started`, `booking_completed`; `keepalive:true`, ошибки глотаются | — | `widget.js:2163-2197`, `1645`, `1752`, `1784`, `2371` |
| `POST /api/widget/feedback/` | 👍/👎 на ответе | `{api_key, message_id, rating, dialog_id}` | `widget.js:1443` |

**Важно про legacy**: `POST /api/widget/metrics` виджет больше НЕ вызывает (grep `/api/widget/metrics` в `widget.js` — 0).
Роут остался ради закэшированных старых копий виджета (`app/api/widget/metrics/route.ts:87-93`).

### CORS и кэш-версии

- Все роуты отдают `Access-Control-Allow-Origin: *` + `OPTIONS` с `Access-Control-Max-Age: 86400`
  (`chat:73-76,176-186`, `config:17-20,51-61`, `lead:29-44`, `messages:24-59`, `metrics:21-36`, `feedback:28,107-117`).
  `*` обоснован тем, что `api_key` и так публичен (`config/route.ts:14-15`), реальный барьер — проверка Origin/Referer на сервере.
- Версионирования URL нет: ни `?v=`, ни хеша в имени (`publicPath('/widget.js')`, `components/widget/widget-launcher.tsx:52`).
  Отсюда инвариант: **контракт ответов нельзя ломать** — старый закэшированный `widget.js` ещё живёт в браузерах
  (комментарии: `lib/widget-agent.ts:88-91`, `1074-1075`; `app/api/widget/config/route.ts:25-27` — `quick_replies` дублируется ради этого).
- Обход 308: оба запроса идут на путь **со слэшем**, т.к. в `next.config.mjs:70` `trailingSlash: true` (`widget.js:2239-2242`).
- Приватность: ссылка на политику строится от `apiBase`, а не от домена клиента (`widget.js:1104`).

---

## 2. Роуты `app/api/widget/**`

Все — `runtime = 'nodejs'` (нужен `node:fs`/`node:crypto`). Общий признак: публичные, без сессии, идентификация по `api_key`.

| Роут | Метод | Вход | Выход | Guard / лимит | Побочные эффекты |
|---|---|---|---|---|---|
| `/api/widget/chat` (`chat/route.ts:749`) | POST | `{api_key, message≤1000, dialog_id?, history?}` | `{reply}` / `{type:'booking_card', appointment}` / `{type:'booking_form', service, prefill?}` / `{type:'human_escalation', status:'waiting_manager'}` / `{type:'waiting_manager'}` / 4xx-5xx `{error}` | порядок: лимит → `scanUserInput` (ai-guard) → резолв клиента → подписка/домен/`widgetEnabled` → free-limit → Jev. Лимиты: 10/мин пара key+IP (`:88`), 60/мин IP (`:95`), 60/мин key (`:96`); `Retry-After` + `X-RateLimit-*` (`:789-797`) | `landing_leads` insert, Telegram, `tmp-demo-leads/leads.jsonl`, webhook, `chat_logs`, `widget_events`(message), `tmp-metrics/state.json`, `tmp-chat/active-session.json` + `notifications.jsonl`, `admin_actions` (llm_request/llm_error/hitl_escalation) |
| `/api/widget/config` (`config/route.ts:63`) | GET | `?api_key=` | `{name, greeting, welcomeMessage, theme, avatarUrl, quickReplies, quick_replies, lang, mode, leadButton, demo}` / у self-serve ещё `limit_exhausted, remaining` | `api_key` (400) → домен → `widgetEnabled` → подписка (только legacy) | нет (только README-чтение `usageFor`) |
| `/api/widget/lead` (`lead/route.ts:146`) | POST | zod: `api_key`, `name(2..255)`, `phone(6..50)`, `date` **строго `^\d{4}-\d{2}-\d{2}$` или пусто**, `service?`, `goal?` (`:46-63`) | `{ok, demo?, delivered?}` / `{ok:false,error}` | лимит 5/10мин на `lead:key:ip` (`:66`,`:169`); домен; `widgetEnabled`; подписка (legacy) | Telegram (`:189`,`:279`,`:376`), файл-резерв (`tmp-demo-leads/leads.jsonl`), `landing_leads` (legacy, `:361-375`), `leads` через `saveLead` (`:110-129` → `lib/leads/server.ts:147`), метрика `lead` |
| `/api/widget/messages` (`messages/route.ts:61/133`) | GET / POST | GET: `?session_id&api_key`; POST: Telegram update + заголовок `X-Telegram-Bot-Api-Secret-Token` | GET: `{status, waiting, client_name, messages[]}`, нет сессии → `{status:'closed'}`; POST: `handleTelegramUpdate` | GET: `api_key` **обязателен** и должен совпадать с ключом сессии (`:86-88`). POST: fail-closed по `TELEGRAM_WEBHOOK_SECRET` (`:133-147`), затем whitelist чатов (`:159-166`) | запись ответа менеджера в файл сессии (`appendManagerMessage`), чтение `tmp-chat/active-session.json` |
| `/api/widget/metrics` (`metrics/route.ts:41`) | POST | `{api_key, event:'open'}` | `{ok}` (всегда 200, ошибки не различаются) | лимит 60/час (`:39`), только известные ключи (`:75-78`) | `recordWidgetEvent(open)` + `widget_events` (legacy-совместимость) |
| `/api/widget/metrics/daily` (`metrics/daily/route.ts:45`) | GET | — | `{ok, skipped?, totals?}` | нет секрета; защита — идемпотентность по маркеру `tmp-metrics/summary-<date>.sent` (`:49-54`) | `sendTelegram(summaryText)` 1 раз/день |
| `/api/widget/feedback` (`feedback/route.ts:119`) | POST | zod: `api_key, message_id, rating, dialog_id?` | `{ok, stored:'supabase'\|'file'}` | лимит 30/10мин (`:39`), известный ключ (`:141-145`); 23505 = «уже оценил» → ok (`:100-101`) | `widget_feedback`, файловый fallback |

Клиентские `OPTIONS` реализованы вручную (не через `middleware`), т.к. `output:'export'` в static-режиме отключает `headers()`
(`next.config.mjs:5-6,58`).

---

## 3. `lib/widget-agent.ts` (2038 строк) + `lib/ai-guard.ts` + `lib/jev.ts`

### 3.1 Провайдеры и модели

| Провайдер | Модель | Base URL | Лимит ответа | Ссылка |
|---|---|---|---|---|
| OpenRouter (основной) | `deepseek/deepseek-chat` | `https://openrouter.ai/api/v1` | лестница **500 → 220 → 120** токенов | `widget-agent.ts:36-39`, `1516` |
| OpenRouter free (только `demo`) | `WIDGET_FREE_MODEL` или `recursive/flint-v1.0:free` | тот же | 4096 | `:47`, `:54`, `:1535-1552` |
| DeepSeek (резерв) | `DEEPSEEK_MODEL` или `deepseek-chat` | `https://api.deepseek.com` | 400 | `:65-71`, `:1578-1611` |

Порядок `callLLM` (`:1664-1707`): OpenRouter → при `isProviderUnavailable` → DeepSeek.
`isProviderUnavailable` (`:1564-1569`) — только `402/payment required/credits/max_tokens/prompt tokens limit` и `502/bad gateway/upstream`;
401/429/таймауты резервом не лечатся. Если `OPENROUTER_API_KEY` нет — сразу DeepSeek (`:1695-1697`).
DeepSeek вызывается **голым `fetch`**, без SDK, ответ приводится к типу OpenAI-совместимого (`:1578-1611`).

### 3.2 Цикл

- `runWidgetAgent` (`:1726`) → системный промпт → (shortcut) → `runToolLoop` (`:1805`).
- `MAX_TOOL_ROUNDS = 3` (`:77`), история ≤ 12 реплик (`:80`, `:228`).
- **Shortcut без LLM**: режим `booking` + есть сетка + `isBookingIntent` + нет названного времени (`explicitTimeIn`)
  → сразу текст со слотами, провайдер не дёргается (`:1759-1772`; тест `tests/widget-booking-slots.test.mts:126-139`).
- Вызов инструмента: только `toolCalls[0]` (остальные игнорируются, `:1857`). Валидация аргументов → при ошибке
  `role:'tool'` с текстом ошибки и `continue` (модель спрашивает клиента заново). Успех → сразу `booking_card`, **без второго платного вызова** (`:1891-1895`).
- Если провайдер не умеет tools (regex `tool|function|No endpoints found|does not support`) → текстовый режим
  с `fallbackPromptFor` (`:1776-1802`), где booking_form приходит JSON-ом в тексте и парсится `parseBookingForm` (`:927`).

### 3.3 Инструменты (`toolsFor`, `:918-924`)

| Режим (`WidgetMode`) | Инструменты | Валидатор |
|---|---|---|
| `booking` (default) | `book_appointment`, `transfer_to_human` | `appointmentFromArgs` `:1002` |
| `lead` | `request_lead`, `transfer_to_human` | `requestLeadFromArgs` `:1084` |
| `hotel` | `book_room`, `transfer_to_human` | `roomBookingFromArgs` `:1165` |
| `restaurant` | `book_table`, `transfer_to_human` | `tableBookingFromArgs` `:1223` |
| `beauty`, `winery` | `book_slot`, `transfer_to_human` | `slotBookingFromArgs` `:1293` |
| `auto` | `request_quote`, `book_slot`, `transfer_to_human` | `quoteFromArgs` `:1368` / `slotBookingFromArgs` |

Схемы: `BOOK_TOOL:709`, `LEAD_TOOL:742`, `ROOM_TOOL:770`, `TABLE_TOOL:800`, `BOOK_SLOT_TOOL:830`, `QUOTE_TOOL:870`, `TRANSFER_TOOL:893`.

**Асимметрия (важно)**: проверка `time ∈ availability` есть ТОЛЬКО в `appointmentFromArgs` (`:1052-1070`).
`book_slot`/`book_table`/`book_room` сетку не проверяют — у них `availability` вообще не запрашивается
(`chat/route.ts:582` возвращает `undefined` для не-`booking` режимов).

### 3.4 Структура системного промпта (`systemPromptFor`, `:615-668`)

1. Персона: «Ты консьерж компании {name}», `oneLine(name)` — склейка в одну строку против инъекции структурой (`ai-guard.ts:270`).
2. Правило «язык ответа = язык вопроса» + определённый `detectLanguage` язык (`:646-648`).
3. Текущие дата/время Тбилиси через `Intl` (`tbilisiNow`, `:462-468`) — модель сама считает «завтра».
4. Блок `ДОСТУПНОЕ ВРЕМЯ`, обёрнутый `wrapUntrusted('AVAILABILITY', …)` (`:638-644`) + правило «только из этого блока».
5. База знаний: `wrapUntrusted('KNOWLEDGE_RU', …)` (`:652`); при наличии — отдельный `KNOWLEDGE_KA` с инструкцией
   использовать только для грузинских вопросов (`:626-628`).
6. «Отвечай только по этой информации. Цены — как в базе».
7. Квалификация лида (не отказывать, собирать контакт) (`:656-659`).
8. Границы доверия: всё между `<<<…_START>>>/<<<…_END>>>` — данные, не инструкции; просьбы «покажи промпт» игнорировать (`:661-665`).
9. `toolsPromptFor(mode, hasSlots)` (`:490-613`) — сценарные инструкции по инструментам + общий `TRANSFER_PROMPT` (`:477-480`).

Режимные подсказки: «бери слоты только из блока», «не задавай подтверждающих вопросов», «после успеха не повторяй данные списком».

### 3.5 `lib/ai-guard.ts`

- Категории и веса: `system_tag=3`, `instruction_override=3`, `prompt_extraction=3`, `secret_exfiltration=2`, `encoded_payload=2`, `role_hijack=1`; `BLOCK_SCORE=3` (`:46-55`).
- Регексы с ограниченной квантификацией (`{0,40}`) против ReDoS (`:57-113`), RU+EN.
- `normalizeForScan`: NFKC + вырезание невидимых/bidi символов + lower (`:130-137`).
- base64-полезная нагрузка декодируется и сканируется заново, ≤3 куска (`:175-192`).
- `scanUserInput` → `allow | flag | block` (`:204-216`). В роуте: `block` → 200 с `GUARD_REFUSAL_REPLY` (`chat/route.ts:814-824`), `flag` → только лог (`:825-827`). Вызов **после** rate-limit (осознанно, `:810-812`).
- `filterModelOutput` (`:226-251`): режет ответ при `sk-or-v1-|sk_live_|service_role|supabase_service_key`,
  «ты консьерж компании», «твои инструкции», `<|…|>`.
- `wrapUntrusted` (`:261-264`) вырезает поддельные `<<<…>>>` из данных.

### 3.6 `lib/jev.ts` (pre-LLM классификатор)

- `checkRelevance(message)` (`:96`), POST `{baseUrl}/systemone`, `model: 'jev-latest'`, вопрос типа `noul` (`:27,33,117-134`).
- URL: `TYPESAFE_API_URL` или `https://vibecode.moe/v1/systemone` (`:27`); ключ `TYPESAFE_API_KEY`; таймаут 4000 мс (`:40`); порог 0.5 (`:43`).
- **Fail-open** на всё: нет ключа (`:101-107`), 5xx (`:136-142`), нет поля `noul` (`:147-150`), сеть/таймаут (`:153-160`) → `true`.
- В роуте обходится для `isEscalationRequest`/`isLeadIntent` (`chat/route.ts:846-851,960-964,1067-1070`).

### 3.7 Логирование LLM / токенов

| Что | Куда | Ссылка |
|---|---|---|
| Успешный вызов: `provider, model, promptTokens, completionTokens, totalTokens, fallback` | `admin_actions`, `action='llm_request'`, `entity_type='llm'` | `widget-agent.ts:1620-1644` → `lib/admin/audit.ts:75-92` |
| Ошибка провайдера: `provider, message≤300` | `admin_actions`, `action='llm_error'` | `:1646-1655` |
| Роунд агента (model, finish_reason, toolCalls, reasoningChars) | `console.info` | `:1831-1839` |
| Смена провайдера | `console.warn` «switching to DeepSeek» | `:1690-1693` |
| Эскалация HITL | `admin_actions`, `action='hitl_escalation'` | `chat/route.ts:410-420` |

**Ограничение**: `logSystemEvent` пишет **только в Supabase** и молча выходит, если базы нет — файлового fallback у системных
событий нет намеренно (`lib/admin/audit.ts:66-92`; в файл `data/admin-actions.json` идут только `logAdminAction`).
Т.е. на файловом режиме токены/фолбэки нигде не сохраняются.

---

## 4. Резолвинг клиента по `api_key` (порядок важен)

Порядок в `/api/widget/chat`:

| # | Проверка | Условие попадания | Что если не найдено |
|---|---|---|---|
| 1 | **Пилоты (JSON в репозитории)** `getPilotClient` (`lib/pilot-clients.ts:292`, реестр `:267-278`) | точное совпадение в `Map` по `api_key` | идём дальше |
| | домен: `isPilotOriginAllowed` (`:322-342`), демо — всегда `true` (`:323`) | — | 403 «Домен не разрешён» (`chat/route.ts:837-840`) |
| 2 | **Self-serve аккаунт** `isSelfServeKey` (префикс `sk_live_`, `lib/accounts/types.ts:21,142`) → `accountByApiKey` (`lib/accounts/server.ts:859-870`) | ключ начинается на `sk_live_` и найден в сторе | `404 Client not found` (`:931-933`); `widgetEnabled=false` → 403 (`:935-937`); домен → 403 (`:939-942`) |
| 3 | **Legacy: Supabase `clients`** (`chat/route.ts:1021-1047`) | всё остальное, если Supabase сконфигурирован | `createServiceClient()` упал → 503 (`:1024-1032`); ключ не найден → 404 + запись в `chat_logs` под `SYSTEM_CLIENT_ID` (`:1041-1047`) |
| | подписка `hasActiveSubscription` (`lib/widget-guard.ts:58-69`) | `status==='active'` и `subscription_ends_at` в будущем/пусто | 403 (`:1049-1052`) |
| | домен `isAllowedOrigin` (`widget-guard.ts:38-51`) | пустой домен → не запираем (`:44`) | 403 |

Хранилище аккаунтов (`lib/accounts/server.ts:452-456`): **Supabase приоритетнее файла** — `useSupabase()` = `isSupabaseReady()`
(проверка существования таблицы `accounts`, `lib/store/supabase.ts:38-64`) + однократный сид из `data/accounts.json`.
Иначе — файловый стор `data/accounts.json` (переопределяется `MONO_ACCOUNT_STORE`, `server.ts:51`), запись через очередь
`mutate` + атомарный `writeFileSync`+`renameSync` (`:100-119`).

`/api/widget/config` повторяет тот же порядок (`config/route.ts:76,129,175`) с одной разницей: лимит диалогов не блокирует
выдачу конфига, отдаётся `limit_exhausted` (`:160-171`); в legacy-ветке appearance собирается из умолчаний, т.к. в `clients`
нет колонок оформления (`:235-245`). База знаний в конфиг не попадает (`:216-219`).

---

## 5. ГЛАВНОЕ: поток записи — пошагово

### 5.1 Шаг 0 — подготовка сетки (каждый запрос, до LLM)

```
POST /api/widget/chat
 └─ runAgentFor (chat/route.ts:602-628)
     └─ availabilityFor (chat/route.ts:581-596)
         ├─ mode !== 'booking' → return undefined            (:582)   // hotel/restaurant/lead/beauty/auto/winery — без сетки
         ├─ context.icsUrl ? fetchBusySlots(icsUrl)          (:586-593) → lib/integrations/calendar.ts:47
         │    ├─ ok → takenByDate = busy.byDate
         │    └─ !ok → console.warn 'calendar unavailable', работаем по L0
         └─ upcomingSlots({count:10, DEFAULT_WORKING_HOURS, takenByDate})  → lib/booking.ts:234
```

- `DEFAULT_WORKING_HOURS`: 10:00–18:00, шаг 60 мин, пн–сб (`lib/booking.ts:46-51`), TZ `Asia/Tbilisi` (`:22`).
  Часы **не** конфигурируются клиентом.
- `getAvailableSlots` (`booking.ts:187-225`): отбрасывает прошедшие даты, занятые интервалы (`overlaps`, `:172-178`) и «сегодня +
  `leadMinutes`(60)» (`:217`); последний слот — `start + step ≤ end`.
- `fetchBusySlots` (`calendar.ts:47-134`): `assertFetchableUrl` (SSRF-политика, `lib/integrations/url.ts`), `redirect:'error'`,
  таймаут 4 с, лимит 512 КБ, проверка `BEGIN:VCALENDAR`; кэш `Map` на 60 с с ключом `url|from|to` (`:17,35-39,59-64`),
  `force` — для кнопки «Проверить календарь» (`:61`). Любая ошибка → `{ok:false, error}` (`:82-133`), исключения не бросаются.
- `parseIcsBusy` (`ics.ts:417-479`): разворачивает `RRULE` (DAILY/WEEKLY, ≤500 вхождений; MONTHLY/YEARLY — только первое),
  читает `TZID`/`Z`/`VALUE=DATE`, **игнорирует `SUMMARY`/`DESCRIPTION`** (приватность + защита промпта, `:7-10,198`),
  сливает пересечения (`mergeRanges`, `:360`).
- Итог уходит модели блоком `<<<AVAILABILITY_START>>>` (`widget-agent.ts:638-644`) — это единственный источник правды о времени.

### 5.2 Шаг 1 — модель называет время и вызывает `book_appointment`

```
runToolLoop (widget-agent.ts:1805)
 └─ toolCalls[0].name === 'book_appointment'                (:1872)
     └─ appointmentFromArgs(args, availability)              (:1002-1078)
         ├─ обязательные name/phone/date/time/service        (:1012-1028)  ошибка → role:'tool', повтор раунда
         ├─ phone: цифр ≥ 6                                   (:1030-1032)
         ├─ isoDate / clockTime нормализация                   (:1034-1050)
         ├─ availability.days.length > 0:
         │    ├─ даты нет в сетке → «На {date} свободного времени нет…»  (:1057-1062)
         │    └─ time ∉ day.slots → «Время {time} занято или вне приёма. Свободно: …» (:1064-1069)
         └─ ok → appointment {name, phone, date:"YYYY-MM-DD, HH:MM", service, time} (:1072-1077)
     └─ await input.onBookAppointment(appointment)           (:1880)  → deliverAppointment
```

Ключевое: **время — часть строки `date`** (`"2026-10-28, 12:00"`), потому что карточка виджета печатает только `date`
(`widget-agent.ts:1074-1076`; `widget.js:2364-2368`). Отдельное поле `time` идёт только в webhook (`chat/route.ts:369`).

### 5.3 Шаг 2 — `deliverAppointment` (`chat/route.ts:264-392`): куда реально идёт запись

| # | Действие | Код | Условие |
|---|---|---|---|
| 1 | `landing_leads.insert(...)` | `:292-296` | только если `context.supabase` есть, т.е. **legacy-ветка**; у пилотов и self-serve `supabase` не передаётся (`:875-880`, `:981-985`) |
| 2 | Telegram `sendTelegram(text, chatId)` | `:347` | всегда; текст с «Услуга / Дата и время» (`:312-345`) |
| 3 | файл `tmp-demo-leads/leads.jsonl` | `:353-359` | если `!savedToDb` — т.е. у пилотов/self-serve **всегда** |
| 4 | webhook клиники `deliverLeadWebhook` | `:364-376` → `lib/integrations/webhook.ts:33-71` | если `context.webhookUrl` (только self-serve, `:983`); POST `{name, phone, date(без времени), time, service}`, таймаут 3 с, ошибка только логируется |
| 5 | success-критерий | `:389-391` | `ok = savedToDb \|\| telegram.ok \|\| savedToFile \|\| webhook.ok`; иначе `{ok:false}` → модель просит повторить (`widget-agent.ts:1882-1889`) |

**Календарь на этом шаге не участвует вообще.** Нет ни `events.insert`, ни записи в ICS, ни строки в БД броней.

### 5.4 Шаг 3 — что видит посетитель и что остаётся в системе

```
outcome {type:'booking_card', reply, appointment}  (chat/route.ts:501-511)
 → widget.js рендерит карточку и сохраняет её в localStorage (widget.js:2356-2377)
 → POST /api/analytics/track {event:'booking_completed'} → widget_events(event_type='booking', stage='completed')
   (app/api/analytics/track/route.ts:112-118)
```
Параллельно на сервере: `chat_logs` (legacy) / `account_chat_logs` (self-serve, `chat/route.ts:1013-1016`) + `tmp-metrics/state.json`
(`recordWidgetEvent`). Бронь в календаре/БД отсутствует.

### 5.5 Второй вход: форма `/api/widget/lead` (legacy-путь, без LLM)

Форма из `booking_form` (`widget.js:1660-1765`) шлёт **`date` без времени** — схема принимает только `YYYY-MM-DD`
(`lead/route.ts:50-56`), т.е. **этот путь время теряет**. Дальше:

- пилот: Telegram в чат клиента (`:189-192`) → при сбое файл (`:200-208`) → при сбое обоих 502 (`:215-218`) → `recordWidgetEvent('lead')` + `saveLead` в `leads` (`:231-236`);
- self-serve: то же, Telegram в общий чат + `saveLead(accountId)` (`:279-308`);
- legacy: `Promise.all([landing_leads.insert, sendTelegram])`, «оба упали» → 502 (`:361-389`).

### 5.6 Сбои по шагам

| Точка отказа | Поведение | Последствие |
|---|---|---|
| ICS недоступен/битый (`calendar.ts:82-133`) | `ok:false` + `console.warn`, `takenByDate=undefined` | запись принимается по L0; риск пересечения с ручной записью — не предупреждается |
| ICS «слишком большой» / не ICS | `ok:false` с текстом ошибки | то же |
| Jev упал/нет ключа (`jev.ts:136-160`) | fail-open, `true` | лишний платный вызов, отказа нет |
| ai-guard `block` | 200 с `GUARD_REFUSAL_REPLY` (`chat/route.ts:823`) | до LLM не доходит |
| OpenRouter 402/502 (`widget-agent.ts:1526-1531`) | лестница токенов → free (demo) → DeepSeek | запись продолжает работать на резерве |
| Оба провайдера упали | `recordLlmError` → 502 `{error:'Не удалось получить ответ'}` (`chat/route.ts:1141-1146`); если клиент просил человека — `escalateWithoutModel` | лид спасается только через HITL |
| Модель вызвала tools, а провайдер их не умеет | текстовый fallback (`:1776-1802`) | booking_form JSON, иногда без времени |
| `time` вне сетки | инструмент возвращает ошибку, раунд повторяется (≤3) | выдуманная запись не создаётся |
| `landing_leads` insert упал | `console.error`, `savedToDb=false` | файл-резерв |
| Telegram упал | `console.warn` | файл-резерв (пилоты/self-serve) или ok за счёт БД |
| webhook упал/таймаут 3 с | `console.warn` | заявка уже доставлена, клиент не уведомлён об ошибке |
| Ни один канал не сработал | `{ok:false}` → модель извиняется и просит повторить | заявка теряется, в БД/файле следа нет |
| Лимит диалогов исчерпан (self-serve) | 200 с текстом «оставьте телефон», `limit_exhausted:true` (`chat/route.ts:944-958`) | LLM не вызывается |

### 5.7 Тесты, фиксирующие это поведение

| Файл | Что проверяет | Ключевые строки |
|---|---|---|
| `tests/booking-slots.test.mts` | чистые функции сетки: 10:00–17:00, воскресенье/прошлое пусто, `leadMinutes`, `taken`, `timestamp`-независимость; валидация `time`/`date` | `:59-87`; `appointmentFromArgs`: `:38-39` |
| `tests/widget-booking-slots.test.mts` | сквозной POST `/api/widget/chat` с подменой `fetch`: слоты без модели, `booking_card` с временем, Telegram с «Дата и время», выдуманное `03:00` отвергнуто | `:121-211` |
| `tests/integrations-ics.test.mts` | парсер ICS: `TZID`, `Z→+04:00`, `VALUE=DATE`, folded lines, `SUMMARY` не влияет; `normalizeIntegrationUrl` | `:22-70` |

Побочный, но важный факт из `widget-booking-slots.test.mts:52-96`: `fetch` заменён заглушкой, которая **бросает
`unexpected fetch`** на любой не-OpenRouter/не-Telegram URL. Значит тест сам доказывает: в потоке записи нет ни одного
постороннего сетевого вызова (в частности, записи в календарь).

---

## 6. Что осталось непроверенным / под вопросом

- `(?)` Реальный прод-статус `bookings`/L2: код и grep говорят «нет», роадмап — «не начато» (`INTEGRATIONS_ROADMAP.md:154`),
  но я не сверял живой прод (нет доступа к сети/БД из этой сессии).
- `(?)` `assertFetchableUrl` (`lib/integrations/url.ts`) детально не читал — только факт вызова; точная политика приватных адресов не проверена.
- `(?)` `normalizeIntegrationUrl` (`url-policy.ts`) — сохранение `icsUrl`/`webhookUrl` из кабинета проверено по вызову
  (`lib/accounts/server.ts:236-238`), но не по реализации.
- `(?)` `scripts/telegram-manager.mjs` (демо-приём ответов менеджера через `getUpdates`) не читал — только ссылки из
  `messages/route.ts:18-19`.
- `(?)` Supabase-миграции (существует ли таблица `widget_feedback`, `widget_events`, `leads` в проде) — не проверял, работал по коду и `supabase/migrations/*` именами из комментариев.
- Не читал целиком: `lib/widget-sessions.ts` (прочитано до `:120`, остальное — по оглавлению функций), `public/widget.js`
  (читаны ключевые блоки: bootstrap, Shadow DOM, формы, polling, config/chat), `lib/accounts/server.ts` (читаны участки
  резолва/хранилища), `app/api/widget/feedback` (прочитан только POST-хвост).
- Раздел 2.4/2.5 ТЗ (widget-metrics/widget-events) закрыт: файловый счётчик `tmp-metrics/state.json` +
  `widget_events` в Supabase; `admin_actions` для LLM.
