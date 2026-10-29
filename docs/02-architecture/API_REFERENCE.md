# API reference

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
  "demo": false
}
```

Поля различаются по источнику:

- self-serve добавляет `limit_exhausted`, `remaining`;
- пилот добавляет `mode`, `leadButton`, `demo`;
- Supabase-клиент не отдаёт `mode`/`leadButton` (полей в таблице нет) и получает
  дефолтное оформление.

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
| `message` | да | непустая, ≤ 1000 символов |
| `dialog_id` | нет | ≤ 120; иначе строится fallback по ключу и IP |
| `history` | нет | до 12 реплик, каждая ≤ 1000 |

**Rate limit:** 10 запросов в минуту на пару `api_key + IP`; дополнительно
60/мин на IP и 60/мин на `api_key` — против ротации ключа или прокси. Счётчик
общий для инстансов: Supabase `rate_limits` + RPC `consume_rate_limit`
(миграция 005); при недоступности — память процесса.

**Варианты ответа 200:**

```json
{ "reply": "Чистка — от 100 GEL, 45 минут. Записать вас?" }
```

Ответ на «хочу записаться» без названного времени — тот же вариант `reply`
(без `type`): сервер сам отдаёт свободные окна, не вызывая модель.

```json
{ "reply": "Записываю на «чистка». На какое время вас записать? Свободно: 06.11 (чт) — 10:00, 11:00, 12:00. Напишите удобное время, имя и телефон — и я оформлю запись." }
```

```json
{
  "type": "booking_card",
  "reply": "Готово! Записал вас: чистка, 2026-10-28, 12:00.",
  "appointment": {
    "name": "Анна",
    "phone": "+995…",
    "date": "2026-10-28, 12:00",
    "time": "12:00",
    "service": "чистка"
  }
}
```

У записи на приём `date` содержит дату и время одной строкой: карточка виджета
печатает только это поле, а `public/widget.js` закэширован в браузерах. `time` —
машинное поле для уведомления и будущей записи в календарь.

```json
{
  "type": "human_escalation",
  "status": "waiting_manager",
  "reply": "Администратор уже подключился к диалогу.",
  "reason": "Клиент просит менеджера: …"
}
```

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
  "event": "widget_opened | booking_started | booking_completed",
  "session_id": "d-123",
  "metadata": { "kind": "booking", "service": "чистка" }
}
```

**200:** `{ "ok": true }`; неизвестный ключ — `{ "ok": false }` с тем же 200
(не раскрываем существование ключа). Rate limit 120/10 мин на ключ+IP; при
превышении тоже `200 { "ok": true, "throttled": true }` — виджет не должен
показывать ошибку. Пишет `widget_events` (`open`, `booking` + `metadata.stage`).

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
| POST | `/api/design-lead/` | Заявки с портфолио `/design` | `name`, `contact`, `task`, `budget`; только Telegram |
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
| POST | `/api/admin/metrics/` | MRR, воронка, диалоги, HITL, LLM, парсер | Только админ; агрегат из Supabase |
| GET | `/api/admin/tasks/` | Задачи и агенты для `/admin/tasks` | Только админ-cookie |
| POST | `/api/admin/tasks/` | Создать задачу | `name`, `agentId`, `type`, `schedule`, `enabled`, `config`; zod |
| PATCH | `/api/admin/tasks/[id]/` | Изменить/включить/выключить | Частичный patch; config валидируется по типу |
| DELETE | `/api/admin/tasks/[id]/` | Удалить задачу и историю | Каскад по `task_runs` |
| POST | `/api/admin/tasks/[id]/run/` | Ручной запуск | 409, если задача уже `running`; таймаут 90 с |
| GET | `/api/admin/tasks/[id]/runs/` | История запусков | `?limit` до 200 |
| GET | `/api/admin/agents/` | Агенты со счётчиками и последними run | Только админ-cookie |
| POST | `/api/cron/tasks/` | Тик планировщика | `x-cron-secret` = `CRON_SECRET`; без секрета 503 |
| POST | `/api/analytics/track/` | События воронки виджета | Публичный; `widget_opened`, `booking_started`, `booking_completed` |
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
