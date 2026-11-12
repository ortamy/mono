# API reference

> **Частично устарело** (сверено 12.11.2026). Канон текущей архитектуры —
> [CURRENT_ARCHITECTURE.md](CURRENT_ARCHITECTURE.md). Здесь подробно описаны
> только `/api/widget/*` и партнёрка; полный список роутов — в коде
> (`app/api/**/route.ts`, 137 обработчиков).

## Общие правила

- Базовый URL: `https://mono-79im.onrender.com` (канон), локально
  `http://localhost:3000`.
- `trailingSlash: true` — в примерах слэш на конце.
- Все `/api/widget/*` отдают CORS `Access-Control-Allow-Origin: *` и обрабатывают
  `OPTIONS`. Без этого виджет на чужом домене не работает.
- `api_key` **публичен**: он лежит в HTML сайта клиента. Защита — домен, подписка,
  rate limit и длина сообщения, а не секретность ключа.
- Ошибки — JSON `{ "error": "..." }` (у `/api/widget/lead` — `{ "ok": false, "error": "..." }`).
- `runtime = 'nodejs'` у роутов с файлами (`node:fs`).

## GET `/api/widget/config/`

Конфиг и white-label для виджета.

**Query:** `api_key` — обязателен.

**Проверки:** пилот → домен; self-serve → аккаунт, `widgetEnabled`, домен;
Supabase → ключ, подписка, домен.

**Успех 200:**

```json
{
  "name": "Dental House",
  "greeting": "გამარჯობა! მე ვარ …",
  "theme": { "primaryColor": "#0d9488", "bgColor": "#ffffff", "textColor": "#0f172a" },
  "avatarUrl": "/demo/logos/dental-house.svg",
  "welcomeMessage": "გამარჯობა! …",
  "quickReplies": ["ფასები", "ჩაწერა"],
  "quick_replies": ["ფასები", "ჩაწერა"],
  "lang": "ka",
  "mode": "booking",
  "leadButton": null,
  "manager": {
    "name": "Нино",
    "role": "администратор",
    "responseTimeText": "обычно за 2 минуты"
  },
  "uiV2": true,
  "demo": false
}
```

Поля различаются по источнику:

- self-serve добавляет `limit_exhausted`, `remaining`;
- пилот добавляет `mode`, `leadButton`, `manager`, `uiV2`, `demo`;
- Supabase-клиент не отдаёт `mode`/`leadButton` (полей в таблице нет) и получает
  дефолтное оформление.

`manager` — необязательный контакт человека для handoff-карточки. Если его нет,
виджет пишет нейтральное «Администратор» и не обещает срок ответа. Поля
`name`, `role`, `responseTimeText` обрезаются до 60 символов. `uiV2: false` —
аварийный выключатель аддитивных UI-блоков; отсутствие поля означает
«включено».

База знаний в публичный конфиг **не входит**: `api_key` лежит в HTML страницы
клиента, поэтому вместе с ним нельзя отдавать содержимое `knowledge_base`.
Её читает только сервер в `POST /api/widget/chat` (аудит 2026-10-25, M-4).

`quick_replies` — дубль `quickReplies` для закэшированного старого `widget.js`.

**Ошибки:** `400` нет `api_key`; `403` домен/подписка/виджет выключен; `404`
клиент не найден; `503` нет Supabase-конфига.

## POST `/api/widget/chat/`

Главный эндпоинт: ответ агента, запись, перевод на человека.

**Тело:**

```json
{
  "api_key": "sk_live_…",
  "message": "Сколько стоит чистка?",
  "dialog_id": "d-123",
  "history": [
    { "role": "user", "text": "Здравствуйте" },
    { "role": "assistant", "text": "Здравствуйте! Чем помочь?" }
  ]
}
```

| Поле | Обяз. | Ограничения |
|---|---|---|
| `api_key` | да | ≤ 200 символов |
| `message` | да, если нет `action` | непустая, ≤ 1000 символов |
| `dialog_id` | нет | ≤ 120; иначе строится fallback по ключу и IP |
| `history` | нет | до 12 реплик, каждая ≤ 1000; невалидные реплики отбрасываются |
| `action` | нет | `booking_confirm` из Booking Canvas; см. ниже |

**Валидация тела.** Тело проверяется схемой `lib/widget-schema.ts`
(`parseChatRequest`). Лишние ключи верхнего уровня **отбрасываются**, а не
превращаются в `400`: виджет живёт на чужих сайтах, и старый закэшированный
сниппет не должен ломаться из-за нового поля. Строго проверяются `api_key`
(≤ 200), `message` (≤ 1000), `action` и `lang`; неизвестный `lang` игнорируется.
Тексты ошибок прежние.

**История.** `history` разбирается `historyItemSchema` (только `role` и `text`;
лишние ключи и реплики длиннее 1000 отбрасываются) и сканируется `scanHistory`:
подделанная реплика `assistant` и инструкция, разрезанная между двумя репликами,
до модели не доходят. Ответ клиенту при этом не блокируется — теряется только
контекст, заявка не пропадает.

**Аргументы инструментов LLM** проверяются там же `.strict()`-схемами. Лишний
ключ (например, `chat_id` для «куда отправить данные»), неверный тип или
значение длиннее лимита — ошибка текстом для модели, побочный эффект не
выполняется. Прежнее молчаливое обрезание строк убрано.

**Booking Canvas action (v2).** Вместо текста виджет может прислать
подтверждение выбранного слота. LLM не вызывается; сервер резервирует слот в
`bookings` (unique `owner_key + start_time`), пишет заявку идемпотентно и
возвращает `booking_card` + pass со статусом `confirmed`. ICS-файл брони
выгружается в `data/bookings-ics/<id>.ics`.

```json
{
  "api_key": "sk_live_…",
  "dialog_id": "d-123",
  "action": {
    "type": "booking_confirm",
    "service": "чистка",
    "date": "2026-11-05",
    "time": "14:00",
    "name": "Анна",
    "phone": "+995 555 11 22 33",
    "idempotency_key": "8c4e0f0e-3f8a-4d9e-9b7f-3b9f6f2c1a10",
    "lang": "ru"
  }
}
```

- `200` — `booking_card` + `reference` + pass `confirmed`; повтор с тем же
  `idempotency_key` возвращает ту же заявку, даже если слот уже занят.
- `409` — слот занят/вне сетки; тело содержит `reply` и свежий `booking_canvas`
  в `ui`, без создания лида. Конфликт слота проверяется по `bookings`, а не
  только по календарю.
- `400` — невалидные поля/ключ идемпотентности; `403` — домен/подписка;
  `429` — rate limit.
- `uiV2: false` в конфиге клиента отключает canvas/pass; ответ остаётся
  legacy-карточкой/текстом.

**Rate limit:** 10 запросов в минуту на пару `api_key + IP`; дополнительно
60/мин на IP и 60/мин на `api_key` — против ротации ключа или прокси. Счётчик
общий для инстансов: Supabase `rate_limits` + RPC `consume_rate_limit`
(миграция 005); при недоступности — память процесса.

**Варианты ответа 200:**

```json
{ "reply": "Чистка — от 100 GEL, 45 минут. Записать вас?" }
```

Ответ на «хочу записаться» без названного времени — тот же `reply`, но с
`ui_version: 1` и `booking_canvas` для `widget.js?v=2`: сервер сам отдаёт
свободные окна, не вызывая модель. Старый виджет видит только `reply`.

```json
{ "reply": "Записываю на «чистка». На какое время вас записать? Свободно: 06.11 (чт) — 10:00, 11:00, 12:00. Напишите удобное время, имя и телефон — и я оформлю запись." }
```

```json
{
  "type": "booking_card",
  "reply": "Готово! Записал вас: чистка, 2026-10-28, 12:00.",
  "reference": "DH-7K3M",
  "appointment": {
    "name": "Анна",
    "phone": "+995…",
    "date": "2026-10-28, 12:00",
    "time": "12:00",
    "service": "чистка"
  }
}
```

`reference` — короткий код заявки. Он хранится в `landing_leads.payload`
вместе с `idempotency_key`; unique-индексы миграции 023 не дают создать второй
лид при повторной отправке. Для старых закэшированных виджетов поле лишнее и
игнорируется.

Для режимов `booking`, `beauty`, `auto` и `winery` ответ `booking_card`
дополнительно содержит pass-блок:

```json
{
  "ui_version": 1,
  "ui": [
    {
      "type": "appointment_pass",
      "version": 1,
      "id": "pass_dh7k3m",
      "props": {
        "status": "requested",
        "reference": "DH-7K3M",
        "lang": "ru",
        "appointment": {
          "date": "2026-11-05",
          "time": "14:00",
          "service": "чистка",
          "phoneMasked": "+995 *** ** 33"
        },
        "qr": { "dataUrl": "data:image/png;base64,…", "alt": "QR-код записи", "text": "DH-7K3M|2026-11-05|14:00|чистка" },
        "actions": [
          { "id": "ics", "label": "В календарь" },
          { "id": "qr", "label": "Показать QR" },
          { "id": "reschedule", "label": "Перенести" }
        ],
        "createdAt": "2026-10-30T09:00:00.000Z"
      }
    }
  ]
}
```

`.ics` собирается в браузере; QR генерируется на сервере и не содержит имени
или телефона. Старый виджет блок игнорирует и печатает legacy `booking_card`.
Для `lead`, `hotel` и `restaurant` pass не добавляется: у них другая модель
времени.

У записи на приём `date` содержит дату и время одной строкой: карточка виджета
печатает только это поле, а `public/widget.js` закэширован в браузерах. `time` —
машинное поле для уведомления и будущей записи в календарь.

```json
{
  "type": "human_escalation",
  "status": "waiting_manager",
  "reply": "Администратор уже подключился к диалогу.",
  "reason": "Клиент просит менеджера: …",
  "ui_version": 1,
  "ui": [
    {
      "type": "handoff",
      "version": 1,
      "id": "ho_demo",
      "props": {
        "status": "waiting_manager",
        "lang": "ru",
        "manager": { "name": "Нино", "role": "администратор", "responseTimeText": "обычно за 2 минуты" },
        "reasonCategory": "requested",
        "startedAt": "2026-10-30T09:00:00.000Z",
        "typing": false
      }
    }
  ]
}
```

`ui_version`/`ui` — аддитивный слой для `widget.js?v=2`. Старый закэшированный
скрипт их игнорирует и работает по `reply`/`type`; новый рисует карточку
менеджера. `reasonCategory` — `requested | knowledge_gap | complaint | unknown`;
сырой `reason` с контактами остаётся в legacy-поле и Telegram. `typing` всегда
`false`: Telegram Bot API не отдаёт состояние набора, поэтому таймер ожидания
честный, а «менеджер печатает» не имитируется.

```json
{ "type": "waiting_manager", "status": "waiting_manager", "reply": "Ваше сообщение передано администратору." }
```

```json
{ "reply": "Это не из моего списка услуг, но давайте разберёмся. Расскажите, пожалуйста, что нужно сделать? Если удобнее — оставьте телефон или Telegram, и менеджер свяжется с вами." }
```

```json
{ "reply": "Извините, консьерж временно недоступен…", "limit_exhausted": true }
```

`type: "booking_form"` — совместимость со старым контрактом, когда провайдер не
умеет tools. В обычном режиме форма больше не показывается: намерение записаться
сначала получает список свободных окон, а запись создаёт `book_appointment` с
обязательным `time`.

**Ошибки:** `400` нет полей/длинное сообщение; `403` домен/подписка/виджет
выключен; `404` ключ; `429` rate limit (+`Retry-After`); `502` LLM недоступен;
`503` нет ключа/Supabase.

**Что происходит внутри:** [AI_AGENT_SPEC.md](../01-product/AI_AGENT_SPEC.md).

## POST `/api/widget/lead/`

Заявка из формы виджета (не через модель).

**Тело:**

```json
{
  "api_key": "sk_live_…",
  "name": "Анна",
  "phone": "+995 595 77 48 55",
  "date": "2026-10-25",
  "service": "чистка",
  "goal": ""
}
```

| Поле | Обяз. | Ограничения |
|---|---|---|
| `api_key` | да | ≤ 200 |
| `name` | да | 2–255 |
| `phone` | да | 6–50 |
| `date` | нет | `YYYY-MM-DD` или пусто |
| `service` | нет | ≤ 255 |
| `goal` | нет | ≤ 300; если задан — сценарий заявки, дата/услуга не печатаются |

**Rate limit:** 5 заявок за 10 минут на `api_key + IP`.

**Успех 200:** `{ "ok": true }`; у пилота — `{ "ok": true, "demo": true, "delivered": "telegram" }` или `"file"`.

**Ошибки:** `400` валидация; `403` домен/виджет/подписка; `404` ключ; `429`;
`502` не сработали ни Telegram, ни файл; `503` нет Supabase.

`delivered: "file"` — Telegram не настроен, заявка в `tmp-demo-leads/leads.jsonl`.
Клинике в таком виде отдавать нельзя.

У демо-ключа `sk_demo_dental` уведомление уходит в личный чат основателя
(`telegram_chat_id` в `lib/pilot-clients.ts`, переопределяется
`TELEGRAM_FOUNDER_CHAT_ID`), а не в общий `TELEGRAM_CHAT_ID`: администратора у
демо нет, а на живом показе по заявке перезванивает основатель.

## GET `/api/widget/messages/`

Ответы живого менеджера для виджета (polling раз в 3 секунды).

**Query:** `session_id` (обяз.), `api_key` (рекомендуется).

**200:**

```json
{
  "session_id": "d-123",
  "status": "waiting_manager",
  "waiting": true,
  "client_name": "Dental House",
  "messages": [{ "id": "…", "text": "Администратор: добрый день", "at": "…", "from": "manager" }]
}
```

Нет сессии → `200` `{ status: "closed", waiting: false, messages: [] }`. Пустой
или чужой `api_key` → `403`: без совпадения с ключом сессии переписка не
отдаётся (раньше запрос без `api_key` проходил проверку — см.
`docs/SECURITY_AUDIT.md`, H-4).

## POST `/api/widget/messages/`

Telegram webhook: принимает update Bot API и кладёт ответ менеджера в сессию.

`X-Telegram-Bot-Api-Secret-Token` проверяется **всегда** (сравнение за
постоянное время): если `TELEGRAM_WEBHOOK_SECRET` не задан, роут отвечает
`503` — fail-closed. Update из чата, которого нет в allowlist
(`TELEGRAM_CHAT_ID` + `telegram_chat_id` пилотов), игнорируется: `200`
`{ ok: true, ignored: "foreign_chat" }`.

Ответ менеджера адресуется сессии по `message.reply_to_message.message_id`
(сверяется чат) или по коду `#a1b2c3` в начале текста. Без привязки — только
если ждущая сессия ровно одна. Неоднозначный ответ не уходит клиенту:
`200 { ok: true, ignored: "ambiguous" }` и подсказка менеджеру в Telegram.
Пустой после кода текст — `{ ok: true, ignored: "empty" }`. Если сессия уже не
ждёт менеджера — `422`.

## POST `/api/widget/metrics/`

Legacy-счётчик открытий для закэшированных версий `widget.js`.

**Тело:** `{ "api_key": "…", "event": "open" }`.
Считаются только известные ключи (пилоты и self-serve) и только `open`; остальное —
`{ ok: true }`. Пишет файловый счётчик и строку `open` в `widget_events`.
Rate limit 60/час на ключ+IP. Ошибки не ломают виджет — всегда `200`.

## POST `/api/analytics/track/`

Ключевые события воронки виджета для `lib/analytics.ts` и `public/widget.js`.

**Тело:**

```json
{
  "api_key": "sk_live_…",
  "event": "ui_block_rendered",
  "session_id": "d-123",
  "metadata": { "block": "booking_canvas", "version": 1 }
}
```

События: `widget_opened`, `booking_started`, `booking_completed`,
`ui_block_rendered`, `ui_block_error`, `slot_viewed`, `slot_selected`,
`canvas_completed`, `pass_viewed`, `pass_action`, `handoff_shown`,
`handoff_first_reply`.

**200:** `{ "ok": true }`; неизвестный ключ — `{ "ok": false }` с тем же 200
(не раскрываем существование ключа). Rate limit 120/10 мин на ключ+IP; при
превышении тоже `200 { "ok": true, "throttled": true }` — виджет не должен
показывать ошибку.

Маппинг в `widget_events` без миграции CHECK: `event_type` остаётся
`open|message|booking`, granular-имя и стадия лежат в `metadata.event` /
`metadata.stage`.

| События | `event_type` |
|---|---|
| `widget_opened` | `open` |
| `booking_started`, `booking_completed`, `canvas_completed`, `pass_viewed`, `pass_action` | `booking` |
| `ui_block_rendered`, `ui_block_error`, `slot_viewed`, `slot_selected`, `handoff_shown`, `handoff_first_reply` | `message` |

`booking_completed` дополнительно увеличивает файловый счётчик `lead`;
`canvas_completed` пишет сервер после успешной заявки и не дублирует лид при
повторе с тем же idempotency key.

## GET `/api/widget/metrics/daily/`

Сводка в Telegram. Идемпотентна: один раз в день по Тбилиси, маркер
`tmp-metrics/summary-<date>.sent`. Пустой день не отправляется.

**200:** `{ "ok": true, "date": "2026-10-24", "totals": { "open": 12, "message": 7, "lead": 2 } }`
или `{ "ok": true, "skipped": "already-sent" | "no-activity" }`.
**502:** Telegram не принял.

## Партнёрская программа

Cookie сессии партнёра — HttpOnly `mono_partner`, 30 дней. Cookie атрибуции
`mono_ref` ставит `proxy.ts` при `?ref=CODE` тоже на 30 дней. Подробности
условий — [PARTNER_PROGRAM.md](../01-product/PARTNER_PROGRAM.md).

### POST `/api/partners/register/`

**Тело:** `{ "name": "Студия", "email": "you@studio.ge", "password": "…" }`
(name 2–120, email ≤ 190, пароль ≥ 8). Rate limit: 10/час на IP.

**201:** `{ "ok": true, "partner": { "id": "…", "referralCode": "AB12CD34", … } }`
+ `Set-Cookie: mono_partner=…; HttpOnly; SameSite=Lax`.
**Ошибки:** `400` валидация; `409` email уже занят; `429` лимит.

### POST `/api/partners/login/`

**Тело:** `{ "email": "…", "password": "…" }`. 20 попыток / 10 минут на IP.
**200:** `{ "ok": true, "partner": {…} }` + cookie. **401** — одна формулировка
на неверный email и пароль. **429** — перебор.

### POST `/api/partners/logout/`

Удаляет серверную сессию и чистит cookie. Всегда `200 { "ok": true }`.

### GET `/api/partners/me/`

Требует cookie партнёра, иначе `401`.

**200:**

```json
{
  "ok": true,
  "data": {
    "partner": { "id": "…", "name": "…", "email": "…", "referralCode": "AB12CD34", "balance": 40 },
    "stats": { "clicks": 12, "referrals": 1, "activeReferrals": 1, "earned": 40, "unpaid": 40, "paid": 0 },
    "referralLink": "https://mono-79im.onrender.com/?ref=AB12CD34",
    "referrals": [{ "id": "…", "clinicName": "Dental House", "status": "active", "commissionRate": 20, "createdAt": "…" }],
    "commissions": [{ "id": "…", "amount": 40, "status": "unpaid", "clinicName": "Dental House", "createdAt": "…" }],
    "storageMode": "supabase"
  }
}
```

Email клиентов в ответ не входит.

### POST `/api/affiliate/click/`

**Тело:** `{ "code": "AB12CD34", "path": "/" }`. Rate limit 60/мин на IP.
Всегда `200 { "ok": true }`, даже для неизвестного кода: иначе перебором можно
узнать, какие коды существуют.

### POST `/api/admin/partners/`

Только с валидной админ-cookie, иначе `401`.
**200:** `{ "ok": true, "snapshot": { "partners": [...], "totalOwed": 0, "storageMode": "supabase", "generatedAt": "…" } }`.
Строка партнёра: `id`, `name`, `email`, `referralCode`, `referrals`,
`activeReferrals`, `owed`, `earned`, `paid`, `clicks`, `createdAt`.

### POST `/api/admin/partners/payout/`

**Тело:** `{ "partnerId": "uuid" }`. Только админ.
Переводит неоплаченные комиссии в `paid`, обнуляет `partners.balance`, пишет
`admin_actions`.

**200:** `{ "ok": true, "paid": 40, "snapshot": {…} }`.

### Связка при регистрации клиента

`POST /api/account/register/` читает cookie `mono_ref` (или необязательное поле
`ref` в теле) и создаёт `referrals` со статусом `active`, если код принадлежит
партнёру. Ответ дополняется `"referral": true`. Ошибка партнёрского шага не
отменяет регистрацию.

## Остальные эндпоинты

| Метод | Путь | Назначение | Ключевое |
|---|---|---|---|
| POST | `/api/lead/` | Заявки с лендинга, `/audit`, `/agents`, `/web`, `/developer`, `/voice`, `/concierge` и `/en/concierge` (high-ticket) | `name`, `turnover` (кроме `source=web/demo/high_ticket/high_ticket_en`), `phone` (кроме `source=web`), `source`; 5/10 мин; Supabase + Telegram |
| POST | `/api/marketplace/waitlist/` | Лист ожидания Agent Marketplace (`/marketplace`, `/en/marketplace`, smoke test) | `email` ≤ 254, `locale` (`ru`/`en`); 5/10 мин; `marketplace_waitlist`, без Telegram |
| POST | `/api/design-lead/` | Заявки с портфолио `/design` | `name`, `contact`, `task`, `budget`; только Telegram |
| POST | `/api/ai-search/audit/` | Публичный AEO-аудит сайта (hero, `/ai-search`, карточка AEO-аудитора) | `url`; 5/10 мин и 40/сутки на IP; администратору (`admin_token` или `accounts.role = 'admin'`) лимит не применяется; 24 проверки (`checks`) — только администратору, гостю пустые + `access: 'guest'` (пейволл техотчёта); кэш по origin+тиру 10 мин |
| GET | `/api/ai-search/audit/paid/` | x402-discovery платного аудита: без платежа отдаёт `402` + base64 `PAYMENT-REQUIRED`, с платежом — метаданные | `X402_PAY_TO` не задан → 503; challenge не запускает скан и не списывает деньги; `PAYMENT-REQUIRED` — x402 v2 PaymentRequired |
| POST | `/api/ai-search/audit/paid/` | Платный audit API для агентов: тот же сканер + полный `checks` + B2A-отчёт | `url`, `profile?`; `PAYMENT-SIGNATURE` (x402 v2) вместо аккаунта; $1.00 USDC на Base mainnet; verify → скан → settle только после 2xx (за 400/502 не платят); лимит 30/мин на IP; 503 без `X402_PAY_TO` |
| POST | `/api/parser/` | Поиск чат-виджетов на списке сайтов | Только админ; `{ urls: [...] }`, до 30 запусков/10 мин |
| POST | `/api/dashboard/knowledge/` | Сохранение базы знаний из кабинета | `client_id`, `content` ≤ 200 000; service_role |
| POST | `/api/account/register/` | Регистрация self-serve | `email`, `password` (≥ 8), `clinicName?`, `ref?`; создаёт referral по cookie |
| POST | `/api/account/login/` | Вход | Bearer-токен |
| GET/PATCH | `/api/account/me/` | Профиль и white-label | `Authorization: Bearer …` |
| POST | `/api/account/key/` | Ротация API-ключа | Требует токен |
| POST | `/api/partners/register/` | Регистрация партнёра | `name`, `email`, `password`; 10/час на IP |
| POST | `/api/partners/login/` | Вход партнёра | Cookie `mono_partner`, 20/10 мин на IP |
| POST | `/api/partners/logout/` | Выход партнёра | Удаляет сессию и cookie |
| GET | `/api/partners/me/` | Кабинет партнёра | Cookie партнёра, иначе 401 |
| POST | `/api/affiliate/click/` | Счётчик переходов по `?ref=` | Всегда 200; 60/мин на IP |
| POST | `/api/admin/partners/` | Партнёры и задолженность | Только с админ-cookie |
| POST | `/api/admin/partners/payout/` | Отметить выплату партнёру | `partnerId`; audit log |
| POST | `/api/admin/login/` | Вход в админку | `ADMIN_LOGIN`/`ADMIN_PASSWORD`, HttpOnly-cookie |
| POST | `/api/admin/overview/` | Клиенты и аналитика | Только с валидной cookie, иначе 401 |
| POST | `/api/admin/metrics/` | MRR, воронка, диалоги, HITL, LLM, парсер, трафик сайта | Только админ; агрегат из Supabase |
| GET | `/api/admin/tasks/` | Задачи и агенты для `/admin/tasks` | Только админ-cookie |
| POST | `/api/admin/tasks/` | Создать задачу | `name`, `agentId`, `type`, `schedule`, `enabled`, `config`; zod |
| PATCH | `/api/admin/tasks/[id]/` | Изменить/включить/выключить | Частичный patch; config валидируется по типу |
| DELETE | `/api/admin/tasks/[id]/` | Удалить задачу и историю | Каскад по `task_runs` |
| POST | `/api/admin/tasks/[id]/run/` | Ручной запуск | 409, если задача уже `running`; таймаут 90 с |
| GET | `/api/admin/tasks/[id]/runs/` | История запусков | `?limit` до 200 |
| GET | `/api/admin/agents/` | Агенты со счётчиками и последними run | Только админ-cookie |
| POST | `/api/admin/agents/run/` | Отчёт агента из карточки; у `outreach-hunter` — пакет черновиков в очередь | `agentId`; только админ-cookie; 300 с; до 5 черновиков с enrichment; визуальный аудит — только при `OUTREACH_VISUAL=1` |
| GET | `/api/admin/agents/pipeline/` | Снимок пайплайна Hunter для вкладки «Пайплайн»: 4 стадии, медианы по меткам времени, последние проспекты и черновики | Только админ-cookie; read-only; в Supabase без миграции 044 — 503 с инструкцией |
| GET | `/api/admin/outreach/shot/[draftId]/[viewport]/` | Скриншот сайта проспекта для Battle Card (`viewport` = `desktop` \| `mobile`) | Только админ-cookie; путь берётся из `payload.battleCard.visualAudit` (не из query); `image/jpeg`, `private, max-age=600`; 404 без миграции 066 |
| POST | `/api/cron/tasks/` | Тик планировщика | `x-cron-secret` = `CRON_SECRET`; без секрета 503 |
| POST | `/api/cron/analytics-retention/` | Чистка `site_analytics` старше 180 дней | `x-cron-secret` = `CRON_SECRET`; без секрета 503; без миграции 059 — `skipped: true` |
| POST | `/api/cron/emails/` | Добивка писем «оплата получена»: сессии `paid` с пустым `email_sent_at` | `x-cron-secret` = `CRON_SECRET`; без секрета 503; `EMAIL_ENABLED=0` → 200 `{enabled:false}`; batch 20, `maxDuration` 60 |
| POST | `/api/analytics/track/` | Granular-события воронки виджета | Публичный; 12 событий, `metadata.event` без миграции CHECK |
| GET | `/api/og/` | OG-картинка 1200×630 | `force-static`, в static export → `/og.png` |

## Примеры проверки

```bash
# конфиг
curl "http://localhost:3000/api/widget/config/?api_key=sk_demo_dental"

# ответ агента
curl -X POST http://localhost:3000/api/widget/chat/ \
  -H "Content-Type: application/json" \
  -d '{"api_key":"sk_demo_dental","message":"Сколько стоит чистка?"}'

# заявка
curl -X POST http://localhost:3000/api/widget/lead/ \
  -H "Content-Type: application/json" \
  -d '{"api_key":"sk_live_…","name":"Тест","phone":"+995000000000","service":"чистка"}'
```

## Связанные документы

- [Карта системы](SYSTEM_MAP.md)
- [Модель данных](DATA_MODEL.md)
- [Troubleshooting](../03-development/TROUBLESHOOTING.md)
